# Preflight local MANUAL: custodia, sync y cierre one-shot

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

Este archivo y los tres CJS asociados son preparacion dentro del proyecto.
OpenCode NO ejecuta el probe privado por escribirlos. No SQL/PG/Prisma, E2E,
AppModule, jobs, HTTP, claves ni configuracion de politicas. No mkdir privado,
ACL, delete, unlock, restore, reintentos o cambio de destino. Default NO_OP.

## Dependencia y frontera

`global-private-e2e.cjs` actual solo tiene plan/prepare/exercise: no tenia preflight
de durabilidad independiente. El nuevo `global-local-preflight.cjs` NO lo importa.
Solo carga el JS ya compilado de `barrera-local-global` y su clase Error (sin
runtime PG), tras comprobar hashes de ambos JS/fuentes y collector contra el
build-receipt existente. Invoca exports REALES: validarRutaLocalGlobal,
validarAclDirectorioGlobal, CustodiaWindowsGlobal, SyncDirectorioGlobal y
BarreraLocalGlobal. No hook/flag/env para sustituirlos en la CLI manual.

Si el build falta/esta obsoleto: STOP. El comando de build aislado YA existente
es `node scripts/global-private-e2e.cjs prepare`; solo bajo permiso de build
correspondiente, sin exercise. NO generar cliente Prisma para esta prueba. Hoy
se reutiliza el artefacto existente y no se ejecuta prepare ni generacion.

## Comandos exactos para el usuario, desde workspace

```powershell
Set-Location -LiteralPath '.\Backend-SamProject'
$PrivateRoot = '<RUTA_PRIVADA_LOCAL>'
$CustodianSid = 'S-1-5-21-871035131-2588789623-1886727440-1001'

# Collector EXISTENTE: solo metadatos OS. No prueba ni aprueba durabilidad.
powershell.exe -NoProfile -NonInteractive -File .\scripts\collect-global-private-directory.ps1 -Directory $PrivateRoot
if ($LASTEXITCODE -ne 0) { throw 'STOP: collector' }

# Preflight independiente, solo lectura y validacion REAL; no escribe recibos.
node .\scripts\global-local-preflight.cjs metadata --expected-root $PrivateRoot --expected-sid $CustodianSid
if ($LASTEXITCODE -ne 0) { throw 'STOP: custodia; conservar salida, no ejecutar probe' }

# SOLO si metadata termina PASS y el usuario decide ejecutar la prueba local:
node .\scripts\global-local-preflight.cjs probe --expected-root $PrivateRoot --expected-sid $CustodianSid --ack LOCAL_FILES_ONLY_NO_PG
if ($LASTEXITCODE -ne 0) { throw 'STOP: probe; conservar archivos y salida, no reintentar' }
```

El root y SID son cerrados al arbol existente autorizado. Se usan exactamente
`gate-7f0e7542fa3d41e89112b87b68a176db` y
`evidence-7f0e7542fa3d41e89112b87b68a176db` dentro de ese root, sin crear carpetas.
No usar otro root/SID ni colecciones amplias para esquivar un rechazo. No se lee
config.json privado, credenciales, recibos historicos ni datos de aplicacion.

## Orden, resultados y fallo ancestral esperado

1. **Custodia:** recolecta metadata OS actual; exige SID exacto, cadena de rutas
   canonica/sin reparse, propietario y escritores dentro de la allowlist, y ACE
   final protegida/exclusiva FullControl heredable (flags3/0) del usuario. Aplica
   el VALIDADOR ACTUAL. Confianza ancestral de este diagnostico: solo SID del
   custodio, sin opcion para ampliarla automaticamente a SYSTEM/Administradores/
   Authenticated Users. No es ratificacion de una allowlist futura de infraestructura.
   Rechazo => STOP antes de escribir recibo. La salida incluye predicate,
   expected, observed, path (y derechos/flags si corresponde). explainAcl solo
   explica; NUNCA autoriza ni reemplaza al validador real.
2. **Archivo:** gate debe estar vacio; recibo unico UTC+UUID `local-preflight-*.jsonl`
   en evidence, O_EXCL, metadata/ACL del fichero verificadas, FileHandle.sync real,
   relectura JSONL por linea; segundo open exclusivo exige EEXIST, sin sobrescribir.
