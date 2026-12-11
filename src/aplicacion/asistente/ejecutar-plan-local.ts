import type { LecturaRetenida17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import type { ListadoTareasAsistente } from '../../dominio/puertos/listar-tareas-asistente.port';
import type { ProximosVencimientosAsistente } from '../../dominio/puertos/proximos-vencimientos-asistente.port';
import type { CargaPorPersona } from '../../dominio/puertos/carga-persona.repository';
import type { RegistroHerramientasAsistente } from './registro-herramientas-17a';
import type { Guarda17A } from './guarda-17a';
import type { Control17A } from './orquestador-17a';
import { fallo, type ResumenProyectoAsistente, type Resultado } from './obtener-resumen-proyecto';
import { presentarMetricaCanonica } from './consulta-canonica-local';
import { pasosConsultaLocal, type IntencionLocal, type PasoLocal } from './plan-consulta-local';

function citar(s: string): string {
  return `«${Array.from(s, c => {
    const n = c.charCodeAt(0);
    return n < 32 || n === 127 || (n >= 0x202a && n <= 0x202e) || (n >= 0x2066 && n <= 0x2069) || c === '«' || c === '»'
      ? `\\u${n.toString(16).padStart(4, '0')}` : c;
  }).join('')}»`;
}
const etiquetas = { PENDIENTE: 'pendiente', EN_CURSO: 'en curso', HECHA: 'hecha', BAJA: 'baja', MEDIA: 'media', ALTA: 'alta', URGENTE: 'urgente' };
const tareas = (n: number) => `${n} ${n === 1 ? 'tarea' : 'tareas'}`;
function listado(d: ListadoTareasAsistente, zona: string, prioridad=false): string {
  const filas = d.datos.map(t => `${citar(t.titulo)}: ${prioridad?etiquetas[t.prioridad]:t.fechaLimite === null ? 'sin fecha límite' :
    new Intl.DateTimeFormat('es-EC', { dateStyle: 'long', timeStyle: 'short', timeZone: zona }).format(new Date(t.fechaLimite))}.`);
  const m = d.meta;
  return `${filas.length ? filas.join('\n') : 'Sin tareas para estos filtros.'}${m.totalPaginas > m.pagina ? '\nHay más resultados; precisa los filtros.' : ''}`;
}
function presentar(i: IntencionLocal, datos: unknown, zona: string): string {
  if (i.tipo === 'metrica' || i.tipo === 'resumen') {
    const m = (datos as ResumenProyectoAsistente).metricas;
    if (i.tipo === 'resumen') return `${presentarMetricaCanonica('progreso', m)} ${m.pendientes} pendientes, ${m.enCurso} en curso y ${m.hechas} terminadas. ${m.vencidas} vencidas entre las tareas sin hacer.`;
    return i.campo === 'vencidas' ? `Hay ${tareas(m.vencidas)} ${m.vencidas === 1 ? 'vencida' : 'vencidas'} sin hacer en el proyecto.` : presentarMetricaCanonica(i.campo, m);
  }
  if (i.tipo === 'listado') return `${i.vencidas ? 'Tareas vencidas sin hacer' : i.prioridad ? `Tareas de prioridad ${etiquetas[i.prioridad]}` : 'Tareas por prioridad'}:\n${listado(datos as ListadoTareasAsistente, zona,!i.vencidas)}`;
  if (i.tipo === 'proximos') {
    const d = datos as ProximosVencimientosAsistente;
    const ventana = { HOY: 'hoy', ESTA_SEMANA: 'esta semana', PROXIMOS_14_DIAS: 'los próximos 14 días' }[d.ventana.tipo];
    return `Vencimientos de tareas sin hacer para ${ventana} (UTC):\n${listado(d, zona)}`;
  }
  if (i.tipo === 'carga') {
    const d = datos as CargaPorPersona;
    const fila = (nombre: string, n: number, vencidas: number) => `${nombre}: ${tareas(n)} ${n === 1 ? 'pendiente' : 'pendientes'} o en curso; ${vencidas} ${vencidas === 1 ? 'vencida' : 'vencidas'}.`;
    return ['Carga por miembro (trabajo pendiente, no solo estado pendiente):',
      ...d.personas.map(x => fila(citar(x.miembro.nombre), x.countsPendientes, x.vencidas)),
      ...d.categorias.map(x => fila(x.tipo === 'SIN_ASIGNAR' ? 'Sin asignar' : 'Exmiembros', x.countsPendientes, x.vencidas))].join('\n');
  }
  const d = datos as { tareasRestantes: number };
  return `${d.tareasRestantes === 1 ? 'Queda' : 'Quedan'} ${tareas(d.tareasRestantes)} por completar. No hay historial acreditado suficiente para estimar una fecha de término ni un ritmo semanal; no se inventa una estimación.`;
}

/** Todo o nada al liberar: cuota externa única; evidencia de CADA lectura y guarda final.
 * Cada herramienta conserva su propia instantánea; no se promete un corte SQL común. */
export async function ejecutarPlanLocal(pasos: readonly PasoLocal[], proyectoId: string,
  registro: Pick<RegistroHerramientasAsistente, 'ejecutar'>, guarda: Pick<Guarda17A, 'verificarActual'>,
  control: Control17A, zona = 'UTC'): Promise<Resultado<{ respuesta: string }>> {
  try {
    // Revalidar argumentos incluso si se invoca fuera de la composición HTTP.
    const validados = pasosConsultaLocal(pasos.map(x => x.intencion), proyectoId);
    if (JSON.stringify(validados) !== JSON.stringify(pasos)) return fallo('VALIDACION');
    const retenidas = new Map<string, LecturaRetenida17A>();
    const partes: string[] = [];
    for (const paso of validados) {
      control.comprobar();
      const clave = JSON.stringify([paso.nombre, paso.argumentos]);
      if (!retenidas.has(clave)) {
        const r = await registro.ejecutar(paso.nombre, paso.argumentos);
        control.comprobar(); if (!r.ok) return r;
        retenidas.set(clave, r.datos);
      }
      partes.push(presentar(paso.intencion, retenidas.get(clave)!.datos, zona));
    }
    for (const lectura of retenidas.values()) {
      control.comprobar(); const v = await lectura.verificarActual(); control.comprobar(); if (!v.ok) return v;
    }
    const g = await guarda.verificarActual(); control.comprobar(); if (!g.ok) return g;
    return { ok: true, datos: { respuesta: [...new Set(partes)].join('\n\n') } };
  } catch { return fallo('NO_DISPONIBLE'); }
}
