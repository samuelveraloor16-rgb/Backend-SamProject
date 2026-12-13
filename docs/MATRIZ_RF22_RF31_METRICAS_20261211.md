# RF22 / RF31 — cotejo y QA canónica acotada

> **Precedencia vigente (2026-12-11):** RF31 y los demás RF29–RF34 de la consola
> individual se retiraron del alcance por autorización del propietario. Las
> menciones a su frontera HTTP son históricas, no rutas activas ni aceptación.
> RF22, sus servicios y fórmulas siguen intactos. AdminWeb global conserva su
> contrato independiente. Véase `RETIRO_ADMIN_WORKSPACE_20261211.md`.

> Continuación autorizada RF29/31: ver `MATRIZ_RF29_RF31_ADMIN_HTTP_20261211.md`.
> La brecha HTTP ADMIN descrita abajo quedó implementada localmente en0d03d52,
> con nuevas rutas `/admin/espacios...` y QA55433. No desplegada; no restringe
> rutas móviles. El resto del documento conserva la evidencia histórica7f13784.

## Fuentes y alcance

## Ya implementado: no se rehace

- `MetricasService` calcula todas sus proyecciones mediante el mismo método
  `calcular`, que usa `calcularProgreso` y `calcularRitmoSemanal`.
- Población `leerTareasContables`: filas sin subtareas. El padre con subtareas
  no duplica el denominador; borrar la última vuelve a incorporar al padre.
- `pendientes` = PENDIENTE; `enCurso` = EN_CURSO; `hechas` = HECHA;
  `trabajoPendiente` = pendientes + enCurso; `vencidas` se solapa con las no hechas.
  Progreso de 0 a100 con un decimal; vacío0. Ningún cliente debe sumar listados
  paginados ni contar filas brutas para sustituir esos números.
- RF15 contractual: fecha estrictamente anterior al inicio del día **local del
  servidor**, estado distinto de HECHA; no el instante horario ni lunes UTC.
- Permisos, tareas, corte BD y eventos se leen en RepeatableRead. Archivados y
  Bandeja son legibles; ajeno/inexistente/eliminado retorna404 genérico.
- Resumen interno del asistente y reportes usan el mismo servicio. Esto demuestra
  reutilización en código, no respuesta de un proveedor IA ni igualdad física.

## Brecha real corregida

El SQL interno del histograma devolvía `inicio` como timestamptz. En este entorno,
pg/Prisma lo decodificaba con desplazamiento -5h: lunes2026-11-09T00:00Z aparecía
como domingo2026-11-08T19:00Z. Reproducido en PG QA: 4/5 pruebas iniciales PASS,
la quinta falla exactamente en las tres fechas de grupo.

Se devuelve `date_trunc('week', "ocurridoEn" AT TIME ZONE 'UTC')` como timestamp
UTC sin zona, igual que la normalización existente del reloj. No se cambia
ventana, conteo, esquema, eventos, permisos ni disponibilidad. Queda probado que
los grupos son lunes UTC, incluyendo inicio de ventana y excluyendo el evento
anterior por1ms/futuros, REABIERTA, no contables y otro proyecto. Los eventos
fotografiados pueden referir tareas ya ausentes: no se hace JOIN a tareas actuales.

También se actualiza la regresión antigua del lector: esperaba parámetros Date y
SQL sin casts, aunque la corrección UTC previa ya usa ISO/`::timestamptz`.
Antes fallaban2 pruebas; ahora se comprueban los casts y strings exactos, sin
retirar aserciones de población/ventana.

## Matriz actual

No se inventa endpoint de supervisión/admin ni una métrica nueva: la restricción
web y su respuesta403 requieren coordinación contractual independiente si se
exige una frontera específica servidor. `/operacion` global no sustituye RF29/31.

## Contrato consumible: sin cambios de wire

- `GET /api/v1/espacios`: JWT, páginas; `miRol` por espacio, no rol global.
- `GET /api/v1/espacios/:espacioId/proyectos?page=1&pageSize=20&archivados=true`:
  listado existente; Bandeja excluida, `archivados=true` incluye ambos estados.
- `GET /api/v1/proyectos/:id/metricas`: JWT, ADMIN o MIEMBRO del espacio sin exigir
  ProyectoMiembro; respuesta bare, sin paginación/filtros/query/body ajeno.
  401 sin sesión,404 ajeno/inexistente/eliminado,400 query no admitida.
- Campos: proyectoId, calculadoEn, total, hechas, pendientes, enCurso,
  trabajoPendiente, vencidas, progreso, tareasPrincipales, subtareas y ritmo.
  Los dos conteos físicos son aditivos (§11 v1.8.2 corregida, 2026-12-13); no
  renombran ni retiran campos previos. Véase
  `RF22_PARTICION_PRINCIPALES_SUBTAREAS_20261213.md`.

Ejemplo sintético QA,4 filas físicas (padre HECHA + tres hijos),3 contables:

```json
{"total":3,"hechas":1,"pendientes":1,"enCurso":1,"trabajoPendiente":2,"vencidas":2,"progreso":33.3,"tareasPrincipales":1,"subtareas":3,"ritmo":{"disponible":false,"motivo":"COBERTURA_NO_ACREDITADA"}}
```

Con límites de fecha (antes/igual/después de inicio local, null y HECHA),8
contables: hechas2, pendientes5, enCurso1, trabajoPendiente6, vencidas3, progreso25,
tareasPrincipales6, subtareas3.
Vacío: todos0, pero ritmo indisponible, **no promedio0 inventado**.

## Extensión aditiva §11 v1.8.2 corregida (2026-12-13)

Autorizada por el propietario para distinguir principales y subtareas sin duplicar
el padre en el total. `tareasPrincipales` cuenta **todas** las tareas de nivel
superior físicas (`tareaPadreId` nulo), **incluidos los padres con subtareas**;
`subtareas` cuenta **todas** las hijas. `total` conserva la población contable RF11
(hojas) y sigue excluyendo al padre con subtareas. Por eso
**`tareasPrincipales + subtareas` no tiene por qué igualar `total`**; la invariante
de v1.8.1 queda deprecada y no debe probarse ni etiquetarse como total.

Caso canónico QA: padre + 2 hijas + 1 principal suelta ⇒ `tareasPrincipales 2`
(padre + suelta), `subtareas 2`, `total 3`; hechas/progreso como antes, sin doble
conteo del padre en `total`.

Implementación: una lectura contable y un agregado físico (`count FILTER` por
`tareaPadreId`) en la **misma** transacción RepeatableRead; sin N+1 y sin cambiar el
filtro de `leerTareasContables`. Sin cambio de fórmula, permisos, errores ni
paginación. El asistente amplía su esquema de forma aditiva; AdminWeb global no
consume esta ruta. Evidencia y límites en
`RF22_PARTICION_PRINCIPALES_SUBTAREAS_20261213.md`.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
