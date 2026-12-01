import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { schemas17A, validarSchema17A } from '../../aplicacion/asistente/schemas-17a';

/**
 * Contrato de cable NEUTRAL, privado y versionado de B2.
 *
 * No es un formato propietario de ningún proveedor comercial ni una traducción
 * a JSON Schema estándar: el cuerpo transporta literalmente `herramientas`
 * (con la notación interna 17A, incluida `tuple`) y `resultados`. La traducción
 * futura a un formato comercial concreto sigue PENDIENTE de diseño/aprobación.
 *
 * El cuerpo de la petición tiene EXACTAMENTE tres claves:
 *   { pregunta, herramientas, resultados }
 * La versión viaja solo como cabecera estática no PII (`x-samproject-contrato-ia`).
 */

export const VERSION_CONTRATO_B2 = 'b2-v1';

const CLAVES_PROHIBIDAS: ReadonlySet<string> = new Set(['__proto__', 'prototype', 'constructor']);

/** Allowlist canónica: misma unión de nombres ratificada en 17A. No se importa 17D. */
const MAPA_HERRAMIENTAS: Readonly<Record<NombreTool17A, true>> = Object.freeze({
  obtener_resumen_proyecto: true,
  listar_tareas: true,
  proximos_vencimientos: true,
  carga_por_persona: true,
  estimar_termino: true,
});

export const NOMBRES_HERRAMIENTA_B2: readonly NombreTool17A[] = Object.freeze(
  Object.keys(MAPA_HERRAMIENTAS) as NombreTool17A[],
);

const CONJUNTO_HERRAMIENTAS: ReadonlySet<string> = new Set<string>(NOMBRES_HERRAMIENTA_B2);

/** Error sin contenido: ni cuerpo, ni nombres, ni rutas, ni causas. */
export class ContratoWireB2Invalido extends Error {
  constructor() {
    super('Contrato inválido');
    this.name = 'ContratoWireB2Invalido';
  }
}

function invalido(): never {
  throw new ContratoWireB2Invalido();
}

/** Objeto plano propio, prototipo Object.prototype/null, nunca arrays. */
export function esObjetoPlanoB2(x: unknown): x is Record<string, unknown> {
  if (x === null || typeof x !== 'object' || Array.isArray(x)) return false;
  const proto: unknown = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
}

/** Lee SOLO descriptores de datos propios; jamás invoca accessors ni heredados. */
export function leerPropiaB2(x: object, clave: string): unknown {
  const d = Object.getOwnPropertyDescriptor(x, clave);
  if (!d || !Object.hasOwn(d, 'value')) invalido();
  return d.value;
}

/**
 * Copia allowlist de un objeto a un contenedor nulo, exigiendo exactamente las
 * claves esperadas y descriptores de datos propios. Sin símbolos, accessors,
 * herencia ni campos sobrantes/faltantes.
 */
export function materializarObjetoB2(x: unknown, esperadas: readonly string[]): Record<string, unknown> {
  if (!esObjetoPlanoB2(x)) invalido();
  const propias = Reflect.ownKeys(x);
  if (propias.length !== esperadas.length) invalido();
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const k of propias) {
    if (typeof k !== 'string' || CLAVES_PROHIBIDAS.has(k) || !esperadas.includes(k)) invalido();
    const d = Object.getOwnPropertyDescriptor(x, k);
    if (!d || !Object.hasOwn(d, 'value')) invalido();
    out[k] = d.value;
  }
  for (const k of esperadas) if (!Object.hasOwn(out, k)) invalido();
  return out;
}

/** Array real del realm, sin propiedades extra, sin huecos y sin accessors. */
function materializarArrayB2(x: unknown): unknown[] {
  if (!Array.isArray(x) || Object.getPrototypeOf(x) !== Array.prototype) invalido();
  const longitud = Object.getOwnPropertyDescriptor(x, 'length')?.value as unknown;
  if (typeof longitud !== 'number' || !Number.isSafeInteger(longitud) || longitud < 0) invalido();
  if (Reflect.ownKeys(x).length !== longitud + 1) invalido();
  const out: unknown[] = [];
  for (let i = 0; i < longitud; i++) {
    const d = Object.getOwnPropertyDescriptor(x, String(i));
    if (!d || !Object.hasOwn(d, 'value')) invalido();
    out.push(d.value);
  }
  return out;
}

