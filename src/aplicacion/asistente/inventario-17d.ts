import { types } from 'node:util';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import type { Schema17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import { array17A, claves17A, objeto17A } from './datos-seguros-17a';
import { schemas17A, validarSchema17A } from './schemas-17a';

const ERROR = 'Entrada de inventario no válida';
const MAX_PREGUNTA_UTF16 = 2000;
const NOMBRES_TOOLS: readonly NombreTool17A[] = Object.freeze(Object.keys(schemas17A) as NombreTool17A[]);

export type TipoHoja17D = 'string' | 'number' | 'boolean' | 'null';

export interface RutaInventario17D {
  readonly ruta: string;
  readonly tipo: TipoHoja17D;
  readonly bytes: number;
}

export interface PresupuestoInventario17D {
  readonly limite: number;
  readonly total: number;
  readonly excede: boolean;
}

export interface ManifiestoInventario17D {
  readonly resultados: number;
  readonly rutas: number;
  readonly profundidadMaxima: number;
}

export interface SeccionesInventario17D {
  readonly pregunta: number;
  readonly herramientas: number;
  readonly resultados: number;
  readonly contenedor: number;
}

export interface InventarioEstructural17D {
  readonly ok: true;
  readonly herramientasUsadas: readonly NombreTool17A[];
  readonly rutas: readonly RutaInventario17D[];
  readonly totalBytes: number;
  readonly secciones: SeccionesInventario17D;
  readonly presupuesto?: PresupuestoInventario17D;
  readonly manifiesto: ManifiestoInventario17D;
}

function esNombreTool(valor: unknown): valor is NombreTool17A {
  return typeof valor === 'string' && Object.hasOwn(schemas17A, valor);
}

/** Serialización canónica sin toJSON, getters ni prototipos: solo datos ya inspeccionados. */
function canonico(valor: unknown): string {
  if (valor === null) return 'null';
  switch (typeof valor) {
    case 'string':
      return JSON.stringify(valor) as string;
    case 'boolean':
      return valor ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(valor)) throw new TypeError(ERROR);
      return JSON.stringify(valor) as string;
    case 'object': {
      if (types.isProxy(valor)) throw new TypeError(ERROR);
      if (Array.isArray(valor)) {
        const lista = array17A(valor);
        return `[${lista.map(item => canonico(item)).join(',')}]`;
      }
      const objeto = objeto17A(valor);
      const claves = Object.keys(objeto).sort();
      return `{${claves.map(clave => `${JSON.stringify(clave) as string}:${canonico(objeto[clave])}`).join(',')}}`;
    }
    default:
      throw new TypeError(ERROR);
  }
}

function tipoHoja(valor: unknown): TipoHoja17D {
  if (valor === null) return 'null';
  switch (typeof valor) {
    case 'string':
      return 'string';
    case 'boolean':
      return 'boolean';
    case 'number':
      if (!Number.isFinite(valor)) throw new TypeError(ERROR);
      return 'number';
    default:
      throw new TypeError(ERROR);
  }
}

function validarHerramientas(valor: unknown): void {
  const herramientas = objeto17A(valor);
  if (canonico(herramientas) !== canonico(schemas17A)) throw new TypeError(ERROR);
}

/** Recorre exclusivamente el schema allowlist; nunca itera las claves recibidas. */
function recorrer(
  schema: Schema17A,
  valor: unknown,
  ruta: string,
  profundidad: number,
  rutas: RutaInventario17D[],
  maximo: { valor: number },
): void {
  if ('anyOf' in schema) {
    for (const rama of schema.anyOf) {
      try {
        validarSchema17A(rama, valor);
      } catch {
        continue;
      }
      recorrer(rama, valor, ruta, profundidad, rutas, maximo);
      return;
    }
    throw new TypeError(ERROR);
  }
  switch (schema.type) {
    case 'object': {
      const objeto = objeto17A(valor);
      for (const clave of Object.keys(schema.properties)) {
        const subesquema = schema.properties[clave];
        if (!subesquema) throw new TypeError(ERROR);
        if (!Object.hasOwn(objeto, clave)) {
          if (schema.required.includes(clave)) throw new TypeError(ERROR);
          continue;
        }
        recorrer(subesquema, objeto[clave], `${ruta}.${clave}`, profundidad + 1, rutas, maximo);
      }
      return;
    }
    case 'array': {
      const lista = array17A(valor);
      if (schema.tuple) {
        if (lista.length !== schema.tuple.length) throw new TypeError(ERROR);
        for (let i = 0; i < schema.tuple.length; i++) {
          const subesquema = schema.tuple[i];
          if (!subesquema) throw new TypeError(ERROR);
          recorrer(subesquema, lista[i], `${ruta}[${i}]`, profundidad + 1, rutas, maximo);
        }
        return;
      }
      for (let i = 0; i < lista.length; i++) {
        recorrer(schema.items, lista[i], `${ruta}[${i}]`, profundidad + 1, rutas, maximo);
      }
      return;
    }
    case 'null':
    case 'string':
    case 'boolean':
    case 'number':
    case 'integer': {
      const tipo = tipoHoja(valor);
      rutas.push({ ruta, tipo, bytes: Buffer.byteLength(canonico(valor), 'utf8') });
      if (profundidad > maximo.valor) maximo.valor = profundidad;
      return;
    }
  }
}

