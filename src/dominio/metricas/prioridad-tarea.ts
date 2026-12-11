import type { PrioridadTarea } from '../puertos/tarea.repository';
export const PRIORIDAD_RANGO: Readonly<Record<PrioridadTarea, number>> = Object.freeze({ BAJA: 1, MEDIA: 2, ALTA: 3, URGENTE: 4 });
