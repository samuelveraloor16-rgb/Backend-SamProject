import type { Request, Response } from 'express';
import type { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import type { IdentidadAsistente, AccesoResumenProyecto } from '../../../dominio/puertos/resumen-proyecto-asistente.port';
import type { ConfigGroqPreparada } from '../../../infraestructura/ia/config-groq';
import { ProveedorGroqChat } from '../../../infraestructura/ia/proveedor-groq-chat';
import { crearTransporteGroqPreparado, TransporteGroqHttps, verificarHeadersCuentaGroq } from '../../../infraestructura/ia/transporte-groq-https';
import { PrismaPresupuestoLocal } from '../../../infraestructura/repositorios/prisma-presupuesto-local';
import { componerAsistente17A } from '../../../infraestructura/repositorios/componer-asistente-17a';
import { FronteraAsistente17B2 } from './frontera-17b2';
import { validarConsultaGroqPersistente } from './aviso-groq';
import { error17B2, esControlada17B2 } from './errores-17b2';
import { ConsentimientoGroq, bloquearConsentimientoVigente } from './consentimiento-groq';
import { telemetriaSolicitudGroq } from './telemetria-groq';
import { planificarConsultaLocal, pasosConsultaLocal } from '../../../aplicacion/asistente/plan-consulta-local';
import { ejecutarPlanLocal } from '../../../aplicacion/asistente/ejecutar-plan-local';
import { CapturaHerramientas17A } from '../../../aplicacion/asistente/captura-herramientas-17a';
import { RegistroHerramientasAsistente } from '../../../aplicacion/asistente/registro-herramientas-17a';
import { fuentesRetenidas17A } from '../../../infraestructura/repositorios/fuentes-retenidas-17a';
import { prismaControlado17A } from '../../../infraestructura/repositorios/prisma-controlado-17a';
import { PrismaCuotaAsistente17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { PrismaCuotaReservas } from '../../../infraestructura/repositorios/prisma-cuota-reservas';
import { PrismaConsultaDurable } from '../../../infraestructura/repositorios/prisma-consulta-durable';
import { huellaAccesoProyecto } from '../../../infraestructura/repositorios/huella-acceso-proyecto';
import { Guarda17A } from '../../../aplicacion/asistente/guarda-17a';
import { presentarRespuestaGroq } from '../../../aplicacion/asistente/presentar-respuesta-groq';
import { prepararConsultaProyecto } from '../../../aplicacion/asistente/preparar-consulta-proyecto';
import { catalogarConsultaProyecto, esPlanClasicoEquivalente } from '../../../aplicacion/asistente/catalogo-consulta-proyecto';
import { admiteResolucionEntidad } from '../../../aplicacion/asistente/entidades-consulta-proyecto';
import { validarZonaConsulta, ZONA_CONSULTA_POR_DEFECTO } from '../../../dominio/asistente/consulta-fechas-proyecto';
import { TareasService } from '../../../aplicacion/tareas/tareas.service';
import { PrismaTareaRepository } from '../../../infraestructura/repositorios/prisma-tarea.repository';
import { PrismaEtiquetaRepository } from '../../../infraestructura/repositorios/prisma-etiqueta.repository';
import { PrismaProyectoRepository } from '../../../infraestructura/repositorios/prisma-proyecto.repository';
import { PrismaEspacioRepository } from '../../../infraestructura/repositorios/prisma-espacio.repository';

/** Composición privada NO registrada. Egreso permanece cerrado por fábrica independiente de env. */
export function componerFronteraGroq(deps: {
  prisma: PrismaService; identidad(token: string): IdentidadAsistente; acceso: AccesoResumenProyecto;
  config: ConfigGroqPreparada; leerClave(): string; medirEntradaExacta?: (cuerpo: string) => Promise<number>;
   exigirEgresoPrivado?: () => void;
   fallbackAutomatico?: () => boolean;
}) {
  const c = deps.config;
  const consentimiento = new ConsentimientoGroq(deps.prisma);
  const preparacion = { cuentaGroq: c.rateLimits, maxRoundtrips: c.maxRoundtrips, deadlineMs: c.timeoutMs, porLlamada:true,
    verificarConsentimiento: bloquearConsentimientoVigente,
    egresoDisponible: () => { try { if (!deps.exigirEgresoPrivado) return false; deps.exigirEgresoPrivado(); return true; } catch { return false; } } };
  return {
    // Controller propio existente revalida identidad antes/después; jamás montar directamente como GET sin guard.
    consumoPropio: (usuarioId: string) => new PrismaPresupuestoLocal(deps.prisma, c.limites, preparacion).consumo(usuarioId),
    async consultar(req: Request, res: Response, proyectoId: string, body: unknown) {
      const evento=telemetriaSolicitudGroq(req);
       // No construir ni validar dependencias de presupuesto remoto para una directa.
       // La instancia sigue siendo por petición y solo nace tras las precondiciones remotas.
       let presupuesto: PrismaPresupuestoLocal | undefined;
       const presupuestoRemoto = () => presupuesto ??= new PrismaPresupuestoLocal(deps.prisma, c.limites,
          { ...preparacion, observarAmpliacion:evento }, 'CUOTA_EXTERNA');
      const validar = validarConsultaGroqPersistente;
       const frontera = new FronteraAsistente17B2({ identidad: deps.identidad, acceso: deps.acceso,
         fallbackAutomatico: deps.fallbackAutomatico,
           cuotaLocal: new PrismaCuotaAsistente17C(deps.prisma, c.limites.consultasDia),
            reservaLocal: new PrismaCuotaReservas(deps.prisma, c.limites.consultasDia),
            durable: new PrismaConsultaDurable(deps.prisma),
            huellaAcceso:(p,u,e)=>huellaAccesoProyecto(deps.prisma,p,u,e),
         prepararConsulta: async (pregunta, identidad, contexto, restante) => {
           // Un plan clásico ya validado conserva su vía rápida. Los planes ampliados
           // resuelven nombres/ambigüedad antes de admitir, nunca con credenciales del texto.
           const header = req.headers['x-sam-time-zone'];
           let zona: string;
           try { if (header !== undefined && typeof header !== 'string') throw new Error(); zona = validarZonaConsulta(header ?? ZONA_CONSULTA_POR_DEFECTO); }
           catch { throw error17B2('VALIDACION'); }
           const plan = catalogarConsultaProyecto(pregunta);
           if (!plan&&!admiteResolucionEntidad(pregunta)) return null;
           if (plan&&esPlanClasicoEquivalente(pregunta, plan)) return null;
           const control = { comprobar: () => { restante(); } };
           const db = prismaControlado17A(deps.prisma, control);
           const guarda = new Guarda17A(identidad, deps.acceso, contexto.proyectoId, contexto.espacioId, contexto.usuarioId);
           const registro = new RegistroHerramientasAsistente(new CapturaHerramientas17A(
             fuentesRetenidas17A(db, contexto.proyectoId, contexto.usuarioId, contexto.espacioId), identidad, deps.acceso, guarda), contexto.proyectoId);
           return prepararConsultaProyecto(pregunta, contexto.proyectoId, registro, guarda, control, {
             zona, zonaExplicita: header !== undefined,
             leerFechasReales: async id => {
               const servicio = new TareasService(new PrismaTareaRepository(db), new PrismaEtiquetaRepository(db),
                 new PrismaProyectoRepository(db), new PrismaEspacioRepository(db));
               const t = await servicio.obtener(id, contexto.usuarioId);
               return { proyectoId: t.proyectoId, fechaFinalizacion: t.fechaFinalizacion };
             },
           });
         },
         cuota: { reservar: usuarioId => presupuestoRemoto().reservar(usuarioId) }, validarConsulta:validar,
         observarAdmision:evento,
          seleccionarLocal: pregunta => {
            const catalogo = catalogarConsultaProyecto(pregunta);
            if (!catalogo || !esPlanClasicoEquivalente(pregunta,catalogo)) return null;
           const plan = planificarConsultaLocal(pregunta);
           if (!plan) return null;
           let pasos: ReturnType<typeof pasosConsultaLocal>;
           try { pasos = pasosConsultaLocal(plan, proyectoId); } catch { return null; }
            return { cuota: new PrismaCuotaAsistente17C(deps.prisma, c.limites.consultasDia),
              ejecutar: async (identidad, contexto, restante) => {
                const control = { comprobar: () => { restante(); } };
                const db = prismaControlado17A(deps.prisma, control);
                const guarda = new Guarda17A(identidad, deps.acceso, contexto.proyectoId, contexto.espacioId, contexto.usuarioId);
                const registro = new RegistroHerramientasAsistente(new CapturaHerramientas17A(
                  fuentesRetenidas17A(db, contexto.proyectoId, contexto.usuarioId, contexto.espacioId), identidad, deps.acceso, guarda), contexto.proyectoId);
                return ejecutarPlanLocal(pasos, contexto.proyectoId, registro, guarda, control);
             } };
         },
        verificarConsentimiento:async usuarioId=>{try { if (!await consentimiento.vigente(usuarioId)) { evento('CONSENTIMIENTO_AUSENTE'); throw error17B2('CONSENTIMIENTO_REQUERIDO'); } evento('CONSENTIMIENTO_VIGENTE'); } catch(e) { if (esControlada17B2(e)) throw e; evento('CONSENTIMIENTO_ERROR'); throw error17B2('NO_DISPONIBLE'); }},
        verificarDisponibilidad:()=>{try{if(deps.exigirEgresoPrivado){deps.exigirEgresoPrivado();evento('CONFIG_EGRESO_OK');}else evento('CONFIG_EGRESO_NO_VERIFICADO');}catch{evento('CONFIG_EGRESO_ERROR');throw error17B2('NO_DISPONIBLE');}},
         crear: (identidad, contexto, restante) => ({ ejecutar: async pregunta => {
           const cuota = presupuestoRemoto();
           let input = 0; let output = 0; let confirmada = false;
           let reservaEntrada = 0;
           let verificarLease: () => void = () => { throw new Error('LEASE_NO_ADQUIRIDO'); };
           // Un fallo de admisión de tokens no tiene reserva que liquidar.
           await cuota.reservar(contexto.usuarioId);
           try {
             const transporteDeps = { leerClave: deps.leerClave,
               verificarLease: () => verificarLease(),
               // 429/error nunca se reintenta ni publica headers/cuerpo.
               observarLimites: (estado: number, h: Parameters<typeof verificarHeadersCuentaGroq>[2]) => {
                 evento(estado===200?'HTTP_200':estado===400?'HTTP_400':estado===401?'HTTP_401':estado===403?'HTTP_403':estado===404?'HTTP_404':estado===429?'HTTP_429':estado===500?'HTTP_500':estado===503?'HTTP_503':'HTTP_OTRO');
                 try { verificarHeadersCuentaGroq(c, estado, h); } catch(e) { evento('HTTP_POLITICA_RECHAZADA'); throw e; }
               },
               observarErrorSanitizado:evento,
               confirmarRespuestaTerminal:(segundos?:number|null)=>cuota.confirmarRespuestaTerminal(segundos),
               observarEnvio:()=>evento('ENVIO_INICIADO'),
               observarTransporte:()=>evento('TRANSPORTE_ERROR') };
             const http = deps.exigirEgresoPrivado ? new TransporteGroqHttps({...transporteDeps,exigirAutorizacion:deps.exigirEgresoPrivado}) : crearTransporteGroqPreparado(transporteDeps);
             const proveedor = new ProveedorGroqChat({ frontera: { enviar: async p => {
                validar(body);
                evento('EGRESO_CONTROL_INICIO');
                try { return await cuota.enviarConReserva(vigente => { verificarLease = vigente; vigente(); validar(body); return http.enviar(p); }, reservaEntrada); }
                catch(e) { evento('EGRESO_ERROR'); throw e; }
            } },
              proyectoId: contexto.proyectoId, deadlineMs: Math.min(restante, c.timeoutMs), maxRoundtrips: c.maxRoundtrips,
              maxInputTokens: c.limites.inputPorLlamada, maxOutputTokens: c.limites.outputPorLlamada,
               medirEntradaExacta: deps.medirEntradaExacta ? async cuerpo=>{ evento('TOKENIZACION_INICIO'); try { const n=await deps.medirEntradaExacta!(cuerpo); evento('TOKENIZACION_OK'); return n; } catch(e) { evento('TOKENIZACION_ERROR'); throw e; } } : undefined,
               prepararLlamada:n=>{reservaEntrada=n; evento('TOKENIZACION_ADMITIDA');}, vistaCompacta:true,
              observarEtapa:evento,
              registrarUso: u => { try { cuota.confirmarUsoLlamada(u); input += u.input; output += u.output; evento('USAGE_REGISTRO_OK'); }
                catch(e) { evento('USAGE_REGISTRO_ERROR'); throw e; } } });
            const resultado = await componerAsistente17A(deps.prisma, identidad, deps.acceso, contexto, proveedor,
              { maxIteraciones: c.maxRoundtrips, deadlineTotalMs: Math.min(restante, c.timeoutMs) }, presentarRespuestaGroq).ejecutar(pregunta);
            confirmada = resultado.ok;
            return resultado.ok && proveedor.avisoParcial() ? { ok:true as const, datos:{ respuesta:resultado.datos.respuesta+'\n\n'+proveedor.avisoParcial() } } : resultado;
          } finally { await cuota.finalizar(confirmada ? { estado: 'FINALIZADA', input, output } : { estado: 'INCIERTA' }); }
        } }),
      });
      try { const resultado=await frontera.consultar(req, res, proyectoId, body); evento('CONSULTA_OK'); return resultado; }
      catch(e) { evento(esControlada17B2(e) && e.getStatus()===503?'CONSULTA_503':'CONSULTA_ERROR'); throw e; }
    },
  };
}