3. **Directorio:** SyncDirectorioGlobal REAL, exactamente open O_RDONLY y sync,
   sobre evidence y gate. EPERM/otra excepcion => FAIL_STOP con code/errno/syscall
   y directorio; NO children/claim ni fallback a file-sync/rename/close. Se conserva
   recibo parcial si se puede escribir/sync archivo. No retry del sync rechazado.
4. **Procesos:** primer hijo propio adquiere barrera real y deja claim+1.closed,
   sin confirmarCommit (no existe TX). Padre recibe confirmacion de creacion,
   termina ESE hijo con SIGKILL (en Windows terminacion del proceso propio),
   espera salida y arranca segundo hijo nuevo. Revalida custodia, exige rechazo503
   por nueva instancia y compara hashes de ambos marcadores antes/despues.
   No 1.commit, no liberar/borrar claim. Retiene estado aun al terminar con exito.

Cada prueba revalida custodia en sus fronteras. No hay prueba de concurrencia PG,
retiro de datos o recuperacion administrativa. Si el arbol ya tiene claim o
material de otra corrida, STOP: no reanudar ni borrar para volver a probar.
Como el gate queda consumido, este root NO queda listo para usar exercise: nunca
presentar el diagnostico como una apertura/reconciliacion de barrera.

El chequeo ancestral actual considera `(rights & writeMask) !== 0`, incluyendo
CreateDirectories=4, sin reinterpretar si esa ACE puede realmente sobrescribir
un antecesor. Si C:\ o cualquier padre lo rechaza, se informa ESA condicion;
no concluir automaticamente TakeOwnership/Delete efectivo ni modificar collector.
Propietario/ACE final correctos y pruebas manuales write/read/delete no bastan
para pasar los ancestros. Un fallo asi conserva el bloqueo; hace falta una
revision separada de esa condicion, no un bypass dentro de esta prueba.

Exit0: NO_OP, metadata PASS o probe local PASS, segun campo status.
Exit2: argumento/identidad/artifacto/ACL/sync/proceso rechazado; STOP sin retry.
No afirmar PASS porque un worker sale con503 si la custodia previa no pasa.
Se registran Node/platform/osRelease/osVersion y PIDs propios, no argv/entorno
completo ni contenidos de aplicacion. Recibo canonico JSONL terminado en LF;
relectura por linea, SHA256 de bytes observado en salida. Errores no imprimen
message/stack/stderr. Fallo previo a custodia no genera recibo en ruta no validada.

**File-sync PASS != directory-sync PASS != power-loss durability.** Llamadas OS
exitosas y conservacion del claim al matar/reiniciar procesos no prueban perdida
electrica, cache de controlador, discos ni almacenamiento fisico estable.
PowerLoss siempre NOT_TESTED. Politicas globales siguen pendientes; cero permiso DB.

## Pruebas de preparacion (SOLO dentro del repo)

```powershell
node --check .\scripts\global-local-preflight.cjs
node --check .\scripts\global-local-preflight.test.cjs
node node_modules\jest\bin\jest.js --config scripts\global-local-preflight.jest.config.cjs --runInBand
```

Fixtures nuevas y borrado controlado exclusivamente dentro de scripts. Se usan
metadatos/sync/children dobles en tests de orquestacion, etiquetados TEST_ONLY;
success retorna SIMULATED_TEST_PASS_NO_PLATFORM_EVIDENCE. Otro test lanza dos
procesos propios reales sobre barrera real con ACL/sync DOBLES, dentro del repo.
Eso prueba retencion/exclusion tras salida del proceso, NO custodia/durabilidad
Windows real. No se ejecuta probe/metadata del root privado por estos tests.

Resultado de esta preparacion:27 tests focales PASS/1 suite; sintaxis de los
tres CJS y AST del collector PowerShell existente correctos, sin ejecutarlo.
Sin cambios a fuentes TS, barrera/collector/harness originales, build, ACL,
arbol privado, BD o clientes. No se repitieron las397 pruebas generales/focales
anteriores ni se declara completada ninguna prueba manual privada.

## Revision focal de ACL_REJECTED informado por el usuario

