export type PeriodoConsulta = 'HOY' | 'MANANA' | 'SEMANA' | 'MES' | 'PROXIMOS_14_DIAS' | { desde: string; hasta: string };
const diaMs = 86400000;
export const ZONA_CONSULTA_POR_DEFECTO = 'America/Guayaquil';
export function validarZonaConsulta(zona: string): string {
  if (!zona || zona.length > 100 || !/^[A-Za-z_]+(?:\/[A-Za-z0-9_+.-]+)*$/.test(zona)) throw new Error('Zona inválida');
  return new Intl.DateTimeFormat('en', { timeZone: zona }).resolvedOptions().timeZone;
}
function civil(instante: Date, zona: string): string {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instante);
  return ['year', 'month', 'day'].map(k => partes.find(p => p.type === k)!.value).join('-');
}
const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** Fechas españolas día/mes, nunca month/day. Sin año = año civil del corte en la zona. */
export function fechaConsultaEspanol(texto: string, corte: Date, zona: string, mesHeredado?: number): string {
  const s = texto.trim().toLowerCase().replace(/\bsetiembre\b/g, 'septiembre');
  let y = Number(civil(corte, zona).slice(0, 4)), m: number, d: number;
  let r = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (r) { y = +r[1]!; m = +r[2]!; d = +r[3]!; }
  else if ((r = s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/))) { d = +r[1]!; m = +r[2]!; if (r[3]) y = +r[3]; }
  else if ((r = s.match(/^(\d{1,2}) de ([a-z]+)(?: (?:de )?(\d{4}))?$/))) { d = +r[1]!; m = meses.indexOf(r[2]!) + 1; if (r[3]) y = +r[3]; }
  else if (/^\d{1,2}$/.test(s) && mesHeredado) { d = +s; m = mesHeredado; }
  else throw new Error('Fecha no inequívoca');
  const iso = `${y.toString().padStart(4, '0')}-${m.toString().padStart(2, '0')}-${d.toString().padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  if (y < 1000 || m < 1 || m > 12 || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== iso) throw new Error('Fecha inexistente');
  return iso;
}
/** Primera milésima del día civil. Búsqueda acotada evita asumir días de24h en DST. */
function inicioCivil(iso: string, zona: string): Date {
  const nominal = +new Date(`${iso}T00:00:00Z`);
  let lo = nominal - 36 * 3600000, hi = nominal + 36 * 3600000;
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' });
  const clave = (n: number) => { const ps = fmt.formatToParts(new Date(n)); return ['year', 'month', 'day'].map(k => ps.find(p => p.type === k)!.value).join('-'); };
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (clave(mid) < iso) lo = mid + 1; else hi = mid; }
  if (clave(lo) !== iso) throw new Error('Día civil inexistente en la zona');
  return new Date(lo);
}
/** Rango de días inclusivo convertido a instantes [desde,hastaExclusivo) de la zona. */
export function periodoConsultaProyecto(periodo: PeriodoConsulta, corte: Date, zona = 'UTC'): { desde: Date; hastaExclusivo: Date } {
  if (!Number.isFinite(+corte)) throw new Error('Corte inválido');
  zona = validarZonaConsulta(zona);
  let desde = new Date(`${civil(corte, zona)}T00:00:00Z`), hasta: Date;
  if (typeof periodo === 'object') {
    const fin = fechaConsultaEspanol(periodo.hasta, corte, zona);
    let ini = fechaConsultaEspanol(periodo.desde, corte, zona, +fin.slice(5, 7));
    if (/^\d{1,2}$/.test(periodo.desde.trim())) ini = `${fin.slice(0, 5)}${ini.slice(5)}`;
    desde = new Date(`${ini}T00:00:00Z`); const finDia = new Date(`${fin}T00:00:00Z`);
    if (finDia < desde || +finDia - +desde > 366 * diaMs) throw new Error('Rango invertido o excesivo');
    hasta = new Date(+finDia + diaMs);
  } else {
    if (periodo === 'MANANA') desde = new Date(+desde + diaMs);
    if (periodo === 'SEMANA') desde.setUTCDate(desde.getUTCDate() - (desde.getUTCDay() + 6) % 7);
    if (periodo === 'MES') desde.setUTCDate(1);
    hasta = new Date(+desde + (periodo === 'SEMANA' ? 7 : periodo === 'PROXIMOS_14_DIAS' ? 14 : 1) * diaMs);
    if (periodo === 'MES') hasta = new Date(Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth() + 1, 1));
  }
  return { desde: inicioCivil(desde.toISOString().slice(0, 10), zona), hastaExclusivo: inicioCivil(hasta.toISOString().slice(0, 10), zona) };
}

/** Días completos de 24h transcurridos desde el límite. No días de calendario local.
 * null significa que no existe fecha; hecha o no vencida tiene cero retraso vigente. */
export function diasRetrasoProyecto(estado: string, fechaLimite: string | null, corte: Date): number | null {
  if (fechaLimite === null) return null;
  const fecha = new Date(fechaLimite);
  if (!Number.isFinite(+fecha) || !Number.isFinite(+corte)) throw new Error('Fecha inválida');
  return estado === 'HECHA' || fecha >= corte ? 0 : Math.floor((+corte - +fecha) / diaMs);
}
