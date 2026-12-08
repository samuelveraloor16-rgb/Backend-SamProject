# MVP local — resultado real 2026-12-06 UTC

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

**Núcleo funcional probado en sandbox existente**, sin modificar frontend, código de producto, schema ni contrato REST. No acredita todos los RF, teléfono físico, métricas entre tres clientes ni operación global. Laboratorio G0–B1/17C y canales externos no activados; no se alteró el bloqueo global existente.

## Resultado

Prefijo `/api/v1`, backend exclusivamente `127.0.0.1:3007`:

| Método/ruta | Resultado real |
|---|---|
| GET /espacios sin JWT | 401 |
| POST /auth/registro ×2 | 201, dos usuarios independientes |
| POST /auth/login incorrecto / correcto | 401 / 200, identidad del primer usuario verificada |
| POST /espacios | 201 |
| POST /espacios/:id/proyectos | 201 |
| POST /proyectos/:id/tareas | 201 |
| GET /espacios/:id, /proyectos/:id, /tareas/:id como propietario | 200 ×3, ID y nombre/título verificados |
| GET y PATCH a esos tres recursos como segundo usuario no miembro | 404 ×6 |

17 peticiones reales. Una conexión SQL independiente releyó tarea → proyecto → espacio → membresía ADMINISTRADOR del primer usuario. Nombres/título permanecieron originales tras los PATCH denegados. Sin DELETE/cleanup. Datos conservados con etiqueta `MVP-20261206010603198-84a69f`; credenciales ficticias aleatorias únicamente en almacén privado ACL usuario, sin JWT persistido ni secretos en salidas.

## Identidad y compatibilidad

- DATA: `Backend-SamProject/.expo-go-sandbox-b679e217/postgres-data` (ruta canónica local verificada, sin symlinks en ancestros).
- PostgreSQL **18.7**, `127.0.0.1:55432`, primario; `fsync`, `synchronous_commit`, `full_page_writes`: on.
- `system_identifier`: **<IDENTIDAD_CLUSTER_LOCAL>**; BD **samproject_expo**, OID **<OID_LOCAL>**.
- Comparación correcta por `host(inet_server_addr())='127.0.0.1'`, no contra representación inet `/32`.
- Prisma existente **7.10.1**: 9 modelos focales contrastados con columnas reales (69 columnas). Tipos de catálogo conservados; lecturas/escrituras reales acreditan los tipos ejercitados. No se afirma compatibilidad completa de modelos excluidos ni de todos los constraints.
- No existe `public._prisma_migrations` en esta BD. No equivale a schema ausente: las tablas focales existen y el flujo pasó. Primer intento instrumental falló con 42P01 por asumir ese ledger; se detuvo PG limpiamente. Se corrigió **solo la consulta instrumental** a `to_regclass`, se conservó evidencia previa y se hizo una nueva ejecución controlada; ningún arranque fallido se reintentó automáticamente.
- **Ninguna migración imprescindible faltante detectada en estos flujos**. No hubo DDL, migrate, db push, regeneración Prisma, instalación ni operación sobre el clúster principal.

## Arranque seguro y ciclo de vida

AppModule compilado existente del sandbox, mismo pipeline HTTP (helmet/CORS/prefijo/ValidationPipe/filtro/guards), sin mocks ni overrides. CWD sandbox sin `.env`, entorno whitelist; `PUSH_SCHEDULER_ENABLED=false`, `EXPO_PUSH_ENABLED=false`; scheduler retorna antes del coordinador. Sin API keys ni variables SMTP heredadas. SMTP solo construye transporter, las rutas probadas no lo invocan. Asistente/estimación/adjuntos/global no importados como módulos raíz.

- Primer PG PID<PID_LOCAL>: start0, stop fast0; sin backend ni escrituras.
- Ejecución funcional: PG PID<PID_LOCAL> start0/stop fast0; backend PID<PID_LOCAL> **app.close resuelto, exit0** mediante IPC propio, sin señal a procesos ajenos.
- Final comprobado: sin listeners3007/55432, sin procesos PG propios, sin postmaster.pid. **Servicios propios detenidos**.
- Shell mostró exit1 al truncar su salida con `Select-Object -First 100`; no corresponde a fallo del escenario: JSON final `success:true`, cierre backend0 y PG0. No se presenta ese código shell como exit0.

