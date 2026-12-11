import { clasificarConsultaCanonica, type ConsultaCanonica } from './consulta-canonica-local';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { argumentos17A } from './schemas-17a';

type Ventana = 'HOY' | 'ESTA_SEMANA' | 'PROXIMOS_14_DIAS';
type Prioridad = 'BAJA' | 'MEDIA' | 'ALTA' | 'URGENTE';
export type IntencionLocal = { tipo: 'metrica'; campo: ConsultaCanonica | 'vencidas' } |
  { tipo: 'resumen' } | { tipo: 'carga' } | { tipo: 'estimacion' } |
  { tipo: 'proximos'; ventana: Ventana } |
  { tipo: 'listado'; prioridad?: Prioridad; vencidas?: true };
export interface PasoLocal { intencion: IntencionLocal; nombre: NombreTool17A; argumentos: unknown }
export const MAX_CLAUSULAS_LOCALES = 6;
export const MAX_LECTURAS_LOCALES = 5;

function reconocer(texto: string): IntencionLocal | null {
  const canonica = clasificarConsultaCanonica(texto);
  if (canonica) return { tipo: 'metrica', campo: canonica };
  const s = texto.replace(/^(?:(?:dime|muestra(?:me)?|lista(?:me)?|listar|indicame) )/, '')
    .replace(/^(?:el|la|los|las) /, '')
    .replace(/ (?:del proyecto|de este proyecto|en el proyecto|en este proyecto|de mi proyecto)$/, '');
  const canonicaSinArticulos = clasificarConsultaCanonica(s);
  if (canonicaSinArticulos) return { tipo: 'metrica', campo: canonicaSinArticulos };
  const exacto = (patron: string) => new RegExp(`^(?:${patron})$`).test(s);
  const campos: Record<string, ConsultaCanonica> = { total: 'total', estados: 'estados', pendientes: 'pendientes',
    'en curso': 'enCurso', hechas: 'hechas', completadas: 'hechas', avance: 'progreso', progreso: 'progreso' };
  if (Object.hasOwn(campos, s)) return { tipo: 'metrica', campo: campos[s]! };
  if (exacto('cuantas tareas tiene mi proyecto')) return { tipo: 'metrica', campo: 'total' };
  if (exacto('cual es el (?:avance|progreso)')) return { tipo: 'metrica', campo: 'progreso' };
  if (exacto('cuantas tareas (?:hay|tenemos) en total|(?:el )?numero total de tareas')) return { tipo: 'metrica', campo: 'total' };
  if (exacto('como (?:va|esta) (?:el|mi|este) proyecto|como vamos(?: con (?:el|este|mi) proyecto)?|(?:un )?resumen(?: del proyecto)?|estado(?: general)?')) return { tipo: 'resumen' };
  const atraso = '(?:vencidas|atrasadas|retrasadas)';
  if (exacto(`cuantas (?:tareas )?(?:(?:estan|hay|tenemos) )?${atraso}(?: hay| tenemos)?|cantidad de tareas ${atraso}`)) return { tipo: 'metrica', campo: 'vencidas' };
  if (exacto(`(?:(?:que|cuales) (?:son las )?(?:tareas )?(?:estan )?|(?:las )?tareas (?:que estan )?)${atraso}|${atraso}`)) return { tipo: 'listado', vencidas: true };
  if (exacto('(?:cual es la )?carga (?:de trabajo )?(?:por |de cada )(?:persona|miembro|responsable)|(?:cuantas tareas tiene|trabajo de) cada (?:persona|miembro|responsable)|como (?:se distribuye|esta distribuido) el trabajo')) return { tipo: 'carga' };
  if (exacto('(?:cuando|en cuanto tiempo) (?:terminamos|terminaremos|acabamos|finalizamos|termina (?:el|este|mi) proyecto)|(?:cual es la )?estimacion (?:de termino|de finalizacion)|fecha estimada de (?:termino|finalizacion)')) return { tipo: 'estimacion' };

  // La ventana es un argumento cerrado; nunca se calculan fechas aquí.
  let ventana: Ventana = 'PROXIMOS_14_DIAS';
  let base = s;
  for (const [sufijo, valor] of [
    ['(?:para |de |en )?hoy', 'HOY'], ['(?:en |de |para )?esta semana', 'ESTA_SEMANA'],
    ['(?:en |de |durante |para )?(?:los )?proximos (?:14|catorce) dias', 'PROXIMOS_14_DIAS'],
  ] as const) {
    const match = s.match(new RegExp(` (?:${sufijo})$`));
    if (match) { base = s.slice(0, match.index); ventana = valor; break; }
  }
  if (/^(?:(?:que|cuantas|cuales son (?:las|los)) )?(?:tareas que vencen|tareas (?:(?:que )?estan )?(?:proximas a vencer|por vencer)|proximas tareas a vencer|proximas a vencer|por vencer|proximos vencimientos|vencimientos|(?:que|cuantas) (?:tareas )?vencen|que vence)$/.test(base)) return { tipo: 'proximos', ventana };
  const prioridad = s.match(/^(?:(?:que|cuantas) tareas (?:hay |tenemos )?(?:con |de )?|(?:las )?tareas (?:con |de )?)?prioridad (baja|media|alta|urgente)(?: hay)?$/);
  if (prioridad) return { tipo: 'listado', prioridad: prioridad[1]!.toUpperCase() as Prioridad };
  const ordenPrioridad = s.match(/^(?:que )?tareas de (baja|media|alta|urgente) prioridad$/);
  if (ordenPrioridad) return { tipo: 'listado', prioridad: ordenPrioridad[1]!.toUpperCase() as Prioridad };
  if (exacto('(?:que )?tareas urgentes')) return { tipo: 'listado', prioridad: 'URGENTE' };
  if (exacto('prioridades(?: de las tareas)?|(?:tareas|listado de tareas) por prioridad')) return { tipo: 'listado' };
  return null;
}

