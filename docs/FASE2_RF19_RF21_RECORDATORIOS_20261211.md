# Fase 2 RF19–21: avisos internos y recordatorios

## Alcance

Adjuntos en pausa: se conservan código, commits, raíces y gates; sin ClamAV,
storage, ACL, nuevas migraciones ni intervención IA/RF07/métricas. No se introduce
un evento de notificación «estado cambiado». Solo los cinco tipos existentes.

Decisión vigente: la bandeja interna **siempre** recibe los eventos elegibles,
sin opt-in ni toggles por evento. `inApp:false` persistido no suprime avisos ni
requiere activación. No se alteran preferencias del usuario ni se reproducen
eventos por cambiarlas. Push/correo conservan sus condiciones independientes.

## Matriz de implementación verificable

| RF / flujo | Existente, conservado | Nuevo en esta entrega |
|---|---|---|
| RF19 comentarios/menciones | Productor transaccional, receptor miembro actual distinto del autor; responsable adicional sin duplicar mencionado; clave de idempotencia/replay | QA PostgreSQL/HTTP aislada del flujo real; no reescritura del productor |
| RF20 asignación tarea/subtarea | Productor en TX al asignar otro responsable y cambiar realmente; no-op no genera; outbox push existente con su compuerta propia | QA tarea/subtarea, lectura y no-op; no canal externo nuevo |
| RF21 listado/leída | JWT, membresía actual, filtro `leida`, paginado, PATCH propio idempotente; ajeno404 | QA lectura repetida y aislamiento/revocación; ningún DTO nuevo |
| RF20/21 recordatorios24h/vencida | Detector UTC, elegibilidad vigente y locks, identidad durable SHA256, modo SOLO_INAPP | `InappReminderScheduler` registrado en `PushSchedulingModule`: intervalo real60s, sin opt-in externo ni ejecución inmediata al arrancar |
| RF21 preferencias | GET/PATCH persistidos; cinco categorías; `inApp` compatible sin efecto sobre bandeja | Sin cambios de ruta, valores o esquema |
| RF20 push remoto | Outbox/dispatcher/Expo preparados; flags externos OFF | Sin activación ni envío; RF20 completo sigue pendiente |
| RF21 correo | Outbox/dispatcher preparados pero no conectados a productores/DI/worker reales | Sin integración SMTP ni correo enviado; RF21 correo sigue pendiente |

## Barrido interno acotado

Reutiliza `PushCoordinator.ejecutar('SOLO_INAPP')` y el detector/repositorio
existentes, no otro scheduler genérico ni un segundo motor de elegibilidad.
Una página de100 candidatos como máximo por tick, hasta3 intentos únicamente
ante error transitorio; cursor avanza por filas examinadas, incluso duplicadas.
Guardia compartida impide corridas solapadas. No invoca dispatcher, no reserva
outbox externo ni consume intentos externos. Los errores del timer se sanitizan.

La ventana se conserva exactamente: fecha límite <= ahora+24h, incluidos los
vencimientos pasados que el detector ya admitía; **no se inventa un corte inferior
ni se cambia la semántica UTC/igualdad**. No hay seed, reparación histórica ni
backfill especial. Cada tarea se revalida transaccionalmente: no hecha, proyecto
no archivado/eliminado, mismo responsable/fecha y membresía actual. Incluye
subtareas. Sin destinatario o sin autorización actual, no genera aviso.

La identidad de `venc24`/`vencfin` incluye tarea, responsable e ISO de fecha,
persiste antes del aviso en la misma TX y deduplica ticks/reintentos/restarts.
El cursor en memoria se pierde al reiniciar: se recomienza por el principio,
pero las identidades persistidas evitan duplicados. No se promete exactly-once
de red ni continuidad durable del cursor. Sin nuevas variables de carga/frecuencia.

## Fuente para Frontend (contrato existente, sin payloads nuevos)

Todas las rutas usan `/api/v1` y JWT:

- POST `/tareas/:id/comentarios`, body `{texto}`, cabecera `Idempotency-Key`.
  Menciones se expresan como `@[usuarioId]`; no enviar arreglo de menciones.
  GET comentarios y `/tareas/:id/miembros-mencionables` siguen paginados.
- GET `/notificaciones?page=1&pageSize=20&leida=false`: `{datos,meta}`.
  **Badge = `meta.total` de esta consulta filtrada**, no `datos.length`, ni total
  sin filtro, ni cálculo local inventado. Cada fila conserva
  `{id,tipo,titulo,cuerpo,leida,datos:{espacioId,proyectoId,tareaId,comentarioId},creadoEn}`.
- PATCH `/notificaciones/:id/leida` sin body o `{}` devuelve el aviso leído200;
  repetir devuelve200 mientras conserve acceso. Refrescar consulta badge y bandeja.
  Sin JWT401; aviso ajeno/revocado404. No cambiar a leído localmente ante fallo.
- GET/PATCH `/perfil/preferencias-notificaciones` conserva contrato y matriz de
  cinco categorías. `inApp` es compatibilidad, **no** gate de bandeja, badge ni
  recordatorio interno. No hay un campo nuevo `badge`/`gates` en estas respuestas.
- No anunciar push/correo operativos por `push:true` o `correo:true` persistidos.
  Mantener deshabilitada la oferta de activar proveedores ausentes; no borrar
  preferencias ni registrar tokens para fingir integración. Bandeja SamProject
  no equivale a notificación nativa/local del sistema operativo.

## Bloqueos externos exactos

Expo Go Android SDK58 no permite push remoto (restricción desde SDK53): requiere
development build y configuración/credenciales FCM/APNs/Expo autorizadas, además
de habilitar y verificar entrega real con app cerrada. No se solicitaron tokens,
permisos nativos, builds ni servicios. `EXPO_PUSH_ENABLED=false` y
`PUSH_SCHEDULER_ENABLED=false` permanecen intactos.

Correo de eventos carece de productor/worker operativo integrado y de SMTP/buzón
autorizados; el SMTP local ausente ya está documentado. No se volvió a probar
conexión, no se configuraron credenciales ni se ejecutó recuperación de contraseña.
Preferencia externa funcional requiere integración y entrega reales, no mocks.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