/**
 * Copia inerte profunda por descriptores propios antes de serializar: evita
 * getters/toJSON, símbolos, prototipos extraños, huecos, ciclos, `undefined`,
 * `bigint`, funciones y números no finitos.
 */
function copiarInerteB2(x: unknown, vistos: Set<object>): unknown {
  if (x === null || typeof x === 'string' || typeof x === 'boolean') return x;
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) invalido();
    return x;
  }
  if (typeof x !== 'object') invalido();
  if (vistos.has(x)) invalido();
  vistos.add(x);
  try {
    if (Array.isArray(x)) {
      const crudo = materializarArrayB2(x);
      return crudo.map((v) => copiarInerteB2(v, vistos));
    }
    if (!esObjetoPlanoB2(x)) invalido();
    const out: Record<string, unknown> = {};
    for (const k of Reflect.ownKeys(x)) {
      if (typeof k !== 'string' || CLAVES_PROHIBIDAS.has(k)) invalido();
      const d = Object.getOwnPropertyDescriptor(x, k);
      if (!d || !Object.hasOwn(d, 'value')) invalido();
      out[k] = copiarInerteB2(d.value, vistos);
    }
    return out;
  } finally {
    vistos.delete(x);
  }
}

/**
 * Igualdad estructural canónica contra la definición ratificada de 17A.
 * - Objetos: mismas claves sin importar orden (sin símbolos ni herencia).
 * - Arrays: mismo orden y longitud (importa el orden de `enum`/`required`/`tuple`).
 * - Primitivos: igualdad estricta (`enum`, `const`, `minimum/maximum`,
 *   `default`, `additionalProperties`, `format` incluidos).
 * No copia ni normaliza: solo compara para rechazar schemas alterados/vacíos.
 */
function mismaEstructuraB2(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const aEsArray = Array.isArray(a);
  if (aEsArray !== Array.isArray(b)) return false;
  if (aEsArray) {
    const aa = a as unknown[];
    const bb = b as unknown[];
    if (aa.length !== bb.length) return false;
    for (let i = 0; i < aa.length; i++) {
      if (!mismaEstructuraB2(aa[i], bb[i])) return false;
    }
    return true;
  }
  const ca = Object.keys(a as Record<string, unknown>);
  const cb = Object.keys(b as Record<string, unknown>);
  if (ca.length !== cb.length) return false;
  for (const k of ca) {
    const destino = b as Record<string, unknown>;
    if (!Object.hasOwn(destino, k)) return false;
    if (!mismaEstructuraB2((a as Record<string, unknown>)[k], destino[k])) return false;
  }
  return true;
}

/**
 * Serializa EXACTAMENTE `{ pregunta, herramientas, resultados }`. Sin
 * identidad, contexto, flags, historial, configuración ni autorización.
 *
 * La copia inerte NO es una allowlist por sí misma: aquí se exige además que
 * `herramientas` sea canónicamente igual a `schemas17A` (las cinco tools, sin
 * omitir/alterar/añadir keywords) y que cada `resultados[].datos` valide contra
 * el `resultado` ratificado de su tool con `validarSchema17A` original. 17A
 * sigue siendo la autoridad de argumentos de salida; este filtro solo evita
 * transportar datos propios fuera de allowlist o con campos PII sobrantes.
 */
