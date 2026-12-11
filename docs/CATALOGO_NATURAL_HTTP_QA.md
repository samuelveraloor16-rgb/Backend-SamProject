# Catálogo natural: causa estructural, evaluación fija y HTTP

## Versión efectiva y diagnóstico

La causa comprobada no es caché móvil, Groq ni cuota: antes de admitir, el análisis separaba cualquier «y» en cláusulas, incluso una enumeración de estados; el extractor rechazaba dos estados como conflicto sin distinguir desglose de filtro; la intención dependía de prefijos estrechos y no modelaba singular/proximidad; el guard rechazaba «no» antes de reconocer ausencia de asignación. Además, el selector clásico y el catálogo podían interpretar una cantidad como listado. No se atribuye ninguna traza a la sesión del usuario por coincidencia horaria. No fue necesario leer preguntas/PII de logs: la reproducción exacta del artefacto acredita el defecto, no la identidad/HTTP histórico del dispositivo.

## Corrección composicional, sin NLU universal

`catalogo-consulta-proyecto.ts` separa nombres literales, normalización/typos de vocabulario cerrado, marco de petición/contexto deíctico, intención y parámetros. Los nombres dinámicos se protegen antes de analizar y nunca se interpolan en regex/SQL. La estructura se consume completa: primero reconoce enumeración o filtros combinados; una pregunta/directiva u objeto explícito tras un conector reinicia una intención. Solo separa otras conjunciones si ambas partes son reconocibles. Una desconocida invalida TODO, sin ejecutar/cobrar una parte conocida.

- Cantidad enumerada de estados produce desglose **separado** con los campos RF22; no suma estados superpuestos. «Sin hacer» = pendientes+en curso, no PENDIENTE estricto; el texto lo dice. Filtros de listado con varios estados sin semántica inequívoca, disyunciones y negaciones generales no se adivinan.
- Singular «próxima/siguiente/primera tarea por vencer» selecciona un único mínimo de fecha límite **mayor o igual al corte** del backend, excluyendo hechas, vencidas y sin fecha. Se busca en la población autorizada completa de hasta500, no se impone silenciosamente14 días al singular. Empates por ID interno, nunca mostrado. Un plural sin ventana conserva los14 días existentes. No es nueva métrica ni predicción.
- Superlativo de urgencia reutiliza `ordenarUrgenciaConsulta`: prioridad descendente; dentro de prioridad, vencidas, fecha límite antigua/próxima, null al final; hechas fuera. Prioridad URGENTE como filtro sigue siendo distinta de «más urgentes» como orden.
- Ausencia de asignación admite singular/plural y operadores cerrados («sin responsables», «no tienen responsables», «no están asignadas»). No se elimina cualquier negación.
- Nombres: un exacto único no se vuelve ambiguo porque exista otro con ese prefijo. Duplicados exactos/homónimos reales, incompletos o ausentes solicitan precisión sin elegir una entidad. No confundir esa abstención con respuesta correcta sobre datos.
- El selector clásico solo se utiliza si su plan es **semánticamente idéntico** al catálogo. No puede reinterpretar una cláusula descartada o una cantidad como listado. Cantidad sin otros filtros de estado/vencidas conserva métricas RF22, no longitud de registros que pudiera duplicar padres. Listados y cantidades filtradas conservan su semántica de registros explícita.
- Respuesta natural sin IDs/JSON/paginación técnica; cuenta/desglose breves. Zona explícita solo cuando es pertinente a la consulta temporal; no se añade aviso de perfil a cada respuesta no temporal. Las fechas legítimas conservan su zona.

## Banco fijado y método (no porcentajes de comprensión general)

Archivo versionado `src/aplicacion/asistente/catalogo-natural.banco.ts`: **124 desarrollo +62 holdout =186 formulaciones positivas**, más **34 negativas**. SHA256 antes de ajustar reglas: `b622f80df4ebdbfc40a0f53cad0c68460f0c2a359785bff7ae00fe78ca42ca74`, fijado2026-12-10T21:14:25.793Z. No se editó para mejorar resultados. Es corpus manual del **mismo autor**, no evaluación ciega independiente ni muestra aleatoria. Las variantes de matriz no se presentan como186 intenciones distintas. Por eso se publican numeradores/denominadores, **no un porcentaje extrapolable al lenguaje natural**.

