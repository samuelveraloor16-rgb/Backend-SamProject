# RF07 — directorio y gestión transaccional de miembros

Fecha: 2026-12-10 local (2026-12-11 UTC). Backend posterior a `c189c42`.
Contrato para integración Frontend **posterior**; sin implementar Android aquí.
La aprobación Android de invitaciones fue declarada por el usuario y registrada
en memoria existente; no se presenta como prueba automática nueva de este bloque.
Contrato raíz/DECISIONES quedan a cargo del orquestador y no se editaron.

> **Política RF07 posterior autorizada vigente:** DELETE sobre **OTRO
> ADMINISTRADOR** devuelve409 `Primero cambia su rol a miembro`; primero PATCH a
> MIEMBRO y luego DELETE. Las descripciones históricas que permitían quitar
> directamente a otro administrador con dos admins quedan superadas en ese punto.
> Véase `CANALES_Y_POLITICA_MIEMBROS_RF07.md` para matriz, QA y contrato vigente.

> **Autorización vigente 2026-12-11:** quitar/salir tienen exactamente las mismas
> reglas en espacios personales y de equipo. Último ADMIN409 incluso si es el
> único integrante; no existe privilegio de propietario/creador/antigüedad.
> Evidencia y contrato propio: `RF07_PERSONAL_EQUIPO.md`. Sustituye la propuesta
> pendiente histórica al final, no las diferencias de creación/eliminación del espacio.

> **Extensión compatible vigente autorizada:** GET directorio incluye ahora
> `meta.totalAdministradores` entero del espacio completo, aun en página vacía.
> Véase «Conteo total de administradores desplegado» al final. El apartado de
> coordinación anterior se conserva como historia, ya no como bloqueo de la API.

## Rutas y DTO exactos

Prefijo **`/api/v1`**, Bearer JWT habitual. Sin JWT válido **401**. Roles se leen
de la membresía actual del espacio, no del body, claims de rol o permisos globales.

### GET /espacios/:id/miembros — nuevo

**Permiso:** cualquier miembro actual de ese mismo espacio, administrador o
miembro, ve los mismos campos `usuarioId`, `nombre`, `email`, `rol`. Es el mínimo
directorio pedido para colaboración: no se añade una restricción de correo solo
para administradores que el requisito no exige. No hay directorio global, usuarios
ajenos, contraseñas, hash/token, datos de sesión ni invitaciones pendientes.
Un administrador de otro espacio no hereda acceso. Espacio inexistente o ajeno:
**404** genérico `Espacio no encontrado`.

Query `page` entero>=1, defecto1; `pageSize` entero1–100, defecto20.
Query inválida o campos extra (`usuarioId`, `email`, `rol`, etc.): **400**.
Orden estable **membresia.creadoEn ASC, usuarioId ASC**. Página vacía mantiene
meta total. **200**, header `Cache-Control: private, no-store`:

```json
{
  "datos": [{
    "usuarioId": "id-opaco", "nombre": "Nombre de ejemplo",
    "email": "ejemplo@example.invalid", "rol": "MIEMBRO"
  }],
  "meta": { "pagina": 1, "tamanoPagina": 20, "total": 1, "totalPaginas": 1, "totalAdministradores": 1 }
}
```

### PATCH /espacios/:id/miembros/:usuarioId — existente reforzada

Solo administrador actual del espacio. Body exacto:
`{ "rol": "MIEMBRO" }` o `{ "rol": "ADMINISTRADOR" }`.
Rol inválido/ausente/campos extra: **400**. **200**:
`{ "usuarioId": "id-opaco", "espacioId": "id-opaco", "rol": "MIEMBRO" }`.
Mismo rol permitido como no-op, pero siempre revalida autorización. Puede cambiar
su propio rol si queda otro administrador. No crea membresías para usuarios ajenos.

### DELETE /espacios/:id/miembros/:usuarioId — existente reforzada

Solo administrador actual. **204**, sin body. Puede quitarse a sí mismo con esta
ruta si queda otro administrador; miembro ordinario no puede usarla ni para sí
mismo (usar `/me`). Aplica a espacios personales y de equipo por igual.
Para otro usuario, debe tener rol MIEMBRO al ejecutar: si todavía es ADMINISTRADOR,
**409** `Primero cambia su rol a miembro`. El rol se relee dentro de la misma TX.

### DELETE /espacios/:id/miembros/me — existente reforzada

Cualquier miembro actual sale con su propia membresía; **204**, sin body.
Ruta `me` conserva prioridad frente al parámetro `:usuarioId`. No admite elegir
otro usuario por body ni cambia la identidad JWT. También permitido en personal.

### Errores de mutaciones y cambio explícito de compatibilidad

