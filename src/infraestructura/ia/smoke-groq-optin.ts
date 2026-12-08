import { EGRESO_GROQ_AUTORIZADO, leerConfigGroq } from './config-groq';
import { crearTransporteGroqPreparado, verificarHeadersCuentaGroq } from './transporte-groq-https';
import type { FronteraHttpB2 } from './adaptador-proveedor-http-b2';
import { ProveedorGroqChat } from './proveedor-groq-chat';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';
import { objeto17A } from '../../aplicacion/asistente/datos-seguros-17a';
import { renderRespuesta17A } from '../../aplicacion/asistente/render-respuesta-17a';
import type { EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';

export interface DependenciasSmokeGroq {
  /** Solo entorno servidor privado y efímero, jamás argv/.env dumps/consola. */
  env: Readonly<Record<string, string | undefined>>; leerClave(): string;
  medirEntradaExacta?: (cuerpo: string) => Promise<number>;
  observarUso?: import('./proveedor-groq-chat').ConfigProveedorGroq['observarUso'];
  observarHerramienta?: (nombre: NombreTool17A) => void;
  /** Reserva durable existente de actor autorizado: cuotas + límites cuenta; nunca mutex/contador local. */
  reservar(): Promise<void>; marcarEnvio(): void;
  finalizar(r: { estado: 'FINALIZADA'; input: number; output: number } | { estado: 'INCIERTA' }): Promise<void>;
  enviarConReserva?<T>(iniciar: (vigente: () => void) => Promise<T>): Promise<T>;
}
/** Arnés remoto preparado, NO ejecutado. Fixtures sintéticos no son lecturas reales de un usuario. */
export async function ejecutarSmokeGroqOptin(confirmaciones: readonly string[], deps?: DependenciasSmokeGroq) {
  if (!EGRESO_GROQ_AUTORIZADO || !['EGRESO_GROQ_AUTORIZADO', 'SOLO_SINTETICOS', 'FREE_PRIVACIDAD_LIMITES_APROBADOS']
    .every(x => confirmaciones.includes(x))) throw new Error('SMOKE_BLOQUEADO_AUTORIZACION');
  if (!deps || typeof deps.medirEntradaExacta !== 'function') throw new Error('SMOKE_BLOQUEADO_MEDIDOR_Y_PRESUPUESTO');
  return ejecutarFixtureGroq(deps);
}
/** Núcleo exclusivamente sintético. El launcher servidor aplica consentimiento separado;
 * no registra endpoints ni altera el gate de producción. No admite herramientas externas. */
export async function ejecutarFixtureGroq(deps: DependenciasSmokeGroq, transporte?: FronteraHttpB2) {
  const c = leerConfigGroq(deps.env); if (c.provider !== 'groq') throw new Error('SMOKE_BLOQUEADO_CONFIG');
  const proyectoId = 'proyecto-sintetico-smoke'; const ahora = new Date().toISOString();
  const indisponible = { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' };
  const resultados: Record<NombreTool17A, unknown> = {
    obtener_resumen_proyecto: { proyectoId, calculadoEn: ahora, metricas: { proyectoId, calculadoEn: ahora, total: 1,
      hechas: 0, pendientes: 1, enCurso: 0, trabajoPendiente: 1, vencidas: 0, progreso: 0, ritmo: indisponible },
      fechas: { fechaInicio: null, fechaFin: null }, miembros: [] },
    listar_tareas: { datos: [], meta: { pagina: 1, tamanoPagina: 20, total: 0, totalPaginas: 0 } },
    proximos_vencimientos: { datos: [], meta: { pagina: 1, tamanoPagina: 20, total: 0, totalPaginas: 0 },
      ventana: { tipo: 'HOY', zonaHoraria: 'UTC', desde: ahora, hastaExclusivo: ahora }, calculadoEn: ahora },
    carga_por_persona: { calculadoEn: ahora, personas: [], categorias: [
      { tipo: 'SIN_ASIGNAR', countsPendientes: 1, vencidas: 0 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }] },
    estimar_termino: { proyectoId, calculadoEn: ahora, tareasRestantes: 1, estimacion: indisponible },
  };
  let input = 0; let output = 0; let confirmada = false;
  const inicio = performance.now();
  await deps.reservar();
  try {
    const restante = Math.floor(c.timeoutMs - (performance.now() - inicio));
    if (restante < 1) throw new Error('SMOKE_FALLIDO');
    const http = transporte ?? crearTransporteGroqPreparado({ leerClave: deps.leerClave, observarLimites: (estado, h) => verificarHeadersCuentaGroq(c, estado, h) });
    const p = new ProveedorGroqChat({ frontera: { enviar: r => {
      if (deps.enviarConReserva) return deps.enviarConReserva(vigente => { vigente(); return http.enviar(r); });
      deps.marcarEnvio(); return http.enviar(r);
    } },
      proyectoId, deadlineMs: restante, maxRoundtrips: c.maxRoundtrips, medirEntradaExacta: deps.medirEntradaExacta,
      maxInputTokens: c.limites.inputPorLlamada, maxOutputTokens: c.limites.outputPorLlamada,
      registrarUso: u => { input += u.input; output += u.output; }, observarUso: deps.observarUso });
    const e: EntradaProveedor17A = { pregunta: 'Consulta solo la estimación del proyecto actual y cita su indisponibilidad.', herramientas: schemas17A, resultados: [] };
    for (let n = 0; n < c.maxRoundtrips; n++) {
      const d = objeto17A(await p.responder(e));
      if (d.tipo === 'final') {
        const render = renderRespuesta17A(d.referencias, e.resultados); confirmada = true;
        // Solo estado/usage, nunca prompts/output/headers secretos en reporte.
        return { ok: true, llamadas: n + 1, input, output, renderFactualValidado: true,
          indisponibilidadCitada: render.includes('"motivo":"COBERTURA_NO_ACREDITADA"') };
      }
      if (d.tipo !== 'herramienta' || typeof d.nombre !== 'string' || !Object.hasOwn(resultados, d.nombre)) throw new Error('SMOKE_FALLIDO');
      deps.observarHerramienta?.(d.nombre as NombreTool17A);
      e.resultados.push({ nombre: d.nombre as NombreTool17A, datos: resultados[d.nombre as NombreTool17A] });
    }
    throw new Error('SMOKE_FALLIDO');
  } finally { await deps.finalizar(confirmada ? { estado: 'FINALIZADA', input, output } : { estado: 'INCIERTA' }); }
}
