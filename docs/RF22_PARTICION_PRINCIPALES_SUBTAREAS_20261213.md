# RF22 — §11 aditiva: tareas principales y subtareas (v1.8.2)

Fecha: 2026-12-13. Base pública publicada: `41d19be` (sobre `efad329`). Alcance
autorizado por el propietario: conservar el total de unidades de trabajo y no
contabilizar dos veces al padre, añadiendo **cantidad total de tareas principales**
y **cantidad total de subtareas**. No hay endpoint nuevo, no cambia ninguna fórmula,
permiso, error ni paginación. Este bloque **no se despliega** con estos campos: el
runtime público conserva la versión previa validada.

## Corrección de semántica (v1.8.2)

La entrega anterior (v1.8.1, mismo día) contaba solo **hojas** y exigía
`tareasPrincipales + subtareas = total`. Ese alcance no correspondía a lo pedido: el
propietario no autorizó excluir del conteo descriptivo a los padres con subtareas. Se
corrige y **se depreca** la invariante anterior.

- `tareasPrincipales` = **todas** las tareas de nivel superior físicas del proyecto
  (`tareaPadreId` nulo), **incluidos los padres con subtareas**.
- `subtareas` = **todas** las tareas hijas (`tareaPadreId` no nulo).
- `total` conserva sin cambios la población contable RF11 (`leerTareasContables`,
  hojas): principales sin subtareas + subtareas. El padre con subtareas **no** suma en
  `total` ni en progreso (sin doble conteo).
- Por ello **`tareasPrincipales + subtareas` no tiene por qué igualar `total`**. La
  invariante de v1.8.1 queda retirada; no debe probarse ni exigirse en clientes.
- `hechas`, `pendientes`, `enCurso`, `trabajoPendiente`, `vencidas` y `progreso`
  mantienen fórmula, población y corte idénticos.

Ejemplo canónico: padre + 2 hijas + 1 principal suelta →
`tareasPrincipales: 2`, `subtareas: 2`, `total: 3`, `hechas: 1`, `progreso: 33.3`.
La suma descriptiva (4) supera a `total` (3) porque el padre no es unidad contable.

## Wire

`GET /api/v1/proyectos/:id/metricas` (y las proyecciones internas del asistente y de
reportes que reutilizan `MetricasService.calcular`) añaden, en la misma instantánea
y con el mismo `calculadoEn` de `total`:

```json
{"proyectoId":"p1","calculadoEn":"2026-12-13T12:00:00.000Z","total":3,"hechas":1,
 "pendientes":2,"enCurso":0,"trabajoPendiente":2,"vencidas":0,"progreso":33.3,
 "tareasPrincipales":2,"subtareas":2,
 "ritmo":{"disponible":false,"motivo":"COBERTURA_NO_ACREDITADA"}}
```

- Los dos campos son enteros ≥ 0; proyecto vacío devuelve `tareasPrincipales: 0`,
  `subtareas: 0` y `progreso: 0` (no se inventa promedio ni ritmo).
- SQL: una lectura contable (`findMany` con `{ proyectoId, subtareas: { none: {} } }`,
  `select { estado, fechaLimite }`) y **un** agregado físico en la **misma**
  transacción `RepeatableRead`:
  `count(*) FILTER (WHERE "tareaPadreId" IS NULL)` y
  `count(*) FILTER (WHERE "tareaPadreId" IS NOT NULL)` sobre `tareas` del proyecto.
  Segunda consulta agregada válida: no es lectura independiente, no hay N+1 y el
  filtro compartido `leerTareasContables` no cambia.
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
- Los conteos físicos no alteran reportes históricos ni el historial de finalizaciones.
- Sin migración/DDL, sin cambios de contrato global, sin despliegue.

## Pruebas ejecutadas (2026-12-13, corrección v1.8.2)

- `src/dominio/metricas/progreso.spec.ts`: se retiró la prueba de la partición
  deprecada; `calcularProgreso` permanece intacto.
- `src/aplicacion/metricas/metricas.service.spec.ts`: caso canónico
  (2 principales físicas / 2 subtareas / total 3), tres proyecciones con la misma
  instantánea y corte; vacío y solo subtareas; una lectura por proyección.
- `src/infraestructura/repositorios/prisma-metricas.repository.spec.ts`: una lectura
  contable + un agregado físico en la misma transacción; padre incluido en
  `tareasPrincipales`; `principales + subtareas != total`; última subtarea eliminada;
  movimiento entre proyectos; RF15 sin cambios.
- `src/infraestructura/repositorios/prisma-ritmo-semanal.spec.ts`: el agregado físico
  no altera el histograma ni la cobertura fail-closed.
- `src/interfaces/http/metricas.spec.ts` y `admin-workspace-retirado.spec.ts`: wire
  bare con los dos campos, sin otros cambios.
- `src/aplicacion/asistente/obtener-resumen-proyecto.spec.ts`,
  `presentar-respuesta-groq.spec.ts` y
  `src/infraestructura/repositorios/prisma-resumen-proyecto-asistente.spec.ts`:
  proyección del asistente con los campos aditivos.
- PostgreSQL QA aislado (`127.0.0.1:55433`, base `sam_rfqa_push`, usuario
  `qa_sam_isolated`, `system_identifier` `7718055417743005888`, directorio del
  ensayo): caso canónico padre+2 hijas+suelta con `principales 2 / subtareas 2 /
  total 3`, más límites RF15, archivado/eliminado/vacío, Bandeja y última subtarea
  eliminada. Fixtures sintéticos efímeros; sin datos reales, sin IA y sin abrir
  puerto HTTP público.
- `typecheck`, `lint` focal y build: los errores de `tsc`/`nest build` son los
  preexistentes por clientes Prisma globales no incluidos en la exportación pública
  (y `pdfmake` sin tipos en `reportes.spec`); ningún archivo de este cambio aparece
  en ellos. La compilación focal del grafo de métricas termina con código 0.
