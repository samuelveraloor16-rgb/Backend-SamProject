# Corrección focal CLI de operación — 2026-12-07

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

## Evidencia y causa (sin atribuciones no demostradas)

- La CLI anterior conectaba Prisma **antes** de `AdministracionOperacion.preparar`; conectar no acreditaba alta. Su catch final descartaba cualquier causa y emitía siempre `CLI_NO_COMPLETADA`.
- Capacidades: `split(',')` seguido de un cast TypeScript, sin validación CLI. Espacios alrededor de nombres, saltos pegados o números llegaban a la allowlist de aplicación y fallaban. La misma validación conjunta también rechazaba contraseña/identificador. No existe evidencia conservada de cuál fue el texto introducido por el usuario: no se afirma que PowerShell haya sido la causa histórica.
- Entrada raw anterior: ante cualquier CR/LF eliminaba **todos** los saltos y concatenaba campos de un paste multilínea; el límite de 1024 bytes se omitía si ese chunk contenía Enter; retroceso sólo funcionaba como chunk completo. Se conservaba StringDecoder UTF-8. Estos defectos son reproducibles con entradas sintéticas; no prueba de una sesión manual de PowerShell.
- Consulta mínima de sólo lectura al sandbox con identidad verificada por el adaptador: 79 operadores históricos, **1 no revocado/inactivo**, 0 activos no revocados; ese pendiente tiene 1 factor pendiente, 0 activos, 0 sesiones sin revocar y 1 contexto CLI vencido sin consumir. No se obtuvieron/publicaron identificadores, referencias de autorización ni material de factores. No se modificó ninguna cuenta.
- El pendiente acredita una preparación anterior sin confirmación vigente. `preparar` rechaza volver a crear un identificador existente (línea de aplicación `if (operador || capacidades.length === 0)`). Si el reintento usa ese mismo identificador, falla después de conectar. No se vinculó el registro a la persona usuaria ni se lo declaró autorizado.

## Corrección limitada

`cli.ts` y `entrada-cli.ts`: menú numerado 1–5 en el orden de la allowlist existente; sólo selecciones explícitas, únicas, separadas por coma (espacios periféricos admitidos). `1,2,3,4,5` selecciona las cinco **sólo si todas fueron autorizadas independientemente**. Sin wildcard, sin selección por defecto. Repetición segura únicamente de capacidades inválidas, antes de persistir.

Validación por campo antes de conectar: identificador, referencia, contraseña y coincidencia. TOTP exige seis dígitos; rechazo de confirmación sanitizado. Errores técnicos desconocidos no incluyen stack, mensajes de Prisma ni datos. `PREPARACION_NO_CONFIRMADA` no revela existencia de cuenta. VERIFICADO, autorización independiente, bcrypt/política de contraseña, TOTP obligatorio y archivo privado temporal se conservan; no hay sesión emitida por CLI.

Parser sin eco: UTF-8 fragmentado, retroceso en chunks y CR/LF/CRLF (incluso fragmentado); límite también en paste terminado con Enter. Rechaza paste de varios campos y controles/secuencias de escape en vez de fusionarlos. Pegar **un solo campo cada vez**; no pegar un formulario completo. No se cambiaron aplicación, esquemas, migraciones, permisos, endpoints ni métricas.

## Transacciones y reintento seguro

La preparación confirma una transacción con operador **inactivo**, capacidades, factor **pendiente**, contexto CLI de 10 minutos y auditoría; luego la CLI escribe URI y pide TOTP. Una caída/OTP inválido/archivo fallido posterior no revierte esa preparación ya confirmada. Confirmar es otra transacción: sólo al éxito activa el factor/operador y consume el contexto. OTP erróneo persiste contador y auditoría. Un fallo antes de commit revierte su transacción; commit incierto nunca habilita reintento automático.

