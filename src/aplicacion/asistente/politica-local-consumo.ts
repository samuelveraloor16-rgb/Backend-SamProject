export interface LimitesConsumoLocal {
  consultasDia: number; tokensUsuarioDia: number; tokensGlobalDia: number;
  inputPorLlamada: number; outputPorLlamada: number;
}
/** Configuración de laboratorio, NO política comercial ratificada ni entitlement externo. */
export const LIMITES_FREE_LOCALES: Readonly<LimitesConsumoLocal> = Object.freeze({
  consultasDia: 5, tokensUsuarioDia: 24000, tokensGlobalDia: 48000,
  inputPorLlamada: 1000, outputPorLlamada: 500,
});
export const LIMITES_PREMIUM_LOCALES: Readonly<LimitesConsumoLocal> = Object.freeze({
  consultasDia: 10, tokensUsuarioDia: 48000, tokensGlobalDia: 48000,
  inputPorLlamada: 2000, outputPorLlamada: 1000,
});
/** Futuro puerto servidor; no infiere planes de JWT/body, no cambia usuarios ni grants. */
export interface ResolverNivelLocal { resolver(usuarioId: string): Promise<'FREE' | 'PREMIUM'> }
export const resolverSoloFreeLocal: ResolverNivelLocal = { resolver: () => Promise.resolve('FREE') };
export function validarLimitesLocal(l: LimitesConsumoLocal): number {
  if (!Object.values(l).every(n => Number.isSafeInteger(n) && n > 0) || l.consultasDia > 20) throw new Error('Configuración inválida');
  const reserva = 3 * (l.inputPorLlamada + l.outputPorLlamada);
  if (!Number.isSafeInteger(reserva) || reserva > l.tokensUsuarioDia || reserva > l.tokensGlobalDia) throw new Error('Configuración inválida');
  return reserva;
}
