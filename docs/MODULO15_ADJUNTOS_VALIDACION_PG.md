# Módulo 15 — Validación PostgreSQL 2A–2D

## Corrida real completada — 2026-11-28 — 5/5 escenarios PASS, P2010 ausente

**Resultado: PASS5 / FAIL0 / NOTRUN0. Migraciones 14/14. `migrate diff`: «No difference detected.». `P2010_TOTAL=0`, `P2010_SHARED151613=0`.**

Bloque de evidencia literal:

```text
SCENARIO1=PASS name=task_delete_real ordenGeneracion=1 hist=1
SCENARIO2=PASS name=project_delete_real ordenes=2 hist=2
SCENARIO3=PASS name=reservation_only orden=1 histDelta=0
SCENARIO4=PASS name=idempotency_replay res=1 mk=1 orden=1 hist=1
SCENARIO5=PASS name=idempotency_conflicts conflictos=2 resAjeno=0 resPropio=1 marcador=1
P2010_TOTAL=0 P2010_SHARED151613=0
SCENARIOS_SUMMARY pass=5/5
```

### Puntos obligatorios

- **Migraciones:** `migrate deploy` aplicó las 14 en orden, incluida `20261128210000_historial_adjuntos_offline`; `migrate status` → «Database schema is up to date!».
- **Esc1** — borrado TAREA con metadata real e `Adjunto.id` distinto de `reservaId`: PASS, 1 orden durable y 1 evento de historial; acredita id real y captura previa a la cascada.
- **Esc2** — borrado PROYECTO con hijos: PASS, 2 órdenes durables y 2 eventos, capturados antes de la cascada.
- **Esc3** — sólo reserva sin fila `Adjunto`: PASS, 1 orden durable y `histDelta=0`; no se inventa evento ADJUNTO y se conservan deuda/cuota/clave/orden.
- **Esc4** — replay de idempotencia: PASS, sin duplicados (1 reserva, 1 marcador, 1 orden, 1 evento).
- **Esc5** — conflictos: PASS, 2 conflictos, 0 reservas ajenas, 1 reserva propia y 1 marcador intactos.
- **P2010:** `pg_advisory_xact_lock_shared(151613)` con `$executeRaw` no volvió a fallar; el writer real completó.
- **Incidente de cierre, NO de producto:** tras los escenarios el postmaster registró `exception 0xC0000142` (STATUS_DLL_INIT_FAILED) al crear procesos hijos y se apagó solo («database system is shut down»); fallo de entorno Windows bajo carga, coherente con la herencia de handles ya documentada. No quedó postmaster, ni listener en 55432, ni `postmaster.pid`.
- **Cleanup:** snapshot independiente con `postgres.exe` propios=0, puerto 55432 sin conexiones y sin `postmaster.pid`; `C:/PostgreSQL/data` nunca leído ni tocado; directorio propio `samproject-pg-9b7e4c2a-...` eliminado con guardas (marcador `owner.txt`, ruta canónica bajo TEMP, 0 reparse).
- **Pendientes sin repetir lo aprobado:** matriz SQL suplementaria de eventos inválidos (entidad/acción/contexto/JSON/versión) NO ejecutada en esta corrida; MinIO/proveedor, scanner real, validación estructural PDF/JPEG/PNG, barrera `allWritersEnded`, LISTO2D y borrado físico siguen OFF. Sin Git ni dependencias nuevas.

## Último intento controlado — 2026-11-28 — STOP de preparación, sin PostgreSQL

**PASS0 / FAIL0 de producto / NOTRUN5; error de preparación1. Migraciones0/14; migrate diff NOTRUN. P2010 shared151613: sin veredicto PG nuevo.** No se acredita ningún PASS parcial ni defecto backend. Único archivo de proyecto editado: este informe; contrato/endpoints sin cambios, sin Git ni cambios de código/schema/client/migraciones/dependencias.

| Escenario autorizado en este intento | Resultado |
|---|---|
| Borrado TAREA real con metadata.id distinto de reservaId y captura previa a cascada | NOTRUN |
| Borrado PROYECTO real con hijos y captura durable/contexto/versiones | NOTRUN |
| Reserva SIN Adjunto: conservar deuda, slot, clave, orden e intención sin inventar evento ADJUNTO | NOTRUN |
| Idempotencia pending/replay confirmado contractual, sin duplicados ni afirmar upload completo | NOTRUN |
| Conflictos de idempotencia entre recursos autorizados y huella distinta, sin mutación | NOTRUN |

Leídos AGENTS, adicendum completo, extracto focal DERCAS DOCX ZIP/XML en memoria, sección reciente/NEXT de este informe y memoria208 completa tras contexto y búsqueda. Creado únicamente marcador `owner` en UUID TEMP nuevo `samproject-pg-7d6388b9-d791-46cd-9011-7768bc9ff76e`. No llegó a escribirse arnés ejecutable ni fixtures. Durante exploración preparatoria una lectura de `src/adjuntos/infrastructure/transaction-helpers.ts` con offset80 devolvió el primer error inesperado: **`Offset 80 is out of range for this file (62 lines)`**. Se aplica STOP conservador inmediatamente: no corregir offset ni reintentar ni iniciar una cadena diagnóstica. Es un error de lectura/preparación de esta sesión, **no** fallo de readiness, PostgreSQL, Prisma ni backend. Operación: herramienta read; nativePrismaCode/metaSQLSTATE/meta.message/cause SQL: no aplican, no hubo SQL. La lectura fuera de rango no modificó el helper.

**Ejecución real:** initdb0, arranque0, conexiones0, SQL0, migraciones0, diff0, fixtures0, escenarios0. Gates node --check/PowerShell AST, guardas de instancia y permisos/puerto previos al arranque: NO ALCANZADOS; no se atribuye a esta sesión el readiness PASS histórico. No se repitieron9 históricos ni110 tests, matriz SQL suplementaria, cuotas/concurrencia/fencing; sin MinIO/scanner/cargas/physical delete ni barrera allWritersEnded sintética.

**Cleanup verificado:** no se inició ningún proceso PostgreSQL, por lo que pg_ctl stop y snapshot de descendientes no aplican. Verificación de procesos PG propios por UUID:0; postmaster.pid ausente; root canónica exacta bajo LOCALAPPDATA/Temp, marcador exacto, único contenido owner y reparse0. Eliminado únicamente ese UUID → **TEMP_EXISTS=False**. No se inspeccionó ni tocó `C:/PostgreSQL/data`, ni se terminó proceso ajeno. No se comprobó listener global tras cleanup porque nunca se abrió uno propio; no se afirma listener0 medido.

**Pendientes:** los cinco escenarios y veredicto P2010 siguen abiertos. Gates proveedor/MinIO, scanner, validación estructural, LISTO2D y borrado físico **OFF**. Recomendación por STOP de preparación: continuar con el siguiente módulo sujeto al orden obligatorio de fases y a sus gates; no declarar cerrado módulo15 ni habilitar integración física. Sin nuevo intento PG en esta sesión. **DETENIDO.**

## Arnés de readiness corregido — 2026-11-28 — una prueba aislada PASS

**Resultado: 1 ejecución aislada PASS (initdb → arranque → conexión/`SELECT 1` → identidad → parada → limpieza). 0 migraciones, 0 diff, 0 escenarios, 0 fixtures, 0 MinIO. Único archivo del proyecto editado: este informe.** Arnés nuevo exclusivo en `C:/Users/samue/AppData/Local/Temp/samproject-pg-4d1f8c2e-9a63-4b57-8e10-c2f7a9d34b85/` (`run.ps1`, `validate.cjs`), eliminado al final. Sin código/schema/migraciones/Prisma Client/contratos/dependencias/clientes/Git. El pendiente «readiness del arnés» de la sección siguiente queda **resuelto como procedimiento verificado**; no reabre ni convierte en PASS los escenarios PG pendientes.

### Causa confirmada del bloqueo de server.err

No fue un fallo del motor ni del backend. `Start-Process postgres.exe -RedirectStandardError` deja el descriptor del archivo abierto mientras el postmaster vive, y `[IO.File]::ReadAllText` abre el archivo en modo que exige acceso compartido total, incompatible con el handle heredado por el hijo. La IOException de sharing es del arnés y ocurre **siempre** que se intenta leer ese log con el servidor en marcha; no depende del contenido ni del estado real de readiness. Consecuencia de diseño adoptada: **ningún log se lee durante el arranque**.

### Procedimiento de readiness corregido (aplicado en esta corrida)

