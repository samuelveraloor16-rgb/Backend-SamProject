# RF22 — §11 aditiva: tareas principales y subtareas contables

Fecha: 2026-12-13. Base pública: `efad329`. Alcance autorizado por el propietario
(2026-12-11): conservar el total de unidades de trabajo y no contabilizar dos veces
al padre, añadiendo **cantidad de tareas principales** y **cantidad de subtareas**.
No hay endpoint nuevo, no cambia ninguna fórmula, permiso, error ni paginación.
Este bloque **no se despliega** con estos campos: el runtime público conserva la
versión previa validada.

## Semántica exacta (leer antes de etiquetar en un cliente)

La población es, sin cambios, la contable RF11: `leerTareasContables`
(`where: { proyectoId, subtareas: { none: {} } }`). Es decir, **hojas**: toda tarea
sin subtareas, sea de nivel superior o hija.

- `subtareas` = filas de esa población con `tareaPadreId` no nulo.
- `tareasPrincipales` = filas de esa población con `tareaPadreId` nulo
  (tareas de nivel superior **sin subtareas**).
- Un padre que tiene subtareas **no está en la población** y no se cuenta en ninguno
  de los dos campos: no hay doble conteo. Tampoco se cuenta como principal física.
- Invariante obligatoria: `tareasPrincipales + subtareas = total`.
- `total`, `hechas`, `pendientes`, `enCurso`, `trabajoPendiente`, `vencidas`,
  `progreso` y `ritmo` no cambian de fórmula, nombre ni corte.

Consecuencia que un consumidor no debe ocultar: `tareasPrincipales` **no** es el
número de tareas de nivel superior físicas del proyecto. Una tarea principal con
subtareas existe físicamente pero queda fuera del denominador RF11. Si la interfaz
la etiqueta, debe decir explícitamente «principales sin subtareas» (o equivalente),
nunca «total de tareas principales» a secas. La suma de principales físicas con
subtareas + subtareas no reconstruye `total`; solo la partición contable lo hace.

## Wire

`GET /api/v1/proyectos/:id/metricas` (y las proyecciones internas del asistente y de
reportes que reutilizan `MetricasService.calcular`) añaden, en la misma instantánea
y con el mismo `calculadoEn` de `total`:

```json
{"proyectoId":"p1","calculadoEn":"2026-12-13T12:00:00.000Z","total":4,"hechas":2,
 "pendientes":1,"enCurso":1,"trabajoPendiente":2,"vencidas":0,"progreso":50,
 "tareasPrincipales":1,"subtareas":3,
 "ritmo":{"disponible":false,"motivo":"COBERTURA_NO_ACREDITADA"}}
```

- Los dos campos son enteros ≥ 0; proyecto vacío devuelve `tareasPrincipales: 0`,
  `subtareas: 0` y `progreso: 0` (no se inventa promedio ni ritmo).
- Se calculan en el dominio (`particionTareasContables`) sobre la **misma** colección
  contable ya leída; no hay segunda consulta ni N+1.
- SQL: una sola sentencia `findMany` dentro de la transacción `RepeatableRead`
  existente; el `select` pasa a `{ estado, fechaLimite, tareaPadreId }`. El filtro
  contable no cambia, no se añaden filas ni índices.
- Sin cambios de permisos: JWT + ADMINISTRADOR/MIEMBRO del espacio; ajeno,
  inexistente o eliminado → 404 genérico; `401` sin sesión; query no admitida → 400.

## Compatibilidad de consumidores

- **App móvil**: `Frontend-SamProject/src/api/metricas.ts` valida campos conocidos y
  devuelve `{...data}`; los campos aditivos no rompen su validador. No se modificó
  ningún cliente móvil.
- **AdminWeb**: la consola global no consume `/proyectos/:id/metricas` (solo usa
  capacidades y las consultas globales v2/v3, que no pasan por `MetricasService`).
  El AdminWeb individual por espacio (RF31) está retirado.
- **Asistente**: `schemas-17a.ts` amplía aditivamente el objeto `metricas` con los dos
  enteros. El servicio de métricas es la única fuente; el modelo no calcula ni suma.
  No se habilita IA, no se llama a ningún proveedor y el ritmo sigue fail-closed.
- **Reportes RF23**: el renderer recibe el objeto de métricas ampliado; sus campos y
  CSV/PDF publicados no cambian porque proyecta una allowlist de columnas.

## Límites

- No es una métrica de esfuerzo, horas ni estimación; no sustituye `trabajoPendiente`.
- No hay partición por estado ni por persona; no se deduce del listado paginado.
- No se cuentan tareas de proyectos eliminados; archivados y Bandeja se leen igual.
- La partición no altera reportes históricos ni el historial de finalizaciones.
- Sin migración/DDL, sin cambios de contrato global, sin despliegue.

## Pruebas ejecutadas (2026-12-13)

- `src/dominio/metricas/progreso.spec.ts`: vacío, solo principales, padre excluido,
  mezclas e invariante. 13 pruebas de la suite; 4 nuevas de partición.
- `src/aplicacion/metricas/metricas.service.spec.ts`: misma instantánea y corte en las
  tres proyecciones; padre excluido; vacío y solo subtareas; una lectura por proyección.
- `src/infraestructura/repositorios/prisma-metricas.repository.spec.ts`: una sola
  sentencia con `tareaPadreId` en el `select`; sin segunda consulta; archivado y vacío.
- `src/interfaces/http/metricas.spec.ts` y `admin-workspace-retirado.spec.ts`: wire
  bare con los dos campos nuevos, sin otros cambios.
- `src/aplicacion/asistente/obtener-resumen-proyecto.spec.ts`,
  `presentar-respuesta-groq.spec.ts` y
  `src/infraestructura/repositorios/prisma-resumen-proyecto-asistente.spec.ts`:
  proyección del asistente con los campos aditivos.
- PostgreSQL QA aislado (`127.0.0.1:55433`, base `sam_rfqa_push`, usuario
  `qa_sam_isolated`, `system_identifier` `7718055417743005888`, directorio del
  ensayo): **7/7** pruebas del arnés, incluida la invariante en las tres
  proyecciones, los límites RF15, archivado/eliminado/vacío, Bandeja de entrada y
  la última subtarea eliminada. Fixtures sintéticos efímeros; sin datos reales, sin
  IA y sin abrir puerto HTTP público.
- `typecheck`, `lint` focal y build: los errores de `tsc`/`nest build` son los
  preexistentes por clientes Prisma globales no incluidos en la exportación pública;
  ningún archivo de este cambio aparece en ellos. La compilación focal del grafo de
  métricas (`tsc` con `files`) termina con código 0.
