import type { NombreTool17A } from './lectura-retenida-17a.port';
export type Schema17A = { type: 'string'; enum?: readonly string[]; format?: 'date-time' } |
  { type: 'number' | 'integer'; minimum?: number; maximum?: number; default?: number } |
  { type: 'boolean'; const?: boolean } | { type: 'null' } |
  { type: 'array'; items: Schema17A; tuple?: readonly Schema17A[] } |
  { type: 'object'; properties: Readonly<Record<string, Schema17A>>; required: readonly string[]; additionalProperties: false } |
  { anyOf: readonly Schema17A[] };
export interface EntradaProveedor17A {
  pregunta: string;
  herramientas: Readonly<Record<NombreTool17A, { argumentos: Schema17A; resultado: Schema17A }>>;
  resultados: Array<{ nombre: NombreTool17A; datos: unknown }>;
}
/** Sin adaptador real: reemplazable. Ni credenciales/contexto ni capacidades privadas aquí. */
export interface PuertoProveedorIA { responder(entrada: EntradaProveedor17A): Promise<unknown> }