Desarrollo se utilizó para ajustar reglas y aserciones. Holdout se ejecutó después del ajuste y se conservó el primer resultado. Revisión de compatibilidad posterior añadió pruebas fuera del banco para vocabulario previo («prioridades», «trabajo restante», «pendientes», «próximas tareas a vencer») y cantidad de vencidas RF22; no se corrigieron los cuatro fallos holdout. La regresión final produjo exactamente las mismas58 respuestas/4 abstenciones; primera evidencia se conserva separada. No se afirma que los hashes productivos de ambas ejecuciones sean idénticos ni que una segunda ejecución sea un nuevo holdout.

Reconocimiento correcto exige plan completo y parámetros iguales al descriptor fijado, no HTTP200 u orientación. El oráculo de respuesta se construye desde ese descriptor, **no desde el plan producido**. Cada formulación desarrollo se ejecuta con dos poblaciones/nombres/estados distintos; también cada formulación desarrollo atraviesa HTTP con una de esas poblaciones. Todas las62 holdout atraviesan HTTP; las4 abstenciones verifican200/cargo0, sin contarlas como respuestas correctas.

| Clase (correctas/total formulaciones) | Desarrollo | Holdout |
|---|---:|---:|
| Total |6/6|3/3|
| Estados, incluidos desgloses enumerados |12/12|6/7|
| Progreso |6/6|3/3|
| Resumen |6/6|3/3|
| Miembros |4/4|2/2|
| Fechas proyecto |4/4|2/2|
| Carga |5/5|2/3|
| Estimación disponible según fuente |5/5|2/3|
| Tareas: estados, filtros, cantidades, fechas, urgencia, singular, nombres, detalle/subtareas/retraso |72/72|33/34|
| Compuestas entre clases (todas las partes) |4/4|2/2|
| **Total** |**124/124**|**58/62**|

Total: **182/186 reconocidas con semántica correcta**,0 aceptadas con plan incorrecto en este banco;4 abstenciones holdout sobre peticiones válidas, **no**4 ambigüedades genuinas. IDs congelados: holdout-6 (cantidades por estado),21 (marco «la carga de cada miembro»),26 (marco «la estimación»),29 (elipsis de trabajo restante). Son límites conocidos para una iteración futura con nuevo holdout, no se ocultaron ni corrigieron usando esos ejemplos. Negativas: **0/34 falsos positivos**, tanto parser como HTTP; incluyen conocida+desconocida, mutación, otro proyecto, inyección, negación no admitida y parámetros contradictorios. Esto no prueba rechazo de toda inyección imaginable.

## Flujo HTTP y contrato para el orquestador

Endpoint sin cambios: `POST /api/v1/proyectos/:id/asistente/consultas`, body `{pregunta:string}`,200 `{respuesta:string}`. Header opcional `X-Sam-Time-Zone:string IANA`,400 si inválida; default explícito America/Guayaquil sin persistencia, como8ac5909. No nuevas herramientas/schemas/métricas/rutas ni lógica de cliente. Orquestador: añadir desglose enumerado/singular próximo/ausencia plural/nombres exactos y control de planes equivalentes en§22.5; corregir allí los párrafos históricos que todavía dicen «sin ranking»/«finalización no implementada», dándoles precedencia documental. No se editó `docs/orquestacion/**`.

Orden real: Nest throttler/JWT y DTO/transporte → identidad actual → acceso/membresía/espacio/flag → consentimiento versión vigente → catálogo/preparación autorizada de **todas** las cláusulas → aclaración sin cargo o admisión única con lock de consentimiento/cuota compartida10 → ejecución/render desde datos retenidos → revalidación de evidencias/guarda/consentimiento → DTO. La rama preparada puede leer antes de la cuota para resolver nombres, pero nunca antes de autorización/consentimiento.401 anónimo,404 ajeno/inexistente,403 flag/consentimiento ausente; carrera de versión bajo lock/fallo de fuente/revocación puede503 sin liberar datos; no se garantiza reembolso si ya se admitió.429 cuota conserva política/Retry-After; orientación sigue pasando throttler incluso saldo0. No se añade presupuesto remoto para resolver localmente.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
