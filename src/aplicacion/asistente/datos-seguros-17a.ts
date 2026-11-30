/** Inspección antes de acceso. No invoca getters/toJSON ni propaga prototipos. */
export function objeto17A(x: unknown): Record<string, unknown> {
  if (!x || typeof x !== 'object' || Array.isArray(x) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(x))) throw new Error('Forma inválida');
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const k of Reflect.ownKeys(x)) {
    if (typeof k !== 'string' || ['__proto__', 'prototype', 'constructor'].includes(k)) throw new Error('Clave inválida');
    const d = Object.getOwnPropertyDescriptor(x, k);
    if (!d || !Object.hasOwn(d, 'value')) throw new Error('Accessor inválido');
    out[k] = d.value;
  }
  return out;
}
export function claves17A(x: Record<string, unknown>, requeridas: string[], opcionales: string[] = []): void {
  if (requeridas.some(k => !Object.hasOwn(x, k)) || Object.keys(x).some(k => ![...requeridas, ...opcionales].includes(k)))
    throw new Error('Campos inválidos');
}
export function array17A(x: unknown): unknown[] {
  if (!Array.isArray(x) || Object.getPrototypeOf(x) !== Array.prototype) throw new Error('Array inválido');
  const longitud = Object.getOwnPropertyDescriptor(x, 'length')?.value as unknown;
  if (typeof longitud !== 'number' || Reflect.ownKeys(x).length !== longitud + 1) throw new Error('Array incompleto');
  const out: unknown[] = [];
  for (let i = 0; i < longitud; i++) {
    const d = Object.getOwnPropertyDescriptor(x, String(i));
    if (!d || !Object.hasOwn(d, 'value')) throw new Error('Array accessor');
    out.push(d.value);
  }
  return out;
}
export function copiar17A(x: unknown, vistos = new Set<object>()): unknown {
  if (x === null || typeof x === 'string' || typeof x === 'boolean') return x;
  if (typeof x === 'number' && Number.isFinite(x)) return x;
  if (!x || typeof x !== 'object' || vistos.has(x)) throw new Error('Dato inválido');
  vistos.add(x);
  try {
    if (Array.isArray(x)) return Object.freeze(array17A(x).map(v => copiar17A(v, vistos)));
    const o = objeto17A(x);
    for (const k of Object.keys(o)) o[k] = copiar17A(o[k], vistos);
    return Object.freeze(o);
  } finally { vistos.delete(x); }
}

/** Solo snapshots de puertos servidor: conserva Date sin alias ni dependencia de realm. */
export function clonarInterno17A<T>(x: T): T {
  if (x === null || typeof x !== 'object') return x;
  let tiempo: number | undefined;
  try { tiempo = Date.prototype.getTime.call(x); } catch { /* no Date nativa */ }
  if (tiempo !== undefined) return new Date(tiempo) as T;
  if (Array.isArray(x)) return x.map(v => clonarInterno17A(v)) as T;
  const out: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const k of Reflect.ownKeys(x)) {
    if (typeof k !== 'string') throw new Error('Snapshot inválido');
    const d = Object.getOwnPropertyDescriptor(x, k);
    if (!d || !Object.hasOwn(d, 'value')) throw new Error('Snapshot accessor');
    out[k] = clonarInterno17A(d.value as unknown);
  }
  return out as T;
}
