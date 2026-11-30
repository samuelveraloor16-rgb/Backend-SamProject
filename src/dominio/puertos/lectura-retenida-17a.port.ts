import type { Resultado } from '../../aplicacion/asistente/obtener-resumen-proyecto';

export type NombreTool17A = 'obtener_resumen_proyecto' | 'listar_tareas' |
  'proximos_vencimientos' | 'carga_por_persona' | 'estimar_termino';
/** Capacidad SOLO servidor. Nunca entregar este objeto a un proveedor/cliente. */
export interface LecturaRetenida17A<T = unknown> {
  readonly datos: T;
  verificarActual(): Promise<Resultado<true>>;
}
export interface HerramientasRetenidas17A {
  ejecutar(nombre: NombreTool17A, argumentos: unknown): Promise<Resultado<LecturaRetenida17A>>;
}
