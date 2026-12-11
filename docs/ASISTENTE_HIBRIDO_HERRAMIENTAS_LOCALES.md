# Híbrido local con herramientas existentes — preparado, NO desplegado

## Alcance

Ampliación backend-only RF25/RF26/RF28/RF22 posterior a `2139b2c`. Sin herramientas nuevas, migraciones, modelos, credenciales, cambios de cuotas o clientes. Se conservan las cinco herramientas y sus casos de uso/servicios/permisos. No es comprensión abierta de cualquier pregunta en español: gramática conservadora, anclada, con variantes, sinónimos y cláusulas componibles.

| Intención local | Fuente existente | Presentación |
|---|---|---|
| Total, estados, progreso, cantidad vencidas, resumen | `obtener_resumen_proyecto` / RF22 | Cifras literales del servicio; pendientes estricto distinto de trabajo pendiente |
| Próximas a vencer | `proximos_vencimientos` | Hoy, semana actual o próximos14 días, UTC; fechas y estados de la herramienta |
| Listado de atrasadas/vencidas/retrasadas | `listar_tareas` con `vencidas:true` | Tareas sin hacer; listado filtrado, no total contable |
| Carga por persona/miembro/responsable | `carga_por_persona` | Trabajo pendiente y vencidas por nombre autorizado; sin asignar y exmiembros separados |
| Prioridades | `listar_tareas` | Enum BAJA/MEDIA/ALTA/URGENTE o listado de prioridades; sin histograma ni métricas nuevas |
| Término/estimación | `estimar_termino` | Trabajo restante canónico e indisponibilidad por cobertura histórica no acreditada |

Sin ventana explícita, las próximas a vencer solicitan expresamente `PROXIMOS_14_DIAS` y la respuesta declara ese alcance. El calendario lo calcula exclusivamente `ventanaVencimientos` en la herramienta: hoy00:00 UTC; semana de lunes a lunes exclusivo; próximos14 días desde hoy00:00 hasta el límite exclusivo. Puede haber tareas de hoy ya vencidas: se respeta la clasificación original y se muestra su marca. No hay criterio temporal nuevo en el parser o presentador.

Los listados existentes pueden incluir padres y subtareas, mientras RF22 cuenta hojas. Por ello su `meta.total` siempre se presenta como **total filtrado del listado**, nunca como total/progreso contable. Las cifras de carga también conservan exactamente la semántica de su servicio. Solicitar prioridad no crea un agregado por prioridad ni un orden nuevo.

## Composición y seguridad

- Normaliza acentos, mayúsculas, espacios y puntuación; reconoce conectores y varios interrogativos. Cada cláusula debe coincidir completa. No se aceptan entidades del texto, otro proyecto, negaciones, hipótesis, mutaciones o filtros/fechas no soportados. Si UNA cláusula es desconocida, todo conserva fallback remoto seguro; no se responde parcialmente.
- Máximo6 cláusulas y5 lecturas distintas por pregunta. Las métricas del mismo proyecto reutilizan una única lectura del resumen; herramientas/argumentos repetidos no vuelven a leerse en esa operación. No hay caché entre preguntas.
- Solo argumentos allowlist validados por `argumentos17A`, proyecto tomado de la ruta, página1/tamaño20. No se navegan páginas automáticamente. Se muestran total/página de cada listado y advertencia de resultado incompleto cuando quedan páginas. No se trunca prosa silenciosamente.
- Una sola admisión/cuota compartida10/día UTC por pregunta, no por herramienta; throttler, JWT, membresía/espacio/flag y consentimiento/versionado/bloqueo se mantienen. Un fallo posterior a la admisión conserva su cargo, sin reembolso nuevo.
- `RegistroHerramientasAsistente` y `CapturaHerramientas17A` ejecutan los casos de uso existentes. Antes de liberar se verifica **cada lectura retenida**, la guarda final y el consentimiento final. Fallo, cambio de relaciones o revocación descarta toda la respuesta. No significa una transacción SQL común: cada herramienta conserva su instantánea original.
- Se aplica el plazo HTTP existente15s a todos los pasos y al proxy Prisma controlado; no se inician pasos/SQL nuevos después del cierre. No se promete cancelar SQL que ya estuviera en curso.
- La rama local no construye presupuesto remoto, lee claves, tokeniza, inicializa proveedor ni consulta gates/rates/reservas remotos. El host sigue requiriendo su registro/configuración aprobados al arrancar; no se habilita un host alternativo ni se relajan gates de la rama remota.
- Texto plano determinista desde datos validados: sin IDs, JSON o fechas técnicas de cálculo. Títulos/nombres autorizados se citan y sus controles/bidi se neutralizan. Fechas límite legítimas sí se muestran con UTC. Sin prosa factual de modelo ni envíos al proveedor para estas consultas.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
