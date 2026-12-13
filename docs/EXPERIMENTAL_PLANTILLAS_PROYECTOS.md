# Experimento: plantillas de proyecto v1

Contrato experimental; no incorpora requisitos DERCAS. Todas las rutas incluyen el prefijo global de la API y requieren `Authorization: Bearer <JWT>`.

## `GET /api/v1/plantillas-proyectos`

200: `{ "version": "<sha256 hexadecimal>", "plantillas": [{ "id": "tesis", "nombre": "Tesis", "tareas": ["Definir la pregunta de investigación", "Revisar la literatura", "Diseñar la metodología", "Redactar la tesis"] }] }`. El ejemplo abrevia el arreglo; la respuesta real contiene las cuatro plantillas y el arreglo `tareas` completo y ordenado de cada una. IDs: `proyecto-universitario`, `tesis`, `desarrollo-software`, `organizacion-eventos`. No hay paginación. `version` es SHA-256 del JSON del catálogo completo; el cliente debe conservarla literalmente y mostrar los títulos devueltos, no un catálogo propio. 401 si falta o no es válido el JWT.

## `POST /api/v1/espacios/:espacioId/proyectos`

Extensión aditiva opcional del POST existente. Ejemplo: `{ "nombre": "Mi tesis", "descripcion": null, "miembros": [], "plantillaId": "tesis", "plantillaVersion": "<version recibida de GET>" }`. `nombre` obligatorio (no vacío, máximo 120); descripción opcional (máximo 2000), `fechaInicio`/`fechaFin` opcionales ISO 8601, miembros opcional arreglo de hasta 500 IDs de usuarios pertenecientes al espacio. Los dos campos de plantilla deben enviarse juntos, no vacíos; ID máximo 100 y versión máximo 64 caracteres. Sin ambos campos, la creación desde cero no cambia.

201 devuelve el mismo objeto proyecto del POST existente: `id`, `nombre`, `descripcion`, `fechaInicio`, `fechaFin`, `archivado`, `esBandejaDeEntrada`, `espacioId`, `miembros` (objetos `id`, `nombre`, `email`), `progreso`, `creadoEn`, `actualizadoEn`. No devuelve tareas; consultarlas mediante API existente. Cualquier miembro actual del espacio puede crear; se añade al autor como miembro del proyecto. Las tareas generadas son tareas normales, `PENDIENTE`, prioridad predeterminada `MEDIA`, sin responsable ni fecha límite ni padre; pueden editarse y borrarse normalmente. Las fechas opcionales del proyecto no se propagan a tareas.

400 para validación inválida, ID desconocido o miembros ajenos; 401 JWT inválido; 404 si el actor no pertenece actualmente al espacio; 409 con mensaje `El catálogo cambió; actualiza la previsualización antes de crear el proyecto` si la versión es obsoleta. Ante 409 volver a consultar el catálogo y pedir revisión explícita; no se crea nada. El proyecto, miembros, tareas y sus registros de creación se escriben en una transacción. La membresía se vuelve a verificar bajo bloqueo transaccional.

No existe clave de idempotencia: si se pierde la respuesta o hay un resultado incierto, **no reintentar automáticamente**; verificar primero si se creó el proyecto. Un error posterior a la confirmación, por ejemplo al leer el progreso para construir la respuesta, también puede dejar resultado incierto. No se modifica IA ni métricas.

## Verificación de laboratorio

Jest opt-in `test/integration/plantillas-pg.spec.ts` verifica identidad del clúster QA local antes de escribir y usa una transacción exterior con rollback de toda la fixture propia. El adaptador de prueba utiliza savepoints PostgreSQL para aislar las operaciones del repositorio; comprueba los cuatro catálogos, tareas, auditoría, roles, revocación, rechazo por versión y miembro ajeno, fallo inyectado con rollback y edición/borrado de tareas por el repositorio habitual. No acredita concurrencia entre conexiones ni pruebas físicas. JWT del catálogo se prueba con pipeline Nest separado; la prueba PG no simula HTTP.
