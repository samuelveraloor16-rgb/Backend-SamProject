# Invitaciones internas RF06/07 — contrato y validación

Fecha: 2026-12-10. Primera etapa Backend autorizada; sin SMTP, IA ni cambios móviles.
> Corrección temporal posterior: [FECHAS_UTC_QA.md](FECHAS_UTC_QA.md) documenta
> pérdida de offset en el reloj Prisma de la sesión no UTC, corrección explícita
> y límites de fechas históricas. La QA previa de concurrencia usaba conexiones
> fixture UTC y no acreditaba ausencia de ese defecto en el worker. No se han
> reparado datos históricos automáticamente.
Este documento entrega al orquestador el cambio exacto para el contrato raíz,
que **no se editó** por restricción de esta tarea. Sustituye para esta modalidad
la descripción histórica de envío de correo/reenvío en su sección RF06.

## Contrato HTTP

Prefijo efectivo **`/api/v1`**. Todas las rutas requieren JWT del usuario actual;
sin JWT válido: **401**. Fechas ISO 8601 UTC. No se devuelven tokens ni hashes.

### POST /espacios/:id/invitaciones

Solo ADMINISTRADOR actual del espacio; se revalida dentro de la transacción.
Body: `{ "email": "destinatario@example.invalid", "rol": "MIEMBRO" }`.
`email` válido, normalizado trim/lowercase; `rol` opcional, defecto MIEMBRO,
también admite ADMINISTRADOR. El destinatario debe estar registrado.

**201**: `{ "id": "…", "email": "destinatario@example.invalid", "rol": "MIEMBRO", "expiraEn": "…" }`.
Caducidad: siete días desde reloj PostgreSQL posterior a locks.
No envía correo, no consulta Mailer ni necesita SMTP funcional; no crea cuentas.
Mantiene hash aleatorio interno por compatibilidad del modelo, sin publicar enlace.

Errores: **400** DTO inválido o destinatario no registrado disponible;
**403** miembro sin rol administrador; **404** espacio inexistente/ajeno;
**409** auto-invitación, destinatario ya miembro o pendiente vigente duplicada.
La comprobación de registro ocurre solo después de autorización administrativa;
no se expone directorio ni información extra del destinatario.

### GET /invitaciones/recibidas
### GET /invitaciones/enviadas

Query: `page` entero >=1 (defecto1), `pageSize` entero1–100 (defecto20).
Queries extra/invalidas: **400**. **200**, `Cache-Control: private, no-store`:

```json
{
  "datos": [{
    "id": "…", "email": "destinatario@example.invalid", "rol": "MIEMBRO",
    "estado": "PENDIENTE", "espacio": { "id": "…", "nombre": "Equipo" },
    "expiraEn": "…", "creadoEn": "…"
  }],
  "meta": { "pagina": 1, "tamanoPagina": 20, "total": 1, "totalPaginas": 1 }
}
```

Recibidas: exclusivamente correo actual normalizado del usuario autenticado.
Enviadas: exclusivamente las emitidas por ese usuario **y** cuyo espacio aún
lo tiene como ADMINISTRADOR. No incluye envíos de otros administradores.
Solo pendientes vigentes, sin marcas terminales legacy/nuevas; las vencidas,
aceptadas y rechazadas quedan fuera. Orden `creadoEn DESC, id ASC`.
No hay listado global ni parámetros de actor/correo/estado desde cliente.

### POST /invitaciones/recibidas/:id/aceptar

Sin body o `{}`; cualquier contenido de identidad/rol/otro campo: **400**.
**200**: `{ "espacio": { "id": "…", "nombre": "Equipo", "miRol": "MIEMBRO" }, "mensaje": "Invitación aceptada" }`.
Solo el destinatario por correo actual. Crea membresía de espacio con rol
persistido autorizado al emitir; **no** crea membresía de proyecto.

### POST /invitaciones/recibidas/:id/rechazar

Misma identidad y regla de body. **200**: `{ "mensaje": "Invitación rechazada" }`.
Persiste rechazo, actor y fecha; no crea membresía.

En ambas: **404** genérico para ID inválido, ajeno, vencido o espacio no disponible;
**409** para resolución contraria/conflicto o aceptación siendo ya miembro.
Repetir la misma resolución acreditada es idempotente mientras siga siendo
válida según actor/correo/fecha. Aceptar repetido requiere membresía vigente y
devuelve su **rol actual**, nunca restaura un rol anterior ni reingresa tras baja.
La aceptación no exige que el emisor siga administrador: conserva la autorización
persistida al emitir. Cambios RF07/último administrador quedan fuera de esta etapa.

### POST /invitaciones/:token/aceptar — compatibilidad

Conservado sin colisión de rutas, sin body y con JWT. Respuesta200 como aceptación
por ID; legado conserva **400** inválida/caducada, **403** otro correo y **409**
miembro/conflicto. No se generan correos externos nuevos en la modalidad interna.
Una aceptación legacy sin actor acreditado no adquiere idempotencia por inferencia.

## Persistencia y concurrencia

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
