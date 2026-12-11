# Consulta de proyecto: zona, urgencia y QA persistida

Continuación del catálogo3802bf0, validada el 10 de diciembre de 2026. Backend solamente; sin migraciones, nuevas herramientas IA, inferencias externas ni cambios de cliente. Esta entrega supera las limitaciones temporales indicadas en `CONSULTA_PROYECTO_CATALOGO.md`.

## Contrato exacto para coordinar con el orquestador/frontend

- Ruta existente: `POST /api/v1/proyectos/:id/asistente/consultas`.
- Cabecera **opcional** nueva: `X-Sam-Time-Zone: <string zona IANA>`, por ejemplo `America/Guayaquil`, `America/New_York` o `UTC`. Se valida/canonicaliza con `Intl.DateTimeFormat`; una zona inválida devuelve **400**, sin cargo. No admite offsets como `+05:00`.
- Sin cabecera: **America/Guayaquil**, default explícito, no zona persistida ni deducida del usuario. No existe campo de zona en perfil/preferencias ni una cabecera previa. No se escribe perfil. La respuesta temporal distingue «zona indicada» de «por defecto».
- Body `{pregunta:string}` y éxito200 `{respuesta:string}` no cambian; tampoco permisos, JWT, consentimiento propio versionado, throttling ni cuota diaria compartida. El body legado de aceptación mantiene su compatibilidad anterior, sin acreditar consentimiento persistente.
- Período/nombre ambiguo o consulta no reconocida: orientación200 sin cargo, incluso con cuota agotada; una compuesta admitida consume **una** consulta. No confundir orientación gratuita con una consulta admitida gratuita.
- Las cinco herramientas y sus schemas no cambian. En particular, el contrato UTC de `proximos_vencimientos` sigue intacto: la preparación local temporal convierte períodos civiles de esta entrada y filtra lecturas autorizadas; no redefine la herramienta ni las métricas RF22.

**Coordinación pendiente:** incorporar estas precisiones en contrato raíz§22.5/decisiones por el orquestador. Esta tarea no edita `docs/orquestacion/**`. El cliente puede omitir la cabecera y usar el default; para respetar otra zona debe enviarla explícitamente, sin calcular métricas. Si la UI bloquea toda pregunta por saldo0, podría impedir orientación gratuita: revisión de frontend separada, no realizada aquí.

## Semántica implementada

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
