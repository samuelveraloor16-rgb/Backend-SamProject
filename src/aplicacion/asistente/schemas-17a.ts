import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { array17A, claves17A, copiar17A, objeto17A } from './datos-seguros-17a';
import type { Schema17A } from '../../dominio/puertos/proveedor-ia-17a.port';
export type { Schema17A } from '../../dominio/puertos/proveedor-ia-17a.port';
const texto: Schema17A = { type: 'string' };
const fecha: Schema17A = { type: 'string', format: 'date-time' };
const nul: Schema17A = { type: 'null' };
const num: Schema17A = { type: 'integer', minimum: 0 };
const bool: Schema17A = { type: 'boolean' };
const en = (...values: string[]): Schema17A => ({ type: 'string', enum: values });
const obj = (properties: Record<string, Schema17A>, required = Object.keys(properties)): Schema17A =>
  ({ type: 'object', properties, required, additionalProperties: false });
const arr = (items: Schema17A): Schema17A => ({ type: 'array', items });
const nullable = (s: Schema17A): Schema17A => ({ anyOf: [s, nul] });
const miembro = obj({ id: texto, nombre: texto });
const estado = en('PENDIENTE', 'EN_CURSO', 'HECHA');
const prioridad = en('BAJA', 'MEDIA', 'ALTA', 'URGENTE');
const ventana = en('HOY', 'ESTA_SEMANA', 'PROXIMOS_14_DIAS');
const pagina: Schema17A = { type: 'integer', minimum: 1, default: 1 };
const tamano: Schema17A = { type: 'integer', minimum: 1, maximum: 100, default: 20 };
const meta = obj({ pagina: num, tamanoPagina: num, total: num, totalPaginas: num });
const indisponible = obj({ disponible: { type: 'boolean', const: false }, motivo: en('COBERTURA_NO_ACREDITADA') });
const camposTarea = { id: texto, titulo: texto, estado, prioridad, fechaLimite: nullable(fecha), proyectoId: texto,
  tareaPadreId: nullable(texto), responsable: nullable(miembro), vencida: bool };
const metricas = obj({ proyectoId: texto, calculadoEn: fecha, total: num, hechas: num, pendientes: num, enCurso: num,
  trabajoPendiente: num, vencidas: num, progreso: { type: 'number', minimum: 0, maximum: 100 },
  // §11 aditiva v1.8.2: conteos físicos (padres incluidos) servidos por el backend; el modelo no los calcula.
  tareasPrincipales: num, subtareas: num, ritmo: indisponible });
const cantidad = { countsPendientes: num, vencidas: num };

/** Única definición17A; argumentos con defaults informativos, ejecutores16B–F siguen validando/aplicándolos. */
export const schemas17A = copiar17A({
  obtener_resumen_proyecto: { argumentos: obj({ proyectoId: texto }), resultado: obj({ proyectoId: texto, calculadoEn: fecha,
    metricas, fechas: obj({ fechaInicio: nullable(fecha), fechaFin: nullable(fecha) }), miembros: arr(miembro) }) },
  listar_tareas: { argumentos: obj({ proyectoId: texto, estado, responsableId: texto, prioridad,
    vencidas: { type: 'boolean', const: true }, page: pagina, pageSize: tamano }, ['proyectoId']),
  resultado: obj({ datos: arr(obj(camposTarea)), meta }) },
  proximos_vencimientos: { argumentos: obj({ proyectoId: texto, ventana, page: pagina, pageSize: tamano }, ['proyectoId', 'ventana']),
    resultado: obj({ datos: arr(obj({ ...camposTarea, estado: en('PENDIENTE', 'EN_CURSO'), fechaLimite: fecha })), meta,
      ventana: obj({ tipo: ventana, zonaHoraria: en('UTC'), desde: fecha, hastaExclusivo: fecha }), calculadoEn: fecha }) },
  carga_por_persona: { argumentos: obj({ proyectoId: texto }), resultado: obj({ calculadoEn: fecha,
    personas: arr(obj({ miembro, ...cantidad })), categorias: { type: 'array', items: nul,
      tuple: [obj({ tipo: en('SIN_ASIGNAR'), ...cantidad }), obj({ tipo: en('EXMIEMBROS'), ...cantidad })] } }) },
  estimar_termino: { argumentos: obj({ proyectoId: texto }), resultado: obj({ proyectoId: texto, calculadoEn: fecha,
    tareasRestantes: num, estimacion: indisponible }) },
}) as Readonly<Record<NombreTool17A, { argumentos: Schema17A; resultado: Schema17A }>>;

export function validarSchema17A(s: Schema17A, valor: unknown): void {
  if ('anyOf' in s) {
    for (const opcion of s.anyOf) { try { validarSchema17A(opcion, valor); return; } catch { /* siguiente rama */ } }
    throw new Error('Tipo inválido');
  }
  switch (s.type) {
    case 'null': if (valor !== null) throw new Error('Null requerido'); break;
    case 'string':
      if (typeof valor !== 'string' || (s.enum && !s.enum.includes(valor))) throw new Error('String inválido');
      if (s.format && (!Number.isFinite(Date.parse(valor)) || new Date(valor).toISOString() !== valor)) throw new Error('Fecha inválida');
      break;
    case 'boolean': if (typeof valor !== 'boolean' || (s.const !== undefined && valor !== s.const)) throw new Error('Boolean inválido'); break;
    case 'number': case 'integer':
      if (typeof valor !== 'number' || !Number.isFinite(valor) || (s.type === 'integer' && !Number.isInteger(valor)) ||
        (s.minimum !== undefined && valor < s.minimum) || (s.maximum !== undefined && valor > s.maximum)) throw new Error('Número inválido'); break;
    case 'array': {
      const a = array17A(valor);
      if (s.tuple && a.length !== s.tuple.length) throw new Error('Tupla inválida');
      a.forEach((v, i) => validarSchema17A(s.tuple ? s.tuple[i]! : s.items, v)); break;
    }
    case 'object': {
      const o = objeto17A(valor); claves17A(o, [...s.required], Object.keys(s.properties));
      for (const k of Object.keys(o)) validarSchema17A(s.properties[k]!, o[k]); break;
    }
  }
}
export function argumentos17A(nombre: unknown, argumentos: unknown, proyectoId: string): { nombre: NombreTool17A; argumentos: unknown } {
  if (typeof nombre !== 'string' || !Object.hasOwn(schemas17A, nombre)) throw new Error('Tool inválida');
  const n = nombre as NombreTool17A;
  validarSchema17A(schemas17A[n].argumentos, argumentos);
  const a = objeto17A(argumentos);
  if (a.proyectoId !== proyectoId || !proyectoId.trim() ||
    (Object.hasOwn(a, 'responsableId') && !(a.responsableId as string).trim())) throw new Error('Ámbito inválido');
  return { nombre: n, argumentos: copiar17A(a) };
}