Evidencia recibida, NO consultada de nuevo: fallo en
`<RUTA_PRIVADA_LOCAL>`, observed.sid `S-1-5-18` (SYSTEM),
expected allowlist solo SID custodio. PG0/SQL0. No se modifica la aceptacion.

Fundamento: G0 seccion2/linea31 y G1.3-A/linea103 exigen designacion y acceso
minimo; PLAN G1 apendiceC/linea119 exige host/cuentas de infraestructura protegidos,
sin confiar en cualquier proceso local. Ninguno ratifica por nombre SYSTEM o
Administradores. PREPARACION_E2E_GLOBAL_PRIVADA.md:60-65 distingue expresamente
directorio final exclusivo y propietarios/escritores ancestrales dentro de una
allowlist SID EXPLICITAMENTE aprobada; es configuracion pendiente, no default OS.

El validador `barrera-local-global.ts:35-46` YA separa los dos scopes:
- Solo i===0 exige ownerSID actual, DACL protegida, una ACE Allow FullControl del
  custodio, flags3/0 no heredada. No aplica ACE unica a todos los ancestros.
- TODOS los niveles exigen path esperado/no reparse y owner en lista; una ACE
  Allow cuyo rights & writeMask sea no cero exige SID en lista (lineas40-41).
  El fallo aportado de observed.sid es ACE, no owner ni igualdad SID de proceso.

La CLI manual fija deliberadamente `[expectedSID]`; no importa ni convierte en
aprobada `custody.ancestorWriterSids` de una config E2E. En el harness ese campo
es obligatorio, sin defaults. SYSTEM/Administradores pueden pertenecer a la
frontera OS confiable SOLO tras decision administrativa explicita del alcance;
sus FullControl/WRITE_DAC/WRITE_OWNER/DELETE_CHILD no son irrelevantes. La regla
no interpreta automaticamente Allow/Deny/propagacion como EffectiveAccess: ante
ambiguedad conserva rechazo. CreateDirectories en C:\ no equivale por si solo
a sobrescribir un directorio existente; tampoco se cambia esa regla aqui.

Conclusion: NO hay fundamento verificado para cambiar el validador o aceptar
SYSTEM automaticamente. La mejora es exclusivamente diagnostica: diagnosticType,
scope FINAL_DIRECTORY/ANCESTOR, sourceKey exacto del collector y policyKey
custody.ancestorWriterSids, conservando predicate/expected/observed. explainAcl no
concede acceso. Repetir metadata SIN decision/cambio autorizado no promete PASS.

Alternativa segura pendiente: decision humana sobre principales OS realmente
confiables/amenazas/ancestros y enlace explicito de ESA politica aprobada a
preflight/harness bajo revision posterior, o configuracion privada equivalente
ya aprobada que cumpla las mismas garantias. No agregar AuthenticatedUsers,
editar ACL de sistema, saltar ancestros, cambiar de ruta o borrar evidencia para
aprobar. No se implementa nueva politica ni durabilidad en esta revision.

Regresiones de esta revision, exclusivamente objetos en memoria (sin mkdir,
fixtures de archivos, procesos ni metadata OS):

```powershell
node --check .\scripts\global-local-preflight.cjs
node --check .\scripts\global-local-acl-policy.test.cjs
node --check .\scripts\global-local-acl-policy.jest.config.cjs
node node_modules\jest\bin\jest.js --config scripts\global-local-acl-policy.jest.config.cjs --runInBand --no-cache
```

Prueban que una lista sintetica explicitamente inyectada en un test permite
SYSTEM solo en un ancestro (no aprobacion operativa), mientras final exclusivo,
SID ajeno, owner ajeno, WRITE_DAC/WRITE_OWNER/DELETE_CHILD/DELETE/FullControl,
redireccion/no-reparse y errores de metadata siguen rechazandose como corresponde.
No ejecutar la suite previa que crea fixtures para esta revision sin directorios.
Resultado:25 tests PASS/1 suite y sintaxis Node de los tres CJS correcta. No
consultas metadata reales, collector, probe, ACL, directorios nuevos, rebuild,
PG/SQL/E2E ni cambios a barrera/collector/harness funcionales.
