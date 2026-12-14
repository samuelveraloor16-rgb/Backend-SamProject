# SMTP compartido RF03 / RF21 — preparación, no activación

**Integración persistente preparada:** `SMTP_RUNTIME_RF03.md` documenta DPAPI CurrentUser, hook del filtro real, comandos locales y bloqueo actual por servicios ausentes. No se ha activado ni autenticado con la cuenta real; RF21 permanece OFF.

**Procedimiento local vigente:** `SMTP_PREPARACION_LOCAL.md` incluye un comando con tres prompts ocultos y validación descartable para Brevo587/STARTTLS. El propietario confirmó cuenta/clave SMTP/remitente Gmail verificado, sin proporcionar valores. La provisión al runtime y el enlace Expo Go siguen pendientes; este preparador no los activa ni persiste secretos.

## Qué cambia y qué ya existía

Se reutilizan Nodemailer, el puerto Mailer RF03 y el proveedor/outbox/worker RF21. No hay infraestructura, dependencias, endpoints, cuotas ni políticas nuevas. Recuperación ya respondía genéricamente, guardaba SHA-256 con expiración y consumía el token mediante actualización condicional de uso único; eso no se rehace. No se certifica igualdad de tiempos de respuesta.

La brecha era operativa: RF03 tenía defaults SMTP local sin TLS obligatorio y RF21 una familia de parámetros distinta. Ahora ambos resuelven **una única familia explícita**, sin fallback, con el mismo validador y el mismo ConfigService de Nest en la composición productiva. No se leen credenciales para esta entrega ni se modifica el entorno activo. Los adaptadores no construyen transporte estando OFF o con configuración inválida. Errores devuelven false (RF03) o INCIERTO (RF21), sin valores SMTP en logs. OFF no impide solicitar el reset ni modifica su respuesta genérica.

## Una configuración servidor (SHARED, predeterminada)

| Campo exacto | Valor que debe provisionar el propietario |
|---|---|
| `SMTP_CONFIG_SOURCE` | `SHARED` (también es el default); no es un gate |
| `SMTP_HOST` | Host DNS del relay autorizado; sin URL ni credenciales embebidas |
| `SMTP_PORT` | `465` para TLS implícito, o `587` para STARTTLS obligatorio |
| `SMTP_SECURE` | Exactamente `true` con 465, o `false` con 587; false NO permite correo plano |
| `SMTP_USER` | Login SMTP del proveedor, solo servidor |
| `SMTP_PASS` | Clave SMTP, solo servidor; no confundir con API key HTTP |
| `SMTP_FROM` | Una dirección de remitente autorizada, p. ej. `avisos@example.invalid`; sin nombre visible ni listas |
| `RF03_CORREO_ENABLED` | Default OFF; solo `true` exacto habilita el puerto RF03 |
| `RF21_CORREO_ENABLED` | Default OFF; solo `true` exacto habilita proveedor RF21, no el timer por sí solo |
| `RF21_CORREO_SCHEDULER_ENABLED` | Default OFF; además necesita preparación productiva, actualmente bloqueada |

Ambos modos exigen autenticación, `requireTLS:true`, certificados verificados (`rejectUnauthorized:true`), TLS mínimo1.2 y timeouts conexión/saludo15s, socket30s. No hay `verify()`, prueba de red al validar, `ignoreTLS`, downgrade ni desactivación de certificados. Configuración parcial, mezclada, modo desconocido o pares puerto/secure incompatibles falla cerrada. Validación local y captura de mensajes NO prueban handshake TLS ni entrega real.

Los campos los lee exclusivamente Backend: SmtpMailer con ConfigService y Rf21Smtp mediante la factory de CorreoModule con ese mismo ConfigService. El constructor autónomo de Rf21Smtp mantiene su entrada de variables inyectable para herramientas/pruebas; la composición Nest no usa una segunda fuente process.env independiente. Los gates del scheduler existentes siguen intactos.

### Migración explícita desde legacy

Mantener todos los gates OFF durante la provisión. Elegir UNA de estas rutas, nunca dos configuraciones simultáneas:

1. Recomendado: conservar/migrar `SMTP_HOST/PORT/USER/PASS/FROM`, definir `SMTP_SECURE`, eliminar **todas** las variables `RF21_SMTP_*` y usar `SHARED`. Los defaults RF03 anteriores (`1025`, sin auth, remitente con nombre visible) dejan de ser válidos deliberadamente: no se conserva una salida insegura.
2. Compatibilidad RF21: seleccionar expresamente `SMTP_CONFIG_SOURCE=RF21_LEGACY` y conservar la familia completa `RF21_SMTP_HOST/PORT/USER/PASS/FROM/TLS`; eliminar todos los `SMTP_HOST/PORT/SECURE/USER/PASS/FROM`. `TLS` admite exactamente `IMPLICIT` o `STARTTLS`; mantiene puertos explícitos1–65535, timeouts y TLS verificado obligatorio anteriores. **Los dos adaptadores usan ahora esta misma familia**, no dos proveedores. No se acepta legacy implícitamente y nunca se completa una familia con campos de la otra. El harness sintético histórico selecciona esta compatibilidad expresamente.

Esto no rompe silenciosamente hacia otro servidor: una configuración antigua no migrada queda bloqueada, no se considera operativa. MailHog sin TLS ya no es ruta productiva aceptada. El puerto Mailer también es consumido por invitaciones legacy; se conserva la interfaz y el resultado false tolerado, sin reabrir RF06 ni su flujo actual de invitaciones internas.

## Proveedor gratuito compatible: Brevo (solo guía manual)

No se creó cuenta, contrató servicio, generó clave, verificó remitente ni envió correo. Brevo publica un plan gratuito; disponibilidad, límites y autorización transaccional de la cuenta deben confirmarse por el propietario. No se añade al servidor un cupo, fallback a otro proveedor ni un límite inventado.

El propietario deberá entrar por su cuenta en SMTP y API → SMTP, obtener host/login y **clave SMTP** (no API key), y autorizar el remitente/dominio con los registros DNS y validaciones exigidos por Brevo. Configuración recomendada única: `SHARED`, host SMTP informado por Brevo, puerto465 y `SMTP_SECURE=true`; USER/PASS de SMTP y FROM autorizado. La alternativa587/false exige STARTTLS con certificado válido; si el proveedor no lo ofrece, se rechaza, nunca se reduce la seguridad.

Provisionar los secretos por el mecanismo protegido del entorno de ejecución autorizado: no por argumentos CLI, comandos copiados al historial, tickets, chat, Git, móvil ni logs. **No utilizar ni ampliar la custodia del proveedor IA**: está fuera de alcance. Si el launcher filtra variables, primero el propietario del runtime debe aprobar e incorporar esta allowlist SMTP y sus gates al entorno del mismo proceso Backend, sin cambiar JWT/DB ni volcar valores. No basta configurar otra consola o un archivo que ese launcher no carga. No se modificó ningún launcher ni se promete provisión productiva. Diagnóstico posterior solo de presencia/clase, nunca volcar valores. No cambiar flags hoy.

