/** Snapshot de admisión, NO diagnóstico retrospectivo de un POST ni autorización. */
export function diagnosticoDisponibilidadAsistente(d: {
  limiteConsultas: number; consumidas: number; tokensUsuario: number; limiteUsuario: number;
  tokensGlobal: number; limiteGlobal: number; reserva: number; egreso: boolean;
  motivosCuenta: string[];
}) {
  const saldoConsultas = Math.max(0, d.limiteConsultas - d.consumidas);
  const motivos: string[] = [];
  if (!saldoConsultas) motivos.push('CONSULTAS_DIARIAS');
  if (d.tokensUsuario + d.reserva > d.limiteUsuario) motivos.push('TOKENS_USUARIO');
  if (d.tokensGlobal + d.reserva > d.limiteGlobal) motivos.push('TOKENS_GLOBAL');
  if (!d.egreso) motivos.push('EGRESO_DESACTIVADO');
  else motivos.push(...d.motivosCuenta);
  return {
    alcance: 'ADMISION_NO_AUTORIZACION' as const,
    local: { saldoConsultas, admisiblePorCuota: saldoConsultas > 0 },
    remota: { admisible: motivos.length === 0, motivos },
  };
}