function leerPresupuesto(opciones: unknown): number | undefined {
  if (opciones === undefined) return undefined;
  const opcionesValidas = objeto17A(opciones);
  claves17A(opcionesValidas, [], ['presupuestoBytes']);
  if (!Object.hasOwn(opcionesValidas, 'presupuestoBytes')) return undefined;
  const limite = opcionesValidas.presupuestoBytes;
  if (typeof limite !== 'number' || !Number.isSafeInteger(limite) || limite <= 0) throw new TypeError(ERROR);
  return limite;
}

/**
 * Inventario puro del payload de `EntradaProveedor17A`: rutas de datos, tipos,
 * conteos y bytes. No devuelve valores, no transforma el payload, no decide
 * identidad literal/seudónima y no impone un tope por defecto.
 */
export function inventarioEstructural17D(entrada: unknown, opciones?: unknown): InventarioEstructural17D {
  try {
    const datos = objeto17A(entrada);
    claves17A(datos, ['pregunta', 'herramientas', 'resultados']);

    const pregunta = datos.pregunta;
    if (typeof pregunta !== 'string' || pregunta.length === 0 || pregunta.length > MAX_PREGUNTA_UTF16 ||
      pregunta.trim().length === 0) throw new TypeError(ERROR);

    const herramientas = objeto17A(datos.herramientas);
    validarHerramientas(herramientas);

    const resultados = array17A(datos.resultados);
    const usadas = new Set<NombreTool17A>();
    const rutas: RutaInventario17D[] = [];
    const maximo = { valor: 0 };

    for (let i = 0; i < resultados.length; i++) {
      const resultado = objeto17A(resultados[i]);
      claves17A(resultado, ['nombre', 'datos']);
      const nombre = resultado.nombre;
      if (!esNombreTool(nombre)) throw new TypeError(ERROR);
      validarSchema17A(schemas17A[nombre].resultado, resultado.datos);
      usadas.add(nombre);
      recorrer(schemas17A[nombre].resultado, resultado.datos, `resultados[${i}].datos`, 3, rutas, maximo);
    }

    const limite = leerPresupuesto(opciones);
    const canonicoPregunta = canonico(pregunta);
    const canonicoHerramientas = canonico(herramientas);
    const canonicoResultados = canonico(resultados);
    const totalBytes = Buffer.byteLength(canonico({ pregunta, herramientas, resultados }), 'utf8');
    const bytesPregunta = Buffer.byteLength(canonicoPregunta, 'utf8');
    const bytesHerramientas = Buffer.byteLength(canonicoHerramientas, 'utf8');
    const bytesResultados = Buffer.byteLength(canonicoResultados, 'utf8');
    const contenedor = totalBytes - (bytesPregunta + bytesHerramientas + bytesResultados);
    if (contenedor < 0) throw new TypeError(ERROR);
    const secciones: SeccionesInventario17D = {
      pregunta: bytesPregunta,
      herramientas: bytesHerramientas,
      resultados: bytesResultados,
      contenedor,
    };
    const manifiesto: ManifiestoInventario17D = {
      resultados: resultados.length,
      rutas: rutas.length,
      profundidadMaxima: maximo.valor,
    };
    const base = {
      ok: true as const,
      herramientasUsadas: NOMBRES_TOOLS.filter(nombre => usadas.has(nombre)),
      rutas,
      totalBytes,
      secciones,
      manifiesto,
    };
    return limite === undefined ? base : {
      ...base,
      presupuesto: { limite, total: totalBytes, excede: totalBytes > limite },
    };
  } catch {
    throw new TypeError(ERROR);
  }
}
