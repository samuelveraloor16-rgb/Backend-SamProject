# Preparación parcial de cuarentena Groq — 2026-12-08

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno. IA **PARCIAL, pendiente de validación integral**. Los estados activos/desplegados descritos son históricos, no acreditación del estado actual; esta publicación no habilita egreso ni modifica gates OFF.

## Continuación posterior — desplegada y ensayo real confirmado (precedencia vigente)

Se integró el predicado de cuarentena a `reservar`, `ampliar` y al snapshot `consumo`, bajo los locks SQL existentes y el mismo reloj de PostgreSQL. El inicio más tardío que permite el fencing es `creadaEn + 15 s`; sobre ese límite conservador se suman los segundos configurados. Esta base evita inventar un despacho histórico. Un timestamp no finito bloquea. Las instancias leen de `asistente_politica_groq` una sola fila durable, default 300 y CHECK 300–86400; el rol de aplicación solo tiene SELECT. El script `configurar-groq-cuarentena-sandbox.cjs` actualiza la configuración bajo los mismos locks. La configuración no altera reservas, budgets o día original; EOF confirmado sigue liberando exclusión sin dar por conocido usage; 429 y bloqueo indefinido permanecen independientes. Tiempo transcurrido no demuestra fin remoto.

La migración aditiva `20261208190000_groq_cuarentena` se aplicó mediante guard del sandbox y locks exclusivos, sin modificar filas históricas: snapshot/huellas comparadas, dos filas preexistentes, cero fechas imposibles; SELECT app concedido y UPDATE no concedido. Worker recompilado con hash coincidente y reinicio IPC **<PID_ANTERIOR>→<PID_NUEVO>**, supervisor<PID_LOCAL> y PostgreSQL<PID_LOCAL> preservados. La configuración durable sigue usándose por el mismo launcher, sin cambiar clientes ni autenticación.

Pruebas finales: **5 suites/70 Jest PASS**, incluidas **15 pruebas SQL multiconexión** y pruebas adicionales TEMP, loopback y fencing; `tsc` y ESLint focal PASS; hash del JS compilado coincide con el worker desplegado. Fixture SQL compartido aislado prueba bloqueo a 299 s y admisión después, comparación exacta SQL 299/300, configuración compartida, rol app SELECT y rechazo UPDATE, carreras de admisión/cierre, timeout/crash simulado, rollback precommit, 429 superior a 300 e indeterminado, presupuesto y fencing. No demuestra crash real o pérdida posterior al commit; no se ejecutó DROP/DELETE sobre ledger público.

Además, dos pruebas estáticas del control sintético pasan y verifican marcador, preflight, consentimiento, no reintento y ausencia de escritura de contenido/credenciales. Estas no reemplazan una revisión de seguridad integral del harness.

Ensayo real autenticado autorizado: un único actor y proyecto nuevos sintéticos, distintos del actor anterior cuya credencial solo RAM ya se perdió. Registro201, proyecto201, consentimiento de prueba200 aceptado, métricas200 (proyecto vacío: total0, hechas0, pendientes de trabajo0 y progreso0), GET consumo200 y admisión posible. Solicitud por backend activo: **HTTP200**, respuesta no vacía que contiene cero; telemetría allowlist muestra dos envíos Groq, ambos **HTTP200** y usage válido, con `CONSULTA_OK`. Fechas UTC sanitizadas: primer envío <HORA_OPERATIVA_OMITIDA>, respuesta <HORA_OPERATIVA_OMITIDA>, usage <HORA_OPERATIVA_OMITIDA>; segundo envío <HORA_OPERATIVA_OMITIDA>, respuesta <HORA_OPERATIVA_OMITIDA>, usage <HORA_OPERATIVA_OMITIDA>; consulta OK <HORA_OPERATIVA_OMITIDA>. No se imprime respuesta, JWT, credenciales, IDs ni cuerpo. No se hizo retry; las dos llamadas son turnos de la misma consulta, no reintentos. El contraste de contenido se limita a presencia de cero; no verifica semánticamente cada frase generada.

