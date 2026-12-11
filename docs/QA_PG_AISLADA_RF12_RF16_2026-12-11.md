# QA PostgreSQL aislada: RF-12, RF-13 y RF-16

## Compilación y ejecución

El harness `test/integration/rf12-rf16-pg-isolado.cjs` se copió a la raíz exportada y ejecutó con `node --test rf12-rf16-pg-isolado.cjs`. Usa HTTP Nest en proceso con JWT QA y PostgreSQL/Prisma reales; sin abrir puerto HTTP, sin SMTP, push ni llamadas IA. Resultado final: **10/10 pruebas, 0 fallos**:

- RF-16: intersección vencidas con cada estado y denegación a usuario ajeno (4).
- RF-12: etiquetas válidas y duplicadas, comprobación SQL/Prisma de persistencia, rechazo de etiqueta ajena sin escritura, rechazo de usuario ajeno y ocho altas concurrentes con una sola relación por etiqueta (4).
- RF-13: mover padre y nueve subtareas a proyecto del mismo espacio, más denegación a usuario ajeno (2).

El contrato existente de RF-13 es `POST /api/v1/tareas/:id/mover`, body `{ "proyectoId": "..." }`, respuesta 200 con tarea. Exige pertenencia a ambos proyectos, mismo espacio, proyectos no archivados; no permite mover una subtarea separadamente. Las subtareas acompañan al padre. Un destino ajeno se oculta con 404. La confirmación en la interfaz móvil sigue pendiente.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
