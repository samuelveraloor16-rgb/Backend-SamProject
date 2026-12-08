# Bloque 3 administrativo MVP — consola same-origin y renovación TLS

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

2026-12-07, cierre <HORA_OPERATIVA_OMITIDA> UTC. **La consola real y la API se sirven bajo el mismo origen HTTPS.** `AdminWeb-SamProject/dist` se sirve desde `src/operacion-mvp`; no se modificó AdminWeb. La política de `/api/**` permanece intacta. Renovación TLS programada cada 2 h. Sin bloque 4, migraciones, instalaciones, Engram ni Git.

## URL final

- Consola: **`https://localhost:8443/operacion`**
- API: **`https://localhost:8443/api/v1/operacion`**
- Listener: `127.0.0.1:8443`, TLS directo Nest, loopback.
- Endpoints sin cambios: cinco GET (`/resumen`, `/usuarios`, `/espacios`, `/proyectos`, `/sistema/estado`) y cuatro rutas técnicas (`GET /sesion`, `POST /auth/iniciar`, `POST /auth/verificar-mfa`, `POST /auth/salir`), con los mismos cuerpos, códigos y capacidades del bloque 2.

## Archivos tocados

- `src/operacion-mvp/main.ts`: separa middleware de API (`/api/**`) e interfaz; resuelve el dist una vez al arrancar.
- `src/operacion-mvp/interfaces/politica-http.ts`: añade `exigirTransporteInterfaz` (TLS/Host/GET-HEAD/sin Authorization). `exigirTransporteOperacion` no se relajó.
- `src/operacion-mvp/interfaces/interfaz-estatica.ts` (nuevo): resolución del dist, SPA, assets, MIME, 404/405/503 y bloqueo de traversal.
- `src/operacion-mvp/dominio/errores.ts`: nombres/helpers 404 y 405.
- `src/operacion-mvp/interfaz.spec.ts` (nuevo): pruebas reales HTTPS/PG de interfaz y API.
- `src/operacion-mvp/seguridad.spec.ts`: prueba unitaria de la política de interfaz y separación `/api`.
- `scripts/operacion-mvp-servicio.ps1`: espera acotada (30 s) a que Caddy cambie o deje válido el leaf antes de reiniciar.
- `scripts/operacion-mvp-mantenimiento.ps1` (nuevo): comprobación >4 h, backup, renovación, restauración y reinicio acotado.
- `../docs/orquestacion/CONTRATO_API.md`: nota acotada del bloque 3.
- `.artifacts/operacion-mvp-dist/`: compilación administrativa regenerada.

No se tocó `AdminWeb-SamProject/`, `Frontend-SamProject/`, `docs/diseno/**`, PG, backend móvil, Metro ni Vite.

## Cómo se sirve la interfaz

- Default: `Backend-SamProject/../AdminWeb-SamProject/dist`. Override: `OPERACION_WEB_DIST` **absoluto**; si no existe `index.html`, la UI queda no disponible y la API arranca igual.
- `GET /` → **302** `Location: /operacion`.
- `GET /operacion` y `/operacion/*` → `index.html` (SPA), `text/html`, `Cache-Control: no-store`.
- `/assets/*` → archivo real con MIME (`text/javascript`, `text/css`, `image/png`, etc.); `/logo.png`, `/favicon.ico`, `/favicon.png` si existen.
- Ruta desconocida → **404** JSON sanitizado. Traversal, doble codificación y nombres no permitidos → 404; nunca se listan directorios.
- `/operacion` sin `dist/index.html` → **503** JSON claro; la API continúa.
- `/api/**` nunca recibe HTML: se evalúa primero la política de API original (HTTPS, Host exacto, Origin/CSRF/Fetch Metadata, sin Authorization, no-store, errores sanitizados).
- La interfaz exige TLS directo, Host `localhost:8443`, GET/HEAD y rechaza `Authorization`; permite navegación (`navigate`/`document`) y assets (`no-cors`/`script`/`style`/`image`) sin exigir Fetch Metadata de API.

## Pruebas ejecutadas