Ante preparación/TOTP no confirmado: detenerse y pedir al custodio verificar estado/autorización. **No borrar cuentas, no reaprovechar factores antiguos ni repetir aprovisionar a ciegas.** Para un registro previamente preparado acreditado, `recuperar` exige de nuevo VERIFICADO/referencia independiente, invalida sesiones/contextos/factores anteriores, preserva contraseña y capacidades, y exige nuevo enrolamiento TOTP. No concede capacidades ni resucita un operador revocado. Revocar es un acto separado, no una limpieza automática del operador de la persona usuaria.

## Comandos exactos (PowerShell, desde Backend-SamProject)

La compilación aislada ya fue ejecutada; no reiniciar servicios:

```powershell
node .\node_modules\typescript\bin\tsc -p .\tsconfig.operacion-mvp.json
node .\.artifacts\operacion-mvp-dist\operacion-mvp\cli.js aprovisionar
```

Único argumento de acción permitido: `aprovisionar`, `recuperar` o `revocar`; **no existen opciones `--email`, `--password`, `--capabilities`, ni secretos en argumentos**. Para recuperar sólo el registro acreditado por custodio:

```powershell
node .\.artifacts\operacion-mvp-dist\operacion-mvp\cli.js recuperar
```

Terminal interactiva real (no pipe). Introducir VERIFICADO tras comprobación independiente, identificador exacto, referencia sin datos personales. En alta: contraseña ≥15 puntos de código y ≤72 bytes UTF-8, repetir exactamente (sin normalizar); luego números autorizados del menú, p. ej. `1,2,3,4,5` sólo con autorización de las cinco. La entrada no hace eco. Abrir **localmente** la ruta de archivo indicada bajo `$HOME\.samproject-operacion-mvp\enrolamiento-<aleatorio>.txt`; contiene la URI TOTP, nunca copiarla al chat/consola/log. Incorporarla al autenticador local y escribir el código de seis dígitos dentro de 10 minutos. Archivo eliminado al salir del bloque de enrolamiento, tanto éxito como error. Recuperación no vuelve a pedir contraseña/capacidades. Después de éxito, acceso web `https://localhost:8443/operacion`; no se ejecutó QA manual ni se modificó confianza TLS.

## Verificación ejecutada

- `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/operacion-mvp/entrada-cli.spec.ts src/operacion-mvp/cli.spec.ts src/operacion-mvp/seguridad.spec.ts`: **3 suites, 38 pruebas PASS**, 0 fallos. Parser/paste/UTF8/CRLF/controles/límite/capacidades; validaciones y errores sanitizados; flujo hasta TOTP/éxito, rechazo y eliminación de archivo **con dobles**, sin secretos ni BD real. Suite de seguridad existente incluida.
- `node node_modules/typescript/bin/tsc -p tsconfig.operacion-mvp.json --noEmit`: PASS.
- `node node_modules/typescript/bin/tsc -p tsconfig.operacion-mvp.json`: PASS; artefacto CLI aislado recompilado. No se reconstruyó ni reinició API móvil/HTTPS.
- ESLint de los cuatro archivos CLI/entrada y sus specs: PASS, 0 diagnósticos.
- Inicialmente se detectaron y corrigieron tres errores de nulabilidad TS en archivos nuevos; resultados anteriores son los de la ejecución final.
- PG<PID_LOCAL>/<PIDS_RELACIONADOS> loopback, API17380/<IP_LAN_LOCAL>:3007, HTTPS1120/127.0.0.1:8443 y procesos Metro17140/Vite17780 presentes antes; no se detuvieron/reiniciaron. Identidad de BD/OID y system identifier validada por adaptador existente. Únicas operaciones reales: conexión/SELECT/desconexión; **ningún operador técnico/factor/sesión creado, ninguna escritura de negocio**.
- No prueba manual de PowerShell/navegador, no prueba de coherencia móvil/IA/AdminWeb ni nueva habilitación global. RF29–34 locales y métricas intactos. Sin instalaciones, Git ni cambios fuera de Backend. Documentos raíz de orquestación quedan al orquestador; se actualizan copias backend preservando historia.
