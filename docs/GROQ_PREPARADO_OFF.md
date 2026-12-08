# GroqCloud Free / GPT-OSS20B — preparación OFF

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno. IA **PARCIAL, pendiente de validación integral**. Los estados activos/desplegados descritos son históricos, no acreditación del estado actual; esta publicación no habilita egreso ni modifica gates OFF.

## Diagnóstico local del HTTP 400 y telemetría futura (2026-12-08)

No se identificó incompatibilidad determinista que explique el 400 histórico. Revisión de construcción actual `proveedor-groq-chat.ts` y documentos oficiales: [referencia Chat](https://console.groq.com/docs/api-reference), [modelo GPT OSS 20B](https://console.groq.com/docs/model/openai/gpt-oss-20b), [tools locales](https://console.groq.com/docs/tool-use/local-tool-calling), [Structured Outputs](https://console.groq.com/docs/structured-outputs) y [errores](https://console.groq.com/docs/errors). Modelo declarado, 500 output frente al máximo 65536 y contexto131072, `reasoning_effort:low`, `include_reasoning:false`, `tool_choice:auto`, 5 funciones y `parallel_tool_calls:false` son coherentes con lo documentado; la primera llamada no envía `response_format`, y la final separa strict JSON de tools y streaming. El schema de tools usa objetos/anyOf del codec con validación interna; no se ha demostrado aceptación remota de todas sus ramas. El medidor local verifica hashes y mide Harmony/wire con margen, no prueba equivalencia del framing remoto; la telemetría histórica sí registra tokenización admitida. Groq documenta que una generación inválida de tool puede devolver 400 con `failed_generation`, pero esto es una posibilidad, **no evidencia de ese motivo histórico**. El cuerpo antiguo fue descartado y no puede recuperarse mediante esta telemetría.

Instrumentación nueva, no corrección del motivo remoto: exclusivamente ante **futuro HTTP400**, si JSON sin compresión y callback de diagnóstico presente, se lee en RAM hasta 8192 bytes y por hasta 300ms, subordinado al mismo deadline global. JSON truncado, excesivo, con claves duplicadas, tóxico o malformado falla cerrado. Solo se emiten etapas fijas: tipo exactamente `invalid_request_error` u otro, presencia de `failed_generation`, y `param` solo si coincide exactamente con allowlist de campos técnicos; si no, categoría OTRO. Nunca se registra ni transmite body, mensaje, `failed_generation`, parámetros arbitrarios, request ID, actores, pregunta, claves o valores. Un campo presente no demuestra que el diagnóstico proveedor sea verdadero; falta de evento no demuestra ausencia. Esta lectura es un cambio de diagnóstico best-effort sobre errores, sin retry, sin cambios en el 503 ni reglas de incertidumbre. Otros status/MIME/compresión siguen sin lectura diagnóstica; callback fallido no habilita éxito.

Pruebas: 5 suites/75 Jest PASS (loopback o dobles), incluyendo malicia, duplicados, tamaño, timeout, política que lanza, no retry y ausencia de fuga; reejecución focal 2 suites/37 PASS. TypeScript build aislado y ESLint focal PASS. Se copiaron únicamente cuatro JS compilados al build del host tras backup `.artifacts/groq-error-400-rollback`; `restart-worker` controlado conservó supervisor<PID_LOCAL>, PG<PID_LOCAL> y generación JWT, worker anterior<PID_ANTERIOR>→<PID_NUEVO>. GET sin JWT de consumo/consentimiento/espacios 401. SELECT guardado posterior: registros y ventanas privados omitidos. Sin inferencia, autenticación ni aceptación nueva, cambios de cuentas/ledger/cliente/Git. Una prueba con dobles no valida el proveedor ni el despliegue E2E; las nuevas etapas no se han observado todavía en una respuesta real.

Próxima prueba independiente solo cuando el cooldown haya vencido y GET propio indique admisión posible (sin garantía): persona real debe entrar en Android con su propia sesión, verificar su consentimiento vigente y elegir un **proyecto sintético ya existente y autorizado**, sin datos reales en pregunta ni datos del proyecto a transmitir; enviar una sola pregunta sintética sin retry. Si no hay proyecto/actor genuinamente sintético existente y autorizado, no improvisar ni crear cuentas/proyectos prohibidos: sigue bloqueada esa prueba. Ante timeout/503 detenerse; no solicitar JWT, credenciales ni clave por chat. Una cuenta sintética genuina preexistente puede aceptar aviso de prueba solo con autorización comprobada, nunca disfrazando un usuario real. El cooldown vencido no liquida reserva histórica ni autoriza repetir automáticamente la operación incierta. Orquestador mantiene ESTADO/DECISIONES.

## QA posterior al grant: HTTP 400 y reserva incierta (2026-12-08)

La última operación autenticada registrada, agrupada por UUID interno y tiempo, comenzó **<HORA_OPERATIVA_OMITIDA>** y terminó **<HORA_OPERATIVA_OMITIDA>**. Secuencia: `INICIO → JWT_OK → IDENTIDAD_OK → ACCESO_OK → CONSENTIMIENTO_VIGENTE → CONFIG_EGRESO_OK → PRECONDICIONES_OK → CUOTA_OK → TOKENIZACION_INICIO → TOKENIZACION_OK → TOKENIZACION_ADMITIDA → EGRESO_CONTROL_INICIO → ENVIO_INICIADO → HTTP_400 → HTTP_POLITICA_RECHAZADA → TRANSPORTE_ERROR → EGRESO_ERROR → CONSULTA_503`. El estado HTTP 400 fue observado por el transporte hacia Groq; la política rechaza todo status distinto de 200. El transporte descarta deliberadamente el cuerpo de error, por lo que **no se conoce la causa concreta del 400**, y no cabe afirmar error de modelo, schema, cuenta o credencial. `ENVIO_INICIADO` significa `req.end` local, no prueba aislada de recepción; `HTTP_400` acredita que se recibió un status, no procesamiento ni usage. Telemetría best effort, sin datos de usuario ni contenido: ausencia de eventos no es prueba absoluta de ausencia de ejecución. La operación anterior de <HORA_OPERATIVA_OMITIDA> terminaba `CUOTA_ERROR`; son fallos en etapas distintas.

SELECT histórico bajo guard del sandbox: se observaron reservas finalizadas e inciertas. Importes, saldos, timestamps y huellas de entorno se omiten de esta versión pública; no son fixtures ni evidencia nueva. La asociación con operaciones fue temporal, no por ID correlacionado. Una INCIERTA conserva cargo y puede bloquear admisión durante la ventana definida por la política; su vencimiento no prueba liquidación ni autoriza reintento. No se cambió ledger ni se reembolsó.

Estado del supervisor consultado: registro/egreso activos, supervisor<PID_LOCAL>, worker<PID_LOCAL>, PG<PID_LOCAL>; privilegios efectivos SELECT/INSERT/UPDATE del rol de aplicación en las tres tablas confirmados. `CUOTA_OK`, tokenización y primer envío ya llegaron más lejos que el grant anterior; no acreditan éxito de herramientas ni respuesta final. Tests focales offline proveedor/HTTPS/vista compacta: **3 suites, 60 tests PASS**, con dobles, no validan respuesta remota. Sin acceso directo a custodia DPAPI, claves, JWT o payload real; sin cambio de código ni contrato, reinicio o inferencia adicional. No existe fixture sintético autorizado acreditado que permita un POST autenticado sin crear cuentas/datos prohibidos; además el cooldown vigente y la instrucción de no repetir una operación incierta impiden efectuarlo ahora. El usuario debe conservar su aceptación y credenciales bajo su control. Siguiente diagnóstico exige evidencia segura de la razón del 400 y una decisión explícita posterior sobre una nueva prueba independiente, respetando incertidumbre/cooldown; no inferir que el transcurso del cooldown confirma liquidación o autoriza reintento automático. ESTADO/DECISIONES corresponden al orquestador.

## Segundo QA Android: permisos del rol de aplicación (2026-12-08)

Telemetría histórica cerrada: una operación autenticada alcanzó JWT_OK, IDENTIDAD_OK, ACCESO_OK, CONSENTIMIENTO_VIGENTE, CONFIG_EGRESO_OK y PRECONDICIONES_OK y terminó CUOTA_ERROR/CONSULTA_403. No consta evento posterior de tokenización/egreso para esa correlación; la ausencia en un registro best effort no prueba el resultado remoto. La comparación SELECT histórica no descarta commits inciertos. Timestamps y registros operativos omitidos.

Reproducción directa independiente con la **misma conexión de rol aplicación** al sandbox verificado: el mismo `LOCK TABLE ... SHARE ROW EXCLUSIVE` de `bloquear()` fallaba en ambas operaciones de cuota y presupuesto con SQLSTATE 42501. El rol carecía de SELECT/INSERT/UPDATE en las tres tablas de cuota/presupuesto; consentimiento sí tenía permisos. `consumo()` usa el mismo bloqueo, por lo que también fallaba con esos permisos, aunque no hay trazas de GET que acrediten el resultado HTTP del dispositivo. El error observado de admisión es consistente con esta causa reproducida; sin subetapas de SQL en el evento histórico no se asegura qué sentencia concreta produjo aquel CUOTA_ERROR.

Tras validar sysid<IDENTIDAD_CLUSTER_LOCAL>/OID<OID_LOCAL>/samproject_expo/55432, se aplicó en transacción únicamente `GRANT SELECT, INSERT, UPDATE ON TABLE public.cuotas_asistente_diarias, public.asistente_tokens_dia_local, public.asistente_reservas_local TO samapp_expo`. No DELETE, roles globales, migración ni cambios de filas/cuentas/consentimientos. PostgreSQL aplica grants a conexiones existentes: **no se reinició worker**, evitando interrupción innecesaria; supervisor<PID_LOCAL>/worker<PID_LOCAL>/PG<PID_LOCAL> y JWT se conservan. No se otorgó permiso de purga DELETE. Los mismos locks y el FOR SHARE de consentimiento pasaron con rol app; el método `PrismaPresupuestoLocal.consumo()` del build real, PrismaPg y rol app sobre identidad sintética inexistente devolvió DTO v2, sin escribir ni conectarse al proveedor. Jest opt-in `harness/groq-grants-app.spec.cjs`: 2/2 PASS, identidad guardada; primer comando Jest falló por quoting de JSON, corregido. Este test no reserva ni prueba el POST completo.

Estado de control indica gates registro/egreso activos, no prueba que una petición llegue a Groq; DNS y TLS verificado a api.groq.com correctos, sin HTTP, clave ni inferencia. GET espacios/consentimiento/consumo sin JWT 401; Metro 200 y Vite login 200. Listeners 3007/55432/8081/5173/8443 PID<PID_LOCAL>/<PIDS_RELACIONADOS>. No hubo prueba HTTP autenticada ni respuesta 200 real Groq después del grant: requiere QA voluntario del usuario, usando proyecto/pregunta sintéticos y su propia aceptación vigente; no reintentar automáticamente ante incertidumbre. La validez de todas las etapas posteriores del POST, resultado proveedor y paridad tres clientes quedan pendientes. ESTADO/DECISIONES son del orquestador.

## Revisión focal de telemetría y carrera de retirada

El host activo registró realmente un POST sintético sin JWT como 401 y par correlacionado `INICIO/JWT_RECHAZADO`; validación de salida por whitelist solo campos `v,id,fecha,etapa`, sin imprimir IDs o contenido. No se hizo login, aceptación, inferencia ni SQL/ledger. Telemetría ampliada: guard JWT, identidad/acceso/flag, consentimiento, gate de egreso, cuota, tokenización y rechazo, fencing/`req.end`, HTTP 200/400/401/403/404/429/500/503 u OTRO, política HTTP, error transporte, parse JSON, uso válido/inválido/exceso/registro local y estructura. Solo etapas literales cerradas, sin cuerpos, valores usage, IDs de usuario/proyecto, claves, headers o errores. Runtime también rechaza etapas fuera de whitelist. Best effort con tope aproximado1MiB; evento ausente no prueba ausencia de ejecución y no registra necesariamente fallos antes del guard, configuración de arranque, proceso caído ni eventos descartados. `HTTP_200` no garantiza parsing, `USAGE_REGISTRO_OK` no prueba liquidación DB, `ENVIO_INICIADO` no prueba recepción. UUID es interno, no aparece en API y no permite identificar al usuario; concurrencia puede impedir correlación con un intento concreto.

Revisión de concurrencia: `SELECT FOR SHARE` se mantiene en la transacción mientras el callback síncrono inicia transporte e invoca `req.end`, antes de retornar para commit. Si el retiro gana y queda confirmado antes de esa selección, no se invoca `req.end`; si la selección gana, retirada espera al cierre de transacción. Prueba doble verifica `begin → lock → end → commit`; otra cubre revocación anterior al siguiente envío. El envío real de bytes/DNS/TLS puede ocurrir después del commit y de la respuesta de retirada; no se promete cancelación de petición ya encolada, recepción remota ni prueba de carrera SQL multiconexión. No se alteró política de cuota ni ledger.

Reinicio aislado: supervisor<PID_LOCAL> y PG<PID_LOCAL> conservados, worker<PID_LOCAL>; generación JWT conservada. GET espacios/consumo/consentimiento401 sin JWT; listeners3007/55432/8081/5173/8443 activos. Build anterior con consentimiento en `.artifacts/groq-telemetria-rollback`. 7 suites / 74 Jest PASS con dobles (incluye guard y callback con HTTPS simulado, sin red externa), typecheck y ESLint focal PASS; primer test de transporte doble falló porque fixture no emitía Buffer/complete, luego corregido. No QA real ni respuesta Groq nueva; causa histórica sigue indeterminada. ESTADO/DECISIONES para orquestador.

## Consentimiento persistente desplegado en sandbox — precedencia vigente

Implementado y desplegado con worker aislado: consentimiento JWT propio y versión vigente, consulta/aceptación/retiro explícitos, comprobación antes de reserva y `FOR SHARE` bajo fencing antes de cada despacho. El bloqueo serializa retiro/despacho, sin cancelar transporte ya iniciado. Error de persistencia falla cerrado; body anterior no acredita consentimiento. Contrato exacto y transición en §22.5. La migración focal creó tabla vacía y grants mínimos al rol app tras comprobar identidad `<IDENTIDAD_CLUSTER_LOCAL> / 24577 / samproject_expo / 55432`; sin datos ni aceptaciones insertados. Snapshot no secreto `.artifacts/consentimiento-groq-preflight.json` registra precondición y conteo; copia de build previo `.artifacts/groq-consentimiento-rollback` no contiene claves. No restaurar ese build mientras el egreso permanezca habilitado: reactivaría el flujo anterior sin consentimiento persistente.

Reinicio solo worker por control existente: supervisor<PID_LOCAL>, PG<PID_LOCAL> y generación JWT preservados; worker nuevo<PID_LOCAL>. GET consentimiento/consumo y espacios respondieron401 sin JWT, no E2E autenticado. Metro17140/Vite17780/HTTPS14836 sin reinicio. Ledger SELECT posterior preservado; registros y saldos privados omitidos. No se aceptó aviso por nadie, no inferencia ni prueba remota. La causa del 503 anterior sigue indeterminada.

Telemetría futura best-effort en `private/groq-etapas.jsonl`, con UUID aleatorio por consulta y etapas fijas de consentimiento, precondiciones, cuota, tokenización, respuesta HTTP clasificada y resultado; nunca preguntas, usuario, token, claves ni bodies. Se omiten errores crudos; 1 MiB aproximado detiene escritura, sin rotación. Ausencia de eventos no acredita falta de ejecución, ni prueba uso o refund. La telemetría no recupera eventos anteriores descartados por Stream.Null.

Pruebas focales: 7 suites / 52 Jest PASS con HTTP/JWT ficticios, control de cuota y revocación dobles, proveedor/transporte dobles; no demuestran contención PostgreSQL multiconexión ni E2E real. Typecheck y ESLint focal PASS, build aislado PASS. El primer intento de suite nueva tuvo4 fallos por JWT fixture sin expiración; corregido el fixture, ejecución final PASS. Prisma raw SQL usa la tabla migrada, sin regenerar cliente ni modificar auth. ESTADO/DECISIONES raíz corresponden al orquestador.

## QA Android 503 y cambio de consentimiento — diagnóstico parcial, sin despliegue

El control histórico reportó registro/egreso habilitados y worker activo; no acredita salud del proveedor. SELECT guardado observó una reserva FINALIZADA coincidente por importes, no por ID correlacionado, con el ensayo anterior. Identidades, importes y saldos operativos omitidos. No atribuirla al intento Android ni inferir que la ausencia de otra fila excluya fallos o commits inciertos. No se cambió ledger ni se emitió consulta.

El custodio del servidor documentado envía stdout/stderr a Stream.Null; no se dispone de telemetría histórica de operación, tokenización, HTTP o respuesta Groq correlacionada con el QA. La causa exacta del 503, si se intentó egreso y cualquier respuesta o consumo remoto permanecen **indeterminados**. No atribuir el síntoma a proveedor, credencial, autorización, cuota o tokenizer por conjetura. No se consultó clave ni payload privado, ni se accedió a auditoría. Sin un actor sintético con consentimiento auténtico, no se efectuó E2E remoto ni se aceptó política por otra persona.

Se comunicó una **propuesta no implementada** de interfaz de consentimiento persistente en contrato §22.5. Pendientes reales: implementar y probar persistencia, validación actor/versión y revocación serializada por egreso, migración mínima en sandbox y rollout coordinado; el comportamiento desplegado anterior de aceptación por petición permanece sin cambios. No se reinició ningún servicio ni se migró PostgreSQL. `ESTADO.md` y `DECISIONES.md` superiores corresponden al orquestador.

## Activación LAN completada — PRECEDENCIA VIGENTE (2026-12-08)

El usuario autorizó expresamente cierre/arranque limpio **incluido PostgreSQL sandbox** y restauración si fallaba. Se resolvió el bloqueo anterior, no se aplicó el patch del launcher localhost:3000. **Backend IA registrado y activo en `http://<IP_LAN_LOCAL>:3007/api/v1`**; no equivale a una consulta real de usuario completada ni a publicar el aviso en clientes. El título histórico del archivo se conserva para continuidad.

### Despliegue y proceso único

- Supervisor anterior14296 cerró por su IPC existente: worker<PID_LOCAL>→`app.close()`→PG<PID_LOCAL> con `pg_ctl -m fast` al final. Después del ACK se verificaron ausentes los tres PIDs y los listeners3007/55432; Metro/Vite/HTTPS continuaron vivos. Solo entonces se retiró el control privado obsoleto del supervisor ausente; no se borró `postmaster.pid` ni se utilizó terminación forzada.
- Supervisor nuevo **18580**, PG **<PID_LOCAL>**, primer worker **<PID_LOCAL>**, custodio PS<PID_LOCAL>. Arranque detached persistente, sin timeout de vida. Posterior `restart-worker` REAL cerró Node<PID_LOCAL>/PS<PID_LOCAL> y abrió **Node<PID_LOCAL> / PS<PID_LOCAL>**, con PG<PID_LOCAL> sin reinicio. ACK `closed/appCloseResolved` y salida del broker preceden al nuevo hijo; PID real, ejecutable y parentesco Node→PS→supervisor verificados. Ningún segundo Nest ni scheduler habilitado.
- **JWT rotó en el arranque completo**, como ya hacía el launcher: las sesiones móviles de la generación anterior necesitan reautenticarse. No se extrajo JWT de RAM ni se persistió; el reinicio aislado reutiliza el mismo diccionario de generación en memoria. Sin cambios a claims/algoritmo/guardas/tokenVersion, passwords/TOTP/cuentas o clientes.
- Configuración persistida **no secreta** `.expo-go-sandbox-b679e217/mvp-groq-launch.json`: `{"version":"groq-lan-v1","habilitado":true,"egreso":true}`. Parser estricto; ausencia o `false/false` conserva OFF por defecto. Los gates se cargan al iniciar supervisor; editar el JSON no altera el proceso ya cargado. Sin `.env`, banderas globales, bypass de privacidad o secretos en configuración. Para aplicar otro JSON se requiere cierre/arranque completo; `restart-worker` por sí solo conserva configuración de esa generación.
- `scripts/groq-lan-child.cjs` adapta el lifecycle existente al custodio PS y único entrypoint fijo `groq-servidor-fijo.cjs`. Pipe privado aleatorio/autenticado **solo handshake/cierre**, nunca claves/JWT/DB. Padre perdido cierra stdin de vida; host cierra app. Custodia existente `%LOCALAPPDATA%\SamProject-GroqCustodia\secrets\groq-api-key.dpapi` realmente usada **solo por mecanismo DPAPI autorizado**: preflight→ACL/CurrentUser→child-env RAM allowlist del Node fijo; stdout/stderr a Stream.Null, copias/BSTR limpiadas. No se abrió/descifró desde OpenCode ni se imprimieron clave/ciphertext/env. No se solicitó otra clave.
- Mismo AppModule/auth/pipeline en build aislado `.artifacts/groq-cierre/src`, más módulo Groq preparado. Prerrequisitos/aviso siguen obligatorios. No se aplicó el patch ajeno `groq-integrar-native-console.patch` ni se modificaron dist activos previos/main/AppModule.

### Identidad y mínimos privilegios

Preflight detectó `data_directory` denegado **SQLSTATE42501** para `samapp_expo`; `pg_control_system` y endpoint sí permitidos. No se concedió ningún privilegio. `verificarConexionAplicacion` comprueba sysid/OID/db/host/puerto **en la conexión Prisma real**, y el loader/guard bootstrap existente verifica DATA en otra conexión READ ONLY; ambas deben dar el mismo `pg_postmaster_start_time()`. Guard vuelve a comprobar destino antes de cerrar. Fuera del sandbox o postmaster distinto falla cerrado. No migraciones/DDL/cambios de trust ni datos de negocio.

SELECT histórico antes/después verificó identidad del sandbox, nunca clúster principal, y preservación del ledger. Identidad física, importes, saldos y filas reales omitidos. No fue auditoría integral de negocio ni reconstrucción del intento anterior.

### HTTP y alcance de la evidencia

| Comprobación REAL, sin JWT | Resultado |
|---|---|
| GET `/api/v1/espacios`, GET `/api/v1/perfil` |401 |
| GET `/api/v1/asistente/consumo` |**401, ya no404** |
| POST `/api/v1/proyectos/:id/asistente/consultas`, sin aceptación |**401, ya no404**; guard antes de body |
| Vite `/login`, `/espacios`, `/demo` |200 |
| Metro `/status`, `/` manifest |200 |
| HTTPS8443 `/operacion`, `/api/v1/operacion/sesion` con Fetch Metadata completo |200 /401; CA explícita y TLS verificado |

Snapshot final saneado **<TIMESTAMP_OPERATIVO_OMITIDO>** en `.artifacts/groq-lan-activation.json`: solo estados/PIDs/identidad pública/importes, sin cuerpos de respuestas, tokens ni secretos. Listeners verificados de nuevo tras varias llamadas de herramienta; servicios siguen detached activos.

Un sondeo exploratorio a `/auth/me` dio404 porque no es una ruta de ese contrato; la guarda móvil se comprobó en `/perfil` y `/espacios`. HTTPS no necesitó renovación, CA ni confianza nuevas; Admin persistente se recuperó tras el breve cierre PG. Esto no acredita sesión administrativa autenticada.

POST autenticado exige `{pregunta,aceptacion:{version:"groq-aviso-v1.0",acepto:true}}`, autorización de usuario/espacio/proyecto/flag, validación **antes de cuota/egreso** y revalidación antes de envío. GET devuelve solo consumo del actor JWT actual, sin selector de usuario. DTO `groq-por-llamada-v2` y snapshot real de admisión local ya desplegados: `proveedorActivo`=configuración de egreso, **no salud Groq**; `invocacionDisponible` no garantiza futura admisión. Reserva2650 incremental, input2150/output500,3llamadas/15s,10consultas/20kusuario/150kglobalUTC,30RPM/1000RPD/8000TPM/200000TPD/concurrencia1 intactos; cinco tools solo lectura, métricas backend y estimación no acreditada intactas.

**No se mintió token de ninguna cuenta existente** ni se solicitó password/TOTP: no había actor técnico vivo inequívocamente designado con credencial autorizada. GET200 autenticado/POST400 privacidad/503 fallback se verificaron **solo en Nest aislado con JWT y actor técnicos ficticios en RAM**, no contra cuentas reales. No nueva inferencia remota ni datos de usuario enviados. Ensayo sintético previo aprobado sigue siendo la evidencia remota; este arranque acredita custodia/composición/rutas, no salud actual de Groq ni una respuesta end-to-end del usuario. Publicación/aceptación móvil, historial, TOTP/login real y coherencia tres clientes no probados.

### Pruebas focales ejecutadas

- **74 casos únicos PASS en11suites, en lotes distintos**, no suite global: host12,lifecycle6,registro5,aviso7,LAN lifecycle7,identidad SQL2,disponibilidad10,JWT11,TOTP7,HTTP aislado5,proveedor timeout/deadline2 (29 casos ajenos omitidos en ese archivo). Hay reejecuciones focales; no sumarlas otra vez. Nuevos:14casos LAN/identidad/HTTP.
- LAN fixture utiliza DPAPI real **solo con clave ficticia en Temp/opencode**, Node fijo con NestDOBLE y canal Windows real:2inicios/2cierres serializados. No SQL/red proveedor en ese fixture. SQL identidad son SELECT-only con rol app real y guard; sin tablas TEMP/DDL/datos de negocio. HTTP usa actor/JWT/puertos de cuota y proveedor ficticios, guardas y controladores reales; comprueba401/400/200/503, tokenVersion viejo y rechazo de selector de tercero. TOTP7 exclusivamente offline.
- Incidencias resueltas antes de entregar: tipos del nuevo fixture incompletos (sin ejecución de esos tests hasta corregir); timeout histórico5ms podía agotarse antes del transporte por carga CPU, produciendo señal undefined. Los dos tests de tiempo ahora usan reloj Jest controlado; **no se ampliaron deadlines ni cambió proveedor productivo**. Prueba final2/2PASS. Typecheck, ESLint5TS afectados, sintaxis CJS/ASTPS y build aislado exit0.

### Operación desde Backend y recuperación

```powershell
# Estado y reinicio SOLO worker: conserva PG y generación JWT en RAM.
node .expo-go-sandbox-b679e217/mvp-private-control.cjs status
node .expo-go-sandbox-b679e217/mvp-private-control.cjs restart-worker
# Cierre completo autorizado: IPC -> app.close -> pg_ctl fast ÚLTIMO.
node .expo-go-sandbox-b679e217/mvp-private-control.cjs stop
# Verificar ausencia3007/55432 y de PIDs propios antes del próximo inicio.
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in 3007,55432 }
# Solo después de cierre confirmado, inicio detached del MISMO launcher LAN:
$backend=(Get-Location).Path
$entry=Join-Path $backend '.expo-go-sandbox-b679e217\mvp-private-lan.cjs'
Start-Process -FilePath (Get-Command node.exe -CommandType Application).Source -ArgumentList ('"'+$entry+'"') -WorkingDirectory $backend -WindowStyle Hidden -RedirectStandardOutput (Join-Path $backend '.expo-go-sandbox-b679e217\private\mvp-launch.stdout.log') -RedirectStandardError (Join-Path $backend '.expo-go-sandbox-b679e217\private\mvp-launch.stderr.log')
node .expo-go-sandbox-b679e217/mvp-private-control.cjs ready
node scripts/verificar-ledger-ensayo.cjs
```

No iniciar con control/PID/listener anterior activo. Nuevo supervisor elimina su propio control al cerrar; no borrar marcadores ajenos o `postmaster.pid`. El reinicio completo rota JWT; no guardar el secreto para evitarlo. Config ausente/OFF reutiliza worker sandbox anterior y restaura API previa sin rutas IA. **Rollback real no fue necesario ni ensayado**: despliegue y reinicio aislado exitosos. Backups focales no secretos en `.artifacts/groq-lan-rollback/`; si un arranque falla, primero acreditar cierre/identidad/listeners y recuperar API previa con configuración `false/false`, sin reintentos duplicados, sin killPG ni tocar datos. Si falta control pero PG sigue propio, no iniciar otro supervisor encima: cerrar host por su padre/canal acreditado y, solo al final, `C:\PostgreSQL\bin\pg_ctl.exe -D .expo-go-sandbox-b679e217\postgres-data -m fast -w stop` tras verificar PID/DATA/sysid. Recuperación URI móvil `http://<IP_LAN_LOCAL>:3007/api/v1`; HTTPSAdmin `https://localhost:8443/operacion`.

Sin Git, clientes, cuentas, auth ni infra nueva. **ESTADO.md/DECISIONES.md raíz: actualización corresponde al orquestador**, con estos hechos sustituyendo el bloqueo PG anterior. Las secciones inferiores son historial superado en todo lo incompatible con esta activación.

## Reanudación: fencing de identidad preparado; activación aún bloqueada

Se inspeccionaron fuentes y procesos actuales: sigue ejecutándose supervisor antiguo PID<PID_LOCAL>, worker PID<PID_LOCAL> y PG PID<PID_LOCAL>. El supervisor vivo no carga los cambios de lifecycle en disco; no ofrece traspaso ni reinicio de worker aislado. La caída del worker provoca cierre del PG bajo ese supervisor. No existe mecanismo acreditado para transferir la generación JWT sin extraer secretos o crear otra generación. Por ello **no se intentó cierre, traspaso ni arranque**, no se aplicó patch del launcher ajeno y Groq no está activo. Una transición con parada de PG no está autorizada; tampoco se afirma que sea la única alternativa posible. La adaptación DPAPI→LAN y un traspaso seguro siguen pendientes, sin procedimiento real probado.

Refuerzo exclusivamente en fuente futura `mvp-worker-lifecycle.cjs`: al recibir `ready`, exige PID anunciado igual al PID del hijo y verificación de propiedad antes de aceptarlo; si falla mantiene la referencia del hijo e impide duplicarlo. Dos regresiones con procesos ficticios, más cuatro tests preexistentes del mismo archivo: **6/6 PASS**, sin PG/Nest real; no certifican traspaso ni lifecycle del proceso vivo. El DTO corregido y sus pruebas constan en la sección siguiente; no se reescribieron ni repitieron. No hubo cambios de auth, cuentas, clientes, clave real, DPAPI, gates ni inferencia.

Verificación real actual: HTTPS con CA explícita `/operacion` 200 y `/api/v1/operacion/sesion` 401 con Fetch Metadata completo; una primera petición sin `sec-fetch-dest` dio 403 correctamente. Vite `/login` 200, Metro `/status` 200, API móvil `/espacios` 401; GET consumo y POST consulta IA **404**, no 401. SELECT de guard existente verificó identidad de sandbox y ledger (registros privados omitidos); no demuestra auditoría integral de datos. Listeners: 3007 PID<PID_LOCAL>, 55432 PID<PID_LOCAL>, 8081 PID<PID_LOCAL>, 5173 PID<PID_LOCAL> y 8443 PID<PID_LOCAL>; sin reinicio, por tanto sesión JWT no cambiada en este bloque. TOTP real y coherencia entre clientes no probados; pruebas TOTP anteriores solo offline. ESTADO y DECISIONES raíz corresponden al orquestador.

## Continuación autorizada: lifecycle y disponibilidad preparados, no desplegados

Se continuó sin interrumpir el backend vivo ni PG. `mvp-worker-lifecycle.cjs` administra exclusivamente el worker: cierre IPC con confirmación, espera `close` (no solo `exit`, para drenar IPC), reinicio serializado, verificación del PID propio, sin iniciar un segundo hijo si el cierre falla o expira y recuperación explícita. La fuente `mvp-private-lan.cjs` ahora conserva en memoria la generación JWT/DB creada al arranque, acepta `restart-worker` autenticado y valida 401 y bindings de worker/PG antes de declarar activo; salida inesperada del worker deja PG vivo. `mvp-private-control.cjs` reconoce el comando. **Estos son cambios en disco, no en el supervisor PID<PID_LOCAL> ya cargado**. El `stop` integral de la nueva fuente conserva el comportamiento de cierre PG: no usarlo en este turno. Pruebas con procesos Node ficticios, sin PG ni Nest, cubren reinicio, generación ficticia igual, timeout, recuperación explícita y concurrencia; no acreditan el supervisor Windows real ni traspaso.

No existe comando IPC de traspaso ni reinicio aislado en el proceso original cargado. Cerrar su worker desencadena el `stop` viejo que apaga PG; terminar el supervisor no garantiza preservación de PG/hijos ni permite recuperar JWT y sería una terminación forzada no acreditada. No se intentó. El launcher DPAPI preparado exige 127.0.0.1:3000 y pipe de vida, mientras el worker LAN requiere 3007 e IPC `ready/closed`; **la integración DPAPI/worker/host LAN sigue pendiente**. No se aplicó el patch de launcher diferente, no se activaron gates ni se inició un segundo Nest. Siguiente trabajo: adaptar y probar el trayecto fijo DPAPI→worker LAN y su handshake/cierre, y una transición segura verificable desde el supervisor vivo sin apagar PG; no se puede afirmar que cambiar archivos actualice memoria del proceso. Un supervisor nuevo recrearía JWT salvo transferencia legítima diseñada y verificada, no prometer sesiones.

Corregido consumo privado preparado: conserva OFF por defecto; con gates abiertos, `proveedorActivo` indica configuración de egreso, no salud Groq; `invocacionDisponible` es snapshot de **admisión inicial local** (bolsas, ventanas, concurrencia e incertidumbre bajo locks), nunca permiso por proyecto, garantía de aceptación futura, continuidad del servicio ni disponibilidad remota. Motivos `PROVEEDOR_OFF`, `PRESUPUESTO_AGOTADO`, `ADMISION_LOCAL_POSIBLE`, `ADMISION_LOCAL_NO_DISPONIBLE`. Se revalida todo al solicitar y antes del envío. Ninguna clave se lee para GET. SQL fallido →503; el actor/espacio y aceptación siguen comprobados por POST. GET real sigue 404 y esta semántica no está desplegada.

Pruebas focales: 4 suites/26 Jest PASS con workers ficticios, DTO, aviso y gates; 1 test adicional SQL real PASS en tres tablas TEMP aisladas, 14 omitidos por filtro, snapshot público igual; SELECT final confirma ledger histórico (registros privados omitidos) e identidad sandbox. Primer intento de suite lifecycle 24/25 falló por carrera `exit`/mensaje IPC; se corrigió a `close`, ejecución final 26/26. Typecheck, ESLint focal, sintaxis CJS y build aislado exit0. No clave real/DPAPI/egreso remoto ni datos reales enviados; no modificar cuentas/auth/clientes/Git. GET consumo y POST consulta reales 404; espacios401; Metro status200; Vite login/espacios/demo200; HTTPS CA explícita operación200 y sesión401. PIDs sin cambios: supervisor<PID_LOCAL>/worker<PID_LOCAL>/PG<PID_LOCAL>/Metro17140/Vite17780/HTTPS14836. No login real TOTP ni coherencia tres clientes acreditados. ESTADO/DECISIONES raíz al orquestador.

## Activación controlada solicitada: bloqueada sin interrumpir servicios

El usuario informa `GUARDADA_DPAPI` y `GROQ_HOST_PREFLIGHT_OFF_SIN_NEST_DPAPI_SQL`; no se inspeccionó ni descifró la custodia real. Se autorizó activar Groq, pero **no se activó**: el proceso real en 3007 es `mvp-local-worker.cjs` PID <PID_LOCAL>, hijo del supervisor `mvp-private-lan.cjs` PID <PID_LOCAL>. El patch preparado afecta otro launcher y host, ligados a 127.0.0.1:3000 y un pipe de vida distinto, no al worker LAN/IPC actual. El supervisor vivo solo ofrece `status`/`stop`; su `stop` cierra tanto el worker como PostgreSQL iniciado por él, y la salida imprevista del worker también desencadena `stop`. Su arranque exige PG y puertos libres y ausencia de marcador de control. Alterar archivos en disco no modifica el supervisor ya cargado; matar el worker, aplicar el patch de otro launcher o iniciar un segundo Nest no constituye un reinicio seguro que preserve PG ni el JWT. La alternativa de adaptar lifecycle/IPC para conservar PG y acreditar recuperación no está implementada ni probada. Se detuvo el intento antes de afectar el servicio: sin patch de launcher, gates, DPAPI, migraciones, egreso o cambio de datos; no se hizo ensayo remoto adicional.

GET `/api/v1/asistente/consumo` y POST `/api/v1/proyectos/:id/asistente/consultas` retornaron **404** en el host real, no 401: rutas aún no registradas. El contrato de consentimiento sigue preparado, no desplegado. El DTO de consumo de `prisma-presupuesto-local.ts` fija `proveedorActivo:false` e `invocacionDisponible:false`; debe corregirse y probarse con los gates reales antes de declarar disponibilidad. La UI móvil/aviso no está publicada. `estimar_termino` sigue `COBERTURA_NO_ACREDITADA`.

Comprobación SELECT-only mediante guard: identidad sandbox verificada 127.0.0.1:55432/OID<OID_LOCAL>/sysid<IDENTIDAD_CLUSTER_LOCAL>; ledger histórico (registros privados omitidos); no se reintentó ni alteró. Pruebas locales: aviso y host **19/19**, TOTP de seguridad **7/7**; tsc noEmit, ESLint focal y build aislado `.artifacts/groq-cierre` exit0. Primera ejecución host: 18/19, fallo por expectativa de mensaje anterior; se actualizó solo el test al código sanitizado actual `CUSTODIA_HOST_GENERACION_NO_DISPONIBLE`, luego 19/19. Los dobles y test TOTP no acreditan uso real de proveedor ni TOTP de ninguna cuenta.

Servicios conservados: 3007 PID<PID_LOCAL>, PG<PID_LOCAL> PID<PID_LOCAL>, Metro8081 PID<PID_LOCAL>, Vite5173 PID<PID_LOCAL>, HTTPS8443 PID<PID_LOCAL>. HTTP real móvil espacios 401; Metro status/manifest 200; Vite login/espacios/demo 200; HTTPS Node con CA explícita y verificación TLS activa `/operacion` 200 y `/api/v1/operacion/sesion` 401 con Fetch Metadata; sin headers adecuados devuelve 403. Primer intento curl con esa CA devolvió error TLS60; no se deshabilitó verificación, Node verificó correctamente. No se ejecutó login real ni se probó coherencia entre clientes. ESTADO/DECISIONES raíz corresponden al orquestador.

## Resolución del bloqueo preprompt — ubicación dedicada fija vigente

**Causa histórica antes de cambiar ubicación, sin abrir contenido ni DPAPI real:** el contenedor previo no pertenecía al SID activo y tenía ACL heredada; el directorio y archivo de secreto estaban ausentes. El diagnóstico rechazó el propietario antes de Read-Host, sin crear carpetas; el catch ocultaba esa causa. La solución conserva validación de propietario/ACL, no relaja DPAPI. Versión del equipo y detalles de ACL local omitidos; no se atribuye autoría ni antigüedad de esos metadatos.

**Solución implementada:** nueva ubicación fija `%LOCALAPPDATA%\SamProject-GroqCustodia\secrets\groq-api-key.dpapi`, fuera de la carpeta conflictiva. Directorio dedicado, subdirectorio y archivo se crean con propietario SID activo y ACL protegida exclusiva desde creación; siguen pins de ancestros, rechazo reparse, creación exclusiva y sustitución atómica. No se exige ACL de custodia al contenedor antiguo porque ya no contiene la nueva custodia. **No se tocó su propietario, ACL, hijos ni contenido; ya no se requiere takeown/icacls ni reparación manual.** Esta solución sustituye la recomendación anterior de reparar ese contenedor.

Una sola definición de ruta en `GroqPrivateStore`, compartida por Guardar/Sustituir/Eliminar, ProbeOFF y host real preparado. Sin rutas por argumentos/entorno ni fallback. Antes de crear nueva custodia, y de nuevo antes de escribir/leer/borrar, comprueba **solo metadatos de la ruta legacy exacta**: si existe `SamProject\secrets\groq-api-key.dpapi`, devuelve `CUSTODIA_LEGACY_EXISTENTE_NO_MIGRADA` antes del prompt y sin crear nueva carpeta. No escanea, lee, descifra, migra ni elimina ese archivo. Reparse/estructura legacy inválida también se rechaza explícitamente, sin seguir enlaces. Si hubiera legacy, no se sobrescribe ni elige silenciosamente la otra copia; requiere resolución local separada preservando el archivo, no migración automática.

Comandos definitivos desde Backend, consola externa local sin transcript/debug/capturas/redirecciones:

```powershell
# Solo metadatos: sin prompt, creación, lectura de contenido o DPAPI.
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion DiagnosticoCustodia
# Comando definitivo: crea la nueva custodia privada y pide clave sin eco.
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion Guardar
```

Guardar alcanza `Read-Host -AsSecureString` con el contenedor antiguo heredado intacto y sin archivo legacy. No se creó/ejecutó custodia real hoy: creación, prompt sustituido por entrada ficticia, DPAPI y limpieza se probaron **solo en Temp/opencode**, mismo PS5.1/SID. El operador guardará manualmente después. Duplicado nuevo se rechaza antes del prompt (`CUSTODIA_ARCHIVO_YA_EXISTE`); Sustituir ausente: `CUSTODIA_ARCHIVO_AUSENTE`.

Mensajes sanitizados: `CUSTODIA_{DIRECTORIO_DEDICADO|SECRETS|ARCHIVO}_{PROPIETARIO_DISTINTO|HERENCIA_ACTIVA|ACL_NO_EXCLUSIVA}`; `CUSTODIA_RUTA_REPARSE`, `CUSTODIA_ANCESTRO_NO_ACCESIBLE`; `CUSTODIA_LEGACY_{EXISTENTE_NO_MIGRADA|RUTA_REPARSE|RUTA_INVALIDA}`. No se cambian permisos del perfil. Errores no reconocidos conservan fase y `FALLO_LOCAL`, nunca excepción arbitraria, stack, SID, ruta personal, clave o ciphertext. Compilación: `CUSTODIA_COMPILACION_NO_DISPONIBLE`.

**Pruebas focales actuales:** `harness/groq-custodia-preprompt.spec.cjs`, **1 suite / 1 test Jest PASS, 9.338s /16 comprobaciones PS5.1 externas**, solo ficticios Temp/opencode/entorno OS allowlist. Guardar llega a entrada segura con legacy heredado intacto; nueva carpeta SID/ACL protegida única; legacy SDDL idéntico y sin hijos nuevos; duplicate/sustituir ausente sin prompt; reemplazo distinto/readcompare RAM/delete; owner Administradores/herencia/reglas sintéticos rechazados para custodia; nueva carpeta heredada y junction denegadas; diagnóstico sin crear; archivo legacy existente deniega antes de crear/pedir clave, conserva archivo; junction legacy denegada. El owner Administradores es sintético en prueba negativa, no se cambió propietario del fixture a otro principal. Fixtures eliminados. Sintaxis PS AST y CJS correctas. No se repitieron74/12 ni el FixtureTest8 anterior. Sin TS/build/lint/SQL/red/host/Git/clientes/auth. Contrato solo actualiza ubicación operativa/legacy, **endpoints y payloads sin cambios**. ESTADO/DECISIONES raíz: orquestador.

## Cierre focal posterior punto4/6 — host DPAPI real preparado, OFF

**Prevalece sobre “falta host real / hijo soloProbeOFF” del cierre anterior.** Implementados `scripts/groq-servidor-fijo.cjs`, rama ServidorReal de custodia y patchsource `scripts/groq-integrar-native-console.patch`, **sin aplicarlo ni arrancar servidor**. No se tocó AppModule/main/dist activo, launcher activo, JWT/auth, cuentas/clientes, páginas de roster/carga ni reglas IA.

- Flujo real preparado: entorno del **mismo** launcher/generación → preflight configuración/tokenizer sin clave/Nest/SQL → DPAPI CurrentUser en RAM → child-env allowlist de único Node fijo → raíz privada con AppModule real existente + módulo Groq. Se conserva pipeline HTTP/guardas/tokenVersion; ningún path/worker/executable de operador por argv. Clave no se hereda del entorno ni pasa por argumentos, logs, stdout o archivos planos. Copias ProcessStartInfo/BSTR se limpian; stdout/stderr se drenan simultáneamente a Stream.Null sin acumulación/retransmisión. Pipe stdin solo de vida permite cerrar app al perder padre; no contiene secreto.
- Resuelto detalle necesario del host: CWD debe quedar en sandbox **sin `.env`**, pero tokenizer/guard antes resolvían rutas relativas al CWD. Ambos aceptan ahora base Backend suministrada por el entrypoint fijo desde código, sin selector CLI. Tokenizer REAL se probó desde ese CWD sin moverlo ni cargar `.env`.
- **Bloqueo actual real, sin inventar credenciales:** `functional-native-console.ps1:45` genera JWT nuevo en RAM dentro de `$vars`; `:47` lo entrega al proceso. No hay loader persistente de esa generación. No es viable arrancar un segundo Nest con otro JWT para los tokens activos. No se intentó recuperar JWT de memoria/archivo/logs. El patch preparado añade rama OFF justo después de crear `$vars`, consume **ese mismo objeto/generación**, añade solo configuraciónAI_/SAM_GROQ_ no secreta y sustituye el spawn antiguo por el host seguro; no crea dos servidores ni redefine JWT. El próximo Start rota tokens como ya hacía el launcher, no conserva tokens de la generación anterior.
- El patch **no se aplicó**: rama futura es padre persistente, no compatible con el JSON rápido/timeout60s de `functional-local-once.cjs`; no invocar ese smoke/Stop antiguo para esta rama. Se conserva la guarda actual contra Start duplicado/marcador propio, sin limpiar/borrar evidencia. No hubo consulta de procesos ni intento de arranque/cierre hoy.

Comandos desde Backend; guardar solo desde consola EXTERNA sin transcript/debug/capturas/redirecciones:

```powershell
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion Guardar
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion Sustituir
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion Eliminar
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion PreflightServidor
```

Guardar/sustituir piden ReadHost-AsSecureString; eliminar exige confirmación exacta ELIMINAR (ninguno se ejecutó con clave real). Preflight es ahora default y **sí se ejecutó**: `GROQ_HOST_PREFLIGHT_OFF_SIN_NEST_DPAPI_SQL`. No construye Store ni lee archivo real/JWT/DB, no importa Nest/AppModule ni conecta SQL/red.

**Comando posterior concreto**, solo tras aplicar el patch preparado y en arranque único autorizado con gates/configuración del contrato§22.5.0 presentes:

```powershell
powershell.exe -NoProfile -File .expo-go-sandbox-b679e217/functional-native-console.ps1 -Action Start
```

`SAM_GROQ_HOST_AUTORIZADO=true` es autoridad futura de **arranque**, adicional/separada de registro y egreso. No se puso true hoy. Entrada alternativa `-Accion ServidorReal` funciona únicamente si el proceso servidor ya posee entorno de generación legítimo; consola nueva sin JWT/DB falla **antes de tocar DPAPI**. No pedir ni introducir otro JWT para franquear el bloqueo. La preparación/custodia ya autorizada quedó implementada: no se solicita permiso genérico para repetirla; pendiente operativo exacto es aplicar rama al próximo único arranque autorizado y probarlo entonces. Publicación móvil/DTO de disponibilidad siguen pendientes de la entrega anterior; página2roster/carga no se implementa aquí.

**Pruebas nuevas focales: 1suite/12PASS,25.392s en ejecución final**, solo `host-groq-preparado.spec.ts`; no se repitieron74pruebas ni SQL. Fixture DPAPI aislado Temp/opencode propietario actual entrega ficticio a hijoDOBLE en ruta fija que ejercita entrypoint real con imports AppModule/Nest simulados, verifica mismo JWT/DB, único rootModule, base Backend fija y ausenciaNODE_OPTIONS/proxy/key heredada. Doble llena simultáneamente ambos streams con ficticios; nada sale al padre. Negativas: defaultOFF/sin imports servidor, faltaJWT/gate incluso entrypoint real, rutas/flags arbitrarios, importsolo definiciones, patch no aplicado y aplicabilidad exacta verificada **solo en memoria**; cleanup específico del fixture. Tokenizer local real desde CWD sandbox incluido. Typecheck, ESLint3TS, sintaxis2CJS y build **solo aislado** `.artifacts/groq-cierre` exit0. Host cierra pipe de vida y contempla pérdida de padre coincidente con listen pendiente; sin reintento de inicio. Cierre/listen real todavía no ensayados. Fallo inicial de tipado test.each corregido antes de ejecución final, no error funcional ocultado.

**Cero red remota, SQL (lectura o escritura), clave/archivo real buscado/leído/descifrado, procesos/servicios iniciados/reiniciados, cuentas/auth/Git.** Solo hijos de preflight/dobles Python/Node/PowerShell, no Nest real. Engram mismo topic; ESTADO/DECISIONES raíz para orquestador. El resultado es host ejecutable preparado, no evidencia de arranque productivo ni recuperación de la generación activa.

## Cierre funcional backend autorizado — PRECEDENCIA VIGENTE

Implementación local nueva, **sin nuevo ensayo remoto, clave real, publicación, AppModule/dist activo, reinicios, Git, clientes ni cuentas/auth**. Sustituye únicamente los hechos históricos contradichos abajo; RF27 móvil/historial y estimaciones siguen pendientes. Contrato resultante: §22.5.0 de `docs/orquestacion/CONTRATO_API.md`.

### 1. SELECT directo real y límite del histórico

Verificación histórica mediante loader/guard existente, credenciales solo en memoria y transacción READ ONLY; identidad/DATA validados. Identificadores físicos de BD/entorno y registros operativos completos se preservan exclusivamente en el respaldo local privado. No son fixtures ni una comprobación nueva. Sin auditoría, DDL público o reconciliación.

| Evidencia histórica (sin datos operativos) | Alcance |
|---|---|
| Ledger | Existían filas persistidas; se omiten conteos e identificadores privados |
| Importes, usage y devoluciones | Omitidos; no se publica un ledger real ni se inventa uno sintético |
| Bolsas y saldos | Omitidos de esta versión pública |
| Fechas y ventanas observadas | Omitidas; no son límites de configuración |
| Identidad de instalación | `<ENTORNO_LOCAL>` / `<BD_LOCAL>` / `<IDENTIDAD_PG_LOCAL>` |
| Estado y correlación | La observación no reconstruye la secuencia completa de peticiones |
| Snapshot anterior independiente | No acreditado por esta consulta |
| Cambios durante la lectura | No se modificó ledger ni whitelist |

El identificador de fila solo se usó en memoria para leer bolsas/ventana. La whitelist no contiene reservationID: coincidencia de importes/estado no prueba identidad por ID. Reconstruir una ventana desde filas presentes no produce un snapshot histórico antes/después. Anclar por ID conserva precisión PostgreSQL; no sustituirla por Date JavaScript redondeada. Los valores de ventanas observadas dependen del reloj y se omiten.

**Intento anterior no confirmado:** estas lecturas no acreditan su timestamp, estado, usage ni relación con el resultado confirmado. No se inventó ID ni se infirió cancelación/refund. La historia ausente no se recuperó ampliando a auditoría/logs/credenciales. Los deltas del informe no equivalen a un snapshot SQL anterior independiente. Ledger y whitelist se preservaron.

### 2. Reservas realmente optimizadas

`PrismaPresupuestoLocal` agrega modo opt-in `porLlamada`, usado por `componerFronteraGroq`: primera **2650** (cap2150+500), ya no7950. La primera medición debe caber en2150; siguientes payloads completos se tokenizan localmente y se amplía atómicamente a `max(cargoRetenido, usoPrevioConfirmado + reservaEntradaSiguiente +500)`. Solo usage válido permite reutilizar margen sobrante, sin devolver tokens a bolsas/rates anticipadamente. Falta uso/espacio/commit acreditado → no siguiente transporte; cuota se carga una vez. COMMIT de ampliación antes de egreso, luego fencing/lease/estado bajo locks; fallos inciertos conservan cargo. No hay deadlock para primera/final ni reembolso de consultas.

Cuotas10/20k/150k y cap2150/500, máximo3/final/15s, cuenta30/1000/8000/200000/concurrencia1 intactos. Requests aún reservan3 por consulta; rates conservan máximo retenido en75s/24h15s. Tres mínimos2650=7950 por75s frente a un7950 anterior es techo aritmético, no garantía de throughput/10consultas. Mínimos iniciales7 en20k; el saldo efectivo depende del estado persistido, que se omite. La prueba local de liquidación reutiliza un fixture aritmético, no acredita nuevo usage Groq ni modifica devoluciones históricas. Ampliación5000, rollback/rate/cuota/commit incierto también probados.

DTO propio `groq-por-llamada-v2`: saldo es admisión inicial, `tokens.pendientesOInciertas` propio y `porInvocacion.reservaMinimaAdmision=2650/saldoEsAdmisionInicial=true`; consumo realNULL cuando pendiente/incierto. No datos globales/terceros. Laboratorio/CLI sintético histórico conserva v1/reserva7950; no reejecutado. Indicadores actuales OFF; disponibilidad operacional futura requiere ratificación antes de publicar.

### 3. Compactación/páginas visibles

`vista-compacta-groq.ts` conserva canónicos y schemas17A en servidor; proveedor recibe alias, columnas/valores, refs y máximo5filas/4096bytes. Métricas/categorías globales literales, sin calcular sobre selección. Listados/vencimientos ejecutan pageSize5 anunciado/max5 antes de fetch: no cargar100 para recortar; tamaños explícitos mayores se rechazan sin reinterpretar page/filtros. Una tool/página y siguiente llamada final (2≤3), referencias solo a rutas emitidas, renderer original canónico. Backend añade aviso de selección parcial/total/anteriores/posteriores sin depender de redacción IA. Quinta tool sigue disponible:false.

Pruebas locales generan25/100tareas y100miembros/personas, retienen canónicos completos cuando corresponde y miden **tokenizer real** de primera/final con cap2150; sin enviar Groq. `nextRef` de listados exige nueva consulta explícita con mismos filtros/página. **Límite explícito:** resumen/carga no tienen cursor en los cinco schemas vigentes; su nextRef es informativo/retención, marcado no recuperable, no una promesa de página2. Se indica al usuario; no inventamos un sexto tool ni un cursor funcional inexistente. Acceso paginado completo a roster/carga requiere un incremento posterior del contrato de vista; no se declara resuelto por este bloque.

### 4–5. Custodia implementada y probada, no aprovisionada

Archivo fijo fuera repo vigente: `%LOCALAPPDATA%\SamProject-GroqCustodia\secrets\groq-api-key.dpapi` (resolución preprompt inicial prevalece; ubicación antigua solo metadatos legacy). `scripts/groq-custodia.ps1` implementa Windows DPAPI CurrentUser, SID propietario/ACL protegida de un único usuario sin grupos heredados desde creación, pin de ancestros sin reparse, archivo exclusivo/handleWriteThrough, sustitución atómica, comprobación de ACL/owner antes de leer/borrar y confirmación exacta al eliminar solo ese archivo. Carpetas de custodia existentes amplias se rechazan sin reparar ni tocar otros archivos. No plain, argvkey, env global/.env/setx ni secretos en streams. Comandos EXTERNOS desde Backend, sin transcript/debug/capturas/redirecciones:

```powershell
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion Guardar
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion Sustituir
powershell.exe -NoProfile -File scripts/groq-custodia.ps1 -Accion Eliminar
```

ReadHost-AsSecureString para guardar/sustituir; eliminación pide ELIMINAR. **No ejecutados con archivo real.** `ProbeOFF` implementa lectura DPAPI y entrega exclusivamente a Node fijo `scripts/groq-privado-off.cjs` mediante child-env allowlist; capturas no retransmiten salida arbitraria, finalmente quita copia/ZeroFreeBSTR/Dispose. Solo fixture Temp/opencode probó guardar/replace/descifrar comparando en memoria/eliminar/denegar duplicado/ausente/ACLextra/junction y hijoOFF. Ocho checks funcionales PS dentro de3tests Jest. Fixtures limpiados; no búsqueda, lectura o descifrado de clave real. CurrentUser/perfil/host no protege frente a proceso del mismo usuario ni administrador; limpieza nativa no borra garantizadamente todas las strings administradas.

### 6. Preparación ejecutable OFF, activación todavía incompleta

`registro-groq-privado.ts` permite preparación por gates operacionales independientes de registro/egreso, sin cambios de constantesTS. Config/tokenizer/margen autorizado/aviso vigente/prerrequisitos requeridos; fábrica Nest valida **conexión Prisma real** con el mismo guard de sandbox antes de composición. JWT/guardas/tokenVersion de usuario vigente reinspeccionados y reutilizados; sin tenants elegidos por cliente. Gate de egreso se revisa antes de admitir y antes de clave/transporte, aparte de permisos17A. Ninguno se activó/importó hoy.

```powershell
node node_modules/typescript/bin/tsc --incremental false --outDir .artifacts/groq-cierre
node scripts/groq-preparar-off.cjs --preflight-local-off
```

Ejecutado: identidad/tokenizerOK, registro/egresoOFF, DPAPINO_LEIDA, listoParaPublicar:false. Gates exactos y planpatch mínimo posterior en contrato§22.5.0: import y `imports:[…,prepararRegistroGroqPrivado(process.env)]`, solo tras autorización. **Falta host DPAPI del servidor real**: el hijo implementado es ProbeOFF, no inicia Nest ni selecciona ejecutables de aplicación por parámetros. También falta ratificar consumo de disponibilidad real. No hay comando honesto de “encender producto completo” hoy, ni routes nuevas publicadas: POST/GET siguen preparados/OFF; no declaramos este pendiente listo. No tocar AppModule/dist/servicios para probar.

### 7. Aviso y validación individual

Contrato§22.5.0 contiene texto canónico completo **groq-aviso-v1.0**, Groq/modelo, minimización/no anonimización/pregunta libre, ZDR atribuido a usuario/no inspección, metadatos/cache/ley/EE.UU., solo lectura, cuotas/plazo/fallos, rechazo/revocación y apagado servidor/espacio. Fuentes oficiales locales ya acreditadas, cero consulta externa nueva.

Variante HTTP privada Groq implementa body estricto `{pregunta,aceptacion:{version:"groq-aviso-v1.0",acepto:true}}`, con guardas existentes. Ausencia/negativa/versión vieja/extras →400 antes de cuota, revalidación antes de cada egreso. B1 histórico `{pregunta}` no cambia. Evidencia de acción por petición autenticada/proyecto/JWT, no claim de lectura humana ni nuevo sistema de cuentas/consentimientos persistidos. Frontend pendiente de publicar íntegro aviso y botones aceptar/no aceptar; no se modificó ningún cliente ni se afirma aceptación de producto. Revocar evita solicitudes futuras, no retira datos ya enviados.

### Pruebas focales de este cierre

- **7suites/74tests PASS**,36.490s en ejecución final:14SQL (13 con tablas TEMP propias +1SELECT ledger público),7compactación/tokenizer real,7aviso,3custodia/PS,5registro privado,7módulo existente,31proveedorChat. No repetir515/86históricos ni suiteglobal. Schema privado pageSize conserva envoltorio B3 ausente/presente y limita solo valor≤5; pruebas verifican wire/decoder sin alterar schemas17A.
- SQL usa conexión sandbox real con identidad verificada; tres tablas **TEMP técnicas vacías** shadow del esquema existente, sin FK/cuentas falsas ni filas de negocio. Mutaciones/cleanup solo esas filas TEMP; originales públicos snapshot íntegro comparado antes/después en memoria sin imprimir IDs. Al cerrar se descartan TEMP. Cero DDL/migraciones públicas; sin DELETE histórico, sin modificar bolsa global real. Harness serializa transacciones de una conexión: cubre servicios concurrentes/locks/carreras locales, **no acredita contención multiconexión nueva**.
- Typecheck `tsc --noEmit --incremental false`, ESLint focal y build aislado `.artifacts/groq-cierre`: exit0 (distactivo intacto). Error inicial ESLint detectó helper anterior usado solo como tipo: sustituido por alias de tipo, sin cambiar comportamiento. Preflight OFF real y SELECT saneado OK. Custodia fixture real salió sin secreto/ciphertext; todos los temporales específicos eliminados.
- Falta actualizar ESTADO/DECISIONES raíz por orquestador. No Git, red proveedor/documentación nueva, clave real, datos/cuentas/auth/clientes/adjuntos/estimaciones ni reinicios. No cierre comercial/móvil ni publicación por tener estos tests.

## Resultado sintético y composición privada — precedencia vigente

La whitelist histórica de ensayo sintético registra respuestas del proveedor y ejecución de estimar_termino; no es inspección de la cuenta ni contiene el texto generado o los cuerpos exactos de solicitudes. Se omiten medidas operativas de tokens, usage y deltas. La evidencia no acredita paridad de framing/tokenización remota ni validación semántica completa y no se generaliza al servicio autenticado.

Rate headers saneados: requests RPD límite1000, restantes999/998, reset87/173s; tokens TPM límite8000, restantes6876/6710, reset9/10s. Retry-After NULL. Son snapshots proveedor, no cuota propia ni garantía de capacidad exclusiva.

El informe histórico describió reserva, liquidación y devolución aritméticamente coherentes; sus importes, saldos y conteos se omiten. No se verificó un snapshot SQL anterior independiente ni fecha UTC original. Las ventanas conservan el máximo reservado para rate aun tras devolución presupuestaria. INCIERTA conserva cargo, usage desconocido y cooldown según política; vencimiento no implica refund. El intento previo no confirmado ni su relación temporal pueden reconstruirse desde el reporte. No se eliminó, modificó ni reintentó nada.

Se añadió `asistente-groq-interno.module.ts`: composición Nest independiente no importada por AppModule ni servicios activos, por defecto vacía; reutiliza controladores, guardas y JWT de B1, sustituye la cuota/proveedor OFF de laboratorio por un único objeto `componerFronteraGroq` compartido por POST y GET de consumo propio. Exige explícitamente configuración, lector diferido y medidor; no obtiene claves ni las usa al preparar. El transporte conserva gate independiente OFF: este módulo no autoriza egreso, no inicia Nest y no publica rutas. Es integración preparada, **no producto listo**. El medidor local está autorizado para el ensayo sintético, no para preguntas reales; aviso/aceptación individual, privacidad, límites de gasto, política productiva de tokenización y aprobación de registro/egreso siguen pendientes. ZDR es información comunicada por usuario, no inspección de cuenta por el agente. Oversize no se trunca: escenario medido de 20 filas rebasa2150 antes del segundo envío.

Custodia persistente **no implementada ni provisionada**: no se creó archivo ni leyó clave. Windows PowerShell `Read-Host -AsSecureString | ConvertFrom-SecureString` usa DPAPI CurrentUser en Windows, pero no debe redirigirse a un archivo sin crear primero un directorio privado fuera del repo (preferencia `%LOCALAPPDATA%\\SamProject\\secrets`) y archivo exclusivo con ACL restringida al SID propietario desde su creación, herencia desactivada y componentes verificados sin reparse/symlink; verificar ACL/propietario antes de escribir. El archivo cifrado debe escribirse mediante handle ya abierto exclusivamente, nunca redirección que cree primero con permisos heredados. Una futura herramienta revisada debe hacer estas operaciones atómicas y fallar cerrado: todavía no existe aquí y no se recomienda ejecutar una receta incompleta. La recuperación debe ocurrir solo en proceso servidor protegido bajo el mismo usuario Windows/perfil DPAPI; pasar el valor únicamente por entorno del proceso hijo, no argv, logs, `.env`, `setx` ni OpenCode; limpiar buffers cuando sea posible sin prometer borrado de strings administradas. DPAPI CurrentUser/ACL no protege frente a malware ejecutado como el mismo usuario ni administradores con control suficiente. No se implementó lector Node vía PowerShell: subprocess, herencia de entorno/handles y copias en memoria exigen evaluación adicional. Alternativa temporal: inyección no persistente en proceso por el operador, tras autorización separada, sin reiniciar servicios ahora.

Pruebas nuevas: Jest focal 7/7; primer intento 6/7 falló por JWT fixture ausente, corregido override exclusivamente en test; build TypeScript aislado exit0. No SQL, red remota, modelos, claves, cambios de datos, ledger, flags ni reinicios en esta revisión. ESTADO y DECISIONES raíz corresponden al orquestador.

## Primer ensayo sintético autorizado — PRECEDENCIA vigente (2026-12-07)

**DATOS NO ENVIADOS todavía.** Usuario autoriza el primer ensayo remoto exclusivamente sintético/Free y permite nuevamente Engram. Comunica por texto Global ZDR e Inference APIs ZDR activos, clave de proyecto creada, candidato disponible, sin custom project limits y RPM30/RPD1000/TPM8000/TPD200000. No vi capturas ni accedí a consola/cuenta/clave; esos controles de cuenta se atribuyen al usuario, no a una verificación mía. Concurrencia fijada **1**. No hay contrato/pago/cambio de plan ni cuentas. Esta autorización sustituye las prohibiciones históricas de Engram/ensayo del informe, **no** autoriza producción, datos reales ni lectura de claves por OpenCode.

### Ejecutable listo, sin edición de TS/.env ni DI

Desde **PowerShell EXTERNO local**, sin transcripción, depuración, grabación/captura ni clave en argumentos/chat:

```powershell
powershell.exe -NoProfile -File "<BACKEND_LOCAL>\scripts\ensayo-groq-sintetico.ps1"
```

El script ya contiene las aprobaciones del ensayo sintético y límites comunicados, compila AISLADO reutilizando `.artifacts/groq-tokenizer`, valida config/tokenizer real/escenario/bolsas y ventanas SQL antes de pedir **solo la clave** mediante `Read-Host -AsSecureString`. No lee claves heredadas ni `.env`; crea entorno hijo desde allowlist OS, sin Node flags/proxies/config heredada. La clave pasa únicamente por `ProcessStartInfo.EnvironmentVariables`, nunca argv/archivo/consola. Se elimina esa copia tras `Start`, `ZeroFreeBSTR` y `Dispose` en try/finally; no se modifica el entorno padre (incluida cualquier clave previa: queda intacta sin leerla). No se garantiza borrado físico de strings administradas/copias del SO. No arranca/reinicia PostgreSQL/Nest/móvil/AdminWeb ni carga AppModule.

Trayectoria mínima **2 llamadas (cinco tools → final JSON Schema sin tools)**, bajo máximo autorizado3/15s, sin retries ni caps aumentados: input2150/output500, consultas10/usuario20000/global150000, reserva durable **7950** aun con2 llamadas. El escenario inerte consulta estimación no disponible; actor existente solo en memoria FK, nunca proveedor; ningún ejecutor de tools DB. No se reconstruyó tokenizer/adapter ni cambió wire/modelo por conjetura. `reasoning_effort:low` no apaga razonamiento; si agota500/finishlength, falla cerrado, sin subida silenciosa ni segundo ensayo automático.

El CLI escribe por whitelist estricta, sin prompts, valores de tools, respuesta libre, identificadores, configuración, entorno, errores remotos ni headers crudos:

- Preflight real local: `Backend-SamProject/.artifacts/groq-ensayo/preflight-local.json` (**ya disponible**, no usage remoto).
- Ejecución EXTERNA futura: `Backend-SamProject/.artifacts/groq-ensayo/ultimo-resultado.json` (**no existe aún**). Se crea exclusivo ANTES del intento: nuevo lanzamiento se bloquea si existe; si cae el proceso se conserva marcador NO_CONFIRMADO, no borrarlo para repetir. No se buscó historial ni secretos para descubrir ejecuciones.
- Compara por llamada Harmony/wire/bytes/reserva con prompt/completion/total reales, deltas, cache/razonamiento (null si no informados), finishreason cerrado, excesos, statusHTTP y rateheaders numéricos saneados. Cache/reasoning no se suman dos veces. Herramientas ejecutadas limitadas a las5 canónicas; rendererBackend validado y booleano de indisponibilidad citada, sin texto generado del modelo.
- Saldos propios antes/después, estado durable de la reserva y refund confirmado `7950−(input+output)` solo si DB FINALIZADA; no se confunde resultado del proveedor con liquidación exitosa. Usage ausente/inválido, exceso frente a reserva/caps, 429, headers incompatibles, timeout, length, error de schema o finalización tardía conservan NO_CONFIRMADO/totalNULL/reserva máxima/cooldown24h15s sin reset/borrado. StatusHTTP400 ayuda a investigar compatibilidad, sin guardar cuerpo potencialmente sensible. Preflight es snapshot, no garantía: admisión real vuelve a comprobar bajo locks/fencing.

### Fuentes oficiales revalidadas mediante GET público (sin modelsAPI/inferencia)

- [Services Agreement](https://console.groq.com/docs/legal/services-agreement), actualizado22jun2026: rige GroqCloud, no confundir con [Terms of Use web](https://groq.com/terms-of-use) que excluye Cloud. §2 mayoría18+; §3.5 cambios/capacidad; §4.1 términos de modelo; §4.2 no entrenamiento/fine-tuning salvo permiso explícito, excepciones de tratamiento por prestación/instrucciones/ley/fiabilidad/AUP; §5.1 Free puede limitarse por tiempo/uso; §9 compromisos de nivel de servicio separados; §13 sin garantía de operación ininterrumpida/error-free. **Free no es SLA ni disponibilidad/cupo perpetuos**. [Billing](https://console.groq.com/docs/billing-faqs): upgrade Developer requiere medio de pago y habilita cobro por uso; no se hace. [AUP](https://console.groq.com/docs/legal/ai-policy),15oct2025: no eludir rate/uso mediante cuentas u organizaciones ni mecanismos de seguridad. Solo ensayo de desarrollo sintético lícito; nada de datos personales.
- [Your Data](https://console.groq.com/docs/your-data): metadatos de uso **siempre** retenidos, sin customer inputs/outputs; inferencia no retiene contenido por defecto; excepciones fiabilidad/abuso hasta30d salvo conservación legal mayor. Con ZDR habilitado no retiene customer data para fiabilidad/abuso; features con estado quedan deshabilitadas. No extender esa afirmación a cero metadatos, cero procesamiento ni ausencia de obligaciones legales. Datos retenidos en GCP EE.UU., no garantía geográfica de inferencia. ZDR aquí lo confirma usuario, no se comprobó por API.
- [Prompt caching](https://console.groq.com/docs/prompt-caching): compatible20b, automático **no desactivable manualmente**, solo memoria volátil, sin almacenamiento persistente ni compartir entre organizaciones; expira tras2h SIN uso, no necesariamente2h desde primera solicitud. No se afirma que ZDR suprima este cache. Cache es subconjunto input; descuento de rate posterior al proceso, por tanto no evita todo429.
- [Rate limits/headers](https://console.groq.com/docs/rate-limits): tabla Free20b30/1000/8000/200000, resumen con excepciones; exactos por organización/modelo en dashboard. Requests headers=RPD, tokens=TPM, reset mismas dimensiones; Retry-After solo429, no permiso de retry. Otras cargas de organización fuera del ledger pueden agotar cuota; sin custom project limits no implica aislamiento de organización. No se inventa desgloseITPM/OTPM no comunicado; config no lo impone, límites inferiores/divergencia en respuesta cierran conservadoramente.
- [Supported models](https://console.groq.com/docs/models) lista20b en Production Models (clasificación de proveedor, **no** activación SamProject); [modelo](https://console.groq.com/docs/model/openai/gpt-oss-20b) publica tools/JSONSchema/reasoning/context131072/output65536. [Compatibilidad](https://console.groq.com/docs/openai) mayoritaria, no idéntica; [structured](https://console.groq.com/docs/structured-outputs) strict20b sin tools/streaming simultáneos; [reasoning](https://console.groq.com/docs/reasoning) GPT-OSS low/medium/high, include_reasoning:false sin reasoning_format. Documentación no acredita template privado, latencia/costes/aceptación real; reserva25%+512 conserva riesgo residual previamente autorizado. No se ejecutaron ejemplos de esas páginas.

### Evidencia focal de esta entrega

**9 tests Jest nuevos PASS /71.209s**, solo `ensayo-groq-sintetico.spec.ts`: AST/script seguro, whitelist/refund/subconjuntos, missingdetailsNULL, CLI compiled preflight SELECT-only y cinco escenarios SQL real+HTTPSDOBLE (éxito2,429,exceso local,missingusage,length). SocketGuard niega TLS externo y solo permite127.0.0.1:55432. Preflight ante INCIERTA rechaza conservando7950 y cooldown sin mutar filas; cleanup únicamente fixtures creados bajo precondición tablasvacías, no datos de usuario. No se repitieron515/86/17 históricos ni suitesglobales.

Build TypeScript aislado exit0; ESLint5archivosTS exit0; ejecución real PS `-SoloPreflight` exit0 **sin prompt/clave/red proveedor**. Mediciones escenario mínimo: primeraHarmony389/wire1141/reserva1939; finalHarmony357/wire359/reserva961; ambas≤2150, entrada2900+outputmáximo1000=3900≤reserva7950≤TPM8000. Son mediciones locales, no usage Groq. Estado real leído: consultas0/cargados0/saldoEfectivo2, ventanas/rates0/cooldown0. Guard final sandbox identidad<IDENTIDAD_CLUSTER_LOCAL>/OID<OID_LOCAL>/loop55432, DDL0/appliedfalse/counts0. Endpoints públicos/productivos **OFF**, cero rutas añadidas, sin smoke a GET consumo no registrado. Sin Git/instalaciones/reinicios/cuentas/clientes/dist activo. El orquestador es dueño de actualizar ESTADO/DECISIONES raíz.

## Cierre local de tokenización y launcher — PRECEDENCIA vigente (2026-12-07)

**Sin Engram (incluidos search/save/summary/capture), Git, claves reales, modelsAPI ni inferencia remota.** Producción/registro siguen OFF. Se autorizaron y descargaron únicamente artefactos públicos de tokenización/template/licencias y dependencias mínimas; no pesos, torch ni servidor de inferencia. El launcher ya NO devuelve tokenizer undefined: ejecuta tokenización REAL offline y compone el ensayo futuro sin DI del operador. No equivale a aceptación remota.

### Recursos inmutables y dependencias

Directorio: `resources/groq-tokenizer/`. `manifest.json` contiene **URL inmutable completa, revisión, SHA256, bytes y licencia por archivo**, incluidos LICENSE y wheels. Revisiones resueltas una vez, archivos descargados por SHA40 (no se atribuye `main` como pin):

| Recurso oficial | Commit SHA40 | Archivo / bytes / SHA256 |
|---|---|---|
| [openai/gpt-oss tokenizer.py](https://github.com/openai/gpt-oss/blob/277020131d524f06bed5f66b694a92ed7f6e5224/gpt_oss/tokenizer.py) | `277020131d524f06bed5f66b694a92ed7f6e5224` | `gpt-oss-gpt_oss_tokenizer.py` /1002 /`600c6c0b81bce38d8014ebde2c4a9058743b1088c35c03e0828b98894c92ce32` |
| [openai/harmony](https://github.com/openai/harmony/tree/abd677f7ac962629c808197caa1feb9e3e95d2b0) | `abd677f7ac962629c808197caa1feb9e3e95d2b0` | `harmony-README.md` /7462 /`c38c6a52720adebbdd90e691d2db5fd0711952cb22c7b13246786924375975da` |
| HF `openai/gpt-oss-20b` | `6cee5e81ee83917806bbde320786a8fb61efebee` | `tokenizer.json` /27868174 /`0614fe83cadab421296e664e1f48f4261fa8fef6e03e63bb75c20f38e37d07d3` |
| HF misma revisión | misma | `tokenizer_config.json` /4200 /`9279e942392b742d633c7adbb89ebe002c98399db8926a7af5125c726f404070` |
| HF misma revisión | misma | `chat_template.jinja` /16738 /`a4c9919cbbd4acdd51ccffe22da049264b1b73e59055fa58811a99efbd7c8146` |

Los tres repositorios declaran Apache-2.0; se conservan sus licencias. Ejemplo de URL HF exacta: `https://huggingface.co/openai/gpt-oss-20b/resolve/6cee5e81ee83917806bbde320786a8fb61efebee/tokenizer.json`. No checkoutgit.

Python3.14.7 ya disponible; se reutiliza **su ejecutable directo** registrado en `runtime.local.json`, nunca el gestor/shim `python` en runtime. Instalación exclusivamente en `resources/groq-tokenizer/python`, con wheels binarios fijados en `wheels/`: `tokenizers==0.22.1` (Apache-2.0), `Jinja2==3.1.6` y `MarkupSafe==3.0.3` (BSD-3-Clause). Descarga oficial PyPI y cotejo SHA256 con metadata PyPI; URL/tamaño/hash/licencia exactos en manifest. `pip --no-deps --target`, no instalación global de paquetes, no hub/transformers/torch. Jinja ya existía, pero se aísla versión fijada para render reproducible. Tokenizers es la implementación nativa compatible con el JSON HF: no se implementó BPE manual ni conteo de caracteres. Wheel nativo implica confianza en publicador/binario; pin+hash no es auditoría de vulnerabilidades. Jinja/MarkupSafe incluyen LICENSE.txt en `.dist-info`; para tokenizers se descargó LICENSE upstream fijada en `afaae088837b277c19f90604a1111a272838857b` (`tokenizers-LICENSE`,11357bytes,SHA256 `<SHA256_RESPALDO_LOCAL>`). Solo librerías offline.

**Incidente de aprovisionamiento, no ocultado:** el primer diagnóstico Node invocó el gestor `python` con entorno demasiado reducido; el gestor anunció descarga/instalación automática del runtime público Python3.15.2 desde python.org. No se utilizó para las mediciones acreditadas. Se corrigió a ejecutable3.14.7 directo, `-I -B`, entorno sin AI/secreto, sin gestor/autoinstalación. No se intentó desinstalar otro runtime ni modificar servicios. El intento adicional de archivar HTML del cookbook mediante urllib recibió exactamente `HTTP Error 403: Forbidden`; no se reintentó ni eludió. La página sí había sido leída mediante herramienta documental; no se inventa SHA/revisión de ese HTML no descargado.

### Qué se mide y qué se reserva

`scripts/groq-tokenizer-local.py` aplica el **template oficial fijado** con fecha local de referencia fija2026-12-07/effortlow/generationprefix. Normaliza contentnull/argumentosJSON del wire Chat a tipos de entrada del template; conserva roles, turnos, toolcalls/results y cinco schemas completos. El template HF no recibe `response_format`: para la referencia LOCAL se añade `# Response Formats` con schema completo a developer siguiendo [cookbook Harmony](https://developers.openai.com/cookbook/articles/openai-harmony). Esa ampliación está explícita en código; no se presenta como template de Groq. Texto libre/schema se tokeniza con tokenizer.json; especiales start/end/message/call verifican IDs200006/200007/200008/200012. Fuente `tokenizer.py` nombra `o200k_harmony`, reutilizando ranks/patrón de o200k_base **más** especialesHarmony: no se sustituye por o200k_base sin especiales.

Se devuelve `harmonyLocal` (conteo real del render local), `wireLocal` (conteo real del JSON completo, incluidos schemas y campos de control; NO prompt remoto), bytes de ambas representaciones y **reservaEntrada = ceil(1.25 × max(harmonyLocal, wireLocal)) +512**. La base máxima cubre las dos representaciones verificadas; en primer turno wire1136 ya supera ampliamente Harmony384. El25% y512 añaden margen explícito para variantes de serialización/instrucciones. **Es política conservadora autorizada para ensayo sintético, NO prueba matemática de una cota del framing remoto privado.** No se garantiza que512+25% limite cualquier transformación Groq; un proveedor puede consumir más antes de que se conozca usage. Contexto131072 es capacidad publicada, no cota económica de este ensayo.

[Groq compatibilidad](https://console.groq.com/docs/openai) solo afirma compatibilidad mayoritaria; [modelo](https://console.groq.com/docs/model/openai/gpt-oss-20b) publica contexto131072/output65536 y tools/structured/reasoning; [reasoning](https://console.groq.com/docs/reasoning) distingue low/medium/high e include_reasoning:false (no gratuidad ni apagado); [structured](https://console.groq.com/docs/structured-outputs) declara constrained decoding y no tools/streaming simultáneos. **Ninguna de estas páginas acredita revisión de tokenizer/template servido, serializer exacto, overhead interno ni igualdad con HF.** Se consultaron fuentes oficiales sin API autenticada; no se les inventa versiónGit. Esto no bloquea el ensayo sintético con reserva explícita, pero no acredita despliegue productivo.

### Mediciones completas sintéticas (no DB/PII)

Generadas por `tokenizer-groq-local.spec.ts`, detalle numérico `.artifacts/groq-tokenizer/scenarios.json`. Filas/títulos/nombres grandes se generan en memoria, se minimizan por el código existente SIN eliminar filas ni métricas. Las páginas20/100 se miden completas en arnés LOCAL de cap ampliado solo para medir; **no son admitidas al ensayo2150 ni enviadas remotamente**. Tuplas por llamada: `Harmony / wire / reservaEntrada`.

| Escenario | Llamada1: instrucciones+5tools | Llamada2: historial+call+results | Final: schema+evidencia (sin tools) | Resultado con cap2150 |
|---|---|---|---|---|
| Vacía,3turnos |384/1136/1932|548/1291/2126|352/356/957|Admisible |
|20resultados,3turnos |384/1136/1932|2308/3051/4326|3794/3876/5357|Rechazo antes del segundo envío |
|100resultados,3turnos |384/1136/1932|9348/10091/13126|17554/17956/22957|Rechazo antes del segundo envío |
| Vacía,2turnos |384/1136/1932|—|318/320/912|Admisible |

Suma de reservas medidas de entrada + outputmáximo de cada trayectoria: vacía3=`5015+1500=6515`, vacía2=`2844+1000=3844`; ambas quedan dentro de la reserva durable7950, que NO se reduce dinámicamente. Para las mediciones completas NO admitidas:20filas=`11615+1500=13115`,100filas=`38015+1500=39515`. Estas últimas cifras no autorizan nuevos caps ni envío: la página20 ya supera cap2150 en llamada2;100 además excedería bolsa20k. No se confunde medición offline con reserva admitida.

**Caps viejos→nuevos:** input1000→**2150** por llamada (hardmax5000 sin aumento), output500 igual,3 llamadas totales/15s iguales.1000 no cubre ni el wire tokenizado de la primera llamada ni su reserva; no se arregló truncando datos. Reserva durable previa **3×(2150+500)=7950**, incluso con2turnos.3turnos reservan máximo6450input+1500output;2turnos usan máximo4300input+1000output pero conservan reserva7950. Bolsas intactas:10consultas/20kusuario/150kglobal. Sin devolución confirmada caben2reservas en20k (15900), no3; global18reservas (143100), no19. Saldo efectivo sigue mínimo de consultas y bolsas. Rate cuenta8kTPM, si se aprueba realmente, permite UNA reserva7950 por ventana75s, no dos; no asumirlo por documentación general. Consulta confirmada devuelve solo diferencia real conforme ledger existente; incertidumbre conserva7950 y cooldown existente24h15s. No se promete completar10consultas ni páginas grandes.

`ProveedorGroqChat` observa por llamada conteos numéricos local/proveedor/reserva, delta inputProveedor−Harmony/wire, cache y razonamiento. Si usage válido supera **reservaEntrada medida**, capinput o capoutput, cierra sin más intentos y el ledger conserva INCIERTA; no lo acepta silenciosamente por estar bajo el cap mayor. Missingusage/error429/abortos no inventan consumo/coste0.429 no demuestra cuánto se cobró: mantiene reserva,503sinretry. Cache y razonamiento son subconjuntos de input/output, no se suman dos veces. La comparación futura solo acredita las llamadas ensayadas; drift obliga revisión sin subir límites automáticamente. Errores del launcher reportan solo estado/no-confirmación, métricas numéricas conocidas y totalNULL, nunca contenido/key/PII.

### Evidencia focal vigente

El harness CLI compilado usa **tokenizer REAL + ledger PostgreSQL REAL**, actorID existente solo en memoria para FK y HTTPSDOBLE inerte. SocketGuard permite exclusivamente127.0.0.1:55432; TLS externo denegado. Ninguna herramienta de datos reales se ejecuta. Casos: defaultdeny, gate negativo tokenizer (solo prueba negativa inyectada), éxito2 y3llamadas con comparación completa, exceso frente al margen medido e HTTP429 sin retry. Los dobles reportan20input/10output por llamada: son evidencia de wiring, **no consumo Groq**. SQL finalización conserva7950 como reserva original/usage40+20 o60+30 confirmado; errores retienen7950/usageNULL. Cleanup solo filas técnicas creadas por fixture, bajo lock y precondición tablasvacías; no usuarios/grants/datosnegocio.

**17 casos focales distintos aprobados**:10tokenizer/escenarios/caps,6CLIcompiled (4 con SQL real y2gates),1defaultconfig modificado (43casos anteriores omitidos por filtro). Ejecución conjunta10+5CLI:15pass/62.962s; defaultconfig1pass/12.403s; caso adicionalCLI3turnos Jest1pass/21.419s (5anteriores omitidos), sin repetir515/86 históricos ni suitesglobales. Typecheck `tsc --noEmit --incremental false`, ESLint8archivosTS y build aislado `.artifacts/groq-tokenizer`: exit0. Error inicial del harness era una aserción incorrecta `reservaEntrada>1000` en final pequeña: se corrigió a comparar contra conteo real, no se falsificó tokenización.

Sandbox identidad verificada por guard en cada conexión/transacción: sysid<IDENTIDAD_CLUSTER_LOCAL>/OID<OID_LOCAL>/127.0.0.1:55432/samproject_expo. Verificación final `node scripts/asistente-local-sandbox.cjs`: **DDL0/applied:false, counts `{cuotas:0,tokens:0,reservas:0}`**. Sin arranques/reinicios ni cambios a dist activo. ESTADO/DECISIONES raíz corresponden al orquestador.

## Implementación anterior del bloque pendiente — HISTÓRICA, sustituida arriba

La instrucción posterior permite evaluar una reserva conservadora verificable, pero **no acredita por sí misma una cota del tokenizado remoto**. La búsqueda local de archivos `tokenizer`, `tiktoken`, `vocab`, `merges` y `chat_template` no encontró artefactos. No se descargaron modelos ni se consultaron servicios. No se dispone de evidencia local del template/framing remoto que permita demostrar que un límite de JSON/wire implica un límite de prompt tokens. Por tanto no se sustituyó el gate por `bytes = tokens`, ni se declaró suficiente el input1000, ni se ajustaron caps sobre esa premisa.

**Implementado:** `PrismaPresupuestoLocal.enviarConReserva` revalida estado/lease en DB bajo los locks existentes antes de cada intento. El deadline monotónico comienza ANTES de la reserva y no se renueva: proceso retrasado, espera de lock, estado cerrado o intento4 no invocan el conector. El transporte vuelve a comprobar el lease tras leer la clave y antes de `req.end`, sin await entre comprobación e inicio local. Se observa cualquier rechazo pendiente aunque COMMIT falle después de empezar. Cierre/cancelación/egreso quedan serializados; CANCELADA vuelve a comprobar dentro del lock que no haya envío. La composición privada Groq usa este fencing, no el antiguo booleano.

**Incertidumbre finita, sin créditos:** RESERVADA tiene lease local máximo15s. En admisión, filas antiguas pasan a INCIERTA bajo el mismo lock/commit; un cierre tardío también conserva INCIERTA. Si la admisión se rechaza, la transacción revierte y el estado antiguo puede permanecer RESERVADA hasta la siguiente operación admitida, pero no extiende el lease ni el cooldown. INCIERTA impone cooldown de cuenta hasta `creadaEn +24h15s`, no bloqueo eterno. Se conservan registro, tokens máximos, díaUTC original e input/outputReal NULL; no se interpreta vencimiento como uso0, aborto confirmado ni devolución. No hay TTL de crédito, borrado o CLI de reconciliación que invente usage. Los contadores RPM/TPM siguen75s; RPD/TPD24h15s, anclados al inicio de reserva, independientes del cambioUTC. Al acabar cooldown se permite otra admisión si sus otras bolsas lo permiten. No se prometen concurrencia/fin del procesamiento remoto tras abortar: DNS/TCP, suspensión de proceso/SO y proveedor son best-effort. La garantía es exclusión de NUEVOS intentos locales vencidos y cargo máximo durable; procesamiento remoto tardío u otros consumidores pueden producir429, tratado503 sin retry. Política idéntica entre todas las instancias es requisito.

**Launcher autónomo:** `scripts/asistente-groq-smoke.cjs` carga el artefacto compilado `launcher-groq-sintetico.js`; no pide DI al operador. Compone el guard de sandbox fijo existente (identidad comprobada por conexión/transacción), ID de actor existente solo en memoria para FK, presupuesto durable, cinco resultados exclusivamente sintéticos y HTTPS real. No consulta tools reales ni modifica cuentas. La bandera exclusiva `--autorizar-ensayo-sintetico-groq` más las tres confirmaciones anteriores habilita SOLO la vía futura de ensayo; no altera `EGRESO_GROQ_AUTORIZADO=false`, registro público ni AppModule. Hoy, incluso con flags/config válidos, falla **antes de DB/clave/socket** con `SMOKE_BLOQUEADO_TOKENIZER_TEMPLATE_NO_ACREDITADOS`. No acepta medidores/módulos/preguntas/actores/URLs por argv. `tokenizer-groq-local.ts` no simula acreditación: devuelve undefined hasta disponer de evidencia; el bloqueo pendiente es ese, no falta de composition.

Permanecen límites10/20000/150000, caps input1000/output500, reserva4500, máximo3 llamadas/final incluida y15s;10 consultas es techo, no garantía. Usage real de TODAS las llamadas conserva prompt+completion=total; cache/razonamiento no se vuelven a sumar. No se acreditó medición real de1000 ni se truncaron instrucciones, schemas o resultados. No existe autorización actual para inferencia/lectura de clave. **No Engram, Git, red externa, instalaciones ni reinicios.**

### Evidencia nueva (no repetir ni sumar las515 pruebas históricas)

- Typecheck `tsc --noEmit --incremental false`, lint focal9 archivosTS y build aislado `tsc --incremental false --outDir .artifacts/groq-pendiente`: exit0; `dist` del servicio intacto.
- **6 suites /77 tests aprobados**,19.875s en ejecución final: proveedorChat, transporte, smokeOFF, CLI compilada y dos suites SQL presupuestarias. Incluye **22 tests SQL reales**, cooldown reciente/antiguo y borde24h15s, recuperación RESERVADA abandonada, lease DB/monotónico, máximo3, carreras cierre/egreso/cancelación, cierre tardío idempotente sin créditos y separación díaUTC/rates. Las3 pruebas CLI ejecutan proceso hijo con dobles internos y sockets externos denegados: defaultdeny, bloqueo preciso antes de DB y wiring completo con allocator FICTICIO20 y dos respuestas HTTPS dobles. El fixture ficticio no acredita tokenización: solo demuestra composición; usage reportado por dobles suma input40/output20, cache y razonamiento no añadidos. Adicionalmente se ejecutaron **9 tests de gates OFF/registro** del módulo B1 (`--testNamePattern "OFF estricto|env ordinario"`), aprobados;13 casos no relacionados omitidos por filtro. Total focal vigente: **86 aprobados**, sin sumar/repetir las515 históricas.
- Sandbox comprobado `<IDENTIDAD_CLUSTER_LOCAL> /24577 /127.0.0.1:55432 /samproject_expo`; identidad en cada conexión y transacción; **DDL0**, `applied:false`, filas técnicas finales `{cuotas:0,tokens:0,reservas:0}`. IDs existentes solo leídos en memoria; sin modificación de cuentas. No se ejecutó CLI con transporte remoto ni se cargó clave real.

### Evidencia externa mínima pendiente (no obtenida)

1. `tokenizer.json` de `https://huggingface.co/openai/gpt-oss-20b/resolve/<REVISION_COMMIT_SHA40>/tokenizer.json`.
2. `tokenizer_config.json` de esa MISMA revisión/origen.
3. `chat_template.jinja` de esa MISMA revisión/origen; si esa revisión no publica archivo separado, obtener y acreditar el `chat_template` exacto embebido en `tokenizer_config.json`, sin inventar un archivo ausente.
4. Commit/revisión inmutable y SHA256 local de cada archivo (valores **aún desconocidos**, no fabricados), más evidencia documental del framing/template realmente aplicado por Groq a tools/Structured Outputs y modelo/revisión servido. El tokenizer base por sí solo no acredita el framing remoto.

Permiso futuro mínimo requerido: **lectura documental y descarga de esos archivos públicos/versionados**, sin inferencia, modelsAPI, claves, cuentas, SDK, instalación o activación. Después hay que validar implementación local compatible y medir fixtures con system+cinco schemas+historial+resultados+schema final antes de decidir caps; no se afirma que1000 sea suficiente.

## Contexto histórico de la preparación anterior

Las secciones Entregado/Gates/Presupuesto/Fuentes/Evidencia siguientes conservan la evidencia anterior, **no describen los cambios posteriores**. La sección inicial prevalece sobre DI obligatoria, bloqueo indefinido y necesidad de cambiar la constante para un ensayo: esos tres puntos están sustituidos. El procedimiento posterior se actualizó abajo.

Fecha de consulta y trabajo histórico: **2026-12-07**. Modelo CANDIDATO, no aceptación remota ni selección definitiva de comportamiento. Requisitos leídos en la preparación anterior: AGENTS, DERCASdocx ZIP/XML en solo lectura, adicendumv1.2 con precedencia, contrato§22 y decisionesIA focales. Este paso implementa, no contrata ni activa.

## Entregado

- Configuración `config-groq.ts` cerrada y tipada; nombres/defaults/caps exactos en contrato§22.5. Parser no carga `.env`, no lee valores de clave y no es importado por bootstrap. Lector secreto diferido solo servidor y bloqueado por constante. Config parcial/aliases IA_ rechazados sin fallback; sin secretos en objeto serializable.
- `transporte-groq-https.ts`: Node HTTPS **real**, hostname/path constantes, TLS verificado, sin proxy env/redirect/retry; aborto y lectura B2 limitada262144 bytes/headers8192. Sin cuerpo de errores remotos ni logs de request/prompts/output/headers sensibles. No hay SDK/dependencias nuevas.
- `proveedor-groq-chat.ts`: wire Chat Completions, no Responses supuesto. Cinco funciones internas canónicas, codec B3 y autorización/registro/render17A/17B2 preservados. Max3 incluyendo final; deadline total15s (reducible), no reiniciado por llamada. Final con schema separado sin tools ni mensajes tool, pues Groq declara Structured Outputs incompatible con tool use. Validación local adicional siempre, sin afirmar aceptación real del schema/payload/modelo.
- `minimizacion-groq.ts`: copia proveedor cerrada por schemas de cinco tools, alias efímeros proyecto/personas/tareas/padres/títulos; conserva cifras, fechas, filas, categorías y paginación. No trunca. Backend conserva originales para renderer y permisos; la IA nunca calcula métricas. `estimar_termino` sigue no disponible.
- `componer-frontera-groq.ts`: composición privada nueva que reutiliza B2/B3/17A/B1, cuota17C y presupuesto durable existentes; GET propio usa esa misma configuración. **No registrada**. AppModule/main/dist y servicios actuales intactos.
- Presupuesto SQL reutilizado: **cero tablas/migraciones nuevas**, cero DDL. Opcional Groq añade check de cuenta RPM/RPD/TPM/TPD/ITPM/OTPM/concurrencia bajo los mismos locks y commit de reserva usuario/global. No mutex local que pretenda multinstancia. Confiar en cuotas entre instancias exige idéntica política y cuenta/modelo compartidos; competidores externos de la organización no se pueden medir con filas locales.
- `smoke-groq-optin.ts` y `scripts/asistente-groq-smoke.cjs`: arnés remoto opt-in **preparado y bloqueado**, no ejecutado. Exige autorización de código, confirmaciones independientes, medidor exacto y presupuesto durable inyectados. CLI sola no inventa esas dependencias ni lee una clave, y no es un comando para activar producción.

## Gates que siguen bloqueando

1. `EGRESO_GROQ_AUTORIZADO=false`, independiente de env; `registroProductivoAsistenteB1` cerrado por su propia constante. Ni key, ni4 aprobaciones env, ni ejecutar CLI habilitan red/registro.
2. **No existe medidor exacto acreditado** de input del modelo, chat template y schemas. El parámetro `medirEntradaExacta` es puerto obligatorio antes del transporte; no implementar mediante longitud bytes/caracteres, tiktoken ajeno o heurística presentada como exactitud. Usage real del proveedor es posterior y no resuelve admisión previa. Reservar todo el contexto131072 por3 llamadas excede20k usuario; no se ha aplicado ese sustituto. Hay que acreditar tokenización/framing exactos o autorizar explícitamente otro contrato de reserva que sea compatible con los topes. Mientras tanto: **cero egreso**.
3. Cuenta Free, condiciones/privacidad, límites exactos de organización/modelo y ausencia de uso externo no aprobados/verificados. No se creó cuenta, clave, suscripción o pago, ni se solicitaron capturas privadas.
4. Aviso pendiente de publicación y aceptación. Los flags servidor representan aprobación operativa, **no prueba de consentimiento individual** ni un nuevo mecanismo de cuentas/consentimiento. No se modificó Frontend/AdminWeb.
5. Payload/schema concreto, tool calling del candidato, usage/razonamiento real, español, latencia y comportamiento remoto **no probados**. Fuentes son documentación, no aceptación de API. No se invocó models/list ni synthetic live.

## Presupuesto autorizado inicial y conservadurismo

FREE: **10 consultas/usuario/díaUTC**, **20000tokens/usuario/díaUTC**, **150000tokens/global/díaUTC**. Input1000/output500 por llamada inicialmente;3 llamadas/15s máximos. Cotas configurables solo dentro de hard caps del contrato; FREE no puede aumentar10/20k/150k. PREMIUM campo futuro inerte, sin planes asignados ni pagos. Laboratorio local previo conserva sus constantes históricas; no lo usar para inferir límites Groq.

Reserva previa máxima = **3×(inputCap+outputCap)**, default4500; requiere caber usuario/global. Aunque consultas tenga techo10, sin devolución de usage confirmado solo caben4 reservas4500 en20k. Saldo propio efectivo es mínimo de consultas y reservas posibles con bolsas usuario/global, nunca promesa de proveedor activo.

Cuenta usa3 requests y todos los tokens máximos por consulta; ventanas75s y24h15s incluyen el posible retraso15s de las llamadas frente al timestamp de reserva. ITPM/OTPM cargan conservadoramente el total contra ambos. No se devuelven reservas a los contadores de rate al finalizar, solo al presupuesto propio/global. Todo RESERVADA ocupa concurrencia hasta finalizar; cualquier INCIERTA bloquea nuevas admisiones comerciales sin TTL/retry/recuperación automática. Esa indisponibilidad deliberada requiere revisión operativa posterior, no borrar reservas para reintentar.

Headers saneados: requests-limit/remaining/reset son **RPD**, tokens-limit/remaining/reset son **TPM**, Retry-After segundos solo429. Se coteja presencia/agotamiento y límites inferiores a los aprobados; divergencia→error/conservación de reserva. No se registran headers crudos ni se confunden con cuota usuario. Error remoto429 se traduce503 y NO se reintenta al expirar Retry-After. No se promete evitar todo429 externo: otro cliente de organización puede consumir cuota fuera de este ledger.

Usage completo por TODAS las llamadas: `prompt_tokens + completion_tokens = total_tokens`; cache es subconjunto input y no se resta al presupuesto usuario; razonamiento detallado no se vuelve a sumar al completion. `include_reasoning:false` excluye texto de razonamiento, **no significa razonamiento gratis/apagado**. Usage ausente/incoherente, exceso, timeout, salida parcial o error→INCIERTA; reserva retenida y total real desconocido, jamás0 inventado. Conserva finalización idempotente y cuota de consulta no reembolsable previas.

## Aviso de privacidad preparado (no publicado)

> Si se activa y aceptas usar el asistente, tu pregunta y una representación reducida de los resultados autorizados se enviarán a GroqCloud. No incluyas contraseñas, claves, datos sensibles ni información personal innecesaria. El backend usa alias para personas, proyectos y tareas en los resultados, pero el texto libre puede seguir identificando personas o revelar información: la redacción automática no anonimiza todo. Las cifras se calculan en SamProject y la IA no puede modificar datos.
>
> Según la documentación Groq consultada el7/12/2026, la inferencia no retiene inputs/outputs por defecto; pueden conservarse temporalmente por fiabilidad/investigación de abuso hasta30d, o más por obligación legal. Los metadatos de uso se conservan siempre. Zero Data Retention puede configurarse en Data Controls por administradores; no asumimos que esté habilitado, ni que Free implique privacidad especial. La ubicación declarada para datos retenidos es GCP en EE.UU.; no garantiza región de inferencia. El cache de prompts es automático, volátil, no desactivable manualmente y expira tras2h sin uso. Revise los controles reales y las condiciones vigentes antes de aceptar.

Nombres/títulos/PII desconocidos en pregunta pueden persistir. Se redactan patrones reconocibles de secretos/correos y nombres ya conocidos de resultados, sin garantía semántica. Consultas nominativas pueden requerir roster/alias y no resolverse en3 llamadas; no enviar roster global ni ejecutar consultas adicionales para suplirlo. No se ha copiado el experimento17D como supuesto permiso de transferencia.

## Fuentes oficiales obtenidas ahora, sin API autenticada

- https://console.groq.com/docs/openai — compatibilidad principalmente OpenAI, no identidad de features/wire; `messages[].name` y varios parámetros no soportados. Groq también ofrece Responses; no implica reutilizar el adaptador previo sin traducción.
- https://console.groq.com/docs/tool-use/local-tool-calling — funciones locales controladas por servidor y `tool_choice`/parallel. No usar ejemplos `eval` de esa página.
- https://console.groq.com/docs/rate-limits — límites organización, primera dimensión que se agota; tabla Free candidato30RPM/1000RPD/8kTPM/200kTPD es resumen con excepciones, no cuota garantizada ni config aplicada. Límites exactos en dashboard de cuenta/modelo; algunas cuentas separan ITPM/OTPM. Cache se descuenta después del procesamiento: puede existir429 aun con cache.
- https://console.groq.com/docs/your-data — inferencia/retención/excepciones/metadatos/ZDR configurable/GCP EE.UU.; no ZDR automático ni garantía regional de inferencia.
- https://console.groq.com/docs/model/openai/gpt-oss-20b y https://console.groq.com/docs/models — contexto131072/outputmáximo65536; tool/structured/reasoning publicados; capacidad y velocidad publicitada no son SLA ni aceptación de esta app.
- https://console.groq.com/docs/structured-outputs — strict soportado para20b con required/additionalPropertiesfalse, pero NO con tool use/streaming. Se separa final; no promesa de semántica correcta por schema.
- https://console.groq.com/docs/reasoning — GPT-OSS low/medium/high, no `reasoning_format`; `include_reasoning:false` permitido. Se usa low sin afirmar razonamiento desactivado.
- https://console.groq.com/docs/prompt-caching — automático volátil,2h sin uso, no desactivable; `prompt_tokens_details.cached_tokens` subconjunto de prompt; usage prompt/completion/total.
- https://console.groq.com/docs/api-reference#chat-create — endpointChat, `max_completion_tokens` (`max_tokens` deprecated), `store` no soportado en Chat, fieldsusage y default none sin tools. Responses documentado aparte/beta.

Consulta documental: **2026-12-07**. Solo GET de documentación pública, no endpoints `api.groq.com`.

## Procedimiento posterior — NO ejecutar ahora

1. Obtener autorización explícita posterior de **egreso sintético**, privacidad/aviso/cuentaFree/condiciones y límites exactos, separada de activación pública. Revalidar documentación y capacidad sin inferir aprobación por tener clave.
2. Revisar y aceptar expresamente la reserva conservadora sintética descrita en la sección vigente (framing remoto no acreditado), sus rechazos oversize y riesgo de exceso antes de conocer usage. Verificar recursos/runtime local y configuración idéntica entre instancias, cuenta/rates y consumidores externos. Ningún env acredita exactitud remota.
3. Solo en consola/launcher privado servidor aprobado, cargar secreto en entorno **del proceso** `AI_API_KEY` desde custodia local segura existente o mecanismo local no eco. No enviarlo por chat, argv, historial shell, logs/bundles, capturas ni crear `.env` versionado. No hay valor ni placeholder de clave en este documento. No usar `setx`/config global. El lector diferido no devuelve secreto en config/errores. Restablecer entorno al terminar y cerrar ese proceso; no reiniciar servicios actuales para probar.
4. Configurar los nombres exactos de contrato§22.5 y aprobar explícitamente4 gates. OFF con otrosAI_* falla parcial: una configuración Groq preparada usa `AI_PROVIDER=groq` pero sigue sin egreso por constante. No configurar parámetros de región como si acreditaran residencia.
5. **No cambiar gates productivos.** Tras autorización expresa NUEVA para ensayo/privacidad/cuenta/límites y aceptación del riesgo residual, usar la vía autónoma exclusiva sintética. Hoy NO ejecutar este procedimiento. El medidor local ya funciona; no falta DI ni cambiarTS. Recursos/wheels/runtime están provisionados para esta máquina, no se descargan automáticamente. El sandbox fijo existente debe estar disponible y las tablas asistentes presentes; el launcher no hace DDL ni arranca PostgreSQL. No reiniciar servicios.
6. PowerShell exacto, **desde `Backend-SamProject`**, exclusivamente para esa futura autorización. Los límites se introducen desde dashboard previamente verificado; no hay defaults de cuenta inventados. Cada aprobación requiere revisión expresa, no se deduce de poseer clave. No usar transcripción/depuración de variables; no copiar la clave a chat/argv/historial/logs. El secreto queda solo en scope Process y se elimina/restaura al terminar:

```powershell
node node_modules/typescript/bin/tsc --incremental false --outDir .artifacts/groq-tokenizer
if ($LASTEXITCODE -ne 0) { throw 'BUILD_FALLIDO' }
$names = @('AI_PROVIDER','AI_BASE_URL','AI_MODEL','AI_API_KEY',
  'AI_FREE_ACCOUNT_APPROVED','AI_PRIVACY_APPROVED','AI_NOTICE_ACCEPTED','AI_RATE_LIMITS_APPROVED',
  'AI_FREE_DAILY_QUERIES','AI_USER_DAILY_TOKENS','AI_GLOBAL_DAILY_TOKENS',
  'AI_MAX_INPUT_TOKENS','AI_MAX_OUTPUT_TOKENS','AI_MAX_ROUNDTRIPS','AI_TIMEOUT_MS',
  'AI_GROQ_RPM','AI_GROQ_RPD','AI_GROQ_TPM','AI_GROQ_TPD','AI_GROQ_MAX_CONCURRENCY',
  'AI_GROQ_ITPM','AI_GROQ_OTPM')
$previous = @{}
foreach ($n in $names) { $previous[$n] = [Environment]::GetEnvironmentVariable($n,'Process') }
try {
  foreach ($n in $names) { Remove-Item "Env:$n" -ErrorAction SilentlyContinue }
  $env:AI_PROVIDER='groq'
  $env:AI_BASE_URL='https://api.groq.com/openai/v1'
  $env:AI_MODEL='openai/gpt-oss-20b'
  foreach ($n in @('AI_FREE_ACCOUNT_APPROVED','AI_PRIVACY_APPROVED','AI_NOTICE_ACCEPTED','AI_RATE_LIMITS_APPROVED')) {
    if ((Read-Host "Tras revisión explícita de $n, escriba APROBADO") -cne 'APROBADO') { throw 'NO_APROBADO' }
    Set-Item "Env:$n" 'true'
  }
  foreach ($n in @('AI_GROQ_RPM','AI_GROQ_RPD','AI_GROQ_TPM','AI_GROQ_TPD','AI_GROQ_MAX_CONCURRENCY')) {
    $v = Read-Host "$n verificado en dashboard/política de cuenta"
    if ($v -notmatch '^[1-9][0-9]*$') { throw 'LIMITE_INVALIDO' }
    Set-Item "Env:$n" $v
  }
  $split = Read-Host '¿Dashboard separa ITPM/OTPM? escriba SI o NO'
  if ($split -ceq 'SI') {
    foreach ($n in @('AI_GROQ_ITPM','AI_GROQ_OTPM')) {
      $v = Read-Host "$n verificado"
      if ($v -notmatch '^[1-9][0-9]*$') { throw 'LIMITE_INVALIDO' }
      Set-Item "Env:$n" $v
    }
  } elseif ($split -cne 'NO') { throw 'REVISION_INCOMPLETA' }
  $env:AI_FREE_DAILY_QUERIES='10'; $env:AI_USER_DAILY_TOKENS='20000'; $env:AI_GLOBAL_DAILY_TOKENS='150000'
  $env:AI_MAX_INPUT_TOKENS='2150'; $env:AI_MAX_OUTPUT_TOKENS='500'
  $env:AI_MAX_ROUNDTRIPS='3'; $env:AI_TIMEOUT_MS='15000'
  $secret = Read-Host 'Clave API solo para este proceso' -AsSecureString
  $ptr = [IntPtr]::Zero
  try {
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $env:AI_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    node scripts/asistente-groq-smoke.cjs --build-dir .artifacts/groq-tokenizer/src `
      --autorizar-ensayo-sintetico-groq --confirmar-egreso-groq --solo-sinteticos --free-privacidad-limites-aprobados
    if ($LASTEXITCODE -ne 0) { throw 'ENSAYO_NO_CONFIRMADO' }
  } finally {
    Remove-Item Env:AI_API_KEY -ErrorAction SilentlyContinue
    if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    $secret.Dispose()
  }
} finally {
  foreach ($n in $names) {
    Remove-Item "Env:$n" -ErrorAction SilentlyContinue
    if ($null -ne $previous[$n]) { [Environment]::SetEnvironmentVariable($n,$previous[$n],'Process') }
  }
  $previous.Clear(); Remove-Variable previous,secret -ErrorAction SilentlyContinue
}
```

**NO ejecutado con red remota.** Bloqueo técnico tokenizerundefined cerrado localmente; siguen pendientes autorización de ensayo/cuenta/privacidad/límites, no exactitud privada imposible ni DI. La primera consulta está fija en launcher: estimación de proyecto sintético con indisponibilidad, sin inputs de actor/pregunta externos. No se ha leído clave ni configurado entorno real. Oversize se rechaza sin truncar. Credenciales DB locales las lee exclusivamente el guard existente, sin volcarlas. El ID existente no sale al proveedor; registros técnicos de ejecución futura se conservan como ledger, no se borran ni se reembolsa incertidumbre. PowerShell/Node crean strings administradas que no garantizan borrado físico inmediato: ZeroFreeBSTR limpia el buffer nativo, no promete eliminar todas las copias del runtime. No usar setx, `.env`, transcripción ni credenciales en argv. Ni key ni los flags convierten aprobaciones pendientes automáticamente en true.

7. Aceptación sintética satisfactoria no habilita chat/endpoints reales. Resolver publicación/aceptación de aviso y autorización independiente de registro/usuarios antes de considerar producción. Conservar OFF mientras falte cualquiera. No modificar cuentas/auth/adjuntos/estimaciones.

## Evidencia local

- **13 suites /515 tests aprobados**,32.271s, ejecución focal única final. Incluye16 tests PostgreSQL reales (12 nuevos Groq y4 presupuesto previo), más config, wire Chat, minimización, HTTP real con conectordoble únicamenteHTTP127.0.0.1 efímero, gate de arnés, codec/parser previos, fronteraHTTP/B1 y orquestador/registro17A. No suite global. Ensayo inicial del mockHTTPS falló por propiedad namespace no redefinible; se corrigió a móduloHTTPS mock antes de conectar exclusivamente loopback. Ejecución final sin fallos/handles pendientes.
- Cubre defaults10/20k/150k/3/15s, configOFF/parcial/alias/URL/modelo inválido, claves diferidas sin lectura, missingusage/cache/razonamiento/total acumulado, máximo3/final/timeout no renovable/aborto, tool_extra/parallel/duplicados/scope/roles/finalrefs, sin texto factual del modelo ni cambios de permisos, preservación métricas/estimación no disponible, HTTP429/redirect/errores sin body/retry, lectura/caps/headerseñales y consumo propio.
- SQL: race12 reservas entre2 actores/instancias admite solo2 por RPM6/concurrencia2; límites RPM/RPD/TPM/TPD/ITPM/OTPM rechazan503 sin cobro parcial; incertidumbre bloquea incluso tras desplazar timestamp; cuota10 rechaza11, tokens20k permiten4 reservas4500 y no5, borde global150k comprobado. Cuota previa conserva pruebas idempotencia/UTC y múltiples usuarios. No cuentas nuevas/modificadas; solo IDs existentes leídos en memoria y filas efímeras de las3 tablas asistentes, limpiadas al terminar.
- Preflight y verificación final por `node scripts/asistente-local-sandbox.cjs`: **sysid<IDENTIDAD_CLUSTER_LOCAL> / OID<OID_LOCAL> /127.0.0.1:55432 /samproject_expo**, DATA sandbox esperado. **DDL0**, `applied:false`, filas finales **`{cuotas:0,tokens:0,reservas:0}`**. Cada conexión del nuevo harness verifica identidad y vuelve a verificar dentro de la transacción. Sin `migrate deploy`, migraciones ajenas ni `_prisma_migrations`.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false`: **exit0**.
- ESLint focal de14 archivosTS modificados/nuevos: **exit0**.
- Build aislado `node node_modules/typescript/bin/tsc --incremental false --outDir "<RUTA_PRIVADA_LOCAL>"`: **exit0**. Artefacto arnés confirmado en `.../src/infraestructura/ia/smoke-groq-optin.js`, sin ejecutarlo, importar artefacto en servicio ni sustituir `dist`.

Comando focal final (ejecutado directamente, no npm/pretest/ensure-pg; flag de PG limitado al proceso de prueba y eliminado en finally):

```powershell
$env:RUN_ASISTENTE_SANDBOX_TESTS='1'
try {
  node node_modules/jest/bin/jest.js --runInBand --runTestsByPath `
    src/infraestructura/ia/config-groq.spec.ts `
    src/infraestructura/ia/proveedor-groq-chat.spec.ts `
    src/infraestructura/ia/minimizacion-groq.spec.ts `
    src/infraestructura/ia/transporte-groq-https.spec.ts `
    src/infraestructura/ia/smoke-groq-optin.spec.ts `
    src/infraestructura/ia/parser-responses-b3.spec.ts `
    src/infraestructura/ia/codec-argumentos-b3.spec.ts `
    src/interfaces/http/asistente-17b2/frontera-17b2.spec.ts `
    src/interfaces/http/asistente-17b2/asistente-b1.module.spec.ts `
    src/aplicacion/asistente/orquestador-17a.spec.ts `
    src/aplicacion/asistente/registro-17a.spec.ts `
    src/infraestructura/repositorios/prisma-presupuesto-groq.sandbox.spec.ts `
    src/infraestructura/repositorios/prisma-presupuesto-local.sandbox.spec.ts
} finally { Remove-Item Env:RUN_ASISTENTE_SANDBOX_TESTS -ErrorAction SilentlyContinue }
```

No se ejecutó CLI remota, no se leyó/solicitó/imprimió clave API ni valores `.env`, no hubo Git/instalaciones/reinicios/cambios a clientes, cuentas o dist actual. No se modificaron ESTADO/DECISIONES raíz: corresponde al orquestador. Prohibiciones de retención y revisión de uso no autorizan recuperar ni liberar reservas inciertas automáticamente.
