import { types } from 'node:util';

const SEMANA = 7 * 24 * 60 * 60 * 1000;
const INVALIDA = 'Entrada de cobertura no válida';

function rechazar(): never {
  throw new TypeError(INVALIDA);
}

function campos(valor: unknown, nombres: string[]): Record<string, unknown> {
  if (typeof valor !== 'object' || valor === null || types.isProxy(valor)) rechazar();
  const prototipo: unknown = Object.getPrototypeOf(valor);
  if (prototipo !== Object.prototype && prototipo !== null) rechazar();
  const claves = Reflect.ownKeys(valor);
  if (claves.length !== nombres.length || claves.some(k => typeof k !== 'string' || !nombres.includes(k))) rechazar();
  const copia: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const nombre of nombres) {
    const descriptor = Object.getOwnPropertyDescriptor(valor, nombre);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) rechazar();
    copia[nombre] = descriptor.value as unknown;
  }
  return copia;
}

function instante(valor: unknown): number {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(valor)) rechazar();
  const ms = Date.parse(valor);
  if (!Number.isFinite(ms) || new Date(ms).toISOString() !== valor) rechazar();
  return ms;
}

function lista(valor: unknown): unknown[] {
  if (typeof valor !== 'object' || valor === null || types.isProxy(valor) || !Array.isArray(valor)) rechazar();
  if (Object.getPrototypeOf(valor) !== Array.prototype) rechazar();
  const longitud = Object.getOwnPropertyDescriptor(valor, 'length')?.value as unknown;
  if (typeof longitud !== 'number' || !Number.isSafeInteger(longitud) || longitud < 0) rechazar();
  if (Reflect.ownKeys(valor).length !== longitud + 1) rechazar();
  const copia: unknown[] = [];
  for (let i = 0; i < longitud; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(valor, String(i));
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) rechazar();
    copia.push(descriptor.value as unknown);
  }
  return copia;
}

/**
 * Verifica contención temporal bajo el SUPUESTO sintético de épocas acreditadas.
 * No emite/atestigua continuidad operativa, no recibe eventos ni calcula cifras.
 * Fechas ISO UTC canónicas; intervalos cerrados en sus límites, semántica [desde,hasta).
 */
export function verificarCoberturaHistorica(entrada: unknown) {
  const datos = campos(entrada, ['epocas', 'proyectoCreadoEn', 'corteUtc']);
  const creacion = instante(datos.proyectoCreadoEn);
  const corte = instante(datos.corteUtc);
  if (creacion > corte) rechazar();
  const intervalos = lista(datos.epocas).map(epoca => {
    const dato = campos(epoca, ['desde', 'hasta']);
    const desde = instante(dato.desde);
    const hasta = instante(dato.hasta);
    // Abiertos/futuros se rechazan: nunca inferir hasta=corte ni recortar.
    if (desde >= hasta || hasta > corte) rechazar();
    return { desde, hasta };
  });
  const ordenados = [...intervalos].sort((a, b) => a.desde - b.desde);
  for (let i = 1; i < ordenados.length; i++) {
    if (ordenados[i]!.desde < ordenados[i - 1]!.hasta) rechazar();
  }
  const lunes = new Date(corte);
  lunes.setUTCHours(0, 0, 0, 0);
  lunes.setUTCDate(lunes.getUTCDate() - (lunes.getUTCDay() + 6) % 7);
  const iso = (ms: number) => {
    const texto = new Date(ms).toISOString();
    instante(texto); // También limita la ventana al formato UTC representable de entrada.
    return texto;
  };
  const semanas = Array.from({ length: 4 }, (_, i) => {
    const desde = lunes.getTime() - (4 - i) * SEMANA;
    const hasta = desde + SEMANA;
    return {
      desde: iso(desde), hasta: iso(hasta),
      verificada: creacion <= desde && intervalos.some(e => e.desde <= desde && e.hasta >= hasta),
    };
  });
  return {
    proyectoCreadoEn: iso(creacion), corteUtc: iso(corte),
    intervalos: intervalos.map(e => ({ desde: iso(e.desde), hasta: iso(e.hasta) })),
    semanas,
  };
}