| Caso | Estado |
|---|---:|
| Sin autenticación válida | 401 |
| Espacio inexistente o actor ajeno (incluso admin en otro espacio) | 404 |
| Actor miembro intenta PATCH o DELETE por usuario | 403 |
| Actor administrador y objetivo no miembro de ese espacio | 404 |
| Degradar, quitar o salir siendo el último administrador | **409** |
| Quitar/salir en espacio personal | Mismas reglas que equipo, sin excepción400 |
| PATCH rol/body inválido | 400 |

Se verifica actor/permiso **antes** de revelar existencia del objetivo: un miembro
recibe403 tanto para objetivos válidos como ajenos. No se enumera usuario externo.
Envelope estándar Nest (`statusCode`, `message`, `error`). Conflicto409:
`Debe quedar al menos un administrador en el espacio. Transfiere el rol antes.`

**Cambio autorizado:** último administrador antes se rechazaba400 en PATCH/quitar;
salir solo se bloqueaba cuando quedaban otros miembros. Ahora las tres operaciones
devuelven **409 incluso si el administrador está solo**: ningún espacio personal
ni de equipo queda vacío/sin administrador por esas rutas. La excepción400 personal
fue retirada por autorización expresa posterior. PATCH de roles en personal no tenía
prohibición adicional y no se inventó: puede ejecutarse para miembros existentes,
siempre respetando último administrador. No se cambian invitaciones ni se usa una
invitación antigua para promover a un miembro existente.

## Atomicidad y alcance de las bajas

Puerto `gestionarMembresia` sustituye los escritores sueltos de rol/baja sin actor.
El servicio pasa IDs de sesión/ruta y acción; el adaptador ejecuta una sola TX
READ COMMITTED con orden **usuarios de actor/objetivo ordenados → espacio FOR
UPDATE → membresías del espacio ordenadas FOR UPDATE**. Relee autoridad del
actor, objetivo y número actual de administradores después de adquirir locks;
actualiza o elimina antes de soltar el lock de espacio. No hay count→write fuera
de TX, reintentos que fuercen éxito ni rol confiado al cliente.

Compatible con locks usuario→espacio de emisión/aceptación de invitaciones.
Directorio usa usuario→espacio FOR SHARE y autorización/count/proyección en esa
TX: revocaciones/roles del mismo protocolo esperan hasta acabar la lectura.
El permiso no se hereda del resultado de un GET previo.

Inspección real de FKs: **ninguna tabla referencia `membresias`**. La membresía
referencia usuario/espacio con cascada cuando se borran esos padres, no al revés.
`ProyectoMiembro` referencia Usuario/Proyecto; Tarea.responsableId referencia
Usuario con SET NULL al borrar Usuario. Quitar membresía **no borra Usuario**,
tareas, subtareas, comentarios, proyectos ni ProyectoMiembro y **no desasigna**
responsables existentes. Se conserva la política previa; pueden quedar vínculos
de proyecto/asignaciones de exmiembros, cuya interpretación y autorización vigentes
corresponden a sus módulos. No se añadió limpieza ni reasignación fuera de alcance.
La persona retirada pierde acceso por membresía aunque conserve esos vínculos.

Sin DDL público, migraciones, cambios de esquema, IA, cuotas, SMTP, rediseño,
permisos globales o Frontend/AdminWeb. El lock de espacio protege estos escritores
de API; no se afirma protección contra SQL manual privilegiado fuera del protocolo.

## Conteo total de administradores desplegado

Autorización posterior del orquestador/usuario: extensión mínima RF07 compatible
para que Frontend no bloquee indebidamente al administrador que ya tiene otro
administrador. Se añade **únicamente `meta.totalAdministradores`** al GET existente.
Se mantienen rutas, query/paginación, orden, cuatro campos de cada miembro,
permisos de ambos roles y errores401/404/400. Ejemplo real de forma, sin IDs:

```json
{
  "datos": [{"usuarioId":"id-opaco","nombre":"Ejemplo","email":"ejemplo@example.invalid","rol":"ADMINISTRADOR"}],
  "meta": {"pagina":1,"tamanoPagina":1,"total":2,"totalPaginas":2,"totalAdministradores":2}
}
```

Con `totalAdministradores >= 2`, Frontend puede habilitar el cambio propio a
MIEMBRO tras refresco y permisos vigentes; con1 debe explicar que primero asigne
otro administrador. No usar `meta.total` ni contar las filas visibles. El conteo
no reserva un derecho: ante un cambio concurrente, PATCH todavía puede devolver409
y hay que refrescar, no reintentar para forzar éxito. Pantallas y verificación
física pertenecen al agente Frontend; disponer del campo no certifica el teléfono.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
