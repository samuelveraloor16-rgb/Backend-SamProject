# Avisos internos sin preferencia por evento (RF20/RF21) — corrección focal

Fecha: 2026-12-11. Base desplegada `5fb0517`. Sin IA, sin proveedores, sin SMTP,
sin push remoto, sin nuevas funciones ni cambios de esquema. Solo backend.

## Hallazgo

El productor de avisos internos de SamProject (`GET /notificaciones`) estaba
condicionado por la preferencia `inApp` del destinatario **por cada evento**.
Con la matriz por defecto (`inApp:false` salvo `MENCION:true`), una asignación o un
comentario no generaban fila de aviso aunque el productor estuviera cableado y
ejecutándose dentro de la transacción del negocio.

Ubicación exacta de la condición (versión anterior, ahora eliminada) en
`src/infraestructura/repositorios/prisma-inapp.repository.ts`:

```ts
if (evento.tipo !== 'MENCION' && preferencia?.inApp !== true) return false;
```

## Regla vigente

El **aviso interno** forma parte del funcionamiento normal de la aplicación y
**no se condiciona por preferencias por evento**. El usuario lo ve en su bandeja
real (`GET /notificaciones`) cuando ocurre un evento que le afecta: asignación,
comentario o mención. Las preferencias persistidas siguen existiendo, pero
gobiernan únicamente los **canales externos** (dispositivo remoto y correo),
evaluados en sus propios repositorios.

No se implementó ningún productor nuevo: se retiró únicamente el filtro de
preferencia sobre el productor existente. No se tocaron recordatorios
automáticos (por vencer / vencida), push ni correo.

### Lo que se conserva intacto

- **Reserva de identidad** (`identidad_aviso`) antes de crear el aviso: evita
  duplicados incluso con reintentos; se mantiene.
- **Dedupe legacy** de comentario/mención por `comentarioId` + `tipo`: se mantiene.
- **Compuerta de push** (`push === false` en
  `prisma-push-outbox.repository.ts`): sin cambios.
- **Compuerta de correo** (`correo !== true` en `prisma-correo-outbox.ts`): sin
  cambios. El correo sigue preparado y no conectado a los productores reales.
- **Preferencias persistidas** y endpoints `GET/PATCH
  /perfil/preferencias-notificaciones`: sin cambios de esquema ni de valores.
  Los toggles in-app siguen aceptándose por compatibilidad, pero ya **no
  controlan la entrega in-app**; no se eliminaron columnas ni filas.

## Impacto en contrato

Sin cambios de ruta, DTO, código de estado ni permisos. Efecto observable: la
bandeja interna deja de quedarse vacía cuando existía una preferencia `inApp`
desactivada. `MENCION` sigue generando aviso (era obligatorio antes y lo sigue
siendo). El contrato de API (orquestador) no requiere modificación; si se
documenta la semántica de preferencias, debe indicarse que `inApp` **no** aplica
al aviso interno.

## Pendiente / riesgos

- El toggle in-app de preferencias sigue visible en la API; si se decide
  retirarlo de la UI, es coordinación Frontend, no cambio de backend.
- Recordatorios automáticos (por vencer / vencida) siguen sin barrido periódico
  activo en este runtime: esta corrección **no** los activa.
- El correo y el push remoto siguen sin proveedor autorizado; no forman parte de
  esta entrega.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