El ensayo histórico registró una nueva reserva FINALIZADA y liquidación confirmada, sin alterar las huellas de filas previas ni asociar retrospectivamente la INCIERTA a una respuesta anterior. Importes, saldos, ventanas y conteos operativos se omiten; no son fixtures ni nueva validación. Credenciales y JWT permanecieron en RAM del proceso propio, cerrado después. Marcador y harness impiden repetir automáticamente el intento. Estos datos locales no acreditan el estado efectivo de la cuenta del proveedor.

## Historia: preparación previa no desplegada

El usuario seleccionó **300 segundos configurables** y aceptó expresamente el riesgo residual de solapamiento remoto después del plazo. También autorizó aplicar la política al historial sin modificar su cargo ni asociar retrospectivamente una respuesta a la reserva incierta. Esta autorización sustituye la necesidad de solicitar una decisión de cuarentena; no demuestra fin remoto.

## Estado real

**No implementado ni desplegado.** El worker existente sigue la política anterior de exclusión indefinida para una reserva incierta con `ejecucionPendiente=true`. El nuevo archivo `src/infraestructura/repositorios/cuarentena-groq.ts` es una referencia pura aislada, no importada por la admisión ni por el DTO, y no cambia la API ni la base. Sus cuatro pruebas unitarias pasan. No usarla como prueba de corrección de SQL, multiproceso o despliegue.

La referencia ensaya el límite 299/300 desde una fecha de despacho realmente disponible; para historia sin despacho considera, de forma conservadora y sujeta a validación del fencing de esa generación, `creadaEn + 15 s` como último inicio posible antes de sumar la cuarentena. Fecha ausente o inválida bloquea. El rango provisional ensayado 300–86400 s no está cableado a la configuración y requiere revisión en la integración. No crear una fecha de despacho falsa para el histórico ni modificar sus metadatos para hacerlo aparecer terminal.

## Evidencia de esta continuación

- Lectura histórica SELECT mediante guard del sandbox, sin modificar filas. Registros, importes y ventanas privados omitidos. Una coincidencia de importes no es un ID de correlación ni un snapshot SQL anterior. No se imputó la respuesta HTTP403 histórica a la reserva incierta.
- Jest: cuatro pruebas unitarias nuevas; nueve pruebas de contención SQL existentes en esquema fixture aleatorio, conexiones independientes, con verificación de huellas públicas: pasan. Las nueve prueban la política anterior, no el límite 300s.
- No se envió ningún nuevo POST de inferencia, no se creó una nueva identidad, no se tocó auth, ni se hizo DDL ni actualización del ledger público ni reembolso. La disponibilidad real de Groq y HTTP200 siguen sin acreditarse. No hay credenciales recuperables de la identidad sintética anterior en la evidencia disponible.

## Siguiente paso necesario

Integrar una base temporal durable del último despacho con compromiso previo y margen suficiente para el intervalo entre el registro y `req.end`; fallback histórico conservador verificable, fallando cerrado si faltan fechas. La configuración no secreta debe sobrevivir reinicios y ser idéntica o forzarse de forma segura entre instancias, por el launcher existente. Usar la misma condición SQL y reloj PostgreSQL bajo locks para ampliación, admisión y snapshot; preservar `noAdmitirAntes` incluso más allá de la cuarentena y el bloqueo indeterminado. Añadir pruebas SQL multiconexión incluyendo 299/300, historia, crash, commit, fencing, budgets, rates y ACL de rol app antes de aplicar DDL o reiniciar. Después, comprobar disponibilidad efectiva por backend autenticado y realizar el intento sintético autorizado únicamente tras esas verificaciones, conservando credenciales y JWT solo en RAM. No repetir una solicitud incierta.

`docs/orquestacion/ESTADO.md` y `DECISIONES.md` pertenecen al orquestador; esta nota comunica el estado sin modificarlos.
