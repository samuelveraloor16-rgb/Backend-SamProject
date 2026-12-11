# Cotejo acotado y QA de historial/reportes — 11 diciembre 2026

## Fuentes y límites

Estados técnicos: completo = capacidad backend observada (no aceptación global);
parcial = existe implementación pero falta parte funcional/operativa o cliente;
pendiente = no se acredita entrega de esa superficie. Evidencia previa no se
presenta como pruebas nuevas.

## Matriz RF acotada

El DERCAS no define RF móvil numerado de historial de actividad: está en orden
Fase3, y RF34 es consulta readonly AdminWeb. Se reutiliza lo existente sin
inventar un nuevo requisito ni diario.

## Brecha real corregida (no reimplementación)

`PrismaHistorialRepository` leía `clock_timestamp()` timestamptz mediante adaptador
Prisma/pg con desplazamiento -5h en este entorno. El evento UTC quedaba posterior
al corte del cursor, y segunda página retornaba400. Reproducido con PostgreSQL
QA real (4/5 pruebas pasaban antes de corregir); corregido reloj explícito
`AT TIME ZONE 'UTC'` y parámetros temporales ISO con cast SQL, evitando conversión
local implícita. No se altera retención180d, permisos ni formato cursor.

Mismo patrón en corte de `PrismaMetricasRepository`: UTC explícito y límites
ISO/timestamptz para eventos RF22. Prueba compara calculadoEn con epoch BD.
No cambia fórmula, conteo, disponibilidad, estimación, diario, migración ni
archivos IA. CSV/PDF siguen consumiendo exclusivamente MetricasService.

## Contrato consumible sin cambios

Fuente: `docs/orquestacion/CONTRATO_API.md` §15 y §16.6; informe de implementación
`MODULO15_HISTORIAL_BLOQUE1.md` prevalece como evidencia de código existente
frente a cabeceras históricas «diseño no implementado» del contrato (el responsable
de orquestación debe conciliar esas notas; este turno tiene prohibido editarlas).

- `GET /api/v1/proyectos/:id/historial` y `/tareas/:id/historial`:
  JWT, membresía actual, archivados legibles; query exclusiva `limite`1–100
  (default20), `cursor` opaco; `{datos,meta:{limite,siguienteCursor}}`.
  Fila `{id,entidad,entidadId,accion,actor:{tipo,id},creadoEn,detalle}`. Sin nombres
  históricos/contenido libre; edición publica changedFields, no valores.
  Cursor ligado a usuario/ruta/recurso/espacio/límite; 400 inválido,401 sin JWT,
  404 ajeno/inexistente/borrado;503 si falta HISTORIAL_CURSOR_SECRET independiente.
  No POST/PATCH/DELETE; tarea no agrega subtareas implícitamente, proyecto sí.
- `GET /api/v1/proyectos/:id/reportes/resumen.csv` y `.pdf`: JWT y permisos RF22,
  sin query/body; binario attachment `resumen-proyecto.<ext>`, `private,no-store`;
  CSV UTF8/BOM, PDF servidor. 401/404/400/422 según contrato existente. Sin nueva
  exportación detallada ni recálculo en clientes.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
