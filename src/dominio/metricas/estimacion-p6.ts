/** RF28 §20: cálculo aislado; el booleano recibido NO acredita historia productiva. */
export interface EntradaEstimacionP6 {
  coberturaAcreditada: boolean;
  semanasVerificadas: number;
  finalizacionesContablesPorSemana: readonly number[];
  tareasRestantes: number;
  fechaFin: string | null;
  calculadoEn: string;
}

type MotivoBloqueo = 'COBERTURA_NO_ACREDITADA' | 'SEMANAS_VERIFICADAS_INSUFICIENTES';
type RitmoP6 = { disponible: true; valor: number; unidad: 'tareas/semana'; semanasVerificadas: number };
type EstimacionDisponibleP6 = {
  disponible: true;
  fechaPunto: string;
  rango: { mejor: string; peor: string | null };
  categoria: 'a_tiempo' | 'ajustado' | 'en_riesgo' | null;
};
type CorteP6 = { calculadoEn: string; tareasRestantes: number };
export type ResultadoEstimacionP6 = CorteP6 & (
  | { ritmo?: never; estimacion: { disponible: false; motivo: MotivoBloqueo } }
  | { ritmo: RitmoP6; estimacion: EstimacionDisponibleP6 | { disponible: false; motivo: 'RITMO_CERO' } }
);

const CAMPOS = ['coberturaAcreditada', 'semanasVerificadas', 'finalizacionesContablesPorSemana',
  'tareasRestantes', 'fechaFin', 'calculadoEn'];
const DIA_MS = 86400000n;
const LIMITE_DATE_MS = 8640000000000000n;
const ERROR_ENTRADA = 'Entrada P6 no válida';

function invalida(): never { throw new Error(ERROR_ENTRADA); }

/** Descriptores propios: no lee getters ni acepta símbolos o prototipos ajenos. */
function datosPropios(valor: unknown, campos: readonly string[], array = false): Record<string, unknown> {
  if (valor === null || typeof valor !== 'object') return invalida();
  const proto: unknown = Object.getPrototypeOf(valor);
  if (array ? !Array.isArray(valor) || proto !== Array.prototype
    : Array.isArray(valor) || (proto !== Object.prototype && proto !== null)) return invalida();
  const claves = Reflect.ownKeys(valor);
  if (claves.length !== campos.length) return invalida();
  const copia: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const clave of claves) {
    if (typeof clave !== 'string' || !campos.includes(clave)) return invalida();
    const descriptor = Object.getOwnPropertyDescriptor(valor, clave);
    if (!descriptor || !Object.hasOwn(descriptor, 'value')) return invalida();
    copia[clave] = descriptor.value as unknown;
  }
  return copia;
}

function entero(valor: unknown): number {
  if (typeof valor !== 'number' || !Number.isSafeInteger(valor) || valor < 0) return invalida();
  return valor;
}

/** ISO UTC con segundos y fracción opcional de 1..3 dígitos; fecha sola solo para fechaFin. */
function fechaUtc(valor: unknown, permiteDia: boolean): number {
  if (typeof valor !== 'string') return invalida();
  const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(valor);
  if (soloDia ? !permiteDia : !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(valor)) return invalida();
  const texto = soloDia ? `${valor}T00:00:00.000Z` : valor;
  const instante = new Date(texto);
  const ms = instante.getTime();
  // Round-trip evita rollover de días imposibles, 24:00 y segundos fuera de rango.
  const normalizado = texto.replace(/(?:\.(\d{1,3}))?Z$/, (_total, fraccion: string | undefined) =>
    `.${(fraccion ?? '').padEnd(3, '0')}Z`);
  if (!Number.isFinite(ms) || instante.toISOString() !== normalizado) return invalida();
  return ms;
}

function validar(entrada: unknown): EntradaEstimacionP6 {
  const datos = datosPropios(entrada, CAMPOS);
  if (typeof datos.coberturaAcreditada !== 'boolean') return invalida();
  const n = entero(datos.semanasVerificadas);
  if (n > 4) return invalida();
  const semanas = datosPropios(datos.finalizacionesContablesPorSemana,
    ['length', ...Array.from({ length: n }, (_, i) => String(i))], true);
  if (semanas.length !== n) return invalida();
  const cuentas = Array.from({ length: n }, (_, i) => entero(semanas[String(i)]));
  const tareas = entero(datos.tareasRestantes);
  fechaUtc(datos.calculadoEn, false);
  if (datos.fechaFin !== null) fechaUtc(datos.fechaFin, true);
  return { coberturaAcreditada: datos.coberturaAcreditada, semanasVerificadas: n,
    finalizacionesContablesPorSemana: cuentas, tareasRestantes: tareas,
    calculadoEn: datos.calculadoEn as string, fechaFin: datos.fechaFin as string | null };
}