Fuentes públicas consultadas: [SMTP Brevo](https://developers.brevo.com/docs/smtp-integration), [planes](https://www.brevo.com/pricing/). No se siguieron enlaces de registro ni se accedió a cuentas.

## RF03: enlace, no código corto

`POST /api/v1/auth/recuperar {email}` conserva200 genérico para cuenta presente/ausente y fallo de correo; DTO inválido400 y throttling permanecen. `POST /api/v1/auth/restablecer {token,contrasenaNueva}` conserva consumo único/expiración, hash persistido e invalidación de JWT previos. El token plano sí se entrega al servidor por HTTPS al restablecer; no se persiste ni se registra.

La implementación lee **`FRONTEND_URL`**, default `samproject://reset`, y concatena `?token=<64 caracteres hex>`; `RESET_TOKEN_TTL_MINUTES` default45. **No lee `URL_RESET_PASSWORD` ni `RESET_PASSWORD_URL`**. No configurar una base con query/fragment: la concatenación actual no los combina. No se inventa un alias ni se cambia este contrato.

Revisión estática móvil: solicitarRecuperacion llama al mismo endpoint; AppNavigator/ResetLinkCoordinator consumen enlaces `samproject://reset` y ResetScreen envía el token recibido. No hay flujo de código numérico para transcribir. El propietario debe confirmar destino móvil instalado frente a Expo Go y, si necesita HTTPS, coordinar soporte cliente/dominio antes de cambiar FRONTEND_URL. No se cambió UI, no hubo QA física ni se acredita el entorno actualmente provisionado.

## Aprobaciones pendientes antes de nuevas reglas / entrega real

- ¿Qué cuenta/proveedor, dominio y FROM controla el propietario? ¿Quién provisiona la clave SMTP y aprueba su incorporación al runtime filtrado?
- ¿Qué buzón de prueba controla y autoriza para una futura prueba real? Aceptación SMTP no acredita recepción en buzón; esta entrega no hizo ninguna.
- RF21: ¿cuál será la evidencia autorizada de dirección actual verificada, cómo se obtiene y cómo se revoca tras cambiar email? Remitente verificado en Brevo NO verifica las cuentas destinatarias. No se añadió un booleano ni se infiere verificación del registro/login/formato.
- RF21: ¿cuál es la ventana temporal aprobada por tipo de evento para asignación, comentario y mención, y qué evidencia acredita actor/vigencia en A→B→A, edición y eliminación? No se inventa TTL ni se suplanta el puerto temporal.
- ¿Quién aprueba la preparación de RF21 tras integrar esas dos políticas y la posterior activación separada de RF03/RF21? `SinEvidenciaCorreo` y `CorreoPreparacion=false` permanecen; ningún cambio de env los suple.

## Matriz acotada y evidencia

| RF | Existía | Brecha resuelta aquí | Pendiente / estado |
|---|---|---|---|
| RF03/Fase1 | Recuperación, respuesta genérica, tokens hash/expiración/uso único y manejo de fallos SMTP | Gate OFF y configuración compartida TLS validada, sin defaults inseguros | Provisión manual, enlace/destino y consentimiento para prueba real; entrega externa no acreditada |
| RF21/Fase2 | Productores transaccionales, outbox, dispatcher, revalidación y clasificación de incertidumbre | Misma configuración y fuente Nest que RF03, compatibilidad explícita sin mezcla | Evidencia email verificado y política temporal requieren aprobación; preparación y envíos siguen OFF |

No se repiten los189Jest/15PG/32HTTP/4capturas previamente aprobados: son evidencia histórica, no de esta ejecución. Cambios sin esquema ni reglas de persistencia; no se necesita otra BD QA ni tocar QA anterior. Pruebas actuales solo focales y offline (ver informe de entrega); capturas Nodemailer streamTransport no abren sockets y la aceptación simulada de sus adaptadores no es un resultado SMTP real.

Validación de este cambio:49 pruebas focales PASS (20 del nuevo spec compartido;12 pruebas no relacionadas del spec RF21 excluidas por nombre). Incluye factory Nest, ambos adaptadores con la misma configuración465/587, cuatro capturas nuevas streamTransport en RAM, flags independientes, configuración inválida/mezclada, legacy explícito y constructor que lanza sin exponer la clave sintética. Se ejecutó Jest directamente, evitando pretest/arranque PG porque estas pruebas no requieren base de datos. Lint de siete archivos TS y sintaxis del harness CJS:PASS. Typecheck del grafo focal:0 errores. Typecheck global:13 errores idénticos al baseline HEAD, comprobados mediante host TypeScript con las versiones originales en memoria, sin modificar el worktree; son dependencias generadas ausentes en herramientas PG locales y fixtures ajenas con campo fisicos pendiente. No se corrigieron ni ejecutaron esas áreas.

Contrato HTTP sin cambios. Para orquestación: actualizar únicamente la nota de configuración RF03 y §10.5 RF21 del contrato raíz para reflejar la selección compartida explícita, conservando gates y permisos. Este documento sustituye la descripción de dos configuraciones independientes del informe RF21 anterior, no sus políticas aprobadas.