1. `OPERACION_MVP_INTEGRATION=1 npx jest src/operacion-mvp/interfaz.spec.ts --runInBand`: **2/2 PASS**. HTTPS real con CA explícita, `rejectUnauthorized:true`, hostname `localhost`, PostgreSQL real. Códigos observados: `/`302; `/operacion`200 `text/html`; assets referenciados 200 con `text/javascript`/`text/css`; `/logo.png`200 `image/png`; desconocida404; traversal404; `POST /operacion`405; `Authorization` en UI403; navegación a `/api/v1/operacion/resumen`403; cinco GET de API sin sesión401; login202/MFA200 reales; cinco GET200 con datos; `/operacion` y asset con cabeceras de navegador200; logout204; revocación →401. Evidencia sanitizada: `.expo-go-sandbox-b679e217/operacion-mvp-bloque3-evidencia.json`. Sin secretos/TOTP/cookies impresos.
2. `funcional.spec.ts -t 'origen/CSRF/Metadata/Host/JWT'`: **1 PASS, 7 omitidas**. JWT QA reales con ADMINISTRADOR de espacio siguen siendo rechazados401 por las cinco consultas globales; Origin/CSRF/Metadata/Host inválidos rechazados; API móvil con JWT responde200. Comprobaciones del bloque 2 conservadas.
3. `npx jest src/operacion-mvp/seguridad.spec.ts --runInBand`: **7/7 PASS**, incluida la política de interfaz y `esRutaApi`.
4. `tsc --noEmit --incremental false`: **0 errores**. ESLint focal de los archivos tocados: **0 errores**. `tsc -p tsconfig.operacion-mvp.json`: **0 errores**.
5. No regresión real: `http://<IP_LAN_LOCAL>:3007/api/v1/espacios`**401**; Vite `/login`**200**; demo `/demo/plataforma`**200**; Metro `/status`**200**. Conteos de negocio <CONTEOS_OMITIDOS> sin cambios. Operadores QA del bloque3 activos0 y sesiones sin revocar0.

## Renovación TLS programada

- Tarea: **`SamProject-Operacion-TLS`**, usuario actual `samue`, `LogonType Interactive`, `RunLevel Limited`, repetición **cada 2 h** (`PT2H`), acción `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "...\scripts\operacion-mvp-mantenimiento.ps1"`.
- Creada sin elevación. Recreación exacta si hiciera falta:

```powershell
$script = "<BACKEND_LOCAL>\scripts\operacion-mvp-mantenimiento.ps1"
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $script + '"')
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddHours(2) -RepetitionInterval (New-TimeSpan -Hours 2)
$principal = New-ScheduledTaskPrincipal -UserId ($env:USERDOMAIN + '\' + $env:USERNAME) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -DontStopOnIdleEnd -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 15) -Compatibility Win8
Register-ScheduledTask -TaskName 'SamProject-Operacion-TLS' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force
```

- Última ejecución manual de la tarea: resultado **0**; siguiente ejecución programada. `SamProject-DB-Backup` no se modificó.
- Ruta idempotente probada con >4 h: `SIN_CAMBIO restanteHoras=11,15`; PID antes/después idéntico, sin reinicio.
- Mantenimiento controlado forzado: servicio detenido y reiniciado; certificado válido hasta `<TIMESTAMP_OPERATIVO_OMITIDO>`; Caddy no renovó porque aún no correspondía (`RENOVACION_SIN_CAMBIO_DE_LEAF`). Backup del leaf en `.expo-go-sandbox-b679e217/private/operacion-tls-backup-*`.
- Log sin secretos: `.expo-go-sandbox-b679e217/private/operacion-tls-mantenimiento.log`.
- Comando manual (desde `Backend-SamProject/`):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/operacion-mvp-mantenimiento.ps1
```

Intento forzado (no garantiza cambio si Caddy no lo considera necesario):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/operacion-mvp-mantenimiento.ps1 -ForzarRenovacion
```

- Limitación real: la tarea **sólo corre con sesión iniciada del usuario** (Interactive). Si no hay sesión, no renueva. Si la renovación falla, se restaura el leaf anterior y se reinicia; si ese leaf ya hubiera vencido, el servicio no puede levantarse y queda registrado el fallo. No se instaló confianza ni se desactivó validación TLS.

## Fiabilidad de la tarea programada

La tarea se había registrado con los valores por defecto de la API de programación, que impedían ejecutarla con el portátil a batería y podían detenerla al desconectar. Se corrigió **sólo** `SamProject-Operacion-TLS`, sin elevación, con `Set-ScheduledTask -Settings` (no hizo falta re-registrar el XML):

| Setting | Antes | Ahora | Motivo |
|---|---|---|---|
| `DisallowStartIfOnBatteries` | `true` | `false` | que la renovación corra también con el equipo a batería |
| `StopIfGoingOnBatteries` | `true` | `false` | que no se interrumpa al desconectar el cargador |
| `StartWhenAvailable` | ausente | `true` | si el equipo estaba apagado, ejecutar al volver |
| `ExecutionTimeLimit` | ausente | `PT15M` | que no quede colgada indefinidamente |
| `MultipleInstancesPolicy` | `IgnoreNew` | `IgnoreNew` | sin solapamientos entre ejecuciones |
| `StopOnIdleEnd` | `true` | `false` | que el fin de inactividad no cancele la ejecución |

Sin cambios: usuario actual (mismo `UserId`/SID local), `LogonType InteractiveToken` (`RunLevel Limited`), trigger con repetición `PT2H`, acción `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "...\scripts\operacion-mvp-mantenimiento.ps1"` y la descripción existente. `SamProject-DB-Backup` no se modificó.

