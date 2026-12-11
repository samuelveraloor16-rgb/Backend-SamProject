# RF12 — etiquetas y responsables: contrato existente y QA de cliente real

## Alcance y contrato fuente

DERCAS RF12 (crear tareas/subtareas con responsable, prioridad, etiquetas y fecha),
invariante de archivados de solo lectura, `ADICENDUM_DERCAS_v1.2.md` y contrato raíz
`docs/orquestacion/CONTRATO_API.md` §0, §4 y precisión «Miembros RF07».
No cambia endpoints, payloads, roles, métricas ni estado del padre. No hay nueva
funcionalidad backend: solo se corrige la carrera de unicidad descrita abajo.
No se modifica `docs/orquestacion/**`, clientes ni archivos IA pendientes.

Todas estas rutas llevan `/api/v1`, JWT vigente y membresía actual del espacio:

| Ruta | Contrato relevante para selectores/formularios |
|---|---|
| `GET /espacios/:id/etiquetas?page&pageSize` | `{datos:[{id,nombre,color}],meta}`. Miembro ordinario autorizado; solo ese espacio. |
| `POST /espacios/:id/etiquetas` | `{nombre,color?}` →201 `{id,nombre,color}`; nombre≤60, trim; color `#RRGGBB` o null; nombre único case-insensitive por espacio→409. |
| `GET /espacios/:id/miembros?page&pageSize` | Solo lectura, `{datos:[{usuarioId,nombre,email,rol}],meta}`; `meta.totalAdministradores` es del espacio completo. No es directorio global. |
| `POST /proyectos/:id/tareas` | `{titulo,responsableId?,etiquetas?,...}` →201 tarea. Responsable debe ser miembro del espacio; etiquetas del mismo espacio. |
| `POST /tareas/:id/subtareas` | Mismas asignaciones, incluidas etiquetas opcionales, un nivel→201 tarea. |
| `GET /tareas/:id` | Tarea con `responsable:{id,nombre,email}\|null`, `etiquetas:[{id,nombre,color}]`, `subtareasDetalle`. Abrir el detalle propio de la subtarea para sus etiquetas; la proyección compacta embebida no las incluye. |
| `PATCH /tareas/:id` | `etiquetas:string[]` reemplaza todo; `[]` retira todas; omitir conserva. `responsableId:string` asigna/cambia, `null` retira, omitir conserva. Aplica a tarea y subtarea. →200 tarea. |

Paginación: page≥1/default1, pageSize1–100/default20;
`meta:{pagina,tamanoPagina,total,totalPaginas}`. Errores:401 sin sesión,404 recurso
ajeno,400 etiqueta/responsable ajeno o proyecto archivado al editar,409 etiqueta
duplicada. Las lecturas siguen permitidas en proyecto archivado. No hay eliminación
de etiqueta de espacio en estos flujos: retirar significa quitar su relación con
la tarea. No se llama a cambios de rol ni se infiere autoridad del selector.

## Bug acreditado y corrección mínima

Antes del cambio, HTTP/Prisma/PostgreSQL reales dieron **19/20**: dos creaciones
simultáneas `Concurrente QA`/`cONCURRENTE qa` devolvieron ambas201 y dejaron dos filas.
El precheck case-insensitive del servicio ocurre fuera de la escritura; el unique
SQL `(nombre,espacioId)` distingue mayúsculas.

`PrismaEtiquetaRepository.crear` ahora bloquea la fila del espacio (`FOR UPDATE`),
revalida case-insensitive y crea dentro de una misma transacción. Las altas de
etiqueta de ese espacio se serializan, no las de espacios diferentes. Sin
migración, normalización nueva ni reparación de duplicados históricos. La API
devuelve el409 ya contratado al perdedor. La protección cubre las escrituras que
usan este repositorio; no constituye un índice SQL case-insensitive para SQL ajeno.

## Límites conservados

La base QA proviene del `db push` **previo** aislado. No se ha reejecutado ni
corregido migración: sigue el fallo `asistente_reservas_local`42P01 documentado
en `QA_PG_AISLADA_RF12_RF16_2026-12-11.md`. Esta QA no certifica la cadena
migratoria ni triggers/restricciones exclusivos de SQL. Build integral con
clientes globales generados ignorados no acreditado; sí compilación focal móvil.

Métricas: no se modificó cálculo alguno; `MetricasService.obtener`, resumen
identificado y resumen de asistente reutilizan `calcularProgreso`. No se ejecutó
IA ni se acredita igualdad E2E de tres clientes con web/IA apagadas. No hay
validación física Android/iOS, cambios RF07, SMTP/push, ni cierre de esos pendientes.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
