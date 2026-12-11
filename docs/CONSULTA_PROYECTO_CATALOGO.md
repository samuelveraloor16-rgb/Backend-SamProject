# Consulta de proyecto, catálogo local y pausa remota

> Corrección estructural posterior desplegada: [catálogo natural, banco fijo y flujo HTTP](CATALOGO_NATURAL_HTTP_QA.md). Esta continuación supera el reconocimiento estrecho de la versión8ac5909, sin cambiar DTO ni herramientas.

> Continuación vigente: [zona horaria, fechas españolas, urgencia y QA persistida](CONSULTA_PROYECTO_TZ_URGENCIA_QA.md). Supera los límites originales de calendario UTC, «más urgentes» y finalización real de esta matriz, y la ausencia de QA persistida indicada abajo. El resto conserva su alcance. La evidencia histórica de esta página corresponde al commit3802bf0.

## Entrega y límites

Backend de solo lectura; no cliente ni nuevas herramientas para IA. `catalogo-consulta-proyecto.ts` centraliza parámetros tipados (estado, prioridad, período, nombre literal, responsable y asignación), sinónimos y un mapa pequeño de errores ortográficos. Reconoce combinaciones de parámetros en vez de una frase única; conserva las capacidades locales anteriores. **No es comprensión abierta de cualquier español**: si no consume íntegramente todas las cláusulas, pide precisión. Máximo6 cláusulas; nombres entre comillas para no partir sus conjunciones. No interpola nombres en regex/SQL ni los interpreta como instrucciones.

### Matriz de capacidades

| Capacidad | Implementación y evidencia | Límite explícito |
|---|---|---|
| Total, estados, avance, trabajo restante | RF22 literal; cantidad sin otros filtros usa cifras contables, no longitud del listado | Padres no duplicados; no nueva fórmula de progreso |
| Tareas/subtareas filtradas y cantidad | Listado16C completo acotado y filtros tipados; padres/subtareas RAM probados | Recuento de **registros filtrados**, no progreso/total RF22; la respuesta diferencia ambas semánticas |
| Pendiente/en curso/terminada/sin hacer | Enums existentes y sinónimos; sin hacer = no HECHA | No se inventa estado VENCIDA |
| Próximas/atrasadas | Herramientas/fechas canónicas existentes; hechas excluidas en ventanas y atraso | Listado canónico puede incluir padres; cantidad contable procede de RF22 |
| Hoy/mañana/semana/mes/rangos | `consulta-fechas-proyecto.ts`, calendario UTC, rango de días incluye ambos extremos como días completos | Rango ISO AAAA-MM-DD, máximo un año; inválidos aclaran sin cargo. No fechas libres como «el próximo feriado» |
| Días de retraso | Servicio de dominio canónico: días completos de24h desde límite UTC | Sin fecha→no disponible, no0; hecha/no vencida→0 vigente; no predice retraso futuro |
| Prioridad | BAJA/MEDIA/ALTA/URGENTE, filtros combinados | «Más urgentes» no define ranking: pide precisión; no inventa criterio ni agregado |
| Búsqueda por nombre, detalle y subtareas de tarea | Búsqueda literal autorizada; detalle exige nombre completo único; semejanzas/typo único piden confirmación | No autoselección entre similares; máximo500 registros para acreditar población completa |
| Fechas de tarea | Límite real disponible en16C; detalle comunica ausencia de otros campos | **Inicio y finalización real de tareas NO implementados en esta consulta**, aunque otros casos de uso normales puedan exponer finalización. No se declara cero ni fecha inventada |
| Proyecto/miembros/fechas | Resumen16B autorizado; inicio y fin previsto reales, nulos explícitos | Fin previsto no equivale a finalización efectiva; nombres con igualdad no identifican inequívocamente una persona |
| Responsables/asignadas/no asignadas/carga | Filtro por nombre completo de persona autorizada, no asignadas y16E | Dos personas con mismo nombre→aclaración; no se acepta ID desde texto para eludirlo |
| Compuestas | Valida el plan entero y nombres/períodos antes de admitir; cualquier ambigüedad descarta las otras partes | Respuesta única, un cargo, sin parcial falso; si una fuente falla devuelve error, no «sin datos» |
| Estimación |16F y cobertura histórica existentes | Sigue indisponible sin acreditación; no se implementó estimación nueva |

Los filtros básicos se escriben juntos (`tareas pendientes con prioridad alta`); cláusulas independientes pueden separarse con punto y coma/interrogativos. No se prometen todas las elipsis o conjunciones ambiguas. Typos solo en tokens de consulta, nunca corregir automáticamente nombres. Una sugerencia por distancia de una edición **no admite ni selecciona la tarea**. Texto de títulos/nombres se cita y neutraliza controles/bidi.

## Fuentes, consistencia y cuota

Se reutilizan las cinco herramientas, `RegistroHerramientasAsistente`, Captura17A y sus casos de uso/guardas/servicios. No se añadieron accesos amplios, permisos, tablas, rutas, herramientas de IA ni migraciones. No se escriben tareas/datos de negocio. El nuevo servicio de fechas es cálculo backend canónico, no cálculo del cliente.

La preparación dinámica lee resumen y hasta5 páginas de100 tareas. Solo resuelve nombres/conteos si acredita población completa y sin duplicados. Si supera500 o cambia la población, no convierte una página en totalidad. La salida muestra hasta20 coincidencias y aviso comprensible de recorte, **sin números de página ni metadatos técnicos**. Un listado nunca se presenta como progreso contable. No se agregan cifras de distintas páginas como nuevas métricas RF22.

Cada lectura tiene su instantánea y evidencia original. Se verifican todas y la guarda final antes de liberar; no se promete una única transacción SQL común a herramientas/páginas. El plazo15s impide pasos nuevos tras cierre; no cancela SQL ya iniciado. Cualquier fallo de fuente o revocación impide liberar la respuesta.

`POST /proyectos/:id/asistente/consultas` mantiene `{pregunta}` y200 `{respuesta:string}`. Orientación, nombre inexistente, ambiguo o período inválido→200 natural **sin reservar/cobrar consulta**. Antes y después se aplican JWT actual, acceso/espacio/flag y consentimiento explícito propio/versionado. El throttler sigue limitando incluso orientación sin cargo y aunque ya no haya saldo diario. No hay autoaceptación. Consulta admitida→un cargo compartido10/día, no por cláusula; fallo posterior a admisión conserva la política de cargo existente. La rama local no construye presupuesto remoto ni lee clave/tokeniza/envía al proveedor.

## Configuración reversible y efecto operativo

`registro-groq-privado.ts` relee ese JSON no secreto por petición. `egreso:false` deshabilita tanto fallback automático como gate de egreso; desconocida responde orientación sin cargo. Archivo ausente/inválido/campos extra→cerrado. Reversión: restaurar **solo** `egreso:true` tras autorización; además debe existir generación aprobada con `SAM_GROQ_EGRESO_APROBADO=true` y los prerrequisitos vigentes. No activa registro/custodia por editar el JSON. Si se arrancó una generación completa con egresoOFF, cambiar el archivo no eleva por sí solo la aprobación de esa generación.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
