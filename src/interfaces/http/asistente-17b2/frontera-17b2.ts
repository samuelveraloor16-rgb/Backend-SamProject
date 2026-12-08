import { HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import type { UsuarioRepository } from '../../../dominio/puertos/usuario.repository';
import { CuotaAgotada17C, CuotaIndisponible17C, type CuotaAsistente17CPort } from '../../../dominio/puertos/cuota-asistente-17c.port';
import { LecturaAsistenteNoDisponible, type IdentidadAsistente, type AccesoResumenProyecto } from '../../../dominio/puertos/resumen-proyecto-asistente.port';
import { AdmisionAsistente17C } from '../../../aplicacion/asistente/admision-17c';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import { ProveedorNoConfigurado17B2 } from '../../../infraestructura/seguridad/proveedor-no-configurado-17b2';
import { PrismaAccesoResumenProyecto } from '../../../infraestructura/repositorios/prisma-acceso-resumen-proyecto';
import { PrismaCuotaAsistente17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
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
  validarConsulta?: typeof validarConsulta17B2;
  verificarDisponibilidad?:()=>void;
  verificarConsentimiento?:(usuarioId:string)=>Promise<void>;
  observarAdmision?:(etapa:EtapaGroq)=>void;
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
      let contexto: Contexto17B2 | undefined;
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
        await this.dependencias.verificarConsentimiento?.(actual.usuarioId);
        this.dependencias.verificarDisponibilidad?.();
        this.dependencias.observarAdmision?.('PRECONDICIONES_OK');
        contexto = Object.freeze({ proyectoId, espacioId: acceso.espacioId, usuarioId: actual.usuarioId });
        restante(); // No reservar si la precondición terminó fuera del presupuesto lógico.
        return { usuarioId: actual.usuarioId };
      } }, this.dependencias.cuota);
      const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => { cerrada = true; reject(error17B2('NO_DISPONIBLE')); }, restante());
      });
      const trabajo = admision.ejecutar(async () => {
        this.dependencias.observarAdmision?.('CUOTA_OK');
        if (!contexto) throw error17B2('INTERNO');
        // Commit tardío/incierto jamás autoriza trabajo después del cierre; no se reembolsa.
        const presupuesto17A = restante();
        const resultado = await this.dependencias.crear(identidad, contexto, presupuesto17A).ejecutar(pregunta);
        restante(); return respuesta17B2(resultado);
      });
      // Observa rechazos tardíos; no cancela retroactivamente SQL/proveedor. No es SLA HTTP end-to-end.
      return await Promise.race([trabajo, timeout]);
    } catch (error) {
      if (error instanceof CuotaAgotada17C || error instanceof CuotaIndisponible17C) this.dependencias.observarAdmision?.('CUOTA_ERROR');
      if (esControlada17B2(error)) throw error;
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
    acceso: new PrismaAccesoResumenProyecto(prisma), cuota: new PrismaCuotaAsistente17C(prisma),
    crear: (identidad, contexto, deadlineTotalMs) => componerAsistente17A(prisma, identidad, new PrismaAccesoResumenProyecto(prisma),
      contexto, new ProveedorNoConfigurado17B2(), { maxIteraciones: 3, deadlineTotalMs }),
  });
}
