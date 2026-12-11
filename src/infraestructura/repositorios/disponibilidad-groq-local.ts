import type { LimitesCuentaGroq } from '../ia/config-groq';

type Cuenta = { minuto: number; dia: number; tokensMinuto: bigint; tokensDia: bigint; activas: number; inciertas: number;
  cuarentenas?: number; retryAfter?: number; restriccionesSinPlazo?: number };
/** Mismos predicados de snapshot que invocacionDisponible; sin importes ni IDs ajenos. */
export function motivosCuentaGroq(reserva: number, l: LimitesCuentaGroq, r: Cuenta): string[] {
  if (![r.minuto, r.dia, r.activas, r.inciertas].every(n => Number.isSafeInteger(n) && n >= 0) ||
    typeof r.tokensMinuto !== 'bigint' || typeof r.tokensDia !== 'bigint' || r.tokensMinuto < 0n || r.tokensDia < 0n) {
    return ['ESTADO_ADMISION_NO_VERIFICABLE'];
  }
  const motivos: string[] = [];
  if (r.inciertas > 0) {
    if (r.cuarentenas === undefined || r.retryAfter === undefined || r.restriccionesSinPlazo === undefined) motivos.push('CUARENTENA_O_RETRY_AFTER');
    else {
      if (r.cuarentenas > 0) motivos.push('CUARENTENA');
      if (r.retryAfter > 0) motivos.push('RETRY_AFTER_REMOTO');
      if (r.restriccionesSinPlazo > 0) motivos.push('RESTRICCION_REMOTA_SIN_PLAZO');
      // Un doble o dato inconsistente no puede convertir el rechazo previo en admisión.
      if (!r.cuarentenas && !r.retryAfter && !r.restriccionesSinPlazo) motivos.push('CUARENTENA_O_RETRY_AFTER');
    }
  }
  if (r.activas >= l.maxConcurrency) motivos.push('CONCURRENCIA');
  if ((r.minuto + 1) * 3 > l.rpm) motivos.push('RPM');
  if ((r.dia + 1) * 3 > l.rpd) motivos.push('RPD');
  const tm = Number(r.tokensMinuto) + reserva;
  if (tm > l.tpm || (l.itpm !== undefined && tm > l.itpm) || (l.otpm !== undefined && tm > l.otpm)) motivos.push('TPM');
  if (Number(r.tokensDia) + reserva > l.tpd) motivos.push('TPD');
  return motivos;
}

/** Snapshot local, no acredita salud remota ni permisos/flag de un proyecto. */
export function disponibilidadGroqLocal(egreso: boolean, saldo: number, reserva: number,
  limites: LimitesCuentaGroq, r: Cuenta) {
  if (!egreso) return { proveedorActivo: false, invocacionDisponible: false, motivo: 'PROVEEDOR_OFF' };
  if (saldo <= 0) return { proveedorActivo: true, invocacionDisponible: false, motivo: 'PRESUPUESTO_AGOTADO' };
  const disponible = motivosCuentaGroq(reserva, limites, r).length === 0;
  return { proveedorActivo: true, invocacionDisponible: disponible,
    motivo: disponible ? 'ADMISION_LOCAL_POSIBLE' : 'ADMISION_LOCAL_NO_DISPONIBLE' };
}
