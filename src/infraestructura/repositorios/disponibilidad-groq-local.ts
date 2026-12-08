import type { LimitesCuentaGroq } from '../ia/config-groq';

/** Snapshot local, no acredita salud remota ni permisos/flag de un proyecto. */
export function disponibilidadGroqLocal(egreso: boolean, saldo: number, reserva: number,
  limites: LimitesCuentaGroq, r: { minuto: number; dia: number; tokensMinuto: bigint; tokensDia: bigint; activas: number; inciertas: number }) {
  if (!egreso) return { proveedorActivo: false, invocacionDisponible: false, motivo: 'PROVEEDOR_OFF' };
  if (saldo <= 0) return { proveedorActivo: true, invocacionDisponible: false, motivo: 'PRESUPUESTO_AGOTADO' };
  const tm = Number(r.tokensMinuto) + reserva;
  const disponible = r.inciertas === 0 && r.activas < limites.maxConcurrency && (r.minuto + 1) * 3 <= limites.rpm &&
    (r.dia + 1) * 3 <= limites.rpd && tm <= limites.tpm && Number(r.tokensDia) + reserva <= limites.tpd &&
    (limites.itpm === undefined || tm <= limites.itpm) && (limites.otpm === undefined || tm <= limites.otpm);
  return { proveedorActivo: true, invocacionDisponible: disponible,
    motivo: disponible ? 'ADMISION_LOCAL_POSIBLE' : 'ADMISION_LOCAL_NO_DISPONIBLE' };
}