## Reproducir servicio (preparado, no ejecutado)

Desde `Backend-SamProject`, sin npm/predev/pretest/ensure-pg. Primero comprobar puertos libres, ausencia de `postmaster.pid`, DATA exacto y ACL de `private/` como en `HOST_BOOTSTRAP.md`; si falla cualquier comprobación, detenerse, no borrar PID ni reintentar:

```powershell
$S = Join-Path $PWD '.expo-go-sandbox-b679e217'
if (Test-Path (Join-Path $S 'postgres-data/postmaster.pid')) { throw 'PG ya tiene PID' }
if (@(Get-NetTCPConnection -LocalPort 55432,3007 -State Listen -ErrorAction SilentlyContinue).Count) { throw 'Puerto ocupado' }
& 'C:/PostgreSQL/bin/pg_ctl.exe' -D (Join-Path $S 'postgres-data') -l (Join-Path $S 'postgres.log') -o '-h 127.0.0.1 -p 55432' -w start
if ($LASTEXITCODE -ne 0) { throw 'STOP sin retry' }
node (Join-Path $S 'mvp-serve-local.cjs')
# ENTER solicita app.close del backend propio. Solo después:
& 'C:/PostgreSQL/bin/pg_ctl.exe' -D (Join-Path $S 'postgres-data') -m fast -w stop
```

Salud HTTP: `curl.exe -s -o NUL -w '%{http_code}' http://127.0.0.1:3007/api/v1/espacios` debe devolver **401**, no hay endpoint health agregado. El launcher lee credencial privada y crea JWT secreto aleatorio en RAM; no pasar secretos por argumentos ni imprimir entorno/objetos auth. El launcher manual nuevo solo pasó sintaxis; su ciclo completo no fue ejecutado. El worker sí se ejercitó realmente en la prueba.

## Expo Go

El cliente lee `EXPO_PUBLIC_API_URL` en `Frontend-SamProject/src/api/config.ts`; **no requiere API key**. URL base local preparada: `http://127.0.0.1:3007/api/v1`. En teléfono físico, 127.0.0.1 apunta al teléfono: requiere siguiente permiso **binding LAN acotado a IP privada concreta y, si hiciera falta, regla de firewall acotada**. No se habilitó LAN/firewall/Metro ni se modificó el env móvil. Tras ese permiso, URL móvil `http://<IP-LAN-autorizada-del-PC>:3007/api/v1`; el worker actual rechaza LAN deliberadamente. Android Emulator usa conceptualmente `http://10.0.2.2:3007/api/v1`, distinto de LAN; conectividad del emulador no probada. HTTP solo desarrollo local, no sustituye HTTPS de despliegue.

## Evidencia y cambios exactos

Todo bajo `.expo-go-sandbox-b679e217/` (no versionar sandbox): `mvp-functional-once.cjs`, `mvp-http-scenario.cjs`, `mvp-local-worker.cjs`, `mvp-serve-local.cjs` nuevos; evidencia `mvp-functional-result.json` (fallo instrumental previo), `mvp-functional-followup-result.json` (éxito), `mvp-pg-start.log`, `mvp-pg-stop.log`; logs y cuentas en `private/`. Informe nuevo: `docs/MVP_FUNCIONAL_LOCAL.md`. Sin cambios en `docs/orquestacion/CONTRATO_API.md` ni endpoints.

Comandos ejecutados: `node --check` sobre los cuatro scripts, `node .expo-go-sandbox-b679e217/mvp-functional-once.cjs` y segunda ejecución tras corregir consulta instrumental (salida truncada shell); lectura focal y assertions Node del JSON final (17 estados, persistencia informada y cierre): exit0. No se ejecutó npm/Jest/typecheck del producto porque no cambió TypeScript de producto. Prueba relevante: integración HTTP/PostgreSQL real descrita arriba.

Excepción de protocolo: no es posible afirmar «Engram NO invocado»: una instrucción de mayor prioridad exigió síntesis de cierre y se invocó búsqueda de herramienta más `mem_session_summary`. Sin secretos en dicha síntesis. No se usó Engram para explorar contexto ni tomar decisiones funcionales.
