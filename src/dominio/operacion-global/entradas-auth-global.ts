/** Cotas exclusivas AUTH global; no normalización ni cambio del login móvil. */
export function escalarUnicode(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  for (let i = 0; i < v.length; i++) {
    const c = v.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const siguiente = v.charCodeAt(++i);
      if (!(siguiente >= 0xdc00 && siguiente <= 0xdfff)) return false;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}
export function identificadorGlobalValido(v: unknown): v is string {
  return escalarUnicode(v) && Array.from(v).length >= 1 && Array.from(v).length <= 128
    && Buffer.byteLength(v, 'utf8') <= 256 && !Array.from(v).some(c => c.codePointAt(0)! < 32 || c.codePointAt(0)! >= 127 && c.codePointAt(0)! <= 159);
}
export function passwordGlobalValido(v: unknown, alta = false): v is string {
  return escalarUnicode(v) && v.length > 0 && Buffer.byteLength(v, 'utf8') <= 72
    && (!alta || Array.from(v).length >= 15);
}
export function tokenGlobalCanonico(v: unknown): v is string {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(v)) return false;
  const bytes = Buffer.from(v, 'base64url');
  return bytes.length === 32 && bytes.toString('base64url') === v;
}
export function csrfGlobalValido(v: unknown): v is string {
  return typeof v === 'string' && v.length <= 128 && Array.from(v).every(c => c.codePointAt(0)! <= 127) && tokenGlobalCanonico(v);
}
export const mfaGlobalValido = (v: unknown): v is string => typeof v === 'string' && /^[0-9]{6}$/.test(v);