/** Gramática composicional anclada. Si UNA cláusula no se reconoce, no hay plan parcial.
 * No resuelve entidades, filtros libres, fechas arbitrarias ni instrucciones. */
export function planificarConsultaLocal(pregunta: string): readonly IntencionLocal[] | null {
  const normal = pregunta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const simple = reconocer(normal.replace(/[¿?¡!.,;:]/g, ' ').replace(/\s+/g, ' ').trim());
  if (simple) return Object.freeze([Object.freeze(simple)]);
  const partes = normal.replace(/[¿¡]/g, '').replace(/[?!.,;:]+/g, '|')
    .replace(/\s+(?:y|ademas|tambien)\s+/g, '|').split('|').map(x => x.trim()).filter(Boolean)
    .map(x => x.replace(/^(?:y|ademas|tambien) /, ''));
  if (partes.length < 2 || partes.length > MAX_CLAUSULAS_LOCALES) return null;
  const plan = partes.map(reconocer);
  if (plan.some(x => x === null)) return null;
  if (new Set(plan.map(x => x!.tipo === 'metrica' || x!.tipo === 'resumen' ? 'resumen' : JSON.stringify(x))).size > MAX_LECTURAS_LOCALES) return null;
  return Object.freeze(plan.map(x => Object.freeze(x!)));
}

export function pasosConsultaLocal(plan: readonly IntencionLocal[], proyectoId: string): PasoLocal[] {
  if (!plan.length || plan.length > MAX_CLAUSULAS_LOCALES) throw new Error('Plan fuera de límite');
  const pasos = plan.map(intencion => {
    let nombre: NombreTool17A;
    let extras: Record<string, unknown> = {};
    switch (intencion.tipo) {
      case 'metrica': case 'resumen': nombre = 'obtener_resumen_proyecto'; break;
      case 'carga': nombre = 'carga_por_persona'; break;
      case 'estimacion': nombre = 'estimar_termino'; break;
      case 'proximos': nombre = 'proximos_vencimientos'; extras = { ventana: intencion.ventana, page: 1, pageSize: 20 }; break;
      case 'listado': nombre = 'listar_tareas'; extras = { page: 1, pageSize: 20,
        ...(intencion.prioridad ? { prioridad: intencion.prioridad } : {}), ...(intencion.vencidas ? { vencidas: true } : {}) }; break;
    }
    return { intencion, nombre, argumentos: argumentos17A(nombre, { proyectoId, ...extras }, proyectoId).argumentos };
  });
  if (new Set(pasos.map(x => JSON.stringify([x.nombre, x.argumentos]))).size > MAX_LECTURAS_LOCALES) throw new Error('Plan fuera de límite');
  return pasos;
}
