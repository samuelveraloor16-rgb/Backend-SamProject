/**
 * Metadatos internos de la futura sesión opaca, no DTO HTTP ni prueba de acceso.
 * No contiene identificador secreto, cookie, hash, CSRF ni material TOTP.
 * El identificador futuro será independiente del JWT móvil, de 256 bits y
 * persistido solo como hash; aquí no se selecciona algoritmo ni almacenamiento.
 * Ningún contexto preauth/desafío puede representarse como sesión autenticada.
 */
export interface SesionOperacionGlobal {
  readonly audiencia: 'samproject-operacion';
  readonly operadorReferencia: string;
  readonly concesionReferencia: string;
  readonly version: number;
  readonly mfaVerificada: true;
  readonly creadaEn: Date;
  readonly ultimaActividadValidaEn: Date;
  readonly revocadaEn: Date | null;
}

// G0 §3: vencer al alcanzar min(creación+3600s, actividad válida+900s).
// No se implementan emisión, validación, actividad, rotación ni revocación.
// G1.3-C: recuperación solo CLI con verificación administrativa independiente,
// autorización independiente y trazabilidad, revocación de sesiones previas y
// reenrolamiento TOTP confirmado; sin códigos, bypass o privilegios automáticos.
// Esos flujos no se implementan ni se exponen mediante este esqueleto.
