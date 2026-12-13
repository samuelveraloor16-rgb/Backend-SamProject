# Mi día — contrato experimental móvil

Experimento autorizado; **fuera de RF-01–RF-28**, sin nuevos RF ni modificación del
DERCAS/adendum. No reactiva RF-29–RF-34 retirados. No implica despliegue.

## HTTP

`GET /api/v1/experimental/mi-dia?zona=America%2FGuayaquil&grupo=HOY&page=1&pageSize=20`

Header `Authorization: Bearer <JWT móvil vigente>`. Exclusivamente lectura del
usuario autenticado: no admite actorId, usuarioId, responsableId, proyectoId,
espacioId, corte ni ningún otro parámetro. Sin body. No endpoint para otro usuario.

| Parámetro | Regla |
|---|---|
| zona | Obligatoria, string IANA sensible a mayúsculas (p. ej. America/Guayaquil, America/New_York, Europe/Madrid), o UTC. Sin fallback al servidor. Validada por Intl y por pg_timezone_names con igualdad exacta y query parametrizada. Alias con `/` resolubles en ambos aceptados; offsets, abreviaturas y POSIX rechazados. |
| grupo | Obligatorio: VENCIDAS, HOY o PROXIMAS, sensible a mayúsculas. |
| page | Opcional, default 1, entero decimal canónico 1..2147483647. |
| pageSize | Opcional, default 20, entero decimal canónico 1..100. |

Arrays, repetidos y campos extra: 400. No recortar silenciosamente pageSize.

### Respuesta 200 (ejemplo de forma, no datos reales)

```json
{
  "zona": "America/Guayaquil",
  "corte": "2026-12-13T12:00:00.000Z",
  "inicioHoy": "2026-12-13T05:00:00.000Z",
  "inicioManana": "2026-12-14T05:00:00.000Z",
  "grupo": "HOY",
  "items": [{
    "id": "t-ejemplo", "titulo": "Preparar entrega",
    "prioridad": "ALTA", "estado": "EN_CURSO",
    "fechaLimite": "2026-12-13T18:00:00.000Z", "vencida": false,
    "tareaPadreId": null,
    "proyecto": {"id": "p-ejemplo", "nombre": "Proyecto"},
    "espacio": {"id": "e-ejemplo", "nombre": "Espacio"}
  }],
  "meta": {"page": 1, "pageSize": 20, "total": 1, "totalPaginas": 1, "sinFechaEnProximas": true}
}
```

- `estado`: PENDIENTE | EN_CURSO; `prioridad`: BAJA | MEDIA | ALTA | URGENTE.
- `fechaLimite` y `tareaPadreId` pueden ser null. Fechas ISO8601 UTC.
- Sin responsable/nombre/email/foto de terceros ni descripciones/comentarios.
- `meta.total` es **total del grupo solicitado**, autorizado por backend, no suma
  del cliente ni cantidad de la página. Cero resultados: items=[], total=0,
  totalPaginas=0. Página fuera de rango: items=[] y total real conservado.
- Orden: fechaLimite ascendente, null al final, id ascendente como desempate.
  No se prioriza por prioridad. Estabilidad con datos inalterados, no cursor
  histórico: cambios entre peticiones pueden desplazar páginas; refrescar grupo.

## Semántica temporal específica (NO modifica RF-15)

Reloj `now()` de PostgreSQL fijado para la transacción de lectura. Calcula
independientemente medianoche de hoy y de mañana en la zona del usuario con
`AT TIME ZONE`. No usa TZ del proceso ni suma 24h a un instante (DST 23/25h y
transiciones fraccionarias). Almacenamiento DateTime existente sin zona contiene
UTC: límites convertidos a UTC antes de comparar, sin migración.

| Grupo | Predicado |
|---|---|
| VENCIDAS | fechaLimite < inicioHoy |
| HOY | inicioHoy <= fechaLimite < inicioManana |
| PROXIMAS | fechaLimite >= inicioManana **o null**, sin horizonte máximo |

`vencida` **solo aquí** significa fechaLimite no nula anterior a inicioHoy del
usuario (las hechas ya están excluidas). Una fecha de hoy, aunque su hora haya
pasado, no es vencida en Mi día. No reutilizar este booleano como RF-15, panel,
reportes ni estimación; sus reglas y endpoints existentes permanecen intactos.

En PROXIMAS, renderizar null como **«Sin fecha»**, nunca inventar deadline.
Subtítulo sugerido: «Futuras y sin fecha». El cliente puede pedir los tres grupos
en paralelo: cada petición/página tiene corte independiente explícito; no se
garantiza snapshot conjunto entre tres llamadas (incluido cruce de medianoche).
No descargar todas las tareas y reagrupar/contar en cliente.

## Permisos y alcance

