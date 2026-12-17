# RF21 — verificación opcional de correo (16/12/2026)

## Diseño y separación RF03

- Evidencia mínima: `evidencias_correo(usuarioId PK/FK, email, verificadoEn)`; acredita
  exclusivamente la pareja usuario + correo actual. Sin filas iniciales ni backfill.
- Tokens: `tokens_verificacion_correo(usuarioId PK/FK, tokenHash UNIQUE, email,
  expiraEn, creadoEn)`. CSPRNG 256 bits representado como 64 hex; solo SHA-256 llega a
  PostgreSQL. TTL fijo 30 minutos. Reenvío reemplaza la fila anterior.
- Confirmación toma locks, compara correo actual y expiración con reloj PostgreSQL,
  crea evidencia y elimina token en una transacción. Dos consumos concurrentes producen
  exactamente un éxito. Cambio de correo bloquea usuario, borra evidencia/tokens y cambia
  dirección en una transacción.
- RF03 conserva `usuarios.resetTokenHash/resetTokenExpires`, rutas, TTL y efecto sobre
  contraseña/JWT. Ningún lookup ni consumo es compartido entre propósitos.
- Registro/login/uso normal no consultan evidencia y no se marca cuenta nueva o existente.

## API y correo

Contrato exacto en `docs/orquestacion/CONTRATO_API.md`: estado y solicitud autenticados
desde Perfil; confirmación pública por deep link `samproject://verify-email?token=...`.
La ruta pública nunca recibe usuarioId/correo. Solicitud responde envelope genérico y usa
3/15 min; confirmación 5/min y error 400 único.

`VerificacionSmtp` comparte `SMTP_CONFIG_SOURCE=SHARED` y la familia `SMTP_*` de Brevo,
incluidos STARTTLS 587 o TLS implícito 465, certificado verificado y TLS >=1.2. Tiene gate
propio `VERIFICACION_CORREO_ENABLED`, exacto `true`, OFF por defecto, y fábrica de
transporte inyectable. Las pruebas usaron solo dobles; cero SMTP/Brevo real.
El gate se evalúa antes de generar o persistir un token y antes del transporte. En OFF,
la solicitud mantiene la misma respuesta genérica, no hace I/O SMTP y no crea, reemplaza,
consume ni invalida un token previamente emitido mientras el gate estuvo ON. La confirmación
de ese token existente conserva su contrato; el gate solo impide nuevas solicitudes.

La evidencia productiva sustituye `SinEvidenciaCorreo` únicamente en el dispatcher RF21,
que vuelve a resolver usuario.email justo antes de reservar I/O. No se habilitaron
`RF21_CORREO_ENABLED`, `RF21_CORREO_SCHEDULER_ENABLED`, `CorreoPreparacion` (continúa
`false`), RF03, push, Groq ni otros egress/schedulers. Verificar después no libera outbox
histórico ya suprimido.

## Migración y respaldo

- Respaldo FULL custom previo: exit 0, 843734 bytes, SHA-256
  `8e454269616431050d098a1c64b676509636c53e1da5f911d538b30434b1db73`;
  `pg_restore --list` exit 0. Artefacto fuera del repositorio en Temp/opencode, no publicado.
- Migración única `20261216120000_verificacion_correo_rf21`, SHA-256
  `8d43202cd69a77e98554319595e8a32e32ca81ea90059a44523d5e1da2b90509`, aplicada por
  transacción explícita al sandbox operativo verificado `samproject_expo`/loopback 55432.
  No `migrate-all`, `db push`, `resolve` ni otras migraciones. Ese entorno no tenía ledger
  `_prisma_migrations`; no se inventó uno.
- Antes: 20 usuarios, tablas ausentes. Después: 20 usuarios, 0 evidencias, 0 tokens.
- Rollback inmediato de esta ampliación: detener escritores de estas rutas y eliminar en
  una transacción primero `tokens_verificacion_correo`, luego `evidencias_correo`. Para
  restauración catastrófica, custodio de BD crea destino vacío y usa el FULL verificado;
  no se ensayó una restauración destructiva sobre el runtime activo.

## QA ejecutada

- Jest focal final: 7 suites, 58/58 PASS (incluye auth/registro RF03, perfil, worker
  RF21, sender OFF, transporte inyectado, contrato HTTP/throttling y PostgreSQL real).
- Casos PostgreSQL (4/4 dentro de la corrida): no verificado inicial, hash sin token claro,
  TTL, resend, separación RF03, expiración, consumo único concurrente, cambio de correo,
  revocación y evidencia RF21 solo para correo actual. Fixture eliminado por cascada.
- ESLint focal: PASS. Prisma generate: PASS. Typecheck global bloqueado por artefacto
  preexistente ausente `.artifacts/operacion-global-pg-local-prisma/client`; typecheck
  de producción excluyendo únicamente ese módulo/harness preexistente: PASS.
- Ningún correo real, Brevo send, scheduler, migrate deploy/all, db push o activación.
