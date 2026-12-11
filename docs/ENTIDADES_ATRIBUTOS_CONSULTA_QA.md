# Consulta local: entidades opcionalmente entre comillas y atributos solicitados

Continuación autorizada del catálogo88cab4b, privacidad0747351 y fechas8ac5909. Solo backend; sin frontend/UI, herramientas nuevas, migraciones, modelos externos ni nueva arquitectura. No se modifica el contrato de métricas ni se amplía la estimación.

## Causas y solución

Antes, los nombres solo entraban como literales entre comillas en el parser; un título real sin ellas se confundía con vocabulario no consumido. Además, el preparador usaba una misma fila extensa para listados y preguntas de un atributo, y añadía información técnica de zona/períodos. Se separan **vinculación autorizada de entidades** y **proyección de atributos**, conservando la gramática composicional y validación completa anteriores.

No es comprensión de cualquier español. Hace falta una intención existente y una referencia inequívoca. Nombres fuera de la población autorizada, nombres abreviados/typos, alias o caracteres reservados que no se puedan delimitar de forma segura pueden requerir nombre completo/comillas. No se cruzan proyectos para resolverlos.

## Presentación y semántica

| Petición | Salida local |
|---|---|
| Responsable de una tarea |Solo nombre autorizado; nulo→«Sin responsable asignado» |
| Fecha límite/finalización pedida |Solo fecha humana en la IANA efectiva; nulo→«sin fecha registrada» |
| Inicio real de tarea |«No hay inicio real registrado»; no usar creación ni fecha prevista |
| Prioridad/estado de una tarea |Solo valor solicitado |
| Varios atributos |Todos los solicitados, sin convertirlos en ficha completa |
| Ficha/detalle explícito |Puede mostrar estado, prioridad, vencimiento, responsable y finalización real existente; no inventar inicio |
| Cantidad |Oración breve con cantidad de la fuente canónica correspondiente; estado/vencidas sin otros filtros usa RF22 |
| Sin responsable |Nombres de tareas, sin ficha adicional |
| Vencimientos |Nombres+fechas humanas |
| Prioridades/urgencia |Nombres+prioridad; orden urgente de dominio intacto |
| Estados |Solo estados solicitados; resumen breve para móvil |

Los filtros/atributos combinados conservan sus valores; no se omite una parte para producir una frase aparentemente válida. Las fechas usan `Intl` en zona efectiva, sin IDsIANA/UTC, fórmulas, reloj técnico o metadata en la prosa. El header opcional `X-Sam-Time-Zone` y default backendAmerica/Guayaquil permanecen; su fuente/default se documentan aquí, no se repite un aviso técnico en cada respuesta. No hay nueva zona persistida por usuario. Semana/rangos/DST siguen usando el servicio previo.

«Pendiente» es PENDIENTE estricto; «sin hacer» son PENDIENTE+EN_CURSO. Un desglose enumerado presenta los campos RF22 **separadamente**, con etiqueta «Sin hacer (pendientes y en curso)»; nunca suma ese subconjunto otra vez como una categoría adicional. Cantidades con filtros/listas conservan el alcance del catálogo previo (registros filtrados, no una nueva métrica/progreso filtrado). El cambio no recalcula métricas ni usa fechas de creación como datos reales. Un nulo no es cero; nombre desconocido no es lista vacía ni cantidad0. Los listados se separan con saltos de línea naturales y avisan brevemente si hay más resultados.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
