import { acknowledgeAbsence, Attempt, claimExpired, LIMITS, promote, received, replay, ReplayScope, requestDeletion, reserve, retryDelayMs, validFilename } from './attachment';

const object = { key: 'server-key', version: 'immutable-v1', digest: 'a'.repeat(64) };
const initial = (): Attempt => ({ state: 'CUARENTENA', generation: 0n, fence: 1n, leaseUntil: 120000, bytes: LIMITS.file, slot: true, ioEnded: false, released: false });
const scope: ReplayScope = { actor: 'a', operation: 'POST_ADJUNTO', resource: 'task', keyHmac: 'hash', contentHmac: 'content', namespaceVersion: 'v1' };
describe('adjuntos internos OFF', () => {
  it('nombres por puntos Unicode, sin controles/separadores/surrogates inválidos', () => {
    expect(validFilename('😀'.repeat(180))).toBe(true);
    for (const name of ['', 'a'.repeat(181), '../x', 'a\\b', 'a\r\n', '\uD800']) expect(validFilename(name)).toBe(false);
  });
  it('claim monotónico acotado no supone fin IO; retry sin discard', () => {
    const claimed = claimExpired(initial(), 120000);
    expect(claimed.fence).toBe(2n);
    expect(claimed.ioEnded).toBe(false);
    expect(claimed.bytes).toBe(LIMITS.file);
    expect(() => claimExpired(initial(), 1)).toThrow();
    expect(() => claimExpired({ ...initial(), fence: 9223372036854775807n }, 120000)).toThrow();
    expect(retryDelayMs(0)).toBe(60000);
    expect(retryDelayMs(10000)).toBe(3600000);
  });
  it('reserva máximo antes IO: borde exacto, +1 byte y slots', () => {
    expect(reserve(LIMITS.workspace - LIMITS.file, 9)).toEqual({ bytes: LIMITS.workspace, slots: 10 });
    expect(() => reserve(LIMITS.workspace - LIMITS.file + 1n, 0)).toThrow();
    expect(() => reserve(0n, 10)).toThrow();
    expect(() => reserve(-1n, 0)).toThrow();
    expect(() => reserve(0n, 0.5)).toThrow();
  });
  it('convierte reserva en bytes reales sin doblecount y acota tamaño', () => {
    expect(received(initial(), object, 1n).bytes).toBe(1n);
    expect(received(initial(), object, LIMITS.file).bytes).toBe(LIMITS.file);
    expect(() => received(initial(), object, LIMITS.file + 1n)).toThrow();
    expect(() => received(initial(), object, 0n)).toThrow();
  });
  it.each(['infected', 'unknown', 'unavailable'] as const)('scanner %s failclosed', kind => {
    expect(promote(received(initial(), object, 1n), { kind }, 0n, 1n, 1).state).toBe('RECHAZADO');
  });
  it('limpio sólo objeto final exacto y evidencia no vacía', () => {
    const a = received(initial(), object, 1n);
    const clean = { kind: 'clean' as const, object, engine: 'e1', policy: 'p1' };
    expect(promote(a, clean, 0n, 1n, 1).state).toBe('LISTO');
    expect(() => promote(a, { ...clean, object: { ...object, version: 'v2' } }, 0n, 1n, 1)).toThrow();
    expect(() => promote(a, { ...clean, engine: '' }, 0n, 1n, 1)).toThrow();
    expect(() => promote(initial(), clean, 0n, 1n, 1)).toThrow();
  });
  it('lease expirada no acredita fin IO ni libera reserva', () => {
    const a = requestDeletion(initial());
    expect(a.bytes).toBe(LIMITS.file);
    expect(() => acknowledgeAbsence(a, 1n, 1n, 120000, { kind: 'absent-confirmed', ioEnded: true })).toThrow();
    expect(() => acknowledgeAbsence(a, 1n, 1n, 1, { kind: 'absent-confirmed', ioEnded: true })).toThrow();
  });
  it('stale generation/fence y ack duplicado no liberan dos veces; no resurrection', () => {
    const a = requestDeletion(received(initial(), object, 1n));
    const absent = { kind: 'absent-confirmed' as const, ioEnded: true };
    expect(() => acknowledgeAbsence(a, 0n, 1n, 1, absent)).toThrow();
    expect(() => acknowledgeAbsence(a, 1n, 0n, 1, absent)).toThrow();
    expect(() => acknowledgeAbsence(a, 1n, 1n, 1, { kind: 'uncertain', ioEnded: true })).toThrow();
    const released = acknowledgeAbsence(a, 1n, 1n, 1, absent);
    expect(released.bytes).toBe(0n);
    expect(released.slot).toBe(false);
    expect(() => acknowledgeAbsence(released, 1n, 1n, 1, absent)).toThrow();
    expect(() => received(a, object, 1n)).toThrow();
    expect(() => promote(a, { kind: 'unknown' }, 1n, 1n, 1)).toThrow();
    expect(requestDeletion(a)).toBe(a);
  });
  it('replay scope actor/op/resource/contenido/namespace y ventana exacta', () => {
    const saved = { ...scope, expiresAt: 86400000, committed: true };
    expect(replay(saved, scope, 1)).toBe('replay');
    for (const field of Object.keys(scope)) {
      expect(replay(saved, { ...scope, [field]: 'other' }, 1)).toBe('conflict');
    }
    expect(replay({ ...saved, committed: false }, scope, 1)).toBe('pending');
    expect(replay(saved, scope, 86400000)).toBe('expired');
  });
});
