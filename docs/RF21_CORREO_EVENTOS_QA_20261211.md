# RF21 correo de eventos — implementación acotada y QA sin entrega real

**Actualización de configuración (sin activación):** `SMTP_RF03_RF21.md` sustituye exclusivamente la configuración independiente descrita abajo: validador compartido, una familia seleccionada explícitamente y fuente ConfigService común en Nest. Gates, evidencia de verificación, política temporal y resultados históricos no se sustituyen ni se declaran reejecutados.

## Estado y precedencia

2026-12-11. Complementa el informe histórico `RF21_CORREO.md`; no cambia §10.5 del contrato raíz. **Envío real OFF; no desplegado; RF21 parcial, no canal productivo funcional.** Sin cambios HTTP, clientes, métricas, IA, adjuntos, recuperación RF03 ni invitaciones RF06. Orquestación no se modifica por instrucción expresa.

Al reanudar se inspeccionaron procesos y Git: no había Jest/harness Node pendiente ni commits RF21 nuevos; sí fuentes correo escritas antes de la interrupción y siete archivos IA ajenos. El intento de subagente había sido rechazado por límite de profundidad; no existía trabajo delegado en segundo plano. Se preservó el baseline `57529b1` y los siete cambios IA.

## Infraestructura reutilizada y cambios nuevos

- Se reutilizan preferencias HTTP existentes, `registrarCorreo`, identidad SHA256 propia del canal, frontera de activación, tabla outbox existente, `CorreoDispatcher`, clasificación SMTP y primitivas EN_IO/lease/CAS. Sin dependencias ni migración nueva.
- **Productores nuevos:** tareas y subtareas usan el mismo evento de asignación real que interno/push, dentro de la misma transacción; no-op, autoasignación y desasignación no crean eventos. Comentarios reutilizan unión de mencionados/responsable, exclusión de autor, precedencia MENCION y replay existente. No event bus ni eventos adicionales.
- Identidad se consume incluso con preferencia ausente/false y flags OFF; outbox solo con opt-in actual y evento posterior a frontera. OFF bloquea transporte, no borra la intención durable. Fallo de persistencia revierte negocio; fallo SMTP postcommit no lo revierte. No entrega retroactiva al activar preferencia ni regeneración tras desaparecer payload.
- `PrismaCorreoVencimientos`: barrido separado, página100 y cursor, transacción/locks y revalidación; instante original fecha límite o fecha−24h. No invoca `registrarAviso` ni el modo SOLO_INAPP. No cambia el timer interno60s ni push.
- `PrismaCorreoDispatchRepository`: página100, locks proyecto/tarea/usuario/membresía/preferencia y claim de fila con SKIP LOCKED. Revalida recursos, ubicación, archivo, responsable, comentario/autor/mención real, preferencia y dirección actual. Cambio concurrente de ubicación difiere. Opt-out, baja, recurso ausente/archivado, desasignación o fecha/ventana obsoleta finalizan FALLIDO sin intento SMTP. No usa logout/dispositivo para correo.
- El worker confirma EN_IO y lease2min antes de I/O, incrementa solo entonces el presupuesto y finaliza con generación/intentos/lease CAS. Recuperación acotada100 vuelve INCIERTO toda lease EN_IO vencida, nunca reenviable; una escritura tardía no puede finalizar otra generación. No transacción durante SMTP.

## Bloqueos conservados y gates

**No hay fuente autorizada que acredite email verificado.** El modelo `Usuario` solo contiene la dirección; registro, formato, login, recuperación y remitente SMTP no constituyen evidencia. Composición Nest conserva `SinEvidenciaCorreo`, sin campo/endpoint nuevo ni migración inventada. El puerto mínimo exige acreditar explícitamente la pareja `(usuarioId, direcciónActual)` y permite revocarla. Ausencia o revocación suprime terminalmente la intención sin consumir intento SMTP, de modo que verificar después no libera históricos.

La política temporal ratificada aplica a los cinco tipos: edad entre cero y **24 horas inclusive** según reloj PostgreSQL; `>24h` o futuro se suprime. Para asignación/comentario/mención, cualquier actualización posterior de la tarea invalida la intención; esto impide que A→B→A, finalizar→reabrir o una edición posterior revivan el evento antiguo. Comentarios mantienen autor excluido y precedencia MENCION. Vencimientos conservan además identidad derivada de fecha actual, responsable actual, tarea no hecha y ventana específica. En todos los tipos se revalidan recurso, proyecto no archivado/eliminado, membresía, preferencia y dirección actual inmediatamente antes de reservar EN_IO.

`CorreoPreparacion.disponible()` es false en producción. El timer independiente `rf21-correo`60s requiere esa preparación **además** de `RF21_CORREO_ENABLED` y `RF21_CORREO_SCHEDULER_ENABLED` exactamente `true`; defaultOFF. No basta cambiar env para abrir el timer. La invocación manual también comprueba proveedor configurado y evidencia del repositorio. SMTP no se construye con flagsOFF. Sin fuente autorizada de verificación no procede habilitarlo. `TransporteCorreoPrueba` es inyectable y captura en memoria sin leer credenciales ni abrir red; no está registrado en Nest.

Configuración exclusivamente servidor `RF21_SMTP_HOST/PORT/USER/PASS/FROM/TLS`, sin heredar RF03. Validación local host/puerto1–65535/remitente/auth/modo; rechaza controles en usuario/remitente. TLS implícito o STARTTLS obligatorio, certificados verificados (`rejectUnauthorized:true`, TLS>=1.2), conexión/saludo15s, socket30s. No `verify()`, conexiones para validar, TLS inseguro, secretos o diagnósticos crudos en logs. Concurrencia local1 por dispatcher; claim impide I/O duplicado de una misma intención entre workers.

Plantilla exacta genérica ya aprobada: asunto «Notificación de SamProject»; texto «Tienes un aviso. Consulta SamProject para ver los detalles.». Sin texto/título/nombres del evento, IDs, URLs o JWT en cuerpo; dirección solo se resuelve al envío, no se persiste en outbox.

SMTP aceptado significa aceptación, no buzón. Solo rechazo transitorio probado previo a DATA permite inicial+cinco reintentos, máximo6 invocaciones, backoff1/2/4/8/16min. Rechazo permanente→FALLIDO. DATA ambiguo, timeout/reset/error desconocido o caída tras EN_IO→INCIERTO sin reenvío automático, aun si aún no salió un byte. **No exactly-once SMTP** ni dedupe garantizada por Message-ID; se acepta pérdida potencial para evitar reintento ciego.

## Hallazgo UTC corregido y límites

QA con sesión PG America/Bogota reveló dos errores reales del núcleo previo: Prisma `now()` podía fijar próximo intento5h futuro y lecturas adapter-pg timestamptz perdían5h. Inserción outbox ahora usa ISO con offset explícito `::timestamptz` y planificación `clock_timestamp()`; frontera y ocurridoEn usados para decisión se leen `AT TIME ZONE 'UTC'`. No se cambió zona de sesión ni se repararon filas históricas. La aserción SQL epoch acredita instante original, no la representación problemática del adaptador.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