1. `initdb.exe` y `postgres.exe` arrancados con `System.Diagnostics.Process` (`UseShellExecute=false`, `RedirectStandardOutput/Error=true`, `CreateNoWindow`), **Handle retenido inmediatamente tras `Start()`** y PID persistido; stdout/stderr drenados con `ReadToEndAsync()` **en memoria**. Los archivos `init.out/init.err/server.out/server.err` se escriben **sólo después** de que el proceso termina; jamás se abren durante el arranque.
2. Readiness por **cliente `pg` de Node** (`validate.cjs --ready`), resuelto con `createRequire(<Backend>/package.json)`: un intento por invocación, `connect` autenticado contra `127.0.0.1:55432`, `connectionTimeoutMillis=2500` y timeout duro del intento. Salidas: `0` PASS, `3` reintentable (ECONNREFUSED/ECONNRESET/ETIMEDOUT/`57P03`), `4` fatal (credenciales, identidad, SQL). Un puerto que acepta TCP no acredita nada: la identidad se comprueba **dentro** de la misma conexión autenticada.
3. Identidad de instancia antes de cualquier otro paso: `SHOW data_directory` normalizado (`path.win32.normalize`, `\`→`/`, minúsculas, sin barra final) **exactamente** `<TEMP>/samproject-pg-<UUID>/data`; `SHOW port` = `55432`; `SHOW listen_addresses` = `127.0.0.1`; `SELECT 1`. Cualquier desviación es `READY_FATAL`, sin reintento.
4. Esperas acotadas: bucle de readiness en PowerShell con **límite de 40 intentos y deadline global de 45 s**, comprobando `HasExited=false` del postmaster en cada iteración (si muere, `POSTMASTER_EXITED_BEFORE_READY` inmediato). `initdb` con deadline de 120 s; `pg_ctl stop` con deadline de 75 s.
5. Preflight previo a `initdb`: token **no elevado**, ruta canónica bajo `LOCALAPPDATA/Temp`, hoja `samproject-pg-<UUID>`, 0 reparse points, marcador de propiedad, binarios 18.7 presentes, `postmaster.pid` ausente y **55432 libre** por doble vía (`Get-NetTCPConnection` + `netstat -ano`). Nunca se lee ni se toca `C:/PostgreSQL/data`.

Gates antes de ejecutar: `node --check` de **todos** los `.js/.cjs/.mjs` del arnés (1/1 PASS, exit0) y AST PowerShell 0 errores; el propio `run.ps1` los repite antes de `initdb`. Además `--selfcheck` verifica que `pg.Client`/`pg.Pool` son funciones y la versión instalada (8.23.1) **sin abrir conexiones**.

### Resultado real de la única prueba aislada

```text
PREFLIGHT_PASS ELEVATED=False CANONICAL=True REPARSE=0 LISTENERS55432=0
SYNTAX_PASS JS_FILES=1 JS_CHECK=ALL_PASS PS_AST=0_ERRORS
SELFCHECK_PASS PG_CLIENT_FUNCTION=True PG_POOL_FUNCTION=True PG_VERSION=8.23.1 DB_CONNECTIONS=0
INIT_PID=11884 HANDLE_CAPTURED=True HAS_EXITED=True EXIT_CODE=0 EXIT_TYPE=System.Int32
STRUCTURE_PASS PG_VERSION=18 SCRAM_RULES=6 PIDFILE=False
SERVER_PID=10376 HANDLE_CAPTURED=True LOG_READS_DURING_STARTUP=0
READY_ATTEMPT=1
READY_PASS data_directory=c:/users/samue/appdata/local/temp/samproject-pg-4d1f8c2e-9a63-4b57-8e10-c2f7a9d34b85/data port=55432 listen=127.0.0.1 select1=1 server_version=18.7
ISOLATED_READINESS_PASS initdb=1 server_start=1 connections=1 select1=1 migrations=0 scenarios=0 minio=0
STOP_EXIT=0 EXIT_TYPE=System.Int32 HANDLE_CAPTURED=True POSTMASTER_EXITED=True
STOP_VERIFY_PASS ALIVE=0 OWN=0 LISTENERS55432=0 PIDFILE=False
CLEANUP_OWN_UUID_ONLY TEMP_EXISTS=False
WRAPPER_EXIT=0
```

- `initdb` exit **0** `System.Int32` con handle retenido; estructura `PG_VERSION=18`, `postgresql.conf`/`pg_hba.conf`, 6 reglas SCRAM activas, 0 `trust`, `postmaster.pid` ausente antes de arrancar.
- Readiness **en el primer intento**: autenticación SCRAM correcta, `data_directory` idéntico al directorio nuevo bajo el UUID, `port=55432`, `listen=127.0.0.1`, `SELECT 1` = 1, servidor 18.7.
- Parada `pg_ctl stop -m fast -w -t 30` exit **0** `Int32`, handle retenido, postmaster terminado. Verificación posterior independiente al cierre del wrapper: `TEMP_EXISTS=False`, `NETSTAT_55432_LISTEN=0`, `PG_PROCS=0`, `CIM_OWN=0`, `LEFTOVER_DIRS=0`.
- Sin lecturas de log durante el arranque: el defecto que detuvo la corrida anterior **no se reprodujo porque el patrón se eliminó**, no porque se evitara por casualidad.

### Límites de evidencia

Esta corrida acredita **arnés de readiness**, no producto: 0 migraciones aplicadas, 0 `migrate diff`, 0 bases de prueba, 0 fixtures, 0 conexiones Prisma, 0 escenarios de cascadas/idempotencia/matriz SQL. **P2010 shared151613 sigue sin veredicto PG nuevo** y los 5 escenarios permanecen NOTRUN. No se repitieron los 9 históricos ni las 110 offline. MinIO/proveedor, scanner, barrera allWritersEnded, **LISTO2D y borrado físico: OFF**.

### NEXT: patrón de readiness reutilizable (sólo arnés)

```powershell
# postgres.exe: streams drenados EN MEMORIA; ningún archivo de log se abre durante el arranque
$p=[Diagnostics.Process]::new();$p.StartInfo=$psi   # UseShellExecute=false; Redirect*=$true; CreateNoWindow=$true
if(-not $p.Start()){throw 'SERVER_START_UNKNOWN_PRESERVE'}
$h=$p.Handle;$postmasterPid=$p.Id                    # Handle retenido ANTES de cualquier espera
$outTask=$p.StandardOutput.ReadToEndAsync();$errTask=$p.StandardError.ReadToEndAsync()
# readiness: un intento por invocación; identidad DENTRO de la conexión autenticada
$r=& $node $validate '--ready' "--backend=$backend" "--pwfile=$pw" "--expected-data-dir=$data" '--port=55432'
if($r -eq 0){ <# READY_PASS #> } elseif($r -eq 3){ <# reintentar con deadline y HasExited=false #> } else { throw 'READY_FATAL' }
# sólo después de HasExited: $outTask.Result / $errTask.Result -> archivos de log
```

Reglas que no deben relajarse: puerto abierto **no** acredita identidad; `SHOW data_directory` exacto + `SHOW port` son la única acreditación; reintentos siempre con límite y deadline comprobando `HasExited=false` del postmaster; logs escritos sólo con el handle cerrado; limpieza sólo del UUID propio con marcador, ruta canónica y 0 reparse.

## Reanudación exclusiva — 2026-11-28 — STOP readiness del arnés

**PASS0 / FAIL0 de producto / NOTRUN5; FAIL1 de preparación. Migraciones0/14, diff NO EJECUTADO.** Una inicialización y un arranque propios; cero conexiones Nodepg/Prisma, SQL, bases de prueba creadas o fixtures insertadas. No se repitieron los9 escenarios históricos, cuotas/concurrencia/rollback/fencing ni110 unitarias/globales. Único archivo del proyecto editado: este informe; sin código/schema/migraciones/generate/deps/contrato/clientes/Git ops.

| Escenario nuevo autorizado | Resultado |
|---|---|
| `writer_task_delete_real` | **NOTRUN**: STOP previo a conexiones. P2010 shared151613 posterior al fix sigue **sin veredicto PG nuevo**. |
| `writer_project_delete_real` | **NOTRUN**. |
| `reservation_only_parent_delete` | **NOTRUN**. |
| `idempotency_pending_confirmed_conflicts` | **NOTRUN**; ningún enum/replay/HTTP acreditado. |
| `invalid_historial_sql` | **NOTRUN**;0 rechazos23514 observados,0 eventos válidos insertados. |

### Preparación y primer inesperado

Leídos AGENTS, adicendum, DERCAS DOCX ZIP/XML en memoria (extracto focal), informe/NEXT, memoria205 completa tras contexto/búsqueda, schema textual, repositorios reales y helpers, SQL de historial y contrato§16.6. Nuevo UUID exclusivo **651ac727-4cb5-4f32-bcff-871ee39c6539**, creado mediante patch solo con `validate.cjs` y `run.ps1`, bajo LOCALAPPDATA/Temp. Sin rechazo de permisos. Hook TypeScript instalado importa3 repositorios reales sin AppModule/dotenv ni instanciación de PrismaService. Gate textual `String?` para reservaId/url,14 directorios y migración `20261128210000_historial_adjuntos_offline` presentes. **node --check todos JS1/1 PASS y AST PowerShell PASS**, anteriores a PG y repetidos por wrapper; preflight imports PASS.

Fixture revisada pero **no insertada**:4 familias padre/hija,8 reservas previstas mediante repo real/intenciones,6 metadata con UUID distinto de reserva, reservaId real no nulo, url null, usuario/tarea existentes, fixture.pdf/application/pdf/123bytes; familia solo-reserva sin metadata. Version prevista null (no cubre copia no nula). Replay confirmado previsto con ANALIZANDO/marcador sintéticos explícitos, no upload completo ni LISTO/IO/scanner. Proxy preparado solo delega resultados reales y observa outbox/historial dentro de TX inmediatamente antes del DELETE real con metadata/tareas aún presentes; **no alcanzado**, no evidencia de captura. Matriz prevista28 rechazos con SAVEPOINT,4 acciones válidas y excepción legacy versiónNULL; tampoco alcanzada. Ningún bypass de CHECK ni evidencia allWritersEnded inventada.

Token no elevado y55432 libre comprobados. Owner nuevo, contraseña aleatoria no emitida; SCRAM host/local,UTF8/C. `initdb18.7` con **Diagnostics.Process**, Handle retenido antes de WaitForExit, streams separados, espera acotada y comprobación Int32 del NEXT:

```text
SCHEMA_TEXT_PASS MIGRATIONS=14 REAL_REPOS=3
NON_ELEVATED FREE55432 JS_ALL_PASS PS_AST_PASS
init PID=13936 HANDLE_CAPTURED=True
init HAS_EXITED=True EXIT_CODE=0 EXIT_TYPE=System.Int32
WRAPPER_STOP Excepción al llamar a "ReadAllText" con los argumentos "1":
  "El proceso no puede obtener acceso al archivo '<UUID>/server.err'
   porque está siendo utilizado en otro proceso."
```

Después de initdb se ejecutó `Start-Process postgres.exe -D <UUID>/data -p55432 -h127.0.0.1` sin Wait/pg_ctl start, stdout/stderr separados. **Primer inesperado:** readiness intentó `[IO.File]::ReadAllText` sobre stderr todavía abierto por la redirección de Start-Process; IOException por sharing del archivo. STOP inmediato, sin corregir/reintentar el arnés ni ejecutar validador SQL. No es fallo probado del motor ni del backend, ni reaparición de ExitCode null. Log propio leído solo después del stop muestra escucha127.0.0.1:55432 y shutdown; no llegó a acreditar readiness/conexión. No acceso/lectura a `C:/PostgreSQL/data`.

Guardas Nodepg READONLY exact data_directory/port/listen/user/db, CREATE DATABASE seguro, target0tablas, config datasource explícita TEMP,14 migrate deploy y diff vivo **estaban preparados, NO ALCANZADOS**. No se afirma aislamiento conectado ni diff vacío. Sin error Prisma/native/SQLSTATE nuevo: error de preparación .NET, no SQL23514. No parámetros/claves privadas/HMAC/credenciales/URL publicados.

### Finally, cierre y pendiente

`pg_ctl stop -D <UUID>/data -m fast -w -t30` ejecutado siempre tras arranque, mediante Diagnostics.Process/Handle y streams separados: **PID5020, HasExited=True, ExitCode=0 System.Int32**. Snapshot padre+descendientes transitivos observados:13936,17532,12076,19104,14964,7964,4476,16256,10944,10424,5020,14792,16764,17976,15512,16692,18828. Todos ausentes; el muestreo no acredita hijos efímeros no observados. Wrapper exit1. Comprobación independiente antes de borrar: **ALIVE0, OWN0, LISTENERS55432=0, PIDFILE=False, REPARSE0**, owner exacto y ruta canónica exacta bajo TEMP. Eliminado **solo UUID propio** → **TEMP_EXISTS=False**; sin kill ni procesos ajenos.

**Pendiente:** readiness del arnés debe evitar lectura exclusiva del log abierto (revisión autorizada antes de otro runtime); no corregido ni reintentado en esta sesión. Siguen los5 escenarios PG pendientes y P2010 sin validación PG nueva. Contrato/endpoints intactos. MinIO/proveedor, validación estructural, scanner, barrera allWritersEnded y **LISTO2D/borrado físico OFF. DETENIDO.**

## Arnés INITDB exclusivamente — 2026-11-28 — una ejecución aislada

### CAUSA ACREDITADA frente a hipótesis

El fallo anterior acreditado es **captura/decisión del arnés**, no un defecto backend ni fallo demostrado de initdb. Recuperado mediante API oficial autenticada `opencode api get '/api/session/ses_ddaad7aecffe86SskQoe6CXmtR/message?limit=200&order=asc'`, patch de mensaje **msg_225536a1f001Cu1386R7LKoJRV**. No se leyó un archivo TEMP histórico existente: aquel UUID fue eliminado. Código exacto recuperado:

```powershell
$ip=Start-Process "$bin/initdb.exe" -ArgumentList @('-D',"$root/data",'-U','postgres','--auth-host=scram-sha-256','--auth-local=scram-sha-256',"--pwfile=$root/pw",'--encoding=UTF8','--locale=C') -RedirectStandardOutput "$root/init.out" -RedirectStandardError "$root/init.err" -PassThru
if(-not $ip.WaitForExit(30000)){throw 'INIT_TIMEOUT_STOP'};$ip.Refresh();if($ip.ExitCode -ne 0){throw "INIT_STOP exit=$($ip.ExitCode)"}
```

No usaba `Start-Process -Wait`, no retenía explícitamente Handle antes de esperar y no discriminaba null de un código entero. `INIT_STOP exit=` y «Completado» no permiten asignar éxito/fallo al motor. **No se ha acreditado cuál mecanismo interno produjo null**: race, caché, cierre/adquisición de handle y comportamiento del adaptador de propiedades PowerShell siguen hipótesis; no se reprodujo el patrón viejo ni se inició un segundo cluster para compararlos. La prueba nueva demuestra funcionamiento de la captura alternativa, no prueba causal retrospectiva.

Referencia .NET consultada: [Process.ExitCode](https://learn.microsoft.com/en-us/dotnet/api/system.diagnostics.process.exitcode?view=netframework-4.8.1), propiedad Int32, exige proceso terminado/handle válido; recomienda HasExited y WaitForExit sin parámetros para completar manejo asíncrono. No documenta null como código nativo. Runtime local PowerShell **5.1.19041.6456**. Se eligió **System.Diagnostics.Process con UseShellExecute=false y Handle capturado inmediatamente tras Start**, antes de esperar; no se cambiaron permisos. stdout/stderr drenados asíncronamente por separado para evitar bloqueo y guardados en archivos distintos una vez terminados.

### Evidencia nueva real, limitada a INITDB

Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria (extracto focal), adicendum, informe y memoria205 completa. Nuevo UUID exclusivo **e4f09a63-f0bc-4a7d-a43d-fab534a365a5**, bajo `C:/Users/samue/AppData/Local/Temp/samproject-pg-<UUID>/`. Único script creado mediante patch: `run.ps1`; no validate.cjs necesario. Antes de ejecutarlo: **PowerShell AST PASS, JS/cjs/mjs encontrados0**, por tanto ningún JS sin comprobar ni afirmación de node syntax PASS ficticia. Gate sintáctico repetido por el propio arnés antes de initdb.

Preflight token **no elevado**, ruta canónica exacta LOCALAPPDATA/Temp, raíz nueva con solo run.ps1 y sin reparse; owner exacto creado antes de data, password aleatoria solo en archivo propio, nunca emitida. Binario existente `C:/PostgreSQL/bin/initdb.exe` **18.7**. **Una sola inicialización** (consulta `--version` no inicializa): `-D <UUID>/data -U tempprobe --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwfile=<UUID>/pw --encoding=UTF8 --locale=C`. No acceso a `C:/PostgreSQL/data`. Espera de proceso acotada45s, streams5s; ante timeout/null/desconocimiento el código conserva recursos y detiene sin kill ni reintento.

```text
ELEVATED=False CANONICAL=True REPARSE=0 NEW_ROOT=True
AST_PASS JS_FILES=0
initdb (PostgreSQL) 18.7
INIT_PID=5280 HANDLE_CAPTURED=True
HAS_EXITED=True EXIT_CODE=0 EXIT_TYPE=System.Int32
TRACKED_PIDS=5280,14328,15516,10232,1332,9568,15968 ALIVE=0 OWN_COMMAND_PROCESSES=0
STRUCTURE_PASS PG_VERSION=18 FILES=4 DIRS=2 SCRAM_RULES=6 POSTMASTER_PID=False
INIT_SINGLE_PASS SERVER_STARTS=0 SQL=0 MIGRATIONS=0
CLEANUP_OWN_UUID_ONLY TEMP_EXISTS=False
```

Verificados `PG_VERSION=18`, archivos `postgresql.conf`, `pg_hba.conf`, `global/pg_control`, directorios base/global y **6 reglas activas local/host, todas scram-sha-256**, sin mostrar secretos. `postmaster.pid` ausente. PID padre y descendientes transitivos observados durante espera y cierre mediante Win32_Process: todos terminados; además cero procesos PG/initdb/pg_ctl con UUID en comando. El muestreo no es un rastreo de creación exhaustivo de hijos efímeros; no se inventa ese historial. Inicialización puede ejecutar procesos postgres de bootstrap, **no se arrancó servidor ni se probó escucha/SQL**.

Limpieza solo tras HasExited/código entero0, procesos observados ausentes, guardas repetidas de owner, ruta canónica y raíz/descendientes sin reparse; segunda comprobación de procesos antes de borrar exclusivamente UUID propio → **TEMP_EXISTS=False**. No kill, pg_ctl stop, contacto con instancia ajena, SQL, migraciones, fixtures, MinIO, tests de producto ni operaciones Git. **INITDB aislado PASS**, no PASS de cascadas/idempotencia ni del fix P2010. Histórico preservado íntegramente debajo.

### NEXT reutilizable: conservar este patrón de captura

En próxima ejecución separadamente autorizada usar el wait fix; no volver a interpretar null como0/no0. Fragmento del arnés nuevo (si/args ya preparados con redirección, outputs asincrónicos drenados a archivos separados):

```powershell
$p=[Diagnostics.Process]::new();$p.StartInfo=$si
if(-not $p.Start()){throw 'START_UNKNOWN_PRESERVE'}
$nativeHandle=$p.Handle # retener ANTES de WaitForExit
$initPid=$p.Id         # persistir para cierre/descendientes
$outTask=$p.StandardOutput.ReadToEndAsync()
$errTask=$p.StandardError.ReadToEndAsync()
if(-not $p.WaitForExit(45000)){throw 'TIMEOUT_UNKNOWN_PRESERVE_NO_KILL'}
$p.WaitForExit();$p.Refresh()
$ended=$p.HasExited;$code=$p.ExitCode
if(-not $ended -or $null -eq $code -or $code -isnot [int]){throw 'EXIT_UNKNOWN_PRESERVE'}
if(-not $outTask.Wait(5000) -or -not $errTask.Wait(5000)){throw 'STREAM_UNKNOWN_PRESERVE'}
if($code -ne 0){throw 'INIT_NONZERO_PRESERVE'}
```

El ejecutor real usa WaitForExit(100) en bucle hasta deadline45s para registrar descendientes; luego el mismo WaitForExit()/Refresh/HasExited/ExitCode del fragmento. Guardas de estructura, owner/canonical/reparse y procesos siguen siendo obligatorias antes de cleanup. Único archivo de proyecto modificado: este informe; contrato/endpoints intactos. **DETENIDO.** No autorización implícita para iniciar PostgreSQL ni reanudar escenarios pendientes. LISTO2D/borrado físico OFF.

## Cascadas/idempotencia exclusivamente — 2026-11-28 — STOP de preparación initdb

**0/4 escenarios ejecutados: PASS0, FAIL0 de producto, NOTRUN4; 1 FAIL del wrapper de preparación. Migraciones aplicadas0/14 (previstas sólo como setup).** Sin PostgreSQL servidor, conexiones, SQL ni fixtures insertadas. No se repitieron los9 escenarios históricos, cuotas, concurrencia, rollback, fencing, matriz SQL ni las110 pruebas offline. Único archivo del proyecto editado: este informe. Sin cambios de backend/schema/migraciones/dependencias/clientes/contrato/configuración ni operaciones Git. Sin override de modelo ni delegaciones; no se consultó metadata oficial nueva y no se reatribuye la de sesiones anteriores a ésta.

| Escenario autorizado | Resultado nuevo |
|---|---|
| DELETE tarea por writer real, metadata.id distinto de reservaId y captura durable | **NOTRUN** por STOP previo al servidor. |
| DELETE proyecto por writer real, hijos y contexto durable | **NOTRUN**. |
| DELETE padre con sólo reservas/intenciones, sin metadata/evento ADJUNTO inventado | **NOTRUN**. |
| Idempotencia pending/replay confirmado sintético y conflictos recurso/contenido | **NOTRUN**; ni enums ni HTTP409 nuevos acreditados. |

### Preparación y primer inesperado, sin reintento

- Leídos AGENTS, DERCAS DOCX mediante ZIP/XML en memoria (extracto adjuntos/historial/cascada), adicendum, informe/snippet estabilizado, memoria reciente y observación196 completa; revisados schema textual y SQL2A/2B/2D/migración14 y escritores reales tarea/proyecto/adjuntos. Sin diagnóstico DMMF, tests anteriores ni globals. La función `checkSchema` se reconstruyó con el gate acotado del snippet, no con `isRequired` privado.
- UUID **nuevo** exclusivo: `C:/Users/samue/AppData/Local/Temp/samproject-pg-b113d3f8-af28-4a5b-8c82-b307b796a1cc/`. Creación patch aceptada; sólo `validate.cjs`/`run.ps1` iniciales. **node --check TODOS JS/cjs/mjs1/1 PASS**, PowerShell AST **PASS**, anteriores a PG y repetidos por wrapper tras la última edición preparatoria. Preflight textual `reservaId String?`/`url String?`, conteo14 directorios y presencia de `20261128210000_historial_adjuntos_offline`: PASS. Hook TS instalado carga **3 repositorios reales**, sin AppModule/dotenv ni conexiones: PASS. Esto no acredita sus operaciones PostgreSQL.
- Fixture revisada, **no insertada**: usuario/membresía ADMINISTRADOR/espacio/proyecto/tareas existentes antes de reservar; reserva/intención mediante repositorio real; metadata UUID distinto de reserva, reservaId no nulo, url null, FK actor/tarea, MIME application/pdf,123bytes. Sólo-reserva no crea metadata. Versión prevista **null**: el arnés comprueba conservarla, pero no cubriría copia de versión no nula. No se simuló IO terminado, scanner, recepción ni LISTO. Replay previsto: estado ANALIZANDO y marcador confirmado **sintéticos explícitos**, timestamp único con expiración24h, no upload completo. Snapshots de ledger previstos después de terminar todas las altas de cada familia; sin asserts de caída de deuda tras cascada. Ninguna de estas previsiones es evidencia de producto.
- Preflight de sistema: token **no elevado**,55432 **libre**, binario **PostgreSQL18.7**. Owner nuevo y password aleatoria sólo dentro del UUID, no emitida. `initdb.exe -D <UUID>/data -U postgres --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwfile=<UUID>/pw --encoding=UTF8 --locale=C` mediante Start-Process y logs separados; espera acotada30s.
- **Primer inesperado:** tras `WaitForExit(30000)`/`Refresh()`, `$ip.ExitCode` resultó vacío; el wrapper lo comparó con0 y detuvo antes de `Start-Process postgres.exe`. Salida exacta saneada:

```text
SCHEMA_TEXT_PASS MIGRATION_DIRS=14
PREFLIGHT_PASS REAL_REPO_IMPORTS=3 NO_APP_MODULE
WRAPPER_STOP INIT_STOP exit=
wrapper exit=1
```

`init.out` relata bootstrap/post-bootstrap/sincronización y «Completado»; `init.err` está vacío. **No existe exit numérico capturado de initdb**, por lo que no se afirma exit0 ni fallo del motor: el fallo observado es la captura/condición del wrapper. STOP inmediato, sin corregir el arnés ni reanudarlo tras ese runtime. El PID de initdb no se imprimió/persistió; no se inventa snapshot padre/descendientes. **No hubo PID servidor propio**, ni start PG, guardas Nodepg, CREATE DATABASE, Prisma config generado, migrate deploy ni tests. Las guardas de identidad data_directory/puerto/listen/user/db y target0tablas estaban escritas pero **no alcanzadas**; ninguna identidad de instancia se acredita.

**P2010 shared151613 sigue incierto en PG posterior al fix**: no se completó ningún DELETE writer, por lo que esta ejecución no confirma su ausencia. Sin errores nativos Prisma/driver/SQLSTATE nuevos ni plantilla SQL ejecutada que reportar. El FAIL PG histórico permanece histórico; NOTRUN no se transforma en PASS. Sin HTTP: el repositorio devuelve enums para POST, y el eventual mapeo HTTP409 no se probó.

### Finally/limpieza y cierre

El finally del wrapper no invocó pg_ctl stop porque nunca asignó/inició servidor; no se fingió un stop exitoso. Verificación independiente antes de borrar: procesos `postgres.exe/initdb.exe/pg_ctl.exe` cuya línea de comando refiere al UUID exacto **0**, listener55432 **0**, `data/postmaster.pid` **ausente**. Owner exacto, ruta canónica igual a LOCALAPPDATA/Temp/samproject-pg-UUID, raíz y descendientes **sin reparse0**. No se pudo comprobar un conjunto PID transitivo histórico no registrado; se conserva esa limitación. Eliminación sólo de ese UUID tras las guardas → **TEMP_EXISTS=False**. Sin kill ni lectura/contacto con `C:/PostgreSQL/data` o instancias ajenas.

**Pendiente:** reconstrucción autorizada del wrapper antes de otro intento aislado; siguen las4 pruebas de cascadas/idempotencia. Matriz SQL fuera del alcance actual y no ejecutada. Endpoints/contrato intactos. MinIO/proveedor, validación estructural, scanner, barrera allWritersEnded y **LISTO2D/borrado físico OFF**. **DETENIDO.**

## Corrección parcial recuperada y completada — 2026-11-28 — revalidación offline

Se inspeccionó el delta existente **antes de modificar**: ambas llamadas shared151613 de `src/infraestructura/repositorios/prisma-historial-append.ts:22,38` ya eran `$executeRaw`; también estaba corregido el lector en `src/infraestructura/historial/prisma-historial.repository.ts`. **No se rehízo código ni se cambiaron tipos de fence, SQL, claves, transacciones, orden o reglas de negocio.** Se preservaron esos parciales y sus regresiones existentes en `src/infraestructura/repositorios/prisma-historial-append.spec.ts`, `src/infraestructura/repositorios/historial-atomicidad.spec.ts` y `src/infraestructura/historial/prisma-historial.repository.spec.ts`. Único archivo editado en esta recuperación: `docs/MODULO15_ADJUNTOS_VALIDACION_PG.md`.

- Metadatos oficiales READONLY: sesión `ses_ddacfb423ffegwwhFJLh81jTSf`, proveedor **openai**, modelo efectivo **gpt-6.1-sol-fast**, variante **low**; `/api/agent` con location del proyecto confirma **backend.model=null**. Sin override, delegaciones, cambios de configuración ni invocación del modelo anterior.
- Revisión acotada `pg_advisory` de historial/adjuntos: escritores conservan **shared xact151613**, lector conserva **exclusivo xact151613**; marcador adjuntos hashseed151614 ya executeRaw. Comentarios/push `::text` no retornan void y quedan intactos.
- **Ejecutado nuevamente**, Jest directo local `--runInBand --runTestsByPath`: append, atomicidad, lector, persistence adjuntos, advisory-adapter instalado, historial-sql-offline y controller historial: **7/7 suites, 110/110 pruebas PASS**, 0 snapshots. El doble del append rechaza queryRawvoid y verifica barrera previa a INSERT/reloj; el adaptador instalado usa transporte stub. **No acreditan SQL, exclusión ni rollback PostgreSQL reales.**
- TypeScript directo `tsc --noEmit`: **exit0**. ESLint directo sobre los cinco TS del delta focal enumerados arriba (append y spec, atomicidad spec, lector y spec): **exit0**. `git diff --check`: **exit0**, sólo avisos LF/CRLF. Sin npmtest/pretest/ensure-pg ni suites globales.
- El RED histórico de 2 suites/13 fallos relatado abajo **no se repitió** en esta recuperación; no se presenta como prueba nueva. El **FAIL PG anterior permanece FAIL** y los otros cuatro escenarios permanecen **NO EJECUTADOS**. **0 escenarios PG nuevos**. Sin PostgreSQL, MinIO, instalaciones, migraciones/schema, clientes, contrato ni operaciones Git mutantes.

**Pendiente bajo autorización separada:** PostgreSQL real posterior al fix (DELETE tarea/proyecto, capturas, idempotencia, matriz SQL y lector/fence). Sin afirmar cascadas ni rollback durable. Proveedor/scanner/barrera y **LISTO2D / borrado físico OFF**. **DETENIDO.**

## Corrección focal P2010 del fence general — 2026-11-28 — offline

**110/110 pruebas en7 suites PASS; TypeScript completo, lint focal5 archivos y `git diff --check`: exit0. Cero escenarios PostgreSQL nuevos.** Dirty previo preservado; sin arranque PG, pretest/ensure-pg, MinIO, instalaciones, migraciones/schema/constraints, clientes, contrato ni operaciones Git mutantes. Gates y **LISTO2D / borrado físico OFF**.

- Causa observada en la reanudación inferior: `$queryRaw` intenta deserializar el retorno PostgreSQL `void` de `SELECT pg_advisory_xact_lock_shared(151613)`, provocando P2010 / UnsupportedNativeDataType con PrismaPg7.10.1. Cambio de producción **únicamente `$queryRaw` → `$executeRaw`** en `src/infraestructura/repositorios/prisma-historial-append.ts`, función `appendHistorial`. Se conservan literalmente función **shared**, clave151613, lock **xact** sobre el `TransactionClient` recibido y adquisición esperada antes del INSERT/reloj BD; sin lock exclusivo ni de sesión para escritores.
- Equivalente encontrado y corregido únicamente en `src/infraestructura/historial/prisma-historial.repository.ts`: fence lector `SELECT pg_advisory_xact_lock(151613)`, ahora executeRaw; permanece **exclusivo**, misma clave/transaction ReadCommitted/orden antes de autorización, membresía, reloj y página. Consultas normales tipadas permanecen queryRaw.
- Búsqueda acotada `pg_advisory` en src: appendAttachmentHistorial shared151613 y marcador adjuntos hashseed151614 ya usan executeRaw (sin cambios); comentarios/push convierten a `::text` (no void, intactos). Sin otros cambios de negocio.
- Nueva regresión `src/infraestructura/repositorios/prisma-historial-append.spec.ts`: queryRaw del doble rechaza UnsupportedNativeDataType, executeRaw registra SQL exacto y espera una barrera; ningún INSERT/reloj antes de liberar el lock y ambas llamadas sobre el tx recibido. Lector spec registra orden exclusivo/membresía/reloj/página en tx; atomicidad spec deja de tolerar queryRawvoid y reconoce el comando exacto sin inventar un evento. No son pruebas estáticas solamente ni acreditan locks PG reales.
- **RED antes del fix:** Jest directo de append+lector,2 suites/13 pruebas fallan por UnsupportedNativeDataType simulado. **GREEN después:** Jest directo `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath` con append, historial-atomicidad, prisma-historial.repository, persistence adjuntos, advisory-adapter, historial-sql-offline y historial.controller:7 suites/110 pruebas PASS. Se reutilizó prueba existente del **adaptador instalado** `advisory-adapter.spec.ts`: transporte pg stub OID2278 void, executeRaw devuelve rowCount y queryRaw rechaza; sin conexión BD. No es evidencia de PG real posterior al fix.
- `node node_modules/typescript/bin/tsc --noEmit` exit0; ESLint directo sobre los5 archivos TS modificados exit0; diffcheck exit0 (solo advertencias LF/CRLF preexistentes). Único documento modificado: este informe, prepend conservando resultados anteriores.

**Pendiente con autorización separada:** regresión PG real del DELETE tarea/proyecto y capturas, idempotencia y matriz SQL detenidos abajo; además lector/fence general con PrismaPg real. Esta corrección no convierte el FAIL histórico ni los NO EJECUTADOS en PASS; no confirma cascadas, rollback durable ni borrado físico. **DETENIDO.**

## Reanudación PG real — 2026-11-28 — STOP en fence de historial general

**0 escenarios PASS nuevos; primer escenario FAIL por error runtime inesperado; otros4 NO EJECUTADOS. 17 aserciones completadas (incluyen preparación), no17 pruebas de producto. Migraciones14/14 aplicadas, diff vacío exit0.** Los nueve escenarios históricos y los15 estáticos aprobados no se repitieron. Único archivo de proyecto editado: este informe. Sin fixes ni reintentos tras el fallo.

| Escenario autorizado | Resultado de esta ejecución |
|---|---|
| DELETE tarea mediante repositorio real | **FAIL**: `PrismaTareaRepository.eliminar` alcanza `appendHistorial` general y falla en `$queryRaw` del fence compartido por deserialización `void`. No cascada confirmada. |
| DELETE proyecto mediante repositorio real | **NO EJECUTADO** por STOP. |
| Reserva sin metadata, captura durable y ausencia de evento ADJUNTO | **NO EJECUTADO**. |
| Idempotencia pending/replay sintético y conflictos autorizados | **NO EJECUTADO**. No HTTP409 ni enums acreditados en esta ejecución. |
| Matriz SQL inválida de historial, SAVEPOINT/23514 | **NO EJECUTADO**. **0 rechazos23514 esperados observados**; ninguna función/CHECK validada dinámicamente por la matriz. |

### Preparación, aislamiento y alcance real

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria (extracto focal adjuntos/historial), adicendum, contexto/memoria188 completa, informe/snippet NEXT y fuentes actuales de schema, migración14, repositorios tareas/proyectos/adjuntos y helpers de historial/captura. Sin diagnóstico repetido de DMMF ni generación de cliente.
- UUID nuevo exclusivo: `C:/Users/samue/AppData/Local/Temp/samproject-pg-c3e7d120-ef92-42a2-a7d1-cbfc4819a654/`. Archivos iniciales creados mediante patch: `validate.cjs` y `run.ps1`; owner, password, config y logs solo dentro del UUID. **node --check TODOS JS/cjs/mjs:1/1 PASS; PowerShell AST PASS**, previos a PG y repetidos por wrapper. Gate textual NEXT sobre `model Adjunto` confirma `reservaId String?` y `url String?`, sin flags internos. Imports TypeScript actuales revisados/cargados mediante hook TEMP y TypeScript instalado; sin AppModule ni dotenv/config.
- Token no elevado, puerto55432 libre y PostgreSQL18.7 verificados. initdb propio SCRAM host/local, UTF8/localeC, contraseña aleatoria no emitida. `Start-Process postgres.exe -D <UUID>/data -p55432 -h127.0.0.1`, sin Wait, logs separados. No lectura ni acceso a `C:/PostgreSQL/data`.
- Nodepg realiza guardas READONLY antes de mutar: `data_directory` normalizado exactamente UUID/data, port55432, listen127.0.0.1, userpostgres/dbpostgres; CREATE DATABASE con identificador seguro citado `test_adjuntos_c3e7d120ef9242a2a7d1cbfc4819a654`. Guardas target repetidas y **0 tablas** confirmadas.
- Config PrismaTEMP mínima exportdefault, schema/migrations absolutos, datasource explícito nuevo, cwdTEMP, variables de conexión heredadas retiradas del subprocess. CLI local: `migrate deploy --config <TEMP>/prisma.config.ts` → **exit0,14 migraciones aplicadas**, incluida `20261128210000_historial_adjuntos_offline`; `_prisma_migrations.finished_at`=14. `migrate diff --from-config-datasource --to-schema <schema absoluto> --exit-code --config <TEMP>/prisma.config.ts` → **exit0, `No difference detected.`** Preparación, no14 escenarios ni prueba de CHECK.
- PrismaClient instalado + PrismaPg reales, repositorios actuales reales. Proxy solo delega TX/raw y registra plantilla sin parámetros; no sustituye resultados ni usa dobles como evidencia. SQL timeout20s, lock10s, TX30s; no suites globales, cuotas/concurrencia/CAS históricos ni almacenamiento ejecutados.
- Fixture realmente insertada: usuario sintético con campos obligatorios, espacio, membresía ADMINISTRADOR, proyecto independiente no bandeja y tarea existente. Reserva real mediante `reserve` e intención real mediante `persistUploadIntent` (true), scope compartido, claim/generación/fence/key reales, digest válido,123bytes, `fixture.pdf`/`application/pdf`. Metadata creada con `Adjunto.id` UUID distinto de reserva, `reservaId` real no nulo y `url:null`, FK a usuario/tarea existentes, tamaño123/MIME sano. Sin legacy null/null. Reserva CUARENTENA, sin evidencia de recepción/finIO/scanner. Las fixtures de los demás escenarios **no se crearon**.

### Primer error inesperado completo relevante, saneado

```text
UNEXPECTED_STOP phase=delete_task_real
name=PrismaClientKnownRequestError
code=P2010
message:
Invalid `prisma.$queryRaw()` invocation:

Raw query failed. Code: `N/A`. Message: `Failed to deserialize column of type 'void'. If you're using $queryRaw and this column is explicitly marked as `Unsupported` in your Prisma schema, try casting this column to any supported Prisma type such as `String`.`
meta.driverAdapterError.name=DriverAdapterError
meta.driverAdapterError.message=UnsupportedNativeDataType
meta.driverAdapterError.cause.kind=UnsupportedNativeDataType
LAST_SQL_TEMPLATE=SELECT pg_advisory_xact_lock_shared(151613)
PARTIAL_PASS=0 ASSERTIONS=17
```

No `meta.code`, `meta.message`, cause.code/originalCode/originalMessage se expusieron en el error; no inventar SQLSTATE. **Un error inesperado runtime**, distinto del rechazo histórico23514. Plantilla exacta capturada sin parámetros. La fuente `prisma-historial-append.ts:38` usa `$queryRaw` en `appendHistorial` general para ese SELECT; el append especializado ADJUNTO usa `$executeRaw`. La llamada real de tarea ejecuta captura antes del append general y DELETE después. El error impide confirmar el DELETE: **no se midió snapshot posterior de rollback**, no se afirma igualdad ni persistencia del outbox/historial. El avance hasta fence general no sustituye pruebas finales de captura/constraints. No se ejecutó helper aislado para fingir validación de writer.

`VALIDATE_EXIT=` volvió a aparecer vacío en PowerShell tras `Start-Process`/WaitForExit/Refresh: **no hay exit numérico del validador capturado**, aunque el catch Node establece process.exitCode1. Se conserva esta limitación sin arreglarla ni reejecutar. Evidencia primaria: error completo y PARTIAL_PASS0. No parámetros HMAC, secretos, URLs de conexión ni payload privado registrados. La matriz preparada no alcanzada no cuenta como PASS SQL.

### Finally y limpieza efectiva

Snapshot padre/descendientes transitivos propios antes de parar: **9592,18524,18776,19068,14660,14896,11636,1976,18588,14144**. `Start-Process pg_ctl.exe stop -D <UUID>/data -m fast -w -t30`, Wait y logs separados → **STOP_EXIT=0; ALIVE=0; LISTENERS55432=0; PIDFILE=False**. Comprobación posterior independiente: owner exacto, ruta canónica exacta bajo TEMP, raíz/descendientes sin reparse (**0**), todos PIDs snapshot ausentes, listener0/pidfileFalse; borrado únicamente UUID propio → **TEMP_EXISTS=False**. Sin kill ni contacto con instancia ajena.

**DETENIDO sin corrección de backend/arnés ni reintentos runtime.** Sin schema/migrations/clientgenerate/deps/contratos/clientes/Git mutante ni globals. API/endpoints intactos. Cascadas/idempotencia y matriz SQL siguen pendientes; diff vacío no demuestra validez semántica del historial. **Proveedor/MinIO, estructura, scanner, barrera allWritersEnded y LISTO2D OFF.**

## Estabilización exclusiva del arnés — 2026-11-28 — estática, sin PostgreSQL

**PREP textual corregido y validado: 15/15 casos estáticos PASS, JS 1/1 syntax PASS, PowerShell AST PASS. Cero escenarios de producto ejecutados.** Único archivo de proyecto editado: este informe. Sin generación de cliente, cambios de fuentes/schema/migraciones/contrato/dependencias, Git ops, tests backend, SQL, migraciones, diff, MinIO ni arranque PostgreSQL. Los cinco escenarios de la sección siguiente siguen pendientes; gates y **LISTO2D OFF**.

### Causa exacta recuperada, no hipótesis de FieldRef

Leídos AGENTS, DERCAS DOCX por ZIP/XML en memoria (extracto focal adjuntos/historial), adicendum, informe último y memoria188 completa tras búsqueda/contexto mínimos. Recuperación autenticada oficial: `opencode api get '/api/session/ses_ddb166268ffeLq5gaGJQBURfXB/message?limit=200&order=asc'`. Patch/input PREP en mensaje **`msg_224eafbde001MlxWV47gen8W8x`**:

```js
const {PrismaClient,Prisma}=req('@prisma/client'),{PrismaPg}=req('@prisma/adapter-pg');
const adjuntoModel=Prisma.dmmf.datamodel.models.find(x=>x.name==='Adjunto');
assert(adjuntoModel.fields.some(x=>x.name==='reservaId'));
assert.equal(adjuntoModel.fields.find(x=>x.name==='url').isRequired,false);
```

La estructura era **`Prisma.dmmf.datamodel.models[].fields[]`**, NO `runtimeFieldRefs`, ni `prisma.adjunto.fields`, ni un cliente instanciado. Inspección de texto del artefacto instalado7.10.1 `node_modules/.prisma/client/index.js:555–556`: asigna `config.runtimeDataModel = JSON.parse(...)` y llama `defineDmmfProperty(exports.Prisma, config.runtimeDataModel)`. Extracción focal del JSON textual, sin evaluar ese archivo ni consultar la BD:

```json
[{"name":"url","kind":"scalar","type":"String"},{"name":"reservaId","kind":"scalar","type":"String"}]
```

Lectura focal de `node_modules/@prisma/client/runtime/client.js`: `defineDmmfProperty` exporta `ps`, que define getter `dmmf` sobre `Vc(t)`; `Vc` devuelve `{datamodel:{models:Jn(e.models),enums:Jn(e.enums),types:Jn(e.types)}}`; `Jn` convierte entradas a `{name:t,...r}`. Los fields anteriores se conservan: **no existe `isRequired` en esos objetos**, por eso su acceso devuelve `undefined`. No implica url requerida ni cliente desalineado. Esta lectura explica únicamente este artefacto; el arnés corregido **no depende de esos internals**, ni asume contrato estable de sus flags o FieldRefs.

### RECONSTRUCCIÓN NEXT — gate fuente, no introspección privada

Nuevo UUID propio aceptado mediante patch allow: `C:/Users/samue/AppData/Local/Temp/samproject-pg-3dd39ebf-aabb-4fa8-9255-8c9046a436c1/`, solo `validate.cjs` y `run.ps1`. Reconstrucción **focal estática**, no restauración del ejecutor SQL previo. `run.ps1` solo contiene gate sintáctico y llamada `--static`: **nunca ejecutado**, sin funciones de arranque, SQL o migración que puedan invocarse accidentalmente. `validate.cjs` rechaza cualquier modo distinto de `--static`. Para una futura preparación autorizada, sustituir la aserción DMMF anterior por esta función y su llamada al texto fuente:

```js
function checkSchema(source) {
  const clean = source.replace(/"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g,
    token => token.replace(/[^\r\n]/g, ' '));
  const models = [...clean.matchAll(/^model[ \t]+Adjunto[ \t]*\{[ \t]*\r?\n([^{}]*)^\}[ \t]*$/gm)];
  assert.equal(models.length, 1, 'exactly one bounded Adjunto model required');
  const body = models[0][1];
  for (const field of ['reservaId', 'url']) {
    const lines = body.split(/\r?\n/).filter(line => new RegExp('^[ \\t]*' + field + '(?:[ \\t]|$)').test(line));
    assert.equal(lines.length, 1, field + ' must occur once inside Adjunto');
    assert.match(lines[0], new RegExp('^[ \\t]*' + field + '[ \\t]+String\\?(?:[ \\t]+@[^\\r\\n]*)?[ \\t]*$'), field + ' must be String?');
  }
}
checkSchema(fs.readFileSync(path.join(backend, 'prisma/schema.prisma'), 'utf8'));
```

Requiere imports estándar `node:assert/strict`, `node:fs`, `node:path`; ningún parser instalado. **Fuente actual comprobada sin modificar:** `model Adjunto`, `url String?`, `reservaId String? @unique`. El schema es la autoridad para nulabilidad; no se afirma sincronía completa del cliente, validez SQL ni compatibilidad runtime de inserts. Gate textual deliberadamente estrecho: enmascara strings/comentarios conservando saltos, delimita un único modelo Adjunto y exige dos campos únicos con tipo exacto. No es parser completo Prisma; no valida atributos/relaciones/gramática general, no soporta formatos arbitrarios ni comentarios de bloque anidados. Ante formato fuera del subconjunto debe revisarse, no relajarse ni buscar campos en otros modelos.

### Comandos/resultados realmente ejecutados

Desde raíz workspace, con `<UUID>` igual al directorio anterior y `<Backend>` ruta absoluta de Backend-SamProject:

```text
Get-ChildItem <UUID> -Recurse -File | filtrar extensiones .js/.cjs/.mjs
node --check <cada archivo encontrado>       JS_CHECK_PASS=1 (1/1, exit0)
[System.Management.Automation.Language.Parser]::ParseFile(<UUID>/run.ps1, ...)
                                           PS_PARSE_PASS (0 errores)
node <UUID>/validate.cjs --static <Backend>  STATIC_CASES_PASS=15
                                           PUBLIC_EXPORTS_CLI_BIN_PATHS_PASS
                                           CLIENT_VERSION=7.10.1; DB_CONNECTIONS=0
                                           STATIC_EXIT=0
```

Casos: schema actual y mínimo válido; comentarios línea/doc y bloque válidos; rechazo de reservaId ausente, url requerida, campo solo en comentario línea/bloque, campo en otro modelo, tipo Int?, lista String[], nombre prefijado urlBackup, modelo duplicado, campo fingido dentro de string y campo duplicado. **Expectativa del schema actual explícitamente PASS**, no basada en flags runtime.

Prechecks restantes limitados: `createRequire(<Backend>/package.json)` y exports públicos `PrismaClient`, `PrismaPg`, `pg.Client`, `pg.Pool` de tipo function, **sin instanciar ninguno**; versión instalada cliente7.10.1; `require.resolve('prisma/build/index.js')` disponible. Solo existencia de `C:/PostgreSQL/bin/{initdb,pg_ctl,postgres}.exe`, sin ejecutarlos. No dependencia ni suposición sobre createdb/psql/pg_isready. No import dotenv/config, config Prisma existente ni ejecución de CLI validate (evita cargar .env); no generación, instalación o conexión.

Incidente auxiliar conservado: una sonda de lectura inline `node -e` del texto runtime falló por quoting PowerShell/JS antes de ejecutarse: `[eval]:1`, `Expected ',', got 'ident'`, `SyntaxError: Unexpected identifier 'dmmf'`, Node24.15.0, exit1. No era el arnés ni una prueba de producto; lectura posterior con `ReadAllText`/substring PowerShell completó evidencia anterior. No hubo URL, secreto ni conexión en la sonda. El arnés completo había pasado ya `node --check` y sus15 casos.

### Cierre estático

Lecturas permitidas: token `ELEVATED=False`, `LISTENERS55432=0`. Limpieza solo de los dos archivos creados, con ruta canónica exacta, allowlist de nombres y raíz/descendientes sin reparse: `OWN_PG_PROCESSES=0; LISTENERS55432=0; DATA_EXISTS=False; PIDFILE=False; REPARSE=0; EXACT_OWN_FILES=2`; borrado de ambos archivos y directorio vacío → **`TEMP_EXISTS=False`**. No se creó cluster ni se ejecutó pg_ctl stop; no se leyó `C:/PostgreSQL/data`, no se tocó instancia existente. Cero migraciones aplicadas/diffs/SQL/fixtures/escenarios nuevos. **Solo estabilización estática completada; validación PostgreSQL pendiente de autorización separada. DETENIDO.**

## Revalidación autorizada tras corrección de historial — 2026-11-28 — STOP PREP antes de PostgreSQL

**Resultado nuevo: 0 escenarios ejecutados, 0 PASS, 0 FAIL de producto; 1 FAIL de preparación del arnés.** No se inició PostgreSQL, no hubo conexiones, SQL, fixtures insertadas, migraciones aplicadas ni `migrate diff`. Los resultados históricos siguientes se conservan; no se repitieron cuotas, concurrencia, rollback, fencing ni diagnóstico del writer.

| # | Escenario autorizado | Resultado actual |
|---|---|---|
| 1 | DELETE tarea mediante repositorio Prisma real, metadata con ID distinto de reserva, captura previa e historial con identidad real | **NO EJECUTADO** por STOP PREP. |
| 2 | DELETE proyecto mediante repositorio real, hijos/cascadas y contexto/outbox durable | **NO EJECUTADO**. |
| 3 | DELETE padre con solo reservas/intenciones, sin metadata ni evento ADJUNTO inventado | **NO EJECUTADO**. |
| 4 | Idempotencia: pending sin duplicación y conflictos de recurso autorizado/huella | **NO EJECUTADO**. Replay confirmado y HTTP409 no acreditados. |
| 5 | SQL: eventos válidos y rechazos de entidad/acción/contexto/detalle/tipos/versión, con SAVEPOINT | **NO EJECUTADO**. Ningún SQLSTATE nuevo observado;23514 era expectativa, no resultado. |

### Preparación exacta y primer fallo

- Leídos AGENTS, DERCAS DOCX mediante ZIP/XML en memoria, adicendum, memorias188/195/196 completas, decisión aprobada, informe vigente, contrato §16.6, schema, migraciones2A/2B/2D y nueva de historial, repositorios reales y helpers mínimos. Baseline dirty preservado. Recuperación opcional del arnés histórico por API local devolvió `UnauthorizedError`; no se eludió autenticación ni se recuperó aquel arnés.
- Arnés nuevo y exclusivo en `C:/Users/samue/AppData/Local/Temp/samproject-pg-9478177c-a937-44c9-8393-00bd50dafe2c/`: únicamente `validate.cjs` y `run.ps1` antes del preflight. **`node --check` de TODOS los JS/cjs/mjs:1/1 PASS; parser PowerShell PASS**, antes de cualquier intento de PG. Binario consultado: PostgreSQL18.7. `run.ps1` nunca se ejecutó.
- Revisión estática de fixture prevista: usuario con campos obligatorios, membresía ADMINISTRADOR, espacios/proyectos independientes no bandeja, tareas padre/hija con FK existentes; reserva e intención mediante repositorio real. Metadata con `id = metadata-<familia>-<índice>-<UUID>`, **distinto** del UUID devuelto como reservaId, `reservaId` real no nulo, `url:null`, `fixture.pdf`, MIME `application/pdf`,123bytes y relaciones a tarea/actor existentes. Reservas sin metadata siguen siendo reservas. Estado CUARENTENA permitido para captura en cascada; ningún LISTO, scanner, fin físico o barrera acreditados. **Son definiciones no insertadas**, no evidencia runtime de fixture válida. No IDs reales de reserva generados que comparar.
- Existían14 directorios de migraciones en la inspección de rutas previa; la comprobación programática del conteo, `migrate deploy` de las14 (incluida `20261128210000_historial_adjuntos_offline`) y `migrate diff --from-config-datasource --to-schema ... --exit-code` estaban preparados, pero **NO ALCANZADOS**. Tampoco se verificaron CHECK/función mediante SQL; un diff eventual no sustituiría esas pruebas.
- Primera ejecución del preflight: `node <UUID>/validate.cjs --preflight` → **exit1**. La aserción de compatibilidad de `Adjunto.url` esperaba `isRequired === false`; el objeto DMMF instalado devolvió `undefined`. La comprobación de existencia de campos anteriores sí había terminado; esto no acredita el significado de la propiedad ausente ni incompatibilidad del cliente generado. **Fallo del supuesto del arnés, no fallo probado de schema, fixture SQL, backend o migración.** No se hizo diagnóstico adicional, generación, corrección ni reintento tras el STOP.

```text
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
+ actual - expected

+ undefined
- false

at Object.<anonymous> (<UUID>/validate.cjs:51:9)
at Module._compile (node:internal/modules/cjs/loader:1830:14)
at Object..js (node:internal/modules/cjs/loader:1961:10)
at Module.load (node:internal/modules/cjs/loader:1553:32)
at Module._load (node:internal/modules/cjs/loader:1355:12)
at wrapModuleLoad (node:internal/modules/cjs/loader:255:19)
at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
at node:internal/main/run_main_module:33:47
generatedMessage: true
code: ERR_ASSERTION
actual: undefined
expected: false
operator: strictEqual
Node.js v24.15.0
```

### Limpieza y límites de evidencia

No initdb, servidor, base, cliente PG ni proceso PG propio creados: **0 tablas comprobadas,0 migraciones aplicadas,0 diffs ejecutados,0 llamadas SQL,0 fixtures insertadas,0 escenarios de negocio**. No se afirma target vacío/aislamiento conectado ni número de tablas existente. No hizo falta `pg_ctl stop` porque no se inició instancia alguna; no se leyó/tocó `C:/PostgreSQL/data` ni se terminó proceso ajeno.

Limpieza del UUID creado por esta ejecución: marker de propiedad escrito/comprobado solo para cierre, ruta canónica exacta bajo TEMP, reparsepoints0 en raíz/descendientes; archivos previos limitados a los dos del arnés. Comprobación final: `ownPGPids=0 listeners=0 pidfile=False data=False reparse=0 ownerCanonical=True`; borrado exacto del UUID → **`TEMP_EXISTS=False`**. Salida de error conservada en este informe; no quedaron archivos del arnés. No se atribuye cierre de PG a estas comprobaciones.

**Único archivo de proyecto modificado: este informe.** Sin código, migraciones/schema, dependencias, contratos, clientes, Git mutante, Jest/suite global, servicios nuevos ni storage DELETE. Gates proveedor/MinIO/estructuras/scanner/barrera allWritersEnded y **LISTO2D OFF**. La corrección aprobada sigue sin validación PostgreSQL nueva; los cinco escenarios permanecen pendientes. **DETENIDO por PREP, sin autofix.**

## Corrección autorizada §16.6 — 2026-11-28 — exclusivamente OFFLINE

**Decisión aprobada:** fila `Adjunto` existente → `ADJUNTO_ELIMINACION_SOLICITADA` con su `Adjunto.id` real. Solo reserva sin metadata → no evento ADJUNTO, pero captura outbox obligatoria conservando reserva, cuota/deuda, clave y contexto durable. Nunca inventar identidad ni sustituirla por reservaId. §16.6 actualizado; `DECISIONES.md` no editado (texto entregado al orquestador).

**Migración NUEVA, NO aplicada:** `prisma/migrations/20261128210000_historial_adjuntos_offline/migration.sql`, posterior a2D. Conserva SQL publicado sin editar; reemplaza incrementalmente tres CHECK con COALESCE(false) estricto y agrega función especializada ADJUNTO. Mantiene versión1/actor, legacy versiónNULL, reglas PROYECTO/TAREA/movimientos y validador general; añade exclusivamente cuatro acciones contractuales, contexto espacio/proyecto/tarea no vacío y detalle con identidad coincidente, JSON allowlist/tipos exactos (ACEPTADO MIME enum y bytes entero1..5242880, otras solo adjuntoId). Sin cambios RF22/retención180d.

**Archivos de esta intervención**, relativos a Backend salvo contrato:
- Migración anterior (nueva).
- `src/dominio/historial/detalle.ts`: validador especializado `esDetalleAdjunto` fail-closed; general conservado.
- `src/infraestructura/repositorios/prisma-historial-append.ts`: valida contexto y detalle antes del fence/append.
- `src/adjuntos/infrastructure/transaction-helpers.ts`: metadata bloqueada por relación explícita `reservaId` y tarea tras locks existentes ledger/proyecto/tarea/reserva; lectura antes de tombstone/cascada, sin inversión. Reserva sola sigue capturando orden sin append.
- `src/adjuntos/infrastructure/prisma-attachments.repository.ts`: ACEPTADO/LISTO resuelven identidad real de metadata; búsqueda metadata por relación explícita.
- `src/adjuntos/infrastructure/prisma-deletions.repository.ts`: caller interno existente usa metadata real antes de borrarla; no inventa evento si no existe. Sin worker ni borrado físico/storage ejecutado ni nuevo mecanismo.
- `src/adjuntos/infrastructure/persistence.spec.ts`, `src/infraestructura/repositorios/historial-atomicidad.spec.ts`: dobles ajustados a lectura relacional; identidad distinta, sin metadata/outbox, idempotencia, rollback después del tombstone/append rechazado y después de mutar orden durable; fixtures vinculadas por reservaId, no null/null.
- `src/adjuntos/infrastructure/historial-sql-offline.spec.ts` (nuevo): dominio payload/keys/types/null y guardas SQL por inspección estática; **no ejecuta SQL ni demuestra semántica PostgreSQL**.
- Este informe y `../docs/orquestacion/CONTRATO_API.md` §16.6. Sin endpoints nuevos ni cambios de permisos.

**Validaciones finales (herramientas locales; no npm test/pretest/ensure-pg):**
- `node node_modules/jest/bin/jest.js --runInBand src/adjuntos/infrastructure/persistence.spec.ts src/adjuntos/infrastructure/historial-sql-offline.spec.ts src/infraestructura/repositorios/historial-atomicidad.spec.ts` → **91/91 pruebas,3/3 suites PASS, exit0**. Primera ejecución85:4 fallos de dobles/fixture sin metadata; se ajustaron explícitamente, sin relajar validaciones de producción. Final incluye6 casos adicionales, incluido rechazo de metadata relacionada con tarea incorrecta (no equivale a ausencia).
- `node node_modules/prisma/build/index.js validate` → schema válido, exit0, offline.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false` → exit0.
- `node node_modules/eslint/bin/eslint.js src/dominio/historial/detalle.ts src/infraestructura/repositorios/prisma-historial-append.ts src/infraestructura/repositorios/historial-atomicidad.spec.ts src/adjuntos/infrastructure/transaction-helpers.ts src/adjuntos/infrastructure/prisma-attachments.repository.ts src/adjuntos/infrastructure/prisma-deletions.repository.ts src/adjuntos/infrastructure/persistence.spec.ts src/adjuntos/infrastructure/historial-sql-offline.spec.ts` → exit0.
- `git diff --check` → exit0 (advertencias LF/CRLF; baseline dirty preservado). Documentos nuevos revisados sin whitespace final.

**Límite de evidencia:** ninguna migración aplicada, consulta ni prueba PostgreSQL nueva; mocks de rollback no son TX/locks reales. El FAIL histórico23514 y los pendientes de abajo se preservan como historia, NO se declaran resueltos en BD. No suite global, deps/install, cambios package/schema, PG/MinIO/runtime/cargas/LISTO2D, clientes, RF22 ni Git mutante. Próximo gate requiere autorización separada para aplicar migración aislada y probar funciones/CHECK con casos válidos/NULL/tipos/contextos/actor/versión y writers/cascadas/replay pendientes, sin repetir matriz histórica. Scanner/proveedor, barrera allWritersEnded y LISTO2D siguen OFF.

## Diagnóstico focal del writer — 2026-11-28 — incompatibilidad contractual SQL, STOP sin corrección

**Evento exacto reconstruido del código (IDs simbólicos, no parámetros capturados):**

```json
{"entidad":"ADJUNTO","entidadId":"<reserva.id>","accion":"ADJUNTO_ELIMINACION_SOLICITADA","detalle":{"adjuntoId":"<reserva.id>"},"versionHistorial":1,"actorTipo":"SISTEMA","usuarioId":null,"espacioId":"<reserva.espacioId>","proyectoId":"<tarea.proyectoId>","tareaId":"<reserva.tareaId>"}
```

`id` del registro se genera con randomUUID; `creadoEn` procede del reloj BD tras fence compartido. No hay versión dentro de `detalle`: versión1 es columna, no JSON. `metadata` se omite en este caller, por lo que el JSON serializado es exactamente `{"adjuntoId":"<reserva.id>"}`. El ID es de **reserva**, no de metadata `Adjunto`; la fixture vigente tiene IDs distintos. Esto es una discrepancia semántica adicional respecto a `adjuntoId` contractual, pero **no explica ni corrige** el rechazo SQL: cualquier ID y cualquier detalle siguen rechazados para entidad ADJUNTO tipada. No se cambia el ID ni se inventa política para intentos sin metadata.

### Causa acreditada y comparación de contratos

- Cadena: `PrismaTareaRepository.eliminar` → `captureTaskReservations` (incluye hijos) → `tombstone(tx,row,null)` → `appendAttachmentHistorial`. El helper selecciona el proyecto actual de la tarea y usa el mismo TransactionClient. Actualiza tombstone/CAS antes del append; el INSERT de orden durable viene **después**. Proyecto usa el mismo capture; DELETE explícito usa `scope.actor`, mientras captura por cascada usa actor SISTEMA/null. No snapshots de autor, nombres, correos ni mensajes privados.
- SQL publicado `20261127190000_historial_general_expansivo/migration.sql:58–60`: `CHECK ("versionHistorial" IS NULL OR ("entidad" IN ('PROYECTO','TAREA') AND historial_detalle_valido("accion", "detalle")))`. Para el evento anterior: `false OR (false AND false) = false`. La función37–57 devuelve false para **todas** las acciones ADJUNTO por `ELSE false`, independientemente de JSON. No es JSON libre extra, bytes inválidos ni versión mal formada.
- Segunda barrera estática61–67: `historial_entidad_contexto_v1` sólo tiene ramas PROYECTO/TAREA. También excluye ADJUNTO; **no se observó su fallo runtime**. La constraint inicial15–28 sí enumera ADJUNTO y sus cuatro acciones: ello no anula las otras dos constraints.
- Dominio `src/dominio/historial/detalle.ts:18–35`: adjuntos fallan cerrado explícitamente; `esDetalleGeneral('ADJUNTO_ELIMINACION_SOLICITADA', {adjuntoId: ...})` devuelve false. El writer específico no usa ese validador. No existe adaptación de payload que satisfaga el SQL actual manteniendo entidad/acción/version tipadas.
- API §16.6 sí declara entidad ADJUNTO y esas cuatro acciones, con detalle mínimo adjuntoId y MIME/bytes cuando corresponda. RF-34 del adicendum sólo exige historial de proyectos/tareas: no autoriza por sí mismo ampliar la persistencia de eventos ADJUNTO. **Incompatibilidad genuina entre diseño contractual y esquema publicado**, no un defecto del writer reparable sólo eliminando campos. Requiere decisión/aprobación explícita de evolución SQL y semántica del identificador; no se propone migración ni se modifica una aplicada.
- La plantilla SQL capturada y P2010/23514 de la sección siguiente acreditan el primer rechazo. Los valores anteriores son reconstrucción determinista desde fuentes, no valores recuperados del arnés eliminado. `WRITER_ROLLBACK_IDENTICAL=true` es evidencia histórica: no hay captura/outbox durable ni cascada confirmada.

### Alcance y verificaciones de esta intervención

Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum, contexto Engram y observaciones195/188 completas, contrato §16.6, dominio, SQL y callers. Baseline dirty preservado. **Único cambio: este prepend documental. Sin fix ni regresión de código añadida**, por STOP contractual solicitado. No se ejecutó Jest, Prisma validate, typecheck o lint: no hay implementación autorizada que verificar; tampoco se afirma PASS de semántica SQL ejecutada. `git diff --check` inicial/final sin errores (advertencias CRLF previas). No PG/start/ensure-pg/pretest, suite global, dependencia, fixture, schema/migración, contrato, cliente ni Git mutante.

No se sustituye por evento TAREA/ELIMINADO, versión NULL, omisión del append ni relajación de constraints/triggers. Transacciones, rollback, captura durable, reserva y outbox quedan intactos; eliminación de adjuntos sigue siendo lógica/orden durable, sin I/O físico en este recorrido. `allWritersEnded` sin cambios; provider/MinIO, estructura, scanner, barrera y **LISTO2D OFF**. Pendientes writers/cascadas/idempotencia reales permanecen pendientes. **DETENIDO para aprobación contractual específica, sin nuevos PASS SQL.**

## Seis escenarios pendientes con fixture vinculada válida — 2026-11-28 — STOP backend/historial

**Resultado nuevo: 2 PASS, 1 FAIL, 3 NO EJECUTADOS (de 6 previstos).** Las fixtures vinculadas se prepararon correctamente; el primer fallo inesperado fue del writer real al insertar historial de adjunto: **Prisma P2010 / SQLSTATE23514 / `historial_detalle_v1`**. STOP inmediato, sin correcciones ni reintentos. Los nueve escenarios históricos no se repitieron. Las13 migraciones son exclusivamente preparación, no pruebas adicionales.

| # | Escenario | Resultado observado |
|---|---|---|
| 1 | `raw_task_delete_guard_rollback` | **PASS**: DELETE parametrizado sin captura rechazado con23514 `ADJUNTO_CAPTURA_REQUERIDA`; ROLLBACK y snapshot íntegro idéntico. |
| 2 | `raw_project_delete_guard_rollback` | **PASS**: DELETE de proyecto independiente sin captura rechazado con23514 `ADJUNTO_CAPTURA_REQUERIDA`; ROLLBACK y snapshot íntegro idéntico. |
| 3 | `writer_task_delete_real` | **FAIL**: `PrismaTareaRepository.eliminar` alcanzó captura/tombstone, pero el INSERT de `appendAttachmentHistorial` fue rechazado por `historial_detalle_v1`. `WRITER_ROLLBACK_IDENTICAL=true`. No borrado ni captura durable confirmados. |
| 4 | `writer_project_delete_real` | **NO EJECUTADO** por STOP anterior. Fixture independiente preparada, sin invocar writer. |
| 5 | `pending_reserve_lookup_replay_no_mutation` | **NO EJECUTADO**. Preparado para `lookup=pending` y `reserve={replay:'pending'}`; no prueba de replay confirmado ni de respuesta HTTP. |
| 6 | `authorized_resource_and_content_conflicts_no_mutation` | **NO EJECUTADO**. Dos comprobaciones previstas en un escenario: distinto recurso autorizado y distinta huella con mismo actor/operación/clave; sin resultados runtime. |

### Preparación y revisión anteriores a PostgreSQL

- Leídos AGENTS, DERCAS DOCX mediante ZIP/XML en memoria, adicendum, informe vigente y memoria188 completa. Recuperación del arnés anterior por API oficial de sesiones, no desde TEMP eliminado. Inspección focal de schema, migraciones2A/2B/2D, puertos, constructores de repositorios, retornos `reserve/lookup/persistUploadIntent`, capture/tombstone y writers de tareas/proyectos.
- Nuevo UUID exclusivo: `C:/Users/samue/AppData/Local/Temp/samproject-pg-771f8b92-ef31-4cf0-934a-ff76565f715b/`. Patch autorizado únicamente para `validate.cjs` y `run.ps1`; configs/logs/owner dentro del mismo UUID. **`node --check` de TODOS los JS/cjs/mjs:1/1 PASS antesPG**, gate repetido PASS por wrapper; parser PowerShell PASS. Binario PostgreSQL18.7.
- Revisión de fixture: usuario sintético con campos obligatorios, espacio, membresía `ADMINISTRADOR`, proyecto no archivado/no bandeja y tarea/subtarea existentes. Dos familias independientes, cada una con dos reservas reales (10MiB por espacio; un slot por tarea), inferiores a límites5MiB/reserva,10slots/tarea y100MiB/espacio. Reservas/ledger/marcadores obtenidos por `PrismaAttachmentRepository.reserve`, nunca inventados por SQL.
- Cada intención se persistió mediante `persistUploadIntent` real, usando el MISMO scope HMAC de reserva y claim/generación/fence/key reales, digest hex válido,123bytes, `fixture.pdf`, `application/pdf`; cuatro retornos true. Cada familia tiene una metadata con ID distinto del de su reserva, `reservaId` real y `url:null`, FK a tarea/usuario existentes, MIME y tamaño123 coincidentes con intención; reserva permanece `CUARENTENA` con deuda5MiB. La subtarea conserva reserva/intención sin metadata. **Sin fixture legacy**, nulldual, URL ficticia, estadoLISTO, marcador confirmado sintético, scanner ni `allWritersEnded:true`.
- `FIXTURE_PASS linked_reservations_metadata_different_id child_without_metadata independent_projects` observado antes del escenario1. Esta preparación válida no equivale a recepción/confirmación de contenido físico.

### PostgreSQL aislado y ejecución real

- Token no elevado y55432 libre verificados. initdb SCRAM host/local, contraseña aleatoria nunca emitida, UTF8/localeC; `Start-Process postgres.exe -D <UUID>/data -p55432 -h127.0.0.1`, stdout/stderr separados, sin Wait ni `pg_ctl start`. Nunca se leyó/tocó `C:/PostgreSQL/data`.
- Node `pg` existente y conexión loopback con timeout5s. Guardas READONLY antes de SQL mutante: `data_directory` normalizado exactamente propio, port55432, listen127.0.0.1, userpostgres/dbpostgres. CREATE DATABASE mediante Nodepg, prefijo/identificador seguro entre comillas: `test_adjuntos_771f8b92ef314cf0934aff76565f715b`; guardas target y **0 tablas** PASS.
- Config PrismaTEMP mínima `export default`, schema/migrations absolutos, datasource explícito nuevo, cwdTEMP y variables de conexión heredadas retiradas del subprocess. `migrate deploy --config <TEMP>/prisma.config.ts`: **exit0,13 migraciones aplicadas**, conteo13 finalizadas. Sin diff/generate/import.env/AppModule, dependencias ni suites globales.
- Repositorios reales, PrismaClient instalado y PrismaPg; hook TypeScript exclusivamente TEMP. Proxy de instrumentación sólo delega ejecución real y captura plantillas sin parámetros; no dobles para autorización, cuotas, SQL, captura o resultados. **126 llamadas raw /28 plantillas distintas**. Timeouts SQL20s, lock10s, TX30s; no concurrencia ni fencing reejecutados.
- Snapshot de escenarios1/2 y rollback de writer incluye usuarios, espacios, proyectos, tareas, reservas, ambos ledgers, marcadores, intenciones, metadata, órdenes y registros de cambios, ordenados por representación JSON. Se observó igualdad exacta tras cada rollback. No se atribuye supervivencia tras cascada a esta igualdad: la cascada nunca se confirmó.

### Primer fallo inesperado: evidencia completa relevante saneada

```text
phase=writer_task_delete_real
method=$executeRaw
name=PrismaClientKnownRequestError
code=P2010
message:
Invalid `prisma.$executeRaw()` invocation:
Raw query failed. Code: `23514`. Message: `new row for relation "registro_de_cambios" violates check constraint "historial_detalle_v1"`
meta.code=undefined
meta.message=undefined
meta.driverAdapterError.name=DriverAdapterError
meta.driverAdapterError.message=new row for relation "registro_de_cambios" violates check constraint "historial_detalle_v1"
meta.driverAdapterError.cause.code=23514
meta.driverAdapterError.cause.message=new row for relation "registro_de_cambios" violates check constraint "historial_detalle_v1"
meta.driverAdapterError.cause.kind=postgres
meta.driverAdapterError.cause.originalCode=23514
meta.driverAdapterError.cause.originalMessage=new row for relation "registro_de_cambios" violates check constraint "historial_detalle_v1"
WRITER_ROLLBACK_IDENTICAL=true
PASS_COUNT=2 RAW_COUNT=126 TEMPLATE_COUNT=28
```

Plantilla fallida **capturada**, sin valores:

```sql
INSERT INTO registro_de_cambios
 (id,entidad,"entidadId",accion,detalle,"usuarioId","creadoEn","versionHistorial","actorTipo","espacioId","proyectoId","tareaId")
 VALUES (?,'ADJUNTO',?,?,?::jsonb,
 ?,date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC'),1,
 ?,?,?,?)
```

Clasificación: incompatibilidad real escritor/constraints de historial, **no** fixture `adjunto_origen`, ni deserialización de `void`. Fuente focal: `transaction-helpers.ts:33–38` llama a `appendAttachmentHistorial` durante tombstone; `prisma-historial-append.ts:19–25` inserta entidadADJUNTO, versión1 y acción `ADJUNTO_ELIMINACION_SOLICITADA`. Lectura exclusivamente estática posterior al STOP: migración `20261127190000_historial_general_expansivo`, líneas58–60, permite versión1 en `historial_detalle_v1` sólo para entidadesPROYECTO/TAREA; líneas61–67 también restringen contexto a esas entidades. **Sólo `historial_detalle_v1` falló observado**; no se afirma ejecución/fallo de la segunda constraint, ni del fence general `$queryRaw`, ni defecto aislado de las migraciones2A–2D. No se aplicó ninguna corrección, relajación SQL o reintento. Cualquier conciliación del historial queda para autorización específica futura.

El wrapper emitió `VALIDATE_EXIT=` vacío: no capturó valor numérico del proceso Node, por lo que no se inventa exit1/exit0 del validador. La evidencia de fallo es `FAILED_SQL_TEMPLATE`, `UNEXPECTED_STOP` y el resumen2PASS; el arnés configuró `process.exitCode=1` en catch. Esta limitación de captura no se corrigió ni reejecutó.

### Finally y límites

Snapshot de padre/descendientes propios antes de parar: **10276,11256,13908,14900,15676,15860,16192,16592,17456,18692**. `Start-Process pg_ctl.exe stop -D <UUID>/data -m fast -w -t30`, Wait y logs separados: **STOP_EXIT=0; ALIVE=0; LISTENERS55432=0; PIDFILE=False**. Owner exacto, ruta canónica UUID exacta y raíz/descendientes sin reparse verificados: `CLEANUP_GUARDS_PASS OWNER_CANONICAL_REPARSE0`; eliminado sólo UUID creado: **TEMP_EXISTS=False**. Sin matar procesos ajenos ni recursos propios conocidos pendientes. Evidencia emitida antes del borrado.

**Único archivo de proyecto editado: este informe.** Sin cambios de código/schema/migraciones/deps/API/contrato/clientes, Git mutante, Jest/globales, storage/cloud/MinIO, cargas ni DELETE físico. Captura durable/cascada writer y escenarios4–6 siguen pendientes. Replay previsto es semántica **pending** del marcador, no ack de negocio confirmado, recepción de storage ni HTTP409. No módulo aceptado: **provider/MinIO, estructura, scanner, writer barrier y LISTO2D OFF. DETENIDO.**

## Reanudación autorizada con preflight JS — 2026-11-28 — STOP en fixture legacy

**JS syntax PASS ANTES de PostgreSQL; 13 migraciones aplicadas como PREPARACIÓN; 0/6 escenarios nuevos ejecutados, 0 PASS nuevos.** Primer error runtime clasificado: fixture legacy inválida frente a `adjunto_origen`. No se corrigió ni reintentó tras este error. Los nueve escenarios históricos aprobados no se repitieron. No evidencia nueva de cascadas ni idempotencia.

### Preflight y preparación observados

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum, informe vigente y memoria188 completa; recuperación focal del arnés previo mediante API oficial de sesiones y lectura de constructores/writers reales y repositorio de adjuntos. Cliente instalado reutilizado sin generate; sin AppModule, `.env` real, suite global ni dependencias nuevas.
- Patch aceptado en nuevo UUID exclusivo `C:/Users/samue/AppData/Local/Temp/samproject-pg-9b2f8c31-7c02-4eef-a271-b47853b915d4/`: `validate.cjs`, `run.ps1`. Estructura anterior reutilizada, conteo inicial renombrado `tableCount`, identificadores descriptivos separados y seis escenarios preparados. `node --check` sobre **todos** los `.cjs/.mjs/.js` existentes bajo ese UUID (uno: `validate.cjs`) dio PASS antes de iniciar PG; wrapper repitió el mismo gate con PASS. Parser PowerShell PASS. No correcciones sintácticas adicionales necesarias. Binario confirmó PostgreSQL18.7.
- Wrapper acreditó token no elevado y55432 libre; initdb propio SCRAM host/local, secreto aleatorio no emitido, UTF8/localeC. Arranque con `Start-Process postgres.exe`, sin Wait, stdout/stderr distintos, loopback55432. Nunca se leyó/tocó `C:/PostgreSQL/data`.
- Node `pg` existente, loopback explícito y timeout conexión5s, guardas **antes de SQL mutante**: data_directory normalizado exactamente `<UUID>/data`, port55432, listen127.0.0.1, userpostgres, databasepostgres. CREATE DATABASE SQL con prefijo validado y nombre entre comillas; nueva conexión y guardas target PASS; `TARGET_TABLES=0`.
- Config Prisma temporal mínima `export default`, schema/migrations absolutos y datasource URL explícita nueva; cwdTEMP y sin variables de conexión heredadas para migrate. `migrate deploy` exit0; las13 migraciones del proyecto aplicadas y conteo `_prisma_migrations.finished_at`=13. Son preparación, **no13 pruebas**. Sin generate ni cambios de schema/migraciones.
- PrismaClient actual + PrismaPg real y requirehook TypeScript temporal. Dos reservas y sus dos intenciones se crearon mediante repositorio real (`persistUploadIntent` devolvió true); una metadata con ID diferente de reserva se insertó antes del fallo. La siguiente llamada legacy (`reservaId:null,url:null`) falló. No llegó a emitirse `FIXTURE_PASS`.

### Primer error runtime completo relevante, sin parámetros ni secretos

```text
phase=fixture_cascade
name=PrismaClientKnownRequestError
code=P2039
invocation=prisma.adjunto.create(), <UUID>/validate.cjs:30:307
Database error. Code: `23514`. Message: `new row for relation "adjuntos" violates check constraint "adjunto_origen"`
meta.code=undefined
meta.message=undefined
meta.driverAdapterError.name=DriverAdapterError
meta.driverAdapterError.message=new row for relation "adjuntos" violates check constraint "adjunto_origen"
meta.driverAdapterError.cause.code=23514
meta.driverAdapterError.cause.message=new row for relation "adjuntos" violates check constraint "adjunto_origen"
meta.driverAdapterError.cause.kind=postgres
meta.driverAdapterError.cause.originalCode=23514
meta.driverAdapterError.cause.originalMessage=new row for relation "adjuntos" violates check constraint "adjunto_origen"
VALIDATE_EXIT=1
```

La línea30 contiene dos creates secuenciales: primero metadata vinculada (`reservaId` válido, ID distinto), después legacy con ambas claves null. La coordenada307 corresponde al **segundo** create. El primero fue awaited sin error. No atribuir el fallo a `reservaId` desconocido ni a la metadata vinculada. Comprobación focal posterior exclusivamente de lectura: migración2A líneas33–37 permite url nullable, pero exige `CHECK ("reservaId" IS NOT NULL OR "url" IS NOT NULL)`. El legacy sintético violó esa regla: **defecto de fixture**, no incumplimiento demostrado del backend. No se amplía alcance para corregirlo; STOP runtime obligatorio.

No hubo error en raw instrumentado: **58 llamadas raw reales /20 plantillas distintas**, correspondientes a autorización, ledger, reserva, idempotencia de creación e intención. Ninguna plantilla fallida raw que registrar. El fallo fue un delegate Prisma `adjunto.create`, no `$queryRaw`; plantilla parametrizada reconstruible de la llamada: `INSERT INTO adjuntos (nombreArchivo,mimeType,tamanoBytes,tareaId,subidoPorId,reservaId,url,...) VALUES (?,?,?,?,?,?,?,...)`, **no capturada como SQL exacto del driver**. No inventar SQL exacto ni parámetros. No se registraron URLs de conexión, credenciales, HMAC, payloads de autenticación, stacks ni razonamiento interno.

| Escenario preparado | Resultado observado |
|---|---|
| `raw_task_delete_guard_rollback` | NO EJECUTADO; no23514 ADJUNTO_CAPTURA_REQUERIDA observado |
| `raw_project_delete_guard_rollback` | NO EJECUTADO; sin evidencia de rollback de DELETE |
| `writer_task_delete_real` | NO EJECUTADO; sin captura/cascada/orden/outbox acreditados |
| `writer_project_delete_real` | NO EJECUTADO; sin captura/cascada acreditadas |
| `post_pending_and_authorized_conflicts_no_mutation` | NO EJECUTADO; sin acreditación pending/conflict ni HTTP409 |
| `confirmed_post_and_delete_replays_no_mutation` | NO EJECUTADO; marcador confirmado sintético tampoco creado |

**Límites:** insert vinculado y reservas/intenciones observados son preparación parcial, no PASS de escenario ni cobertura de captura antes de cascada. No se midieron snapshots de parent/debt tras rollback, orden dentro de TX, supervivencia de intenciones/ledger ni ausencia de duplicaciones por replay. Retornos pending/replay/conflict del repositorio están preparados como enums, no se asumen excepciones HTTP409. No scanner/almacenamiento real, ni LISTO sintético/2D, ack, worker, DELETE físico o liberación de cuota. No mocks principales. MinIO, estructura, scanner, barrera y LISTO2D **OFF**.

### Cierre y limpieza certificados

Finally tomó snapshot padre y descendientes transitivos propios: **32,1328,3192,7308,9384,12332,14868,17760,18772,19176**. `Start-Process pg_ctl.exe stop -D <UUID>/data -m fast -w -t30`, Wait y logs distintos: **STOP_EXIT=0; ALIVE=0; LISTENERS55432=0; PIDFILE=False**. Owner exacto, ruta canónica UUID exacta bajo TEMP y raíz/descendientes sin reparse: `CLEANUP_GUARDS_PASS OWNER_CANONICAL_REPARSE0`. Sólo ese UUID fue borrado: **TEMP_EXISTS=False**. Sin terminación de procesos ajenos; sin recursos propios conocidos pendientes. Salida de validación capturada antes de borrar TEMP y preservada aquí.

**Único archivo de proyecto editado: este informe.** Sin backend, schema, migrations, deps, clientes, contrato ni Git mutante. API/endpoints intactos. Cascadas e idempotencia siguen pendientes; módulo no aceptado. **DETENIDO sin corrección runtime ni reintento.**

## Continuación exclusiva cascadas e idempotencia — 2026-11-28 — STOP por sintaxis del arnés

**0 escenarios nuevos ejecutados; 0 PASS nuevos. Un error inesperado de arnés, antes de conectar a PostgreSQL.** No se acredita ninguna cascada, writer ni idempotencia en esta intervención. Los nueve escenarios históricos (5 cuotas/concurrencia/rollback y 4 fencing) **no se repitieron**. No se corrigió ni reintentó el arnés tras el fallo.

### Primer error y evidencia conservada

Único intento de ejecución `node <UUID>/validate.cjs`: PowerShell, con `ErrorActionPreference=Stop`, recibió stderr nativo y lanzó `NativeCommandError` / `RemoteException`, indicando `validate.cjs:38`. Los archivos `validation.out` y `validation.err` quedaron vacíos: el wrapper interrumpió la captura al primer registro de stderr. Para no inventar el mensaje faltante, después del apagado se efectuó **únicamente análisis sintáctico estático** `node --check <UUID>/validate.cjs`, sin ejecutar su cuerpo, sin reconectar ni corregirlo. Resultado completo relevante, con ruta propia abreviada:

```text
STATIC_CHECK_EXIT=1
<UUID>/validate.cjs:38
 phase='fixture_idempotency';const j=await fixture();const s=scope(j.u,j.t);const r=await attachments.reserve(s);assert.ok(r.id);
                                                                                  ^
SyntaxError: Identifier 'r' has already been declared
    at wrapSafe (node:internal/modules/cjs/loader:1763:18)
    at checkSyntax (node:internal/main/check_syntax:76:3)
Node.js v24.15.0
```

El mismo ámbito `main` ya declaraba `const {rows:[r]}` para el conteo inicial de tablas. Es un defecto **del arnés temporal**, no del cliente Prisma, fixture persistida, SQL, migraciones ni backend. No existen códigos Prisma/meta/SQLSTATE/causa nativa SQL: Node rechazó el archivo al parsear. La instrumentación raw nunca se inicializó ni ejecutó. No se atribuye este fallo a la validación histórica de metadata ya resuelta estáticamente por regeneración.

| Casos preparados, pero NO ejecutados | Resultado |
|---|---|
| A: `raw_task_delete_guard_rollback`, `raw_project_delete_guard_rollback` | NO EJECUTADOS. No se observó aquí `23514 ADJUNTO_CAPTURA_REQUERIDA`, ni rollback SQL. |
| B: `writer_task_delete_real`, `writer_project_delete_real` | NO EJECUTADOS. No se acredita captura previa, outbox, historial, deuda/intención supervivientes ni orden dentro de TX. |
| C: `post_pending_replay_no_mutation`, `post_key_different_authorized_resource_conflict`, `post_key_different_content_conflict`, `post_confirmed_synthetic_replay_no_mutation`, `delete_request_replay_no_mutation` | NO EJECUTADOS. No se acreditan retornos pending/replay/conflict ni HTTP409; tampoco contadores o ledger. |

Las fixtures previstas (metadata ID distinto de reserva, legacy NULL, subtarea con intención sin metadata y marcador confirmado con estado ANALIZANDO sintético) **no llegaron a crearse**. Ninguna evidencia de recepción real, scanner, LISTO, barrera de escritores o liberación definitiva de cuota. No llamadas ack, storage SDK, DELETE físico ni dobles para resultados principales. Lectura focal detectó que `appendHistorial` general conserva `$queryRaw` para el fence compartido; no se invocó, no se corrigió y **no se afirma** P2010 real en writers.

### Preparación realmente alcanzada y limpieza certificada

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum, informe vigente, memoria188 completa y fuentes focales de repositorios, helpers, historial, schema y triggers. No rediagnóstico/regenerate del cliente.
- Patch aceptado sólo en **nuevo** `C:/Users/samue/AppData/Local/Temp/samproject-pg-a41270da-31fc-4db8-976c-b03b679d9e21/validate.cjs` y `run.ps1`; owner/config/logs propios dentro del UUID. Token no elevado y puerto55432 libre según guardas del wrapper. initdb binario `C:/PostgreSQL/bin/initdb.exe`, UTF8/localeC, SCRAM host/local y contraseña aleatoria no emitida: terminó sin activar la guarda `INIT_FAILED`. Nunca se leyó/tocó `C:/PostgreSQL/data`.
- Arranque propio `Start-Process postgres.exe -D <UUID>/data -p55432 -h127.0.0.1`, stdout/stderr separados, sin Wait ni `pg_ctl start`. **No conexión Node pg ni SQL alguno**, guardas administrativas/target no alcanzadas, ninguna CREATE DATABASE. No config Prisma generado, no migrate deploy: **0 migraciones aplicadas en esta intervención**, las13 históricas no se presentan como repetidas ni como pruebas nuevas.
- Finalmente obligatorio tomó snapshot padre/descendientes transitivos **5444,13384**. `Start-Process pg_ctl.exe stop -D <UUID>/data -m fast -w -t30`, Wait y logs separados: **STOP_EXIT=0; ALIVE=0; LISTENERS55432=0; PIDFILE=False**. Proceso de shell terminó exit1 por el error de arnés; no hubo `VALIDATE_EXIT` capturado, no se inventa su valor.
- Fase exclusivamente de cierre: análisis sintáctico anterior conservado aquí, nueva comprobación de ambos PIDs muertos, puerto libre y pidfile ausente; owner exacto, ruta canónica UUID exacta bajo TEMP y raíz/descendientes sin reparse points. **CLEANUP_GUARDS=PASS; OWNER=PASS; CANONICAL=PASS; REPARSE=0; ALIVE=0; LISTENERS=0; PIDFILE=False; TEMP_EXISTS=False** después de borrar sólo ese UUID. No procesos ajenos terminados ni recursos propios conocidos pendientes.

**Único archivo de proyecto modificado: este informe.** Sin código, schema, migraciones, fixtures de repositorio, dependencias, contratos, clientes, Git mutante o globals. API/endpoints intactos. Cascadas e idempotencia continúan pendientes: no se acepta el módulo. **MinIO, estructura, scanner, barrera y LISTO2D OFF. DETENIDO sin fixes ni reintentos.**

## Sincronización autorizada de Prisma Client — 2026-11-28 — SIN PostgreSQL

**Cliente regenerado correctamente; validación y typecheck PASS; 41/41 tests focales PASS (2/2 suites).** Motivo: alinear el artefacto instalado con el schema vigente, sin corregir fuentes ni fixtures. Esto resuelve la incompatibilidad estática documentada abajo; **no reproduce ni determina la causa exacta del mensaje histórico truncado**.

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum, memoria188 completa e informe previo. Schema focal confirmado sin editar: `Adjunto.url String?`, `reservaId String? @unique` y relación opcional `ReservaAdjunto` con `onDelete: Restrict`.
- Baseline sólo lectura: `git status --short`, `git diff --stat`, `git diff --check`, `git ls-files` y SHA256 de archivos existentes. **202 versionados, 229 archivos incluyendo no versionados**; dirty2A–2D preservado. Los siete versionados previamente modificados mantienen hashes idénticos; tras generación y pruebas, **0/229 cambios de fuentes/documentos** y ningún cambio en status. Diffcheck inicial/final exit0, sólo advertencias CRLF preexistentes. Sin Git mutante.
- Verificada existencia de CLI Prisma, TypeScript y Jest locales; Prisma y cliente instalados **7.10.1**. Desde `Backend-SamProject`, `npm_config_offline=true` y `CHECKPOINT_DISABLE=1` únicamente durante el proceso, restaurados al terminar. **Sin install ni descarga**. Config actual importa `dotenv/config`; no se imprimieron variables ni credenciales y generate/validate no conectaron PostgreSQL.

Comandos ejecutados y resultados exactos:

```text
npx --no-install prisma generate
  exit0; Generated Prisma Client (v7.10.1) to .\node_modules\@prisma\client
npx --no-install prisma validate
  exit0; schema válido
node node_modules/typescript/bin/tsc --noEmit --incremental false
  exit0; sin diagnósticos
node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/adjuntos/infrastructure/persistence.spec.ts src/adjuntos/infrastructure/advisory-adapter.spec.ts
  exit0; 2/2 suites, 41/41 tests, 0 snapshots
git diff --check
  exit0 antes y después
```

Inspección posterior de `node_modules/.prisma/client/schema.prisma` e `index.d.ts`: schema generado reconoce `reservaId String? @unique` y `url String?`. **Ambos** inputs `AdjuntoCreateInput` y `AdjuntoUncheckedCreateInput` admiten `url?: string | null`. El checked usa relaciones `tarea`, `subidoPor` y `reserva?`; el unchecked admite escalares `tareaId: string`, `subidoPorId: string`, `reservaId?: string | null`, compatibles estáticamente con las claves de metadata históricas. DMMF runtime reconoce los campos `url`, `reservaId` y `reserva`; sus propiedades `isRequired/isUnique` devolvieron undefined en esta versión, por lo que la nulabilidad/unicidad se acredita con schema/tipos, no con esos flags. No se instanció PrismaClient ni se intentó insert.

**Alcance y STOP:** artefactos generados sólo bajo `node_modules` ignorado y este informe como único cambio documental adicional. Sin schema, migraciones, fixtures, lógica, package/lock, clientes, API ni contrato modificados; ningún endpoint añadido. No PostgreSQL, ensure-pg/pretest, migrate/db push/db pull, SQL, MinIO, scanner, cargas, suites globales ni lint. **Insert real, cascadas e idempotencia siguen pendientes**; no se repiten ni amplían los PASS PG históricos. Gates y LISTO2D permanecen OFF. **DETENIDO.**

## Diagnóstico exclusivo de preparación — 2026-11-28 — inspección, STOP sin PostgreSQL

**Incompatibilidad estática confirmada entre fixture de metadata y cliente Prisma generado instalado; causa exacta del mensaje histórico todavía no acreditada.** No se corrigió el arnés ni el backend. No se inició PostgreSQL, no hubo inserts nuevos ni PASS de preparación. Los cinco y cuatro escenarios previos se preservan y no se repitieron.

### Fuente exacta recuperada y datos de llamada

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum y memoria188 completa. Se recuperó la sesión `ses_ddb61376fffeSd5crphcs46k7e` mediante API oficial `opencode api get /api/session/{sessionID}/message?limit=200&order=asc` (35 mensajes; ruta comprobada con OpenAPI local). No se leyó el archivo TEMP anterior: ya estaba eliminado. El patch histórico inicial es el mensaje `msg_2249fa9f9001HcRzDY13Bg1IPr`; se revisaron también sus modificaciones posteriores.
- La fixture base retorna `{u:u.id,w:w.id,p:p.id,t:t.id}`. La preparación afectada llama primero `prisma.tarea.create({data:{titulo:'ChildFixture',proyectoId:g.p,tareaPadreId:g.t}})`. `g.p` y `g.t` son IDs creados por la fixture, no relaciones anidadas ni objetos. `TareaUncheckedCreateInput` generado admite ambos campos escalares; `TareaCreateInput` checked exige `proyecto` y admite `tareaPadre`. No se observó mezcla checked/unchecked en esa llamada.
- Después de reservar la subtarea e insertar su intención, llama a **modelo Adjunto, método `prisma.adjunto.create`, argumento `data`** con claves/valores exactos del patch: `{id:metadataId,nombreArchivo:'fixture.pdf',mimeType:'application/pdf',tamanoBytes:123,tareaId:g.t,subidoPorId:g.u,reservaId:b.r.id}`. `metadataId=crypto.randomUUID()`; los restantes IDs proceden de la fixture/reserva. No se imprimen IDs reales, parámetros SQL, credenciales, HMAC ni URLs de conexión.
- `prisma/schema.prisma:305–319` admite `url String?` y `reservaId String?`. En cambio, **el cliente instalado** `node_modules/.prisma/client/index.d.ts:34912–34931` declara `url: string` obligatorio tanto en `AdjuntoCreateInput` como en `AdjuntoUncheckedCreateInput`, y **no declara `reservaId`** en ninguno. Checked requiere relaciones `tarea` y `subidoPor`; unchecked admite `tareaId` y `subidoPorId`. La llamada histórica omite `url` y envía `reservaId`. Por tanto no satisface ninguno de los dos inputs generados instalados. No se trata de un campo obligatorio al que baste pasar null: ese cliente exige string para url.
- Comprobación adicional de sólo lectura con `require('@prisma/client').Prisma.dmmf`: el modelo runtime Adjunto contiene `url`, `tareaId`, `subidoPorId`, pero no `reservaId`; Tarea contiene `proyectoId` y `tareaPadreId`. Esto confirma que la discrepancia no se limita al archivo de tipos. No se instanció PrismaClient, adaptador ni conexión.

### Error histórico: límite de recuperación

La salida histórica conserva exclusivamente `name=PrismaClientValidationError` y este **mensaje parcial**, con ruta propia abreviada aquí:

```text
\nInvalid `prisma.tarea.create()` invocation in
<TEMP-propio-eliminado>/validate.cjs:31:379

  28 await test('current_cl
```

El patch histórico demuestra que `errorInfo` ejecutaba `String(e.message).slice(0,180)` para errores sin código SQL/Prisma conocido. **El mensaje completo no fue emitido por el arnés y no es recuperable de esa salida**; no se inventa su continuación, ni `Unknown argument`, ni `Argument ... is missing`. No se capturaron code/meta/SQLSTATE. Sigue sin resolverse la discrepancia entre etiqueta `tarea.create` y coordenada ubicada en `adjunto.create`; por ello la incompatibilidad demostrada no se presenta como reproducción exacta del error histórico. La última plantilla raw completada corresponde a la intención de la subtarea, coherente con haber avanzado más allá de su creación, pero no sustituye el mensaje perdido.

### Decisión y comprobaciones no ejecutadas

**STOP por incertidumbre y desalineación del artefacto generado, no defecto exclusivamente del arnés demostrado.** Propuesta mínima para una intervención posterior autorizada: alinear el cliente generado con el schema vigente y revisar de nuevo esta única preparación; no añadir una URL legacy ficticia ni eliminar `reservaId` sólo para satisfacer el cliente antiguo. Aquí no se ejecutó generate, no se cambiaron dependencias/código/schema/migraciones y no se aplicó esa propuesta.

No se intentó reproducir con una conexión inexistente: no se presupone que Prisma valide antes de conectar. Cero TEMP nuevos, servicios, migraciones, SQL, suites/Jest, cascadas, writers, idempotencia, Git ops o storage. No hay recursos nuevos que limpiar. Único archivo de proyecto modificado: este informe; API/contrato/endpoints intactos. Gates y cargas OFF. **Resultado estático parcial; detenido sin fixes ni PASS de insert.**

## Pendientes fencing/CAS y cascadas — 2026-11-28 — PARCIAL, STOP por validación de fixture

**4 escenarios PASS; 0 escenarios de cascada completados; idempotencia no ejecutada.** Una sola ejecución PostgreSQL real con repositorio de adjuntos, PrismaClient y PrismaPg existentes. **216 llamadas raw, 23 plantillas distintas**. Los cinco escenarios de reservas/cuotas/concurrencia/rollback aprobados en la sección siguiente son evidencia **anterior, preservada y no repetida**. No se acepta el módulo ni se confirma LISTO2D.

### Resultados nuevos exactos

| Escenario | Resultado y límite |
|---|---|
| `stale_generation_fence_no_mutation` | PASS. Claims con generación incorrecta y, separadamente, fence incorrecto: `renewUpload` retorna null; `persistUploadIntent`, `finalize` y `recordReceived` retornan false. Snapshot SQL completo idéntico antes/después de cada grupo, incluidos ledger, reserva, marcador e intención. `recordReceived` recibe **allWritersEnded:false**, no se fabrica barrera true. |
| `current_claim_renew_and_expired_lease_reject` | PASS. Claim corriente renueva lease con resultado no nulo. Fixture SQL vence después el lease; renew retorna null y persist/finalize false, snapshot idéntico. El claim no incluye autoridad basada en su campo leaseUntil: la autoridad temporal procede de la fila/reloj BD. |
| `older_generation_version_observation_is_not_confirmation` | PASS. Fixture SQL incrementa generación/fence de reserva. `recordVersionVerified` con intención durable de generación anterior, bytes/digest/key exactos y allWritersEnded:false retorna **true, permitido**. Es observación, no CAS de confirmación; reserva sigue CUARENTENA, ioTerminadoEn/liberadoEn null y metadata=0. No se declara fallo por aceptar esta evidencia antigua. |
| `current_2D_intent_blocks_finalize_even_clean_fixture` | PASS. Fixture SQL cambia sólo estado a ANALIZANDO, sin scanner ni IO/barrera acreditados. Claim corriente generación1/fence1, lease vigente, intención durable anterior y scan clean **sintético no acreditado**: finalize retorna false, snapshot idéntico. También recordReceived retorna false con allWritersEnded:false; esta última llamada **no acredita alcanzar la guarda específica de intención**, pues estado/barrera ya impiden la recepción. Ninguna llamada confirma LISTO. |
| Preparación cascadas / writer real tarea | **BLOQUEADO antes de invocar writer y antes de aserciones** por PrismaClientValidationError durante fixture. No PASS de DELETE SQL, rollback de cascada ni captura/outbox. |
| Writer real proyecto, metadata ID distinto, legacy NULL, triggers usuario/espacio y supervivencia SQL tras DELETE | **NO EJECUTADOS / NO ACREDITADOS**. No afirmar ausencia de error OLD.reservaId ni éxito23514. |
| Idempotencia POST/DELETE: pending/replay confirmado, conflicto entre recursos, repetición requestDeletion, expiración24h | **NO EJECUTADA** por STOP; tampoco se preparó/ejecutó continuación después del error. |

Snapshot mediante consultas pg reales `to_jsonb`/agregación ordenada de doce tablas: reservas, ambos ledger, idempotencias, intenciones, adjuntos, órdenes de eliminación, registro_de_cambios, tareas, proyectos, usuarios y espacios_de_trabajo. No dobles FIFO, AppModule, servidor HTTP, storage ni scanner. Fixtures sintéticas de usuario/espacio/membresía administrador/proyecto/tarea; HMAC64hex sintéticos, reserva e intención persistidas por repositorio real. Cambios de lease/generación/estado señalados arriba son **fixture SQL**, no evidencia de workflow runtime completo.

### Primer fallo y detención

- **Tipo:** `PrismaClientValidationError`, sin code/meta/SQLSTATE nativo capturado. Mensaje capturado (truncado a180 caracteres por sanitización): comienza `Invalid prisma.tarea.create() invocation`, coordenada `validate.cjs:31:379`. La línea31 del arnés contenía preparación de segundo contexto, subtarea, reserva/intención, versión sintética y creación de metadata con ID distinto; la coordenada cae en la llamada de metadata. La discrepancia entre etiqueta del mensaje y coordenada **no se diagnostica ni se atribuye a un bug del backend**. No se conserva mensaje completo, argumento rechazado ni causa confirmada. Limitación del arnés, no prueba de una invariante rota.
- Se imprimieron cuatro PASS; después falló la preparación fuera del wrapper `test`. Por ello `phase` quedó con el nombre del **último escenario ya aprobado**, no del punto que falló. No interpretar esa etiqueta como regresión de finalize.
- Última plantilla raw terminada (no consulta fallida): `INSERT INTO intenciones_put_adjuntos ("reservaId",clave,generacion,fence,"digestEsperado","bytesEsperados","nombreArchivo","mimeType") VALUES (?,?,?,?,?,?,?,?)`. No hubo `FIRST_RAW_ERROR`. No hay operación SQL nativa fallida identificada ni SQLSTATE23514 observado. **P2010 no ocurrió**, pero no se extrapola a los writers de cascada/historial general no invocados.
- Node `VALIDATE_EXIT=1`; STOP inmediato, sin corregir fixture/backend, regenerar cliente, repetir ni ejecutar casos restantes. La fixture quedó sólo en la BD desechable, después eliminada con el clúster propio. No hubo comprobación de rollback específica del fallo de validación.

### Aislamiento y limpieza efectivos

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum, memoria contextual, este informe y fuentes mínimas de repositorio/schema/helpers/writers. Token no elevado,55432 libre y PostgreSQL18.7. Patch creó exclusivamente `validate.cjs` y `run.ps1` en **nuevo** `C:/Users/samue/AppData/Local/Temp/samproject-pg-86961466-8e2f-414e-9317-538ee384fc0f`; configs, owner y logs dentro del UUID. Sin rechazo de permisos. Contraseña aleatoria no impresa, initdb UTF8/localeC, SCRAM host/local. Nunca se leyó/tocó `C:/PostgreSQL/data`.
- Arranque `Start-Process postgres.exe -D <UUID>/data -p55432 -h127.0.0.1` sin Wait ni pg_ctl start, stdout/stderr separados. pg existente con connectionTimeout5s; guardas SQL de sólo lectura **PASS** data_directory exacto nuevo, postgres usuario/base, puerto/listen loopback antes de CREATE DATABASE Node pg con nombre generado validado/entrecomillado. Guardas del target `test_adjuntos_869614668e2f414e9317538ee384fc0f` y **0 tablas PASS** antes de migrar.
- Config Prisma TEMP `export default` mínimo, rutas schema/migrations absolutas, URL generada explícita, cwd TEMP, sin dotenv/AppModule ni DATABASE_URL/DIRECT_URL heredadas al CLI. `migrate deploy` exit0, **13 migraciones aplicadas sólo como setup**; sin diff ni rediagnóstico. Hook TypeScript TEMP transpile-only, dependencias ya existentes; sin installs/generación. Pool max1, statement/tx/maxWait120s, lock_timeout90s; no suite global.
- Finally recopiló padre11512 y descendientes transitivos17252,2808,8744,14872,14128,8296,4960,5344,16972. `Start-Process pg_ctl.exe stop -D <UUID>/data -m fast -w -t30` con Wait/logs separados: **STOP_EXIT=0**. **ALIVE=0, LISTENERS=0, PIDFILE=False**. Segunda verificación de PIDs/listener, ruta canónica exacta bajo TEMP, owner exacto y raíz/descendientes sin reparse antes de borrar sólo UUID propio: **TEMP_EXISTS=False**. Sin kill ajeno ni recursos propios conocidos pendientes; scripts/config/logs eliminados después de recopilar salida.

Único archivo de proyecto modificado: **este informe**. Sin código/schema/migraciones/deps/clientes/contrato/Git ops ni cambios globales. **Pendientes:** completar cascadas e idempotencia y la cobertura de autoridad/guardas no acreditada arriba; no se repiten los5/5 anteriores. MinIO, estructura, scanner, barrera de todos los escritores y confirmación/cargas permanecen **OFF**. **DETENIDO sin fixes ni reintentos.**

## Revalidación REAL posterior a executeRaw — 2026-11-28 — cinco escenarios PASS

**Reserva real PASS: P2010 ausente en esta ejecución.** Validación con `PrismaAttachmentRepository`, PrismaClient y PrismaPg instalados, PostgreSQL18.7 aislado. No se infiere este resultado de los41 tests offline anteriores. **5/5 escenarios completados**, proceso Node exit0; **1109 llamadas raw instrumentadas,20 plantillas distintas** (sin parámetros registrados). No fallos SQL/backend ni SQLSTATE nativo de error capturado. Los rechazos de cuota son excepciones de negocio409, no errores SQL.

### Preparación y aislamiento

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum, informe, memoria184 completa y repositorio/schema/tipos focales. Sin repetir diagnósticos anteriores ni suites globales.
- Preflight no elevado, puerto55432 libre, binarios `C:/PostgreSQL/bin` versión18.7. Patch aceptó exclusivamente `validate.cjs` y `run.ps1` en nuevo `C:/Users/samue/AppData/Local/Temp/samproject-pg-bd3f5ccc-5458-4bab-8ff2-04fc7d78ade2`. Owner UUID no reutilizado y guardas de ruta/reparse; configs/logs/password sólo dentro del UUID. Contraseña aleatoria no impresa. Nunca se leyó/tocó `C:/PostgreSQL/data`.
- initdb propio UTF8/localeC, SCRAM host/local. Inicio `Start-Process postgres.exe -D <UUID>/data -p55432 -h127.0.0.1`, sin Wait ni pg_ctl start; stdout/stderr separados. Conexión administrativa con pg absoluto existente: guardas de sólo lectura data_directory exacto, puerto, listen_addresses, current_user y current_database antes de CREATE DATABASE SQL fuera de TX, identificador validado y entrecomillado.
- Base exclusiva `test_adjuntos_bd3f5ccc54584bab8ff204fc7d78ade2`: identidad guardada y **TABLES=0** antes de migrar. Config Prisma TEMP mínimo con schema/migrations absolutos y datasource generado explícito; cwd TEMP, CLI Node directo `migrate deploy --config <UUID>/prisma.config.ts`: **exit0,13/13 migraciones aplicadas sólo como setup**. Sin diff, dotenv, AppModule ni DATABASE_URL heredada.
- Hook TypeScript temporal transpile-only de módulos requeridos, sin transpilar el proyecto ni instalar dependencias. Proxy delega métodos raw al tx real y registra sólo plantillas; captura de errores sanitizada y allowlist recursiva preparada, no activada al no haber error SQL. Pools max1, connection timeout5s, statement/transaction/maxWait120s y lock_timeout90s; no timeouts artificiales observados.

### Resultados reales de repositorio

| Escenario | Resultado acreditado |
|---|---|
| `task_10x5MiB_11_rejected_no_mutation` | Primera reserve real retorna id, sin P2010.10 reservas CUARENTENA de5MiB;11.ª rechazada409 «Límite de adjuntos alcanzado». Snapshot idéntico antes/después del rechazo: ledger espacio/tarea, reservas, marcadores e intenciones. Ledger=52.428.800 bytes;10 slots. |
| `workspace_20x5MiB_21_non_saturated_task_rejected` |20 reservas repartidas10+10 en dos tareas;21.ª en **tercera tarea vacía**, aislando cuota espacio.409 de negocio y snapshot sin cambios; ledger=104.857.600 bytes. |
| `concurrency_same_task` |14 PrismaClient/pools max1,14 backend PID distintos comprobados antes de barrera Promise; Promise.allSettled: exactamente10 éxitos y4 rechazos409; una tarea,10 slots y50MiB. |
| `concurrency_workspace_distinct_tasks` |24 clientes/pools max1,24 backend PID distintos;24 tareas distintas del mismo espacio, inicio por barrera Promise: exactamente20 éxitos y4 rechazos409;100MiB, ninguna tarea saturada. |
| `rollback_aggregate_workspace_ledger_task_ledger_reservation_marker_intent` |TX SQL real exterior, wrapper `$transaction` reutiliza **mismo tx** para `reserve` y `persistUploadIntent`; claim generación/fence/lease de la reserva, scope válido y digest sintético64hex. Ambos retornan éxito, SELECT dentro del tx ve intención insertada; excepción centinela forzada después. Snapshot exterior final idéntico al inicial vacío: rollback de ledger espacio, ledger tarea, reserva, marcador e intención. |

En los cuatro escenarios de cuotas/carreras se contrastaron `sum(bytesContabilizados)` con ledger espacio, count/slots de reservas con cada ledger tarea y límite10; todas las reservas permanecen CUARENTENA y metadata `adjuntos`=0. Consultas reales incluyen `SELECT pg_backend_pid()`, agregados de `reservas_adjuntos`, joins con `ledger_adjuntos_tarea`, snapshot UNION de cinco familias de tablas y lectura interna de `intenciones_put_adjuntos`. Las20 plantillas del repositorio ejecutaron locks/INSERT/UPDATE reales; no sólo dobles. Carreras con inicio coordinado, sin afirmar solapamiento simultáneo de todos los locks serializados.

**Alcance exacto rollback:** agregado de cinco tablas/familias anteriores; metadata, outbox e historial **no fueron escritos** ni se acredita su rollback. No se añadieron operaciones artificiales para fabricar cobertura. Marcadores se comprueban como parte de atomicidad, sin casos de lógica de idempotencia/replay. Sin CAS/fencing, cascadas, scanner ni transición LISTO.

### Cierre efectivo

Finally recopiló padre15972 y descendientes transitivos15180,15752,10532,16120,16264,2680,15224,16360,14956. `Start-Process pg_ctl.exe stop -D <UUID>/data -m fast -w -t30`, Wait y logs separados: **STOP_EXIT=0**. Verificación posterior **ALIVE=0, LISTENERS55432=0, PIDFILE=False**. Ruta canónica exacta, owner exacto y ausencia de reparse points raíz/descendientes antes de borrar únicamente UUID propio: **TEMP_EXISTS=False**. Scripts/config/logs temporales eliminados tras emitir evidencia; sin recursos propios conocidos pendientes ni procesos ajenos terminados.

Único archivo de proyecto modificado en este incremento: este informe; historia inferior preservada. Sin cambios código/schema/migraciones/deps/API/contrato/clientes ni Git operaciones. Sin MinIO, cargas/storage DELETE, scanner o suites adicionales. **Pendientes:** fencing/CAS, cascadas, lógica de idempotencia, rollback metadata/outbox/historial, esquema/proveedor/estructura/scanner y barrera de todos los escritores; gates/cargas/LISTO2D siguen **OFF**. P2010 resuelto acreditado sólo en el recorrido real probado; no certifica el historial general publicado ni validación integral2A–2D. **DETENIDO.**

## Corrección mínima P2010 — 2026-11-28 — verificación sin PostgreSQL real

**Aplicada sólo al bloque 2B; cargas/gates permanecen OFF.** `marker` cambia `$queryRaw` por `$executeRaw`, conservando exactamente `SELECT pg_advisory_xact_lock(hashtextextended($1, 151614))`, JSON `[actor, operation, keyHmac]`, TransactionClient y orden autorización → lock → marcador → reloj. Equivalente localizado en `appendAttachmentHistorial`: mismo cambio para `SELECT pg_advisory_xact_lock_shared(151613)` antes del INSERT. La función publicada `appendHistorial` permanece intacta, incluida su consulta previa: no se corrige ni se acredita aquí su compatibilidad. Helpers transaccionales y claims de eliminación revisados focalmente: no contienen otro advisory lock equivalente. Sin auditoría extensa ni cambios de keys, cuotas, scopes, migraciones o locks de sesión.

### Fuente de compatibilidad y regresiones

- Inspección **previa** de `node_modules/@prisma/adapter-pg/dist/index.js`, versión instalada 7.10.1: `queryRaw` líneas628–660 usa `fieldToColumnType` y rechaza `UnsupportedNativeDataType`; `executeRaw` líneas667–670 usa el mismo `performIO` pero devuelve exclusivamente `rowCount ?? 0`, sin conversión Prisma de columnas. `performIO` líneas677–695 conserva SQL/args y usa transporte pg; no se afirma ausencia de parsers de transporte pg, sino ausencia de la conversión Prisma que falla con void.
- `advisory-adapter.spec.ts`: adaptador instalado real, únicamente transporte `Pool.query` stub, respuesta con OID void2278/rows/rowCount1. Mismo SQL parametrizado: executeRaw devuelve1 y queryRaw rechaza cause.kind UnsupportedNativeDataType. Sin conexión ni PostgreSQL real; no demuestra ejecución de locks SQL ni integración completa PrismaClient/servidor.
- `persistence.spec.ts`: doble transaccional rechaza explícitamente queryRaw advisory void y devuelve rowCount1 para executeRaw. Regresiones verifican SQL exacto, parámetros, uso del tx y orden del marcador y fence de adjuntos. El original fallaría al reservar por UnsupportedNativeDataType, además de incumplir la aserción de executeRaw. Sin modificar fixtures ni aserciones existentes. Primer pase: 20 fallos/20 éxitos al hacer visible el fence equivalente de adjuntos; corregido sólo ese helper2B, sin tocar appendHistorial general. Pase final: **41/41 tests, 2/2 suites**.

### Archivos y comandos ejecutados

Desde `Backend-SamProject`, sin npm lifecycle ni pretest/ensure-pg:

```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/adjuntos/infrastructure/persistence.spec.ts src/adjuntos/infrastructure/advisory-adapter.spec.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js src/adjuntos/infrastructure/prisma-attachments.repository.ts src/adjuntos/infrastructure/persistence.spec.ts src/adjuntos/infrastructure/advisory-adapter.spec.ts src/infraestructura/repositorios/prisma-historial-append.ts
git diff --check
```

Resultado final: Jest exit0 41/41; typecheck completo exit0; lint focal exit0; diffcheck exit0 (avisos CRLF de dirty previos, no errores). Cambios de esta intervención: los cuatro archivos TS anteriores y este único informe. Dirty previos preservados, incluida la función appendAttachmentHistorial ya local/no publicada; sólo se sustituye su mecanismo de lock. Requisitos AGENTS/DERCAS/adición y memoria184 leídos. Sin cambios de API/contrato/endpoints, clientes, RF22 ni historial general publicado.

**Límites y pendientes:** cero pruebas PostgreSQL reales en esta corrección, cero arranques de servicios, dependencias instaladas o Git writes. No MinIO/storage/cargas. Falta revalidar con autorización una reserva real y luego cuotas tarea/workspace aisladas, concurrencia, rollback, fencing, cascadas e idempotencia reales; los dobles FIFO no los acreditan. Evidencia histórica abajo preservada sin reescritura. Corrección detenida tras verificaciones offline.

## Diagnóstico exclusivo primera reserve — 2026-11-28 — causa acreditada, sin corrección

**Código Prisma P2010; SQLSTATE nativo no disponible (mensaje `Code: N/A`).** Mensaje relevante: `Failed to deserialize column of type 'void'`. Una única invocación de `PrismaAttachmentRepository.reserve`, fixture mínima real válida, se detuvo en la consulta raw número **7**, dentro de `marker`. **Clasificación: incompatibilidad backend/adaptador al deserializar el resultado de `$queryRaw`; no hay evidencia de fallo de migración ni de fixture.** No se ejecutó una segunda reserva ni se aplicó corrección.

### Evidencia focal

Constructor real `Pick<PrismaClient, '$transaction'>`, PrismaClient + PrismaPg existentes, hook TypeScript temporal y proxy del transaction client: métodos raw delegados sin modificar consultas, registro únicamente de plantillas, nunca parámetros. Fixture creada mediante Prisma: usuario, espacio, membresía ADMINISTRADOR, proyecto no archivado y tarea; scope POST_ADJUNTO con HMAC sintéticos de 64 hex y namespaceVersion string. `FIXTURE_PASS`, `RESERVE_INVOCATIONS=1`.

Secuencia real de plantillas; **1–6 completadas**, 7 primer fallo:

```sql
-- 1 $executeRaw
INSERT INTO ledger_adjuntos_espacio ("espacioId") VALUES ($1) ON CONFLICT DO NOTHING
-- 2 $queryRaw
SELECT "espacioId" FROM ledger_adjuntos_espacio WHERE "espacioId"=$1 FOR UPDATE
-- 3 $queryRaw
SELECT "espacioId",archivado FROM proyectos WHERE id=$1 FOR SHARE
-- 4 $queryRaw
SELECT "proyectoId" FROM tareas WHERE id=$1 FOR UPDATE
-- 5 $queryRaw
SELECT id FROM usuarios WHERE id=$1 FOR KEY SHARE
-- 6 $queryRaw
SELECT rol FROM membresias WHERE "espacioId"=$1 AND "usuarioId"=$2 FOR SHARE
-- 7 $queryRaw: FIRST_QUERY_FAILURE
SELECT pg_advisory_xact_lock(hashtextextended($1, 151614))
```

Cadena capturada en el punto del primer rechazo y propagada por reserve:

- `name=PrismaClientKnownRequestError`, `code=P2010`; mensaje `Raw query failed. Code: N/A` y recomendación de convertir el resultado a un tipo soportado.
- `meta.driverAdapterError.name=DriverAdapterError`, `message=UnsupportedNativeDataType`, `cause.kind=UnsupportedNativeDataType`.
- `meta.code`, `meta.message`, `originalCode`, `originalMessage` y SQLSTATE **no aparecieron** en los campos capturados de esta cadena. No se inventa un SQLSTATE PostgreSQL: la evidencia identifica deserialización cliente/adaptador, no un error SQL nativo informado por el servidor.
- Stack adaptador: `node_modules/@prisma/adapter-pg/dist/index.js:638:15`; cliente: `node_modules/@prisma/client/runtime/client.js:65:8640`. Stack repositorio transpile-only: `prisma-attachments.repository.ts:42:9` (`marker`) y `:103:23` (callback); estas coordenadas son del JS transpileado, **no** del TS original. La lectura focal ubica la consulta original en `src/adjuntos/infrastructure/prisma-attachments.repository.ts:39`. Proxy TEMP `validate.cjs:63:17`, invocación `:68:3`.

**Propuesta mínima NO APLICADA:** conservar la adquisición del advisory lock transaccional y evitar devolver su columna `void` mediante `$queryRaw` (por ejemplo, conversión explícita a un tipo soportado). Revisar/probar esa única modificación en una tarea posterior autorizada; aquí no se comprobó ninguna alternativa. El SELECT del advisory lock ya no es sólo hipótesis: coincide con plantilla7 y error del adaptador. Esto no acredita cuotas, rollback ni concurrencia.

### Preparación aislada y cierre efectivos

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum, informe y memoria183 completa. El arnés histórico estaba eliminado; no se afirma haberlo leído ni reutilizado. Patch creó sólo `validate.cjs` y `run.ps1` dentro de **nuevo** `C:/Users/samue/AppData/Local/Temp/samproject-pg-b89218fe-dc9b-4616-851f-15a3da7b4382`; no sondas ni archivos directamente TEMP, sin rechazo de permisos.
- Preflight no elevado, puerto55432 libre, PostgreSQL18.7. Marcador owner exclusivo, guardas no reuse/reparse. initdb propio SCRAM host/local, UTF8 localeC y contraseña aleatoria nunca impresa; nunca se leyó/tocó `C:/PostgreSQL/data`.
- `Start-Process postgres.exe -D <UUID>/data -p55432 -h127.0.0.1`, sin Wait, stdout/stderr separados. Cliente pg absoluto existente, timeout conexión5s. Guardas SQL de sólo lectura verificaron data_directory propio normalizado exacto, usuario postgres, base postgres, puerto55432 y listen127.0.0.1 antes de CREATE DATABASE mediante pg; identificador generado validado y entrecomillado.
- Base `test_adjuntos_b89218fedc9b4616851f15a3da7b4382`: guardas identidad y **0 tablas** PASS. Config Prisma TEMP mínimo, schema/migrations absolutos y URL generada explícita. CLI directo Node desde TEMP: `migrate deploy` **exit0, 13/13 migraciones aplicadas exclusivamente como preparación**, sin diff ni repeticiones. Sin dotenv/AppModule ni URL heredada.
- Una reserva, primer fallo detenido; sin escenarios de cuotas/concurrencia/rollback, suites/Jest, MinIO, cargas ni storage DELETE. Ninguna reserva exitosa acreditada.
- Finally: `Start-Process pg_ctl.exe stop -D <UUID>/data -m fast -w -t30` con Wait y logs separados: **STOP_EXIT=0**. Snapshot transitivo propio: padre14168 y descendientes9088,4748,9380,8532,11084,10248,11204,4048,16252; **ALIVE=0, LISTENERS=0, PIDFILE=False**. Ningún proceso ajeno eliminado. Ruta canónica exacta, owner exacto y ausencia de reparse points verificados antes de borrar exclusivamente UUID propio: **TEMP_EXISTS=False**. Sin recursos propios conocidos pendientes.

Único archivo de proyecto modificado: este informe. Sin código/schema/migraciones/dependencias/API/contrato/Git operaciones. Cargas y gates existentes permanecen OFF. **Diagnóstico completado y detenido; propuesta no aplicada.**

## Incremento acotado cuotas/concurrencia/rollback — 2026-11-28 — detenido en P2010

**Preparación real completada; 0/5 escenarios de repositorio completados.** El primer escenario de reservas no alcanzó su aserción final: el arnés imprimió **Prisma `P2010`** y se detuvo inmediatamente, sin correcciones ni reintentos. No capturó `meta`/SQLSTATE/mensaje nativo: no se determina la causa ni se acredita un fallo concreto de invariante. No es evidencia PASS de cuotas, concurrencia ni rollback. Sin nuevos tests SQL nativos de negocio, Jest o suites globales. Evidencia histórica intacta abajo.

### Preparación y ejecución efectivas

- Leídos AGENTS, DERCAS DOCX ZIP/XML en memoria, adicendum, informe previo, observación Engram178 completa y constructor/requires/helpers/schema focales del repositorio. Sin rediagnóstico de intentos anteriores.
- Preflight: token **NON_ELEVATED**, listeners55432=0, PostgreSQL18.7. Patch aceptó exclusivamente el arnés nuevo `C:/Users/samue/AppData/Local/Temp/samproject-pg-c3e84bb7-2fb6-401b-9bcd-ffa056dbb4dd`. Nunca se leyó/tocó `C:/PostgreSQL/data`.
- `initdb -D <UUID>/data -U postgres --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwfile=<UUID>/password --encoding=UTF8 --locale=C`: completado. Contraseña aleatoria no impresa, marcador propio inicialmente inexistente. `Start-Process postgres.exe -D <UUID>/data -p55432 -h127.0.0.1`, stdout/stderr separados, sin Wait; readiness TCP acotada.
- **Corregida dependencia del arnés:** `node <UUID>/admin.cjs` empleó exclusivamente `Backend-SamProject/node_modules/pg`, conexión administrativa postgres/loopback55432, connectionTimeoutMillis5000, statement_timeout15000 y lock_timeout3000. Consulta de solo lectura verificó data_directory exactamente propio normalizado, usuario postgres, base postgres, puerto55432 y listen_addresses127.0.0.1 antes de mutar. `ADMIN_GUARD_PASS CREATE_DATABASE_PASS`. `CREATE DATABASE` fuera de transacción, identificador generado validado `^test_adjuntos_[a-f0-9]+$` y entrecomillado; no createdb.exe/psql/pg_isready.
- Base `test_adjuntos_c3e84bb72fb6401b9bcdffa056dbb4dd`, URL explícita generada, nunca heredada de .env. `node <UUID>/prep.cjs`: **TARGET_GUARD_PASS TABLES=0**, identidad y ruta nuevamente verificadas.
- Config Prisma TEMP `export default` mínimo con schema/migrations absolutos y datasource URL explícita. Desde cwd TEMP: `node <BACKEND>/node_modules/prisma/build/index.js migrate deploy --config <UUID>/prisma.config.ts`: **exit0, 13/13 migraciones aplicadas** como preparación. Sin diff (ya acreditado históricamente), dotenv ni AppModule.
- `node <UUID>/test.cjs`: require hook TEMP usando TypeScript existente; PrismaClient y PrismaPg existentes, repositorio `PrismaAttachmentRepository` real sin modificar fuentes. Conexión pg guardada al target; fixture sintética usuario/espacio/membresía administrador/proyecto/tarea. La ejecución alcanzó repositorio/raw SQL y salió **STOP P2010 / HARNESS_STOP TEST_NODE**. No hay diagnóstico adicional, SQLSTATE nativo, resultado409 ni número de reservas exitosas acreditado. El arnés sólo imprimía PASS al completar cada escenario y no imprimió ninguno.

### Alcance preparado, no acreditado

Cinco escenarios previstos: tarea10x5MiB/+1 sin mutación; workspace20x5MiB/+1 sin mutación; carrera misma tarea; carrera mismo workspace/tareas distintas; rollback inyectado después del callback transaccional de reserve con comprobación ledger/reserva/marcador. No se ejecutaron los escenarios posteriores al fallo; ninguno cuenta como cobertura. Carreras preparadas con22 PrismaClient/pools max1, barrera Promise y comprobación de PID distintos, **no verificadas en runtime**. Además el rechazo workspace secuencial preparado utilizaba una tarea ya saturada: aunque llegara a ejecutarse no aislaría por sí solo la cuota workspace; la carrera de tareas distintas estaba destinada a aislarla. No se atribuye un éxito que no ocurrió. Rollback preparado sólo de reserve, no agregado intención/outbox/auditoría; sin metadata ficticia ni confirmación LISTO. No pruebas de fencing/cascadas/idempotencia, MinIO ni storage DELETE.

### Limpieza efectiva y cierre

Finally ejecutó `Start-Process pg_ctl.exe stop -D <UUID>/data -m fast -w -t30` con Wait y stdout/stderr separados: **STOP_EXIT=0**. Snapshot transitivo padre15864 y descendientes4156,9548,1660,10812,8840,14184,17196,16372,3208: **ALIVE=0**, **LISTENERS=0**, **PIDFILE=False**. Sin matar procesos ajenos. Borrado únicamente del UUID después de guardas ruta canónica exacta, marcador owner exacto, ausencia de reparse points raíz/descendientes y cierre: **TEMP_EXISTS=False**. Scripts/config/logs propios eliminados; la salida de herramienta es la evidencia conservada aquí. No quedan recursos propios conocidos.

Único archivo de proyecto modificado: este informe. Sin código/schema/migraciones/deps/contrato/Git operaciones, instalaciones, cargas, despliegues ni otros servicios. API/endpoints sin cambios. Runtime/cargas/DELETE físico y gate LISTO2D siguen OFF. **DETENIDO; entrega parcial, sin validación nueva de invariantes.**

## Continuación de pendientes — 2026-11-28 — arnés detenido, sin cobertura nueva

**Resultado parcial: 0 pruebas nuevas de repositorio ejecutadas.** La evidencia previa de 13/13 migraciones, diff vacío y 10 SQL focales se conserva debajo; no se reejecutaron esos checks ni diff. No se acredita validación integral ni LISTO2D.

- Leídos AGENTS, DERCAS DOCX mediante ZIP/XML en memoria, adicendum, este informe, memoria Engram178 completa y repositorio Prisma de adjuntos/helpers/schema focales. No se cargó dotenv/AppModule.
- Preflight real: token no elevado, cero listeners55432, PostgreSQL18.7. Patch aceptó arnés nuevo exclusivamente en `C:/Users/samue/AppData/Local/Temp/samproject-pg-87e7999e-6032-495a-8bc6-47e65dfa5b39`. No se leyó ni tocó `C:/PostgreSQL/data`.
- initdb propio SCRAM host/local, contraseña aleatoria no impresa, UTF8 localeC: completado. Inicio con Start-Process postgres.exe, loopback55432, logs stdout/stderr separados y sin Wait; readiness TCP completada.
- **Fallo exclusivamente del arnés** antes de crear la base: `CommandNotFoundException`, `C:/PostgreSQL/bin/createdb.exe` no disponible. No es fallo backend, Prisma ni SQL. No hubo SQLSTATE ni conexión SQL, guardas SQL, migrate deploy, consulta de repositorios o resultados409 en esta ejecución. No se eludió con instalaciones ni se reutilizó el cluster. El arnés preparado pero no ejecutado NO cuenta como prueba.
- Escenarios preparados/no ejecutados: reserva tarea10/+1; workspace20x5MiB/+1 incluyendo tombstone sin metadata; idempotencia pendiente y conflicto entre tareas autorizadas; concurrencia clientes distintos con barrera de inicio y allSettled; rollback real de reserve. Los demás pendientes anteriores también permanecen pendientes: rollback agregado intención/outbox/auditoría, CAS/generación/lease, cascadas repositorios task/project y guardas raw23514, IDs distintos/NULL legacy, replay confirmado y24h/deuda. **Ninguna cobertura nueva**, ni SQL ni aplicación; no suites/Jest.

### Limpieza efectiva de esta continuación

Finally ejecutó Start-Process pg_ctl stop con `-D <UUID>/data -m fast -w -t30`, Wait y logs separados: **exit0**. Padre14028; cierre transitivo de descendientes del snapshot Win32_Process: 14108,5088,16104,15988,5188,4152,15060,10708,17164. Todos los PID recopilados ausentes después de parar; postmaster.pid ausente y listeners55432=0. No se mataron procesos ajenos. Antes de borrar se verificaron nuevamente PID/listener, ruta UUID exacta, marcador owner exacto y ausencia de reparse points en raíz/descendientes. Eliminado exclusivamente ese TEMP: **TEMP_EXISTS=False, LISTENERS=0**. No quedan recursos propios conocidos; snapshot no pretende acreditar procesos no observados.

Único cambio de proyecto: este informe. Sin código/schema/migraciones/deps/clientes/contratos/Git writes, MinIO/cloud/cargas/delete físico. Barrera de todos los escritores, scanner/estructura/proveedor y gate LISTO2D intactos, OFF. **Detenido; entrega parcial sin resultados de repositorios.**

## Reanudación aislada — 2026-11-28 — resultado parcial real

Permiso TEMP efectivo: patch aceptó `validate.cjs` y `run.ps1` exclusivamente en `C:/Users/samue/AppData/Local/Temp/samproject-pg-86200894-ff3a-46f1-b904-b24af428ea5f`. **13 migraciones aplicadas, diff sin diferencias, 10 comprobaciones SQL focales PASS. Validación integral 2A–2D pendiente; cargas y DELETE físico OFF.** No se atribuye cobertura de aplicación a estas comprobaciones SQL.

Leídos AGENTS, DERCAS DOCX (ZIP/XML en memoria), adicendum, informe2D, informe previo y observación Engram174 completa. Token no elevado, puerto55432 sin listener, initdb/postgres/pg_ctl existentes **18.7**. Nunca se leyó ni tocó `C:/PostgreSQL/data`.

### Aislamiento y comandos efectivos

- Directorio propio UUID y marcador `owner`; contraseña aleatoria temporal no impresa. `initdb -D <TEMP>/data -U pgprobe --auth-host=scram-sha-256 --auth-local=scram-sha-256 --pwfile=<TEMP>/password --encoding=UTF8 --locale=C`.
- Inicio mediante `Start-Process C:/PostgreSQL/bin/postgres.exe -D <TEMP>/data -p 55432 -h 127.0.0.1`, stdout/stderr separados, sin Wait. Nunca pg_ctl start. Readiness TCP acotada; Node pg existente absoluto, connectionTimeoutMillis5000, statement_timeout15000, lock_timeout3000.
- Base creada: `test_adjuntos_86200894ff3a46f1b904b24af428ea5f`. Antes de migrar, consulta real verificó data_directory exactamente TEMP/data normalizado, current_database exacta, current_user pgprobe, port55432, listen_addresses127.0.0.1 y **0 tablas de usuario**.
- Config Prisma temporal export default simple con schema/migrations absolutos del backend y URL explícita loopback; sin dotenv, AppModule ni URL heredada. Proceso CLI con entorno acotado. Sintaxis consultada con `node <BACKEND>/node_modules/prisma/build/index.js migrate diff --help` desde TEMP.
- `node <BACKEND>/node_modules/prisma/build/index.js migrate deploy --config <TEMP>/prisma.config.ts`: **exit0**, las13 aplicadas:
  1. `20261117232918_init`
  2. `20261120000000_rf19`
  3. `20261121000000_idempotencia_generacion`
  4. `20261125120000_rf20_push_persistence`
  5. `20261125130000_rf20_dispatch_journal`
  6. `20261125180000_rf21_preferencias`
  7. `20261126120000_rf21_inapp`
  8. `20261126180000_rf21_correo`
  9. `20261126210000_rf22_historial_finalizaciones`
  10. `20261127190000_historial_general_expansivo`
  11. `20261127193000_adjuntos_bloque2a_offline`
  12. `20261127203000_adjuntos_bloque2b_offline`
  13. `20261127223000_adjuntos_bloque2d_offline`
- `node <BACKEND>/node_modules/prisma/build/index.js migrate diff --from-config-datasource --to-schema <BACKEND>/prisma/schema.prisma --exit-code --config <TEMP>/prisma.config.ts`: **exit0, No difference detected**. El diff Prisma no acredita triggers ni todos los CHECK SQL.

### Comprobaciones focales reales: 10/10

Sólo tabla `intenciones_put_adjuntos`, una conexión real, transacción y savepoints; sin dobles ni repositorios de aplicación:

1. INSERT bytesEsperados=5242880 aceptado.
2. UPDATE a5242881 rechazado por inmutabilidad **P0001** (no atribuir este caso al CHECK).
3. Cambio generación rechazado **P0001**.
4. Cambio clave rechazado **P0001**.
5. DELETE intención rechazado **P0001**.
6. INSERT independiente bytesEsperados=5242881 rechazado **23514**.
7. INSERT bytesEsperados NULL rechazado **23502**.
8. Primera observación versión exacta con timestamp aceptada.
9. Sustituir versión observada rechazado **P0001**.
10. ROLLBACK deja cero intenciones de la fixture.

Sin errores SQL inesperados, de migración o drift. Errores de arnés, corregidos sólo en TEMP: RandomNumberGenerator.GetBytes estático no disponible en Windows PowerShell (se usó instancia); tokenización PowerShell de --pwfile (se construyó un argumento); pg_isready.exe ausente (readiness TCP acotada). Este último ocurrió después de iniciar y el finally paró y verificó el cluster antes de continuar. No hubo timeout ni proceso bloqueado. No se instalaron binarios/dependencias.

### Limpieza y límites

Tres arranques del mismo cluster propio, padres8448/14216/15748. En cada finally se recopilaron procesos padre e hijos directos observados, parada `Start-Process pg_ctl.exe stop -D <TEMP>/data -m fast -w -t30` con Wait y logs separados: exit0, todos los PID recopilados terminados, postmaster.pid ausente y listener55432=0. No se acredita enumeración recursiva de descendientes a mayor profundidad; sí parada limpia del servidor. Eliminación final únicamente del UUID propio tras guardas de path, marcador, no reparse point, ausencia pid/listener: **TEMP_EXISTS=False; LISTENERS=0**. Sin kill indiscriminado ni recursos persistentes propios conocidos.

**No ejecutados:** concurrencia/conexiones independientes y barreras; límites slots10 y workspace100MiB; cuotas sumledger con invisibles/eliminación pendiente; rollback conjunto ledger/reserva/metadata/outbox/historial por fallo inyectado; trigger OLD.reservaId con IDs distintos, NULL legacy y otras tablas; cascadas task/project/user/workspace con/sin captura23514; supervivencia de deuda/contexto/version/gen/key tras cascada y reservas sin metadata; fence CAS stale/lease expiry; colisión idempotente entre recursos y semántica pendiente/confirmado24h. No se probaron repositorios Prisma, locks automáticos ni respuestas409. No se ejecutó Jest ni suite global. La cobertura focal de intención no reemplaza estos pendientes.

No código/schema/migraciones/package/deps/clientes/contrato ni Git writes. Sin MinIO/Docker/cloud/cargas/deploy productivo. Continúan bloqueados estructura integral, scanner real, versión estable del proveedor, barrera física de escritores y confirmación LISTO2D. No se fabricó writersEnded=true ni se invocó storage DELETE. **Entrega parcial; detenido.**

## Intento local aislado — 2026-11-28

**BLOQUEADO antes de initdb: herramienta de edición denegó la creación del arnés TEMP (`permission.rejected`, `Permission denied: edit`).** No se eludió la denegación mediante otro mecanismo de escritura. El bloqueo anterior por Docker corresponde exclusivamente al intento histórico de abajo; esta autorización no requería Docker.

- Lecturas realizadas: AGENTS, DERCAS DOCX mediante lectura ZIP/XML en memoria, adicendum v1.2, `prisma.config.ts`, informe2D y memoria de contexto/observación174 completa. Configuración Prisma existente importa dotenv; no se ejecutó ni cargó.
- Preflight real: token PowerShell **NON_ELEVATED**. `C:\PostgreSQL\bin\postgres.exe --version`: **PostgreSQL18.7**. Puerto55432: cero listeners. No se leyó ni tocó `C:\PostgreSQL\data`.
- Inventario de directorios de migración: **13**, desde `20261117232918_init` hasta `20261127223000_adjuntos_bloque2d_offline`, incluyendo historial y2A/2B/2D. Es inventario de archivos, no acreditación de aplicación.
- Único recurso creado: directorio vacío propio `LOCALAPPDATA\Temp\adjuntos-7bc919d4de444d14ad4531c4e416282b`. La llamada patch para crear `validate.cjs` y `run.ps1` fue rechazada completa; lectura posterior confirmó directorio vacío. Se eliminó únicamente ese directorio; comprobación posterior `TEMP_EXISTS=False` y cero listeners55432.
- **Cero** initdb, clusters/data_directory, credenciales, bases, procesos PostgreSQL propios o PID asignados; no hubo parada de procesos ajenos. Ningún recurso propio persistente pendiente de limpieza.
- **Migraciones aplicadas0/13; pruebas reales0; diff no ejecutado.** No hay SQLSTATE ni fallo SQL observado: el bloqueo es permiso de herramienta para preparar arnés, no error de migración, PrismaCLI ni PostgreSQL.
- No ejecutados: guardas SQL de identidad/data_directory/base vacía, migrate deploy/diff/status, CHECK y NULL legacy, límites5MiB/10slots/100MiB, concurrencia con conexiones independientes, rollback, fencing/CAS/lease, captura/cascadas, inmutabilidad, idempotencia entre recursos, ventanas24h, deuda durable y barrera2D. No se atribuyen dobles offline a PostgreSQL real.
- Sin suites, instalaciones, generate/reset, entorno existente, Docker, MinIO/cloud, cargas/confirmación, AppModule/dotenv, correcciones de código/schema/migraciones ni Git writes. Scanner, estructura, versión estable y terminación física siguen sin acreditar; runtime/cargas/DELETE físico **OFF**.

**Detenido.** Para reanudar hace falta permitir la creación del arnés exclusivamente en un nuevo TEMP propio. No se inició un cluster sin poder preparar previamente el control de recursos y su limpieza.

2026-11-27. **BLOQUEADA antes de crear recursos. Cargas OFF.**

Leídos AGENTS, DERCAS v1.1 (DOCX), adicendum v1.2, informes vigentes del módulo 15 y memoria del trigger metadata/reserva. Alcance autorizado: únicamente PostgreSQL Docker propio desechable, sin servicios externos ni entornos existentes.

## Comprobación ejecutada

PowerShell, consulta local sin modificaciones:

```powershell
$docker = Get-Command docker -ErrorAction SilentlyContinue
```

Resultado: no se encontró el comando `docker` en esta sesión (`DOCKER_CLI_UNAVAILABLE`, salida del preflight 20). La rama de parada impidió ejecutar `docker info`. **La disponibilidad del daemon no se comprobó; no se afirma que Docker no esté instalado fuera del PATH.** No se buscaron instalaciones alternativas, arrancó Docker Desktop ni repararon permisos/configuraciones.

## Resultados y pruebas no ejecutadas

- Imagen local y versión PostgreSQL compatible: no verificadas; ninguna seleccionada ni descargada.
- Inventario propio: cero contenedores, volúmenes y redes creados; ningún ID asignado. Limpieza no aplicable: no hubo recursos propios ni llamadas de eliminación.
- Credenciales, base temporal, puerto y configuración Prisma temporal: no creados. Sin carga de `.env`, URL heredada, AppModule ni configuración NestJS.
- Cadena solicitada de 13 migraciones: **0 aplicadas en esta ejecución**; no se verificó su cantidad ni orden mediante el CLI. Sin `migrate deploy`, `generate`, diff live/schema ni comprobación SQL de constraints/triggers no gestionados por Prisma.
- Arnés PostgreSQL real: **0 pruebas ejecutadas**. Bloqueados CHECK/NULL tri-state/estados, bordes 5 MiB/10 slots/100 MiB, reservas concurrentes y sumas de ledger, replay entre recursos, rollback atómico, fencing/CAS/lease, triggers metadata con reservaId distinto y legacy NULL, otros tipos de OLD, cascadas con/sin captura, supervivencia de claves/intenciones/ledger, inmutabilidad, I/O pendiente sin barrera, tombstone y escritores 2D sin LISTO ni liberación prematura.
- Sin fallo SQL nativo ni fallo de arnés observado: la causa es exclusivamente el prerrequisito Docker CLI no disponible. No se creó arnés para simular evidencia real ni se reejecutaron suites offline/globales.

## Límites y cierre

No se instalaron dependencias ni contactaron registros/cloud/MinIO. Sin npm test/pretest/ensure-pg, conexiones PostgreSQL, modificaciones de schema/migraciones/funcionalidades/contratos/clientes ni Git add/commit/push. Único cambio del repositorio en esta ejecución: este informe.

La evidencia offline previa sigue siendo offline; no acredita SQL, locks, triggers, cascadas ni concurrencia real. Permanecen pendientes la validación PostgreSQL autorizada y los gates de almacenamiento/proveedor, validación estructural, scanner y barrera física de todos los escritores. MinIO y cargas permanecen OFF. **Detenido sin alternativas ni reparación del entorno.**
