/**
 * Validación de entradas AUTH administrativas. Sin normalización ni truncado:
 * la contraseña se mide en puntos de código y bytes UTF-8, y se rechaza si
 * excede los 72 bytes que bcrypt puede procesar.
 */
export function escalarUnicode(valor: unknown): valor is string {
  if (typeof valor !== 'string') return false;
  for (let i = 0; i < valor.length; i++) {
    const c = valor.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const siguiente = valor.charCodeAt(++i);
      if (!(siguiente >= 0xdc00 && siguiente <= 0xdfff)) return false;
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return false;
    }
  }
  return true;
}

export function identificadorValido(valor: unknown): valor is string {
  if (!escalarUnicode(valor)) return false;
  const puntos = Array.from(valor).length;
  if (puntos < 1 || puntos > 128 || Buffer.byteLength(valor, 'utf8') > 256) return false;
  return !Array.from(valor).some((c) => {
    const cp = c.codePointAt(0)!;
    return cp < 32 || (cp >= 127 && cp <= 159);
  });
}

export function passwordLoginValido(valor: unknown): valor is string {
  return escalarUnicode(valor) && valor.length > 0 && Buffer.byteLength(valor, 'utf8') <= 72;
}

export function passwordAltaValida(valor: unknown): valor is string {
  return escalarUnicode(valor)
    && Array.from(valor).length >= 15
    && Buffer.byteLength(valor, 'utf8') <= 72;
}

/** Token opaco canónico de 256 bits codificado en base64url (43 caracteres). */
export function tokenCanonico(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(valor)) return false;
  const bytes = Buffer.from(valor, 'base64url');
  return bytes.length === 32 && bytes.toString('base64url') === valor;
}

export function csrfValido(valor: unknown): valor is string {
  return tokenCanonico(valor);
}

export function mfaValido(valor: unknown): valor is string {
  return typeof valor === 'string' && /^[0-9]{6}$/.test(valor);
}

export function hashHexValido(valor: unknown): valor is string {
  return typeof valor === 'string' && /^[0-9a-f]{64}$/.test(valor);
}

export interface EvaluacionLimite {
  readonly bloqueado: boolean;
  readonly ocurrenciasVigentes: readonly Date[];
  readonly noAntes: Date | null;
  readonly retryAfterSegundos: number;
}

/**
 * Cálculo puro de ventana y atraso. No duerme ni bloquea: devuelve 429 con
 * Retry-After cuando el atraso progresivo aún no venció.
 */
export function evaluarLimite(
  ocurrencias: readonly Date[],
  noAntes: Date | null,
  ahora: Date,
  ventanaMs: number,
  maximo: number,
): EvaluacionLimite {
  const t = ahora.getTime();
  const vigentes = ocurrencias.filter((f) => f.getTime() > t - ventanaMs);
  const atrasoVigente = noAntes !== null && noAntes.getTime() > t;
  const agotado = vigentes.length >= maximo;
  const bloqueado = atrasoVigente || agotado;
  const hasta = atrasoVigente
    ? noAntes!.getTime()
    : agotado
      ? Math.min(...vigentes.map((f) => f.getTime())) + ventanaMs
      : t;
  return {
    bloqueado,
    ocurrenciasVigentes: vigentes,
    noAntes,
    retryAfterSegundos: bloqueado ? Math.max(1, Math.ceil((hasta - t) / 1000)) : 0,
  };
}