Selecciona exclusivamente responsableId=usuario JWT y membresía **actual en la
instantánea** del espacio (administrador o miembro), proyecto no eliminado y
no archivado. Convención de productividad: proyectos archivados son solo lectura
y sin recordatorios, por lo que no son trabajo diario activo. ProyectoMiembro
no reemplaza membresía del espacio ni concede acceso por sí mismo, igual que la
lectura móvil existente. Revocaciones/asignaciones confirmadas antes del snapshot
se reflejan de inmediato; commits concurrentes posteriores se ven en la próxima
lectura. No se conserva una autorización histórica en token/cache.

Tareas principales y subtareas asignadas se devuelven como **filas reales**;
un padre con subtareas no se suprime si está asignado. No son contables RF-11,
ni progreso/ritmo/carga/estimaciones. Subtarea exige padre existente, principal y
del mismo proyecto; contexto inconsistente se excluye sin revelarlo. No hay N+1:
una query parametrizada de zona y una selección paginada+count con joins/EXISTS,
en transacción REPEATABLE READ READ ONLY. Sin tres lecturas completas, sin PII
de otros usuarios, sin servicios externos ni IA.

## Errores

400 zona ausente/inválida/no disponible en BD, grupo/paginación/campo extra.
401 JWT ausente, inválido, expirado o revocado (guard/strategy móvil existentes).
Sin scopes elegibles: 200 vacío, indistinguible de no tener asignadas; no se
aceptan IDs de scopes para revelar su existencia. Ruta inexistente: 404 estándar.
Errores operativos: 500 estándar, nunca fallback a datos sin permisos u otra zona.

## Matriz de alcance y QA

| Área | Estado |
|---|---|
| Mi día | EXPERIMENTAL, autorización específica, no nuevo RF |
| RF-01–RF-28 / RF-15 / métricas / IA | Sin cambios de reglas ni endpoints |
| RF-29–RF-34 individual workspace | RETIRADOS, no reintroducidos |
| DERCAS/adendum | No modificados |
| Operación global / checkout privado / zz-a.json | No modificados ni publicados |
| Deploy / dependencias / BD operativa | No ejecutados ni modificados |
| QA PostgreSQL | Solo clúster temporal existente autorizado; iniciado y cerrado limpiamente |

Pruebas focales: service/validación, pipeline Nest HTTP JWT real en memoria y
adaptador parametrizado con dobles (sin servicios). Suite PG opt-in:
`test/integration/mi-dia-pg.spec.ts`: requiere SAM_MIDIA_QA_URL (loopback, puerto
55433, usuario qa_sam_isolated y DB sam_rfqa_push), SAM_MIDIA_QA_SYSID y SAM_MIDIA_QA_DIR de un clúster
temporal ya autorizado. Verifica identidad antes de cualquier escritura; usa
exclusivamente tablas TEMP, search_path pg_temp/pg_catalog y ROLLBACK. Nunca
inicia clúster ni usa DATABASE_URL operativa. Fija reloj solo dentro del arnés,
no en la API. Cubre DST 23/25/23.5h, medianoche UTC/local, límites, futuro lejano,
sin fecha, revocación de membresía/asignación, completas/archivados/eliminados,
padres inconsistentes, paginación/count y selección mínima. Sin URL de QA,
queda **omitida**, no acredita PostgreSQL ni coherencia UI/dispositivo.

Ejecutar Jest directamente con binario instalado (sin pretest/ensure-pg):
`node node_modules/jest/bin/jest.js --runInBand --runTestsByPath` seguido de las
tres suites `mi-dia*.spec.ts` de src y la suite PG. No despliegue autorizado.

### Validación de esta entrega

- Jest focal: 3 suites, 53 PASS; PG real: 1 suite, **8 PASS**. Ejecución conjunta:
  4 suites, 61 PASS, cero omitidos. Se verificaron usuario, DB, puerto,
  data_directory y system_identifier del clúster QA previamente autorizado antes
  de las fixtures TEMP. Ninguna tabla/cuenta existente modificada; rollback y
  cierre limpio del mismo clúster al terminar, sin initdb ni contacto con BD operativa.
- Regresión móvil/tareas/métricas: 7 suites, 91 PASS; incluye frontera workspace
  retirada y DTO canónico móvil intacto.
- Typecheck y build aislado del grafo móvil (sin tocar dist operativo), lint de
  las fuentes/pruebas nuevas de src: PASS. Auditoría heurística de los 12 archivos
  cambiados completos: cero alertas; no es garantía universal ni reaudita historia.
- QA pendiente de la entrega inicial resuelta mediante autorización expresa de
  reutilizar el clúster temporal existente. Publicación selectiva main autorizada
  tras auditoría de salientes; SHA y verificación remota en informe de entrega.
  **Sin despliegue**: no confundir publicación Git con disponibilidad del endpoint
  en una API operativa ni con validación de UI/dispositivo.
