import type { TareaListadoAsistente } from '../puertos/listar-tareas-asistente.port';
import { PRIORIDAD_RANGO } from '../metricas/prioridad-tarea';

/** Sin score: prioridad descendente, vencidas primero dentro de prioridad, límite
 * más próximo/antiguo primero, sin fecha al final. Desempate estable interno por ID. */
export function ordenarUrgenciaConsulta(tareas: readonly TareaListadoAsistente[], corte: Date): TareaListadoAsistente[] {
  return tareas.filter(t => t.estado !== 'HECHA').sort((a, b) => {
    const prioridad = PRIORIDAD_RANGO[b.prioridad] - PRIORIDAD_RANGO[a.prioridad]; if (prioridad) return prioridad;
    const vencida = (t: TareaListadoAsistente) => t.fechaLimite !== null && +new Date(t.fechaLimite) < +corte;
    if (vencida(a) !== vencida(b)) return vencida(a) ? -1 : 1;
    const limite = (t: TareaListadoAsistente) => t.fechaLimite === null ? Infinity : +new Date(t.fechaLimite);
    const fechas = limite(a) - limite(b); if (Number.isFinite(fechas) && fechas) return fechas;
    if (limite(a) !== limite(b)) return limite(a) < limite(b) ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