export function serializarEntradaB2(entrada: unknown): string {
  const sobre = materializarObjetoB2(entrada, ['pregunta', 'herramientas', 'resultados']);
  const pregunta = sobre.pregunta;
  if (typeof pregunta !== 'string') invalido();

  const herramientas = copiarInerteB2(sobre.herramientas, new Set<object>());
  if (!esObjetoPlanoB2(herramientas)) invalido();
  if (Object.keys(herramientas).length !== NOMBRES_HERRAMIENTA_B2.length) invalido();
  for (const k of NOMBRES_HERRAMIENTA_B2) {
    if (!Object.hasOwn(herramientas, k)) invalido();
  }
  if (!mismaEstructuraB2(herramientas, schemas17A)) invalido();

  const resultados = copiarInerteB2(sobre.resultados, new Set<object>());
  if (!Array.isArray(resultados)) invalido();
  const resultadosLimpios: Array<Record<string, unknown>> = [];
  for (const item of materializarArrayB2(resultados)) {
    const r = materializarObjetoB2(item, ['nombre', 'datos']);
    if (typeof r.nombre !== 'string' || !CONJUNTO_HERRAMIENTAS.has(r.nombre)) invalido();
    const nombre = r.nombre as NombreTool17A;
    try {
      validarSchema17A(schemas17A[nombre].resultado, r.datos);
    } catch {
      invalido();
    }
    resultadosLimpios.push({ nombre, datos: r.datos });
  }

  return JSON.stringify({ pregunta, herramientas, resultados: resultadosLimpios });
}

export interface ReferenciaB2 {
  readonly resultado: number;
  readonly ruta: readonly (string | number)[];
}

/** Salida traducida 1:1 desde el sobre neutral; nunca prosa ni cifras del modelo. */
export type DecisionB2 =
  | { readonly tipo: 'herramienta'; readonly nombre: NombreTool17A; readonly argumentos: unknown }
  | { readonly tipo: 'final'; readonly referencias: readonly ReferenciaB2[] };

function materializarRutaB2(x: unknown): readonly (string | number)[] {
  const segmentos = materializarArrayB2(x).map((seg) => {
    if (typeof seg === 'string') {
      if (CLAVES_PROHIBIDAS.has(seg)) invalido();
      return seg;
    }
    if (typeof seg === 'number' && Number.isSafeInteger(seg) && seg >= 0) return seg;
    return invalido();
  });
  return Object.freeze(segmentos);
}

/**
 * Parsea y valida estrictamente el sobre de respuesta:
 *   { decision: { tipo:'herramienta', nombre, argumentos } }
 *   { decision: { tipo:'final', referencias } }
 * Rechaza JSON inválido/truncado, campos faltantes/sobrantes, nombres fuera de
 * allowlist, tipos inválidos, lotes y referencias estructuralmente inválidas.
 * La validez semántica de `nombre`/`argumentos`/referencias sigue siendo
 * autoridad de 17A (schemas/render); aquí solo se exige la forma del cable.
 */
export function parsearRespuestaB2(texto: unknown): DecisionB2 {
  if (typeof texto !== 'string') invalido();
  let raiz: unknown;
  try {
    raiz = JSON.parse(texto) as unknown;
  } catch {
    invalido();
  }
  const sobre = materializarObjetoB2(raiz, ['decision']);
  const crudo = sobre.decision;
  if (!esObjetoPlanoB2(crudo)) invalido();
  const tipo = leerPropiaB2(crudo, 'tipo');

  if (tipo === 'herramienta') {
    const d = materializarObjetoB2(crudo, ['tipo', 'nombre', 'argumentos']);
    const nombre = d.nombre;
    if (typeof nombre !== 'string' || !CONJUNTO_HERRAMIENTAS.has(nombre)) invalido();
    if (!esObjetoPlanoB2(d.argumentos)) invalido();
    return Object.freeze({
      tipo: 'herramienta' as const,
      nombre: nombre as NombreTool17A,
      argumentos: d.argumentos,
    });
  }

  if (tipo === 'final') {
    const d = materializarObjetoB2(crudo, ['tipo', 'referencias']);
    const crudas = materializarArrayB2(d.referencias);
    if (!crudas.length) invalido();
    const referencias: ReferenciaB2[] = [];
    for (const r of crudas) {
      const ref = materializarObjetoB2(r, ['resultado', 'ruta']);
      const resultado = ref.resultado;
      if (typeof resultado !== 'number' || !Number.isSafeInteger(resultado) || resultado < 0) invalido();
      referencias.push(Object.freeze({ resultado, ruta: materializarRutaB2(ref.ruta) }));
    }
    return Object.freeze({ tipo: 'final' as const, referencias: Object.freeze(referencias) });
  }

  return invalido();
}
