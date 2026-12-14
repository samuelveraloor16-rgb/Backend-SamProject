/** Resolución local compartida: nunca conecta, lanza errores con valores ni usa defaults dev. */
export type SmtpVariables = Readonly<Record<string, string | undefined>>;
export const smtpKeys = ['SMTP_CONFIG_SOURCE', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM',
  'RF21_SMTP_HOST', 'RF21_SMTP_PORT', 'RF21_SMTP_TLS', 'RF21_SMTP_USER', 'RF21_SMTP_PASS', 'RF21_SMTP_FROM'] as const;
export function smtpVariablesFrom(get: (key: string) => string | undefined): SmtpVariables {
  return Object.fromEntries([...smtpKeys, 'RF21_CORREO_ENABLED'].map(k => [k, get(k)]));
}
const controles = (valor: string) => [...valor].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

export function smtpConfig(env: SmtpVariables) {
  const source = env.SMTP_CONFIG_SOURCE ?? 'SHARED';
  if (!['SHARED', 'RF21_LEGACY'].includes(source)) return null;
  const legacy = source === 'RF21_LEGACY';
  // Nunca combinar familias ni caer silenciosamente a otra fuente incompleta.
  const otraFamilia = legacy ? ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']
    : ['RF21_SMTP_HOST', 'RF21_SMTP_PORT', 'RF21_SMTP_TLS', 'RF21_SMTP_USER', 'RF21_SMTP_PASS', 'RF21_SMTP_FROM'];
  if (otraFamilia.some(k => env[k] !== undefined)) return null;
  const host = env[legacy ? 'RF21_SMTP_HOST' : 'SMTP_HOST'];
  const puerto = env[legacy ? 'RF21_SMTP_PORT' : 'SMTP_PORT'];
  const user = env[legacy ? 'RF21_SMTP_USER' : 'SMTP_USER'];
  const pass = env[legacy ? 'RF21_SMTP_PASS' : 'SMTP_PASS'];
  const from = env[legacy ? 'RF21_SMTP_FROM' : 'SMTP_FROM'];
  const modo = legacy ? env.RF21_SMTP_TLS : env.SMTP_SECURE;
  if (!host || host.length > 253 || !host.split('.').every(label => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(label))
    || !puerto || !/^\d{1,5}$/.test(puerto) || !user?.trim() || controles(user) || !pass
    || !from || from.length > 320 || controles(from) || /[,;"\\]/.test(from) || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(from)
    || !(legacy ? ['IMPLICIT', 'STARTTLS'] : ['true', 'false']).includes(modo ?? '')) return null;
  const port = Number(puerto);
  const secure = legacy ? modo === 'IMPLICIT' : modo === 'true';
  if (port < 1 || port > 65535) return null;
  // Legacy mantiene sus puertos explícitos con TLS obligatorio. Nueva configuración: 465/587 sin ambigüedad.
  if (!legacy && (secure ? port !== 465 : port !== 587)) return null;
  return { host, port, secure, requireTLS: true, auth: { user, pass },
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' as const },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000, from };
}
