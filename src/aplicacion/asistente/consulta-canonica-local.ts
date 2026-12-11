import type { ObtenerResumenProyecto, ResumenProyectoAsistente } from './obtener-resumen-proyecto';

export type ConsultaCanonica = 'total' | 'estados' | 'pendientes' | 'enCurso' | 'hechas' | 'progreso';

/** Gramática cerrada de frases completas, NO búsqueda por substring.
 * Solo contexto deíctico: nunca resuelve nombres/IDs ni entidades del texto. */
export function clasificarConsultaCanonica(pregunta: string): ConsultaCanonica | null {
  const texto = pregunta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[¿?¡!.,;:]/g, ' ').replace(/\s+/g, ' ').trim();
  const contexto = '(?: (?:del proyecto|de este proyecto|en el proyecto|en este proyecto))?';
  const coincide = (patron: string) => new RegExp(`^(?:${patron})${contexto}$`).test(texto);
  if (coincide('(?:cual es (?:el|la) )?(?:total|numero(?: total)?|cantidad) de tareas|cuantas tareas(?: hay| tenemos| tiene(?: el proyecto| este proyecto)?)?')) return 'total';
  if (coincide('cuantas tareas (?:hay )?por estado|cuantas por estado|tareas por estado|(?:cual es el )?desglose de tareas por estado')) return 'estados';
  for (const [estado, patron] of [
    ['pendientes', 'pendientes'], ['enCurso', 'en curso'], ['hechas', '(?:hechas|completas|completadas|terminadas|finalizadas)'],
  ] as const) {
    if (coincide(`cuantas (?:tareas )?${patron}(?: hay| tenemos)?|cuantas (?:tareas )?estan ${patron}|cuantas tareas (?:hay|tenemos) ${patron}`)) return estado;
    const singular = estado === 'pendientes' ? 'pendiente' : estado === 'enCurso' ? 'en curso' : '(?:hecha|completa|completada|terminada|finalizada)';
    if (coincide(`cuantas tareas (?:hay|estan) en estado ${singular}`)) return estado;
  }
  if (coincide('(?:(?:que|cual es el|el) )?porcentaje (?:de|del) (?:avance|progreso)(?: llevamos| tenemos| tiene el proyecto| lleva el proyecto)?|(?:cual es el )?(?:avance|progreso) del proyecto')) return 'progreso';
  return null;
}

/** Solo presenta cifras del resumen RF22; no calcula porcentajes ni trabajo restante. */
export async function responderConsultaCanonica(intencion: ConsultaCanonica, proyectoId: string,
  resumen: Pick<ObtenerResumenProyecto, 'ejecutar'>) {
  const resultado = await resumen.ejecutar({ proyectoId });
  if (!resultado.ok) return resultado;
  return { ok: true as const, datos: { respuesta: presentarMetricaCanonica(intencion, resultado.datos.metricas) } };
}

export function presentarMetricaCanonica(intencion: ConsultaCanonica, m: ResumenProyectoAsistente['metricas']): string {
  const tareas = (n: number) => `${n} ${n === 1 ? 'tarea' : 'tareas'}`;
  let respuesta: string;
  switch (intencion) {
    case 'total': respuesta = `El proyecto tiene ${tareas(m.total)}.`; break;
    case 'estados': respuesta = `El proyecto tiene ${tareas(m.total)}. Por estado: ${m.pendientes} ${m.pendientes === 1 ? 'pendiente' : 'pendientes'}, ${m.enCurso} en curso y ${m.hechas} ${m.hechas === 1 ? 'hecha' : 'hechas'}.`; break;
    case 'pendientes': respuesta = `Hay ${tareas(m.pendientes)} en estado pendiente en el proyecto. Esta cifra no incluye las tareas en curso.`; break;
    case 'enCurso': respuesta = `Hay ${tareas(m.enCurso)} en curso en el proyecto.`; break;
    case 'hechas': respuesta = `Hay ${tareas(m.hechas)} ${m.hechas === 1 ? 'hecha' : 'hechas'} en el proyecto.`; break;
    case 'progreso': respuesta = `El proyecto lleva un ${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(m.progreso)} % de avance.`; break;
  }
  return respuesta;
}
