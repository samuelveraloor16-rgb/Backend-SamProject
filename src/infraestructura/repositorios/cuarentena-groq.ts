/** Política pura de referencia; no habilita por sí sola ninguna admisión.
 * El reloj y las evidencias deberán provenir de PostgreSQL bajo los mismos locks
 * que la reserva. La ausencia de evidencia temporal siempre bloquea.
 */
export function bloqueoCuarentenaGroq(args: {
  ahora: Date;
  ultimoDespacho: Date | null;
  creadaEn: Date | null;
  cuarentenaSegundos: number;
}): boolean {
  const { ahora, ultimoDespacho, creadaEn, cuarentenaSegundos } = args;
  if (!Number.isSafeInteger(cuarentenaSegundos) || cuarentenaSegundos < 300 || cuarentenaSegundos > 86400) return true;
  const now = ahora.getTime();
  if (!Number.isFinite(now)) return true;
  // Las reservas históricas no contienen despacho: el fencing previo permite
  // despachar hasta 15 s después de creada, no únicamente al crear la reserva.
  // Si existe despacho durable se prefiere; una fecha inválida no es evidencia.
  const base = ultimoDespacho === null
    ? (creadaEn === null ? NaN : creadaEn.getTime() + 15_000)
    : ultimoDespacho.getTime();
  return !Number.isFinite(base) || now < base + cuarentenaSegundos * 1000;
}
