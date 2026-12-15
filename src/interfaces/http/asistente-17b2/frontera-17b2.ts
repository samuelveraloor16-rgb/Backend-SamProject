import { ConflictException, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import type { UsuarioRepository } from '../../../dominio/puertos/usuario.repository';
import { CuotaAgotada17C, CuotaIndisponible17C, type CuotaAsistente17CPort } from '../../../dominio/puertos/cuota-asistente-17c.port';
import { LecturaAsistenteNoDisponible, type IdentidadAsistente, type AccesoResumenProyecto } from '../../../dominio/puertos/resumen-proyecto-asistente.port';
import { AdmisionAsistente17C } from '../../../aplicacion/asistente/admision-17c';
import type { ReservaLocalPort } from '../../../dominio/puertos/cuota-reserva-local.port';
import { AdmisionReservaLocal } from '../../../aplicacion/asistente/admision-reserva-local';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import { ProveedorNoConfigurado17B2 } from '../../../infraestructura/seguridad/proveedor-no-configurado-17b2';
import { PrismaAccesoResumenProyecto } from '../../../infraestructura/repositorios/prisma-acceso-resumen-proyecto';
import { PrismaCuotaAsistente17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { PrismaCuotaReservas } from '../../../infraestructura/repositorios/prisma-cuota-reservas';
import { ConflictoConsulta, ConsultaDurableIndisponible, PrismaConsultaDurable, validarClaveConsulta } from '../../../infraestructura/repositorios/prisma-consulta-durable';
import { ejecutarConsultaDurable } from '../../../aplicacion/asistente/ejecutar-consulta-durable';
import { huellaConsulta } from '../../../aplicacion/asistente/asistente-universal.service';
import { huellaAccesoProyecto } from '../../../infraestructura/repositorios/huella-acceso-proyecto';
import { componerAsistente17A } from '../../../infraestructura/repositorios/componer-asistente-17a';
import { credencialVerificada17B2 } from './jwt-17b2.guard';
import { validarConsulta17B2, validarTransporte17B2 } from './consulta-17b2.dto';
import { controlar17B2, dtoInvalido17B2, error17B2, esControlada17B2, respuesta17B2 } from './errores-17b2';
import type { EtapaGroq } from './telemetria-groq';

export const FRONTERA_17B2 = Symbol('FRONTERA_17B2_PRIVADA');
interface Contexto17B2 { proyectoId: string; espacioId: string; usuarioId: string }
/** Puertos de composición servidor. No se construyen con campos del cliente. */
export interface DependenciasFrontera17B2 {
  identidad(token: string): IdentidadAsistente;
  acceso: AccesoResumenProyecto;
  cuota: CuotaAsistente17CPort;
  cuotaLocal?: CuotaAsistente17CPort;
  reservaLocal?: ReservaLocalPort;
  durable?: PrismaConsultaDurable;
  huellaAcceso?:(proyecto:string,usuario:string,espacio:string)=>Promise<string>;
  validarConsulta?: typeof validarConsulta17B2;
  verificarDisponibilidad?:()=>void;
  verificarConsentimiento?:(usuarioId:string)=>Promise<void>;
  observarAdmision?:(etapa:EtapaGroq)=>void;
  prepararConsulta?:(pregunta:string, identidad:IdentidadAsistente, contexto:Contexto17B2, restante:()=>number)=>Promise<
    { aclaracion:string; verificar():Promise<boolean> } | { ejecutar():Promise<unknown> } | null>;
  fallbackAutomatico?:()=>boolean;
  // Selección pura; ejecución solo después de las precondiciones y cuota antiabuso.
  seleccionarLocal?:(pregunta:string)=> null | {
    cuota: CuotaAsistente17CPort;
    ejecutar(identidad:IdentidadAsistente, contexto:Contexto17B2, restante:()=>number):Promise<unknown>;
  };
  crear(identidad: IdentidadAsistente, contexto: Contexto17B2, deadlineTotalMs: number): { ejecutar(pregunta: unknown): Promise<unknown> };
}
export class FronteraAsistente17B2 {
  constructor(private readonly dependencias: DependenciasFrontera17B2) {}
  async consultar(req: Request, res: Response, proyectoId: string, body: unknown) {
    res.setHeader('Cache-Control', 'private, no-store');
    const inicio = performance.now();
    let cerrada = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const restante = () => {
      const ms = Math.floor(15000 - (performance.now() - inicio));
      if (cerrada || ms < 1) throw error17B2('NO_DISPONIBLE');
      return ms;
    };
    try {
      validarTransporte17B2(req);
      const validarConsulta = this.dependencias.validarConsulta ?? validarConsulta17B2;
      const { pregunta } = validarConsulta(body);
      if (typeof proyectoId !== 'string' || !proyectoId.trim()) throw dtoInvalido17B2();
      const credencial = credencialVerificada17B2(req);
      if (!credencial) throw error17B2('NO_AUTENTICADO');
      const identidad = this.dependencias.identidad(credencial.token);
      let local: ReturnType<NonNullable<DependenciasFrontera17B2['seleccionarLocal']>> = null;
      let contexto: Contexto17B2 | undefined;
      let preparada: Awaited<ReturnType<NonNullable<DependenciasFrontera17B2['prepararConsulta']>>>;
      let aclaracion: string | undefined;
       let remota = false;
       let claveDurable='', huellaDurable=''; let replayDurable:unknown;
       let evidenciaDurable:string|undefined;
      const verificarConsentimientoRemoto = async (usuarioId: string) => {
        // Solo la rama que puede egresar exige aceptación. Sin puerto, cerrado.
        if (!this.dependencias.verificarConsentimiento) throw error17B2('NO_DISPONIBLE');
        await this.dependencias.verificarConsentimiento(usuarioId);
      };
      const admision = new AdmisionAsistente17C({ verificarActual: async () => {
        // También en la precondición17C: DTO, credencial actual, visibilidad/membresía y luego flag.
        validarTransporte17B2(req); validarConsulta(body);
        let actual: Awaited<ReturnType<IdentidadAsistente['verificarActual']>>;
        try { actual=await identidad.verificarActual(); } catch(e) { this.dependencias.observarAdmision?.('IDENTIDAD_ERROR'); throw e; }
        if (!actual || actual.usuarioId !== credencial.usuarioId) { this.dependencias.observarAdmision?.('IDENTIDAD_RECHAZADA'); throw error17B2('NO_AUTENTICADO'); }
        this.dependencias.observarAdmision?.('IDENTIDAD_OK');
        let acceso:Awaited<ReturnType<AccesoResumenProyecto['leerActual']>>;
        try { acceso=await this.dependencias.acceso.leerActual(proyectoId, actual.usuarioId); } catch(e) { this.dependencias.observarAdmision?.('ACCESO_ERROR'); throw e; }
        if (!acceso) { this.dependencias.observarAdmision?.('ACCESO_RECHAZADO'); throw error17B2('NO_ENCONTRADO'); }
        if (typeof acceso.espacioId !== 'string' || !acceso.espacioId || typeof acceso.asistenteActivo !== 'boolean') throw error17B2('INTERNO');
        if (!acceso.asistenteActivo) { this.dependencias.observarAdmision?.('FLAG_OFF'); throw error17B2('NO_PERMITIDO'); }
        this.dependencias.observarAdmision?.('ACCESO_OK');
         contexto = Object.freeze({ proyectoId, espacioId: acceso.espacioId, usuarioId: actual.usuarioId });
         if(this.dependencias.durable){
           try{claveDurable=validarClaveConsulta(req.headers['idempotency-key']);}catch{throw dtoInvalido17B2();}
           huellaDurable=huellaConsulta('proyecto-v1',{proyectoId,pregunta,zonaConsulta:req.headers['x-sam-time-zone']??null});
           const previa=await this.dependencias.durable.buscar(actual.usuarioId,claveDurable,huellaDurable);
            if(previa?.estado==='CONFIRMADA'){
              const ctx=previa.contexto as {proyectoId:string;espacioId:string;remota:boolean;evidencia?:string};
              if(ctx.proyectoId!==proyectoId||ctx.espacioId!==acceso.espacioId||typeof ctx.remota!=='boolean'||!ctx.evidencia)throw error17B2('NO_DISPONIBLE');
              remota=ctx.remota;evidenciaDurable=ctx.evidencia;replayDurable=previa.resultado;return{usuarioId:actual.usuarioId};
            }
         }
        preparada = await this.dependencias.prepararConsulta?.(pregunta, identidad, contexto, restante) ?? null;
        if (preparada && 'aclaracion' in preparada) aclaracion = preparada.aclaracion;
        local = this.dependencias.seleccionarLocal?.(pregunta) ?? null;
        if (!preparada && !local && this.dependencias.fallbackAutomatico?.() === false)
          aclaracion = 'Puedo consultar tareas, estados, avance, prioridades, fechas, responsables y carga de este proyecto. Precisa qué necesitas; para un nombre usa comillas. Esta orientación no consume una consulta.';
        remota = !aclaracion && !preparada && !local;
        if (remota) {
          await verificarConsentimientoRemoto(actual.usuarioId);
          this.dependencias.verificarDisponibilidad?.();
        }
         this.dependencias.observarAdmision?.('PRECONDICIONES_OK');
         if(this.dependencias.durable){
           if(!this.dependencias.huellaAcceso)throw error17B2('NO_DISPONIBLE');
           evidenciaDurable=await this.dependencias.huellaAcceso(proyectoId,actual.usuarioId,acceso.espacioId);
         }
        contexto = Object.freeze({ proyectoId, espacioId: acceso.espacioId, usuarioId: actual.usuarioId });
        restante(); // No reservar si la precondición terminó fuera del presupuesto lógico.
        return { usuarioId: actual.usuarioId };
       } }, { reservar: (usuarioId: string) => aclaracion || this.dependencias.durable || this.dependencias.reservaLocal ? Promise.resolve() :
        (preparada && 'ejecutar' in preparada ? this.dependencias.cuotaLocal ?? this.dependencias.cuota : local?.cuota ?? this.dependencias.cuota).reservar(usuarioId) });
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => { cerrada = true; reject(error17B2('NO_DISPONIBLE')); }, restante());
      });
      const trabajo = admision.ejecutar(async () => {
         if (!contexto) throw error17B2('INTERNO');
         const verificarActual = async()=>{
           restante();const actual=await identidad.verificarActual();
           if(actual?.usuarioId!==contexto!.usuarioId)throw error17B2('NO_AUTENTICADO');
           const acceso=await this.dependencias.acceso.leerActual(proyectoId,actual.usuarioId);
           if(!acceso||acceso.espacioId!==contexto!.espacioId)throw error17B2('NO_ENCONTRADO');
           if(!acceso.asistenteActivo)throw error17B2('NO_PERMITIDO');
            if(remota)await verificarConsentimientoRemoto(actual.usuarioId);restante();
            if(this.dependencias.durable&&(!this.dependencias.huellaAcceso||!evidenciaDurable||
              await this.dependencias.huellaAcceso(proyectoId,actual.usuarioId,acceso.espacioId)!==evidenciaDurable))throw error17B2('NO_DISPONIBLE');
         };
         if(replayDurable){await verificarActual();res.setHeader('Idempotency-Replayed','true');return replayDurable;}
        if (aclaracion) {
          if (preparada && 'verificar' in preparada && !await preparada.verificar()) throw error17B2('NO_DISPONIBLE');
          const actual = await identidad.verificarActual();
          const acceso = actual ? await this.dependencias.acceso.leerActual(proyectoId, actual.usuarioId) : null;
          if (!actual || actual.usuarioId !== contexto.usuarioId) throw error17B2('NO_AUTENTICADO');
          if (!acceso || acceso.espacioId !== contexto.espacioId) throw error17B2('NO_ENCONTRADO');
          if (!acceso.asistenteActivo) throw error17B2('NO_PERMITIDO');
           restante();
           if(this.dependencias.durable){
             const r=await this.dependencias.durable.gratuita(contexto.usuarioId,claveDurable,huellaDurable,
               {proyectoId,espacioId:contexto.espacioId,remota:false,evidencia:evidenciaDurable},{respuesta:aclaracion});
             if(r.pendiente){res.status(202);res.setHeader('Retry-After','1');return{estado:'EN_CURSO',reintentarConMismaClave:true};}
             await verificarActual();res.setHeader('Idempotency-Replayed',String(r.repetida));return r.resultado;
           }
           return { respuesta: aclaracion };
        }
        this.dependencias.observarAdmision?.('CUOTA_OK');
         // Un único ledger, tanto para consultas deterministas como para proveedor.
        const presupuesto17A = restante();
         const ejecutar = async () => {
           if (remota) await verificarConsentimientoRemoto(contexto!.usuarioId);
           const resultado = await (preparada && 'ejecutar' in preparada ? preparada.ejecutar() : local ? local.ejecutar(identidad, contexto!, restante) :
             this.dependencias.crear(identidad, contexto!, presupuesto17A).ejecutar(pregunta));
           if (remota) await verificarConsentimientoRemoto(contexto!.usuarioId);
           restante(); respuesta17B2(resultado); return resultado;
         };
         if(this.dependencias.durable){
           const r=await ejecutarConsultaDurable(this.dependencias.durable,{usuario:contexto.usuarioId,clave:claveDurable,huella:huellaDurable,
              contexto:{proyectoId,espacioId:contexto.espacioId,remota,evidencia:evidenciaDurable}},async()=>respuesta17B2(await ejecutar()),verificarActual,
              undefined,()=>evidenciaDurable);
           if(r.pendiente){res.status(202);res.setHeader('Retry-After','1');return{estado:'EN_CURSO',reintentarConMismaClave:true};}
           res.setHeader('Idempotency-Replayed',String(r.repetida));return r.resultado;
         }
         const resultado = this.dependencias.reservaLocal ?
          await new AdmisionReservaLocal({ verificarActual: async () => ({ usuarioId: contexto!.usuarioId }) }, this.dependencias.reservaLocal)
            .ejecutar(ejecutar, valor => { respuesta17B2(valor); return true; }, () => { restante(); }) : await ejecutar();
        restante(); return respuesta17B2(resultado);
      });
      // Observa rechazos tardíos; no cancela retroactivamente SQL/proveedor. No es SLA HTTP end-to-end.
      return await Promise.race([trabajo, timeout]);
    } catch (error) {
      if (error instanceof CuotaAgotada17C || error instanceof CuotaIndisponible17C) this.dependencias.observarAdmision?.('CUOTA_ERROR');
        if (esControlada17B2(error)) {
          if(this.dependencias.durable&&error.getStatus()===503){res.setHeader('Retry-After','1');res.setHeader('X-Sam-Request-Status','REINTENTAR_MISMA_CLAVE');}
          throw error;
        }
       if(error instanceof ConflictoConsulta)throw controlar17B2(new ConflictException('Clave idempotente en conflicto'));
       if(error instanceof ConsultaDurableIndisponible){res.setHeader('Retry-After','1');res.setHeader('X-Sam-Request-Status','REINTENTAR_MISMA_CLAVE');throw error17B2('NO_DISPONIBLE');}
      if (error instanceof CuotaAgotada17C && Number.isSafeInteger(error.retryAfterSegundos) && error.retryAfterSegundos > 0) {
        res.setHeader('Retry-After', String(error.retryAfterSegundos));
        throw controlar17B2(new HttpException({ statusCode: 429,
          message: 'Límite de consultas del asistente alcanzado', error: 'Too Many Requests' }, 429));
      }
      if (error instanceof CuotaIndisponible17C || error instanceof LecturaAsistenteNoDisponible) throw error17B2('NO_DISPONIBLE');
      throw error17B2('INTERNO');
    } finally {
      cerrada = true; if (timer !== undefined) clearTimeout(timer);
    }
  }
}

/** Fábrica privada, NO módulo/DI activo. Siempre 17A original + proveedor OFF + cuota17C original. */
export function componerFrontera17B2(prisma: PrismaService, jwt: JwtService, usuarios: Pick<UsuarioRepository, 'buscarPorId'>) {
  return new FronteraAsistente17B2({
    identidad: token => new JwtIdentidadAsistente(jwt, usuarios, () => token),
     acceso: new PrismaAccesoResumenProyecto(prisma), cuota: new PrismaCuotaAsistente17C(prisma), reservaLocal: new PrismaCuotaReservas(prisma),
     durable: new PrismaConsultaDurable(prisma),
     huellaAcceso:(p,u,e)=>huellaAccesoProyecto(prisma,p,u,e),
     // Proveedor OFF: ninguna transferencia externa ni aceptación persistida.
     verificarConsentimiento: async () => undefined,
    crear: (identidad, contexto, deadlineTotalMs) => componerAsistente17A(prisma, identidad, new PrismaAccesoResumenProyecto(prisma),
      contexto, new ProveedorNoConfigurado17B2(), { maxIteraciones: 3, deadlineTotalMs }),
  });
}
