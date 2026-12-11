import { array17A, objeto17A } from './datos-seguros-17a';
import { renderRespuesta17A, type ResultadoPublico17A } from './render-respuesta-17a';

const ocultos = new Set(['id', 'proyectoId', 'tareaPadreId', 'calculadoEn']);
const nombres: Record<string, string> = {
  metricas: 'Avance del proyecto', total: 'Total de tareas', hechas: 'Tareas hechas', pendientes: 'Estado pendiente',
  enCurso: 'En curso', trabajoPendiente: 'Trabajo pendiente (pendientes y en curso)', vencidas: 'Vencidas',
  progreso: 'Progreso', ritmo: 'Ritmo semanal', fechas: 'Fechas del proyecto', fechaInicio: 'Inicio', fechaFin: 'Fin',
  miembros: 'Miembros', nombre: 'Nombre', titulo: 'Tarea', estado: 'Estado', prioridad: 'Prioridad',
  fechaLimite: 'Vencimiento', responsable: 'Responsable', vencida: 'Vencida', datos: 'Tareas',
  meta: 'Página del listado', pagina: 'Página', tamanoPagina: 'Máximo por página', totalPaginas: 'Páginas',
  ventana: 'Periodo consultado (UTC)', tipo: 'Grupo', zonaHoraria: 'Zona horaria', desde: 'Desde',
  hastaExclusivo: 'Hasta (sin incluir)', personas: 'Carga por persona', miembro: 'Persona',
  countsPendientes: 'Trabajo pendiente', categorias: 'Otras asignaciones', tareasRestantes: 'Tareas restantes', estimacion: 'Estimación',
};
const valores: Record<string, string> = { PENDIENTE: 'pendiente', EN_CURSO: 'en curso', HECHA: 'hecha',
  BAJA: 'baja', MEDIA: 'media', ALTA: 'alta', URGENTE: 'urgente', SIN_ASIGNAR: 'sin asignar', EXMIEMBROS: 'exmiembros',
  HOY: 'hoy', ESTA_SEMANA: 'esta semana', PROXIMOS_14_DIAS: 'próximos 14 días',
  COBERTURA_NO_ACREDITADA: 'No hay historial acreditado suficiente para calcularlo; no se inventa una estimación.' };
const numero = (n: number) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: 10 }).format(n);
function texto(v: unknown, clave: string): string {
  if (v === null) return 'sin especificar';
  if (typeof v === 'number') return `${numero(v)}${clave === 'progreso' ? ' %' : ''}`;
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  if (typeof v === 'string') {
    if (Object.hasOwn(valores, v)) return valores[v]!;
    if (['fechaInicio', 'fechaFin', 'fechaLimite', 'desde', 'hastaExclusivo'].includes(clave)) {
      return new Intl.DateTimeFormat('es-ES', { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(v)) + ' UTC';
    }
    // Datos autorizados citados, nunca interpretados como instrucciones o cifras del modelo.
    return `«${Array.from(v, c => {
      const n = c.charCodeAt(0);
      return n < 32 || n === 127 || (n >= 0x202a && n <= 0x202e) || (n >= 0x2066 && n <= 0x2069) || c === '«' || c === '»'
        ? `\\u${n.toString(16).padStart(4, '0')}` : c;
    }).join('')}»`;
  }
  if (Array.isArray(v)) return v.length ? v.map(x => texto(x, clave)).filter(Boolean).join('\n') : 'sin resultados';
  const o = objeto17A(v);
  if (o.disponible === false && o.motivo === 'COBERTURA_NO_ACREDITADA') return 'No hay historial acreditado suficiente para calcularlo; no se inventa una estimación.';
  return Object.entries(o).filter(([k]) => !ocultos.has(k) && Object.hasOwn(nombres, k))
    .map(([k, x]) => `${nombres[k]}: ${texto(x, k)}`).join('; ');
}

/** Presentación Groq sobre referencias ya acreditadas por la autoridad17A.
 * Sin texto factual libre del modelo, agregaciones ni fórmulas nuevas. */
export function presentarRespuestaGroq(referencias: unknown, resultados: ResultadoPublico17A[]): string {
  renderRespuesta17A(referencias, resultados); // Conserva validación completa de schemas/rutas/duplicados.
  const partes: string[] = [];
  for (const raw of array17A(referencias)) {
    const ref = objeto17A(raw); const ruta = array17A(ref.ruta) as (string | number)[];
    if (ruta.some(k => typeof k === 'string' && ocultos.has(k))) continue;
    const fuente = resultados[ref.resultado as number]!;
    let valor = fuente.datos;
    for (const k of ruta) valor = (valor as Record<string | number, unknown>)[k];
    const clave = [...ruta].reverse().find(k => typeof k === 'string') as string | undefined;
    const contenido = texto(valor, clave ?? '');
    if (!contenido) continue;
    const etiqueta = clave && Object.hasOwn(nombres, clave) ? `${nombres[clave]}: ` : '';
    partes.push(etiqueta + contenido);
    if (fuente.nombre === 'listar_tareas' || fuente.nombre === 'proximos_vencimientos') {
      const d = objeto17A(fuente.datos); const meta = objeto17A(d.meta);
      partes.push(`Listado filtrado: página ${meta.pagina} de ${meta.totalPaginas}, total ${meta.total}. No es el total contable del proyecto.`);
    }
    if (clave === 'pendientes') partes.push('El estado pendiente no incluye las tareas en curso.');
  }
  if (!partes.length) throw new Error('Selección sin información descriptiva');
  return [...new Set(partes)].join('\n\n');
}