function techo(numerador: bigint, divisor: bigint): bigint {
  return numerador / divisor + (numerador % divisor === 0n ? 0n : 1n);
}

function diaUtc(ms: number): bigint {
  const fecha = new Date(ms);
  fecha.setUTCHours(0, 0, 0, 0);
  return BigInt(fecha.getTime());
}

function sumarDias(hoy: bigint, dias: bigint): string {
  const ms = hoy + dias * DIA_MS;
  if (ms < -LIMITE_DATE_MS || ms > LIMITE_DATE_MS) return invalida();
  const iso = new Date(Number(ms)).toISOString();
  // El contrato exige YYYY-MM-DD, no años extendidos ISO.
  if (!/^\d{4}-/.test(iso)) return invalida();
  return iso.slice(0, 10);
}

function calcular(entrada: EntradaEstimacionP6): ResultadoEstimacionP6 {
  const { coberturaAcreditada, semanasVerificadas: n, tareasRestantes: t, calculadoEn, fechaFin } = entrada;
  const corte = { calculadoEn, tareasRestantes: t };
  if (!coberturaAcreditada) return { ...corte, estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } };
  if (n < 2) return { ...corte, estimacion: { disponible: false, motivo: 'SEMANAS_VERIFICADAS_INSUFICIENTES' } };
  const cuentas = entrada.finalizacionesContablesPorSemana.map(c => BigInt(c));
  const suma = cuentas.reduce((a, b) => a + b, 0n);
  const ritmo: RitmoP6 = { disponible: true, valor: Number(suma) / n,
    unidad: 'tareas/semana', semanasVerificadas: n };
  const hoy = diaUtc(fechaUtc(calculadoEn, false));
  // T=0 precede a R=0, incluso con todas las semanas verificadas a cero.
  if (t === 0) {
    const h = sumarDias(hoy, 0n);
    return { ...corte, ritmo, estimacion: { disponible: true, fechaPunto: h,
      rango: { mejor: h, peor: h }, categoria: null } };
  }
  if (suma === 0n) return { ...corte, ritmo, estimacion: { disponible: false, motivo: 'RITMO_CERO' } };
  const max = cuentas.reduce((a, b) => a > b ? a : b);
  const min = cuentas.reduce((a, b) => a < b ? a : b);
  const numerador = 7n * BigInt(t);
  const diasPeor = min === 0n ? null : techo(numerador, min);
  const fechaPunto = sumarDias(hoy, techo(numerador * BigInt(n), suma));
  const mejor = sumarDias(hoy, techo(numerador, max));
  const peor = diasPeor === null ? null : sumarDias(hoy, diasPeor);
  let categoria: EstimacionDisponibleP6['categoria'] = null;
  if (fechaFin !== null) {
    const fin = diaUtc(fechaUtc(fechaFin, true));
    const peorMs = diasPeor === null ? null : hoy + diasPeor * DIA_MS;
    categoria = peorMs === null ? 'en_riesgo' : peorMs <= fin ? 'a_tiempo'
      : peorMs <= fin + 7n * DIA_MS ? 'ajustado' : 'en_riesgo';
  }
  return { ...corte, ritmo, estimacion: { disponible: true, fechaPunto, rango: { mejor, peor }, categoria } };
}

/**
 * Sin IO/reloj/servicios. Validación completa ANTES de los gates.
 * Como ventanaVencimientos, entrada inválida lanza Error de dominio, nunca HTTP.
 * Toda excepción de reflexión (p.ej. Proxy revocado) se normaliza sin filtrar detalles.
 */
export function calcularEstimacionP6(entrada: unknown): ResultadoEstimacionP6 {
  try { return calcular(validar(entrada)); }
  catch { throw new Error(ERROR_ENTRADA); }
}
