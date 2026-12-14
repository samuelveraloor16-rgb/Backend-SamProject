export const FRECUENCIAS = ['NO_REPETIR', 'DIARIA', 'SEMANAL', 'MENSUAL'] as const;
export type FrecuenciaRecurrencia = typeof FRECUENCIAS[number];
export interface ReglaRecurrencia {
  frecuencia: FrecuenciaRecurrencia;
  zonaHoraria: string | null;
  diaAncla: number | null;
  horaAncla: string | null;
}

export function validarZonaIana(zona: string): boolean {
  try {
    // No offsets numéricos ni zona implícita del servidor.
    return !!zona && !/^[+-]/.test(zona) && !!new Intl.DateTimeFormat('en', { timeZone: zona }).resolvedOptions().timeZone;
  } catch { return false; }
}

type Civil = [number, number, number, number, number, number];
function civil(fecha: Date, zona: string): Civil {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(fecha);
  return ['year', 'month', 'day', 'hour', 'minute', 'second'].map(k => Number(parts.find(p => p.type === k)!.value)) as Civil;
}
const wall = (p: Civil) => Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4], p[5]);

export function reglaRecurrencia(frecuencia: FrecuenciaRecurrencia, zona: string | null | undefined, fecha: Date | null): ReglaRecurrencia {
  if (!FRECUENCIAS.includes(frecuencia)) throw new Error('Frecuencia de recurrencia inválida');
  if (frecuencia === 'NO_REPETIR') return { frecuencia, zonaHoraria: null, diaAncla: null, horaAncla: null };
  if (!fecha || !Number.isFinite(fecha.getTime())) throw new Error('La recurrencia requiere fechaLimite');
  if (!zona || !validarZonaIana(zona)) throw new Error('La recurrencia requiere zonaHoraria IANA válida');
  const p = civil(fecha, zona);
  return { frecuencia, zonaHoraria: zona, diaAncla: p[2], horaAncla: `${p.slice(3).map(n => String(n).padStart(2, '0')).join(':')}.${String(fecha.getUTCMilliseconds()).padStart(3, '0')}` };
}

/** Avance civil; overlap = primer instante, gap = desplazar por el salto (compatible). */
export function siguienteFecha(programada: Date, regla: ReglaRecurrencia): Date {
  if (regla.frecuencia === 'NO_REPETIR' || !regla.zonaHoraria || !regla.horaAncla || !regla.diaAncla) throw new Error('Regla de recurrencia incompleta');
  const p = civil(programada, regla.zonaHoraria);
  const date = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  if (regla.frecuencia === 'MENSUAL') {
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + 1);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(regla.diaAncla, last));
  } else date.setUTCDate(date.getUTCDate() + (regla.frecuencia === 'SEMANAL' ? 7 : 1));
  const [h, m, s, ms] = regla.horaAncla.split(/[:.]/).map(Number) as [number, number, number, number];
  const desired = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), h, m, s);
  // Offsets de ambos lados de una transición, incluso saltos civiles de 24 horas.
  const offsets = new Set<number>();
  for (let hours = -48; hours <= 48; hours += 6) {
    const instant = desired + hours * 3600000;
    offsets.add(wall(civil(new Date(instant), regla.zonaHoraria)) - instant);
  }
  const candidates = [...offsets].map(offset => {
    const instant = desired - offset;
    return { instant, delta: wall(civil(new Date(instant), regla.zonaHoraria!)) - desired };
  }).filter(c => c.delta >= 0).sort((a, b) => a.delta - b.delta || a.instant - b.instant);
  if (!candidates.length) throw new Error('No se pudo resolver la fecha civil');
  const result = new Date(candidates[0]!.instant + ms);
  if (!Number.isFinite(result.getTime())) throw new Error('Fecha fuera de rango');
  return result;
}