Verificación: `Export-ScheduledTask` devuelve `DisallowStartIfOnBatteries=false`, `StopIfGoingOnBatteries=false`, `StartWhenAvailable=true`, `ExecutionTimeLimit=PT15M`, `MultipleInstancesPolicy=IgnoreNew` y repetición `PT2H`; la tarea queda `Ready` con `LastTaskResult=0` y `NextRunTime` futura. Ejecución idempotente posterior al ajuste: `exit 0` en <1 s, log `SIN_CAMBIO restanteHoras=10,89` (vigencia >4 h), listener `127.0.0.1:8443` **sin reinicio** (PID <PID_LOCAL> antes y después) y `https://localhost:8443/operacion` → **200** con la CA local y `rejectUnauthorized:true`.

Limitación que permanece: sigue siendo una tarea **Interactive** (requiere sesión del usuario iniciada); no se convirtió en servicio ni se cambió el principal.

## PIDs y listeners finales

| Servicio | Listener | PID |
|---|---|---:|
| PostgreSQL sandbox | `127.0.0.1:55432` | 11976 |
| Backend móvil existente | `<IP_LAN_LOCAL>:3007` | 7384 |
| Metro existente | `*:8081` | 2140 |
| Vite existente | `127.0.0.1:5173` | 13348 |
| Administración MVP | `127.0.0.1:8443` / `https://localhost:8443` | **8184** |

## (a) Confiar en la CA local — pasos para el usuario, no ejecutados

CA raíz: `<BACKEND_LOCAL>\.expo-go-sandbox-b679e217\private\caddy\v2.11.9\data\pki\authorities\local\root.crt`
SHA256: `4B712BD57482D9B24311FF91D900C87ADB1A206DC573B942C637C913F516C7B8`
Thumbprint SHA1: `B9E2C386856BC59D1D8FAB750917D8AC69161BD4`

```powershell
certutil -addstore -user Root "<BACKEND_LOCAL>\.expo-go-sandbox-b679e217\private\caddy\v2.11.9\data\pki\authorities\local\root.crt"
```

Cerrar todas las ventanas de Chrome y volver a abrirlo; visitar `https://localhost:8443/operacion` y comprobar cadena válida, emisor `Caddy Local Authority - 2026 ECC Root`, SAN `localhost`. Para retirar la confianza:

```powershell
certutil -delstore -user Root B9E2C386856BC59D1D8FAB750917D8AC69161BD4
```

## (b) Aprovisionar la cuenta administrativa — CLI interactiva

Desde `Backend-SamProject/`:

```powershell
node .artifacts/operacion-mvp-dist/operacion-mvp/cli.js aprovisionar
```

La CLI exige TTY y entrada interactiva. Secuencia exacta:

1. Escribir `VERIFICADO` tras la verificación administrativa independiente.
2. Identificador exacto del operador.
3. Referencia de autorización independiente (sin datos personales, ≤256).
4. Contraseña nueva: mínimo 15 puntos de código y máximo 72 bytes UTF-8; repetir.
5. Capacidades separadas por coma, sin wildcard. Para la consola completa, exactamente:
   `plataforma:resumen:leer,plataforma:usuarios:leer-mascarado,plataforma:espacios:leer-estructura,plataforma:proyectos:leer-estructura,plataforma:salud:leer`
6. Código TOTP para confirmar el enrolamiento (10 min, un uso).

La URI de enrolamiento se escribe en un archivo privado `%USERPROFILE%\.samproject-operacion-mvp\enrolamiento-<uuid>.txt` (permisos 600); abrirlo localmente y eliminarlo al terminar. No compartirlo. La CLI no imprime contraseña, TOTP ni URI en consola y no emite sesión HTTP. No se creó la cuenta final en este bloque.

Revocación y reenrolamiento:

```powershell
node .artifacts/operacion-mvp-dist/operacion-mvp/cli.js revocar
node .artifacts/operacion-mvp-dist/operacion-mvp/cli.js recuperar
```

Claves locales en `%USERPROFILE%\.samproject-operacion-mvp\claves` (auth y `consultas.key`); no borrar ni mover. La cuenta es independiente de Usuario/JWT móvil y no hereda roles de espacio.

## Límites

- No se instaló la CA en Windows/Chrome ni se creó la cuenta definitiva.
- No se probó un fallo real de renovación con leaf vencido; sí se implementó backup, restauración y reinicio con verificación de listener.
- No se movió ni borró el leaf: Caddy conserva el certificado actual hasta que corresponda renovar.
- Sin CORS, sin JWT global, sin escrituras de negocio nuevas, sin bloque 4, sin migraciones ni instalaciones.
