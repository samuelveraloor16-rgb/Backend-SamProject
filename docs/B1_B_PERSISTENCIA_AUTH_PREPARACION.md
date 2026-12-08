# B1-b — preparación privada de persistencia AUTH GLOBAL

2026-12-05. **RECUPERADO: PARCIAL / FAIL de preparación integral; B1 NO operativo.**
Estado vigente del enlace en **§9.6**; §8–9.5 conservan evidencia anterior. §1–7 es evidencia HISTÓRICA: no describe el disco recibido,
donde admisión exterior, diario, presupuesto y purga YA estaban escritos. Se
reutilizaron/corrigieron, no se reimplementaron desde ese informe obsoleto.
El bloqueo de CÓDIGO fixture→actor de §9 está resuelto como preparación offline
(§9.6), no como PASS integral ni evidencia PG. Clientes no habilitan operación.

## 1. Autorización y frontera

Nueva autorización del usuario: **B1-b exclusivamente PREPARACIÓN**, no el
permiso histórico de elegir/crear destino o aplicar SQL de G1.5-C. Se leyeron
AGENTS raíz, DERCAS DOCX (`word/document.xml`, ZIP/XML en memoria, sin extracción
a disco), ADICENDUM1.2, G0§11, G1§G1.5 y el informe B1-a. No AGENTS adicional
en Backend. Una intervención Backend, sin delegar a otros agentes.

Solo escrituras dentro de Backend. Sin modificar `prisma/schema.prisma`,
migraciones generales, fuentes/BD móvil, sandbox, Frontend/AdminWeb/diseno,
AppModule/main/endpoints/composición HTTP. Sin leer `.env`, secretos reales ni
variables de BD; sin SQL ejecutado, conexiones, BD/OID/roles/operadores/claves
creados, instalaciones, servicios, HTTP/Nest/PG/proxy/Vite/Docker/Ubuntu/LAN,
Git, hooks, npm/npx/pretest/ensure-pg. Ningún build de aplicación/harness.
El typecheck recorre el proyecto sin emitir; Jest transforma fuentes offline.

RF29/JWT workspace y la superficie global independiente se conservan. Contrato
REST y `CONTRATO_API.md` sin cambios; **ningún endpoint nuevo disponible**.
Las cinco GET globales y cuatro técnicas siguen solo contractuales/preparadas.
No se modifican/reabren B0, G0 o G1.5; este informe registra el permiso posterior.

## 2. Reutilización y esquema privado real

Existían dos salidas derivadas: `.artifacts/operacion-global-prisma` y
`.artifacts/operacion-global-pg-local-prisma`. Sus generadores existentes antes
copiaban directamente el esquema base; la segunda añadía
`prisma/ensayo-pg-local.prisma` (gate/intención). Ahora ambos usan **una sola
transformación estricta**, `scripts/global-private-auth-schema.cjs`, y el
fragmento privado `prisma/auth-global-privado.prisma`. No hay segunda
implementación de negocio ni se copia/editan modelos de negocio manualmente.
Cambios inesperados en los puntos de derivación provocan STOP, no fallback.

- Sustituye **solo en la copia privada** el array por `ultimoPasoAceptado Int?`.
  Principal conserva su array histórico, sin convertirlo a MAX ni JSON. No hay
  datos operativos acreditados que migrar; el SQL candidato exige destino vacío.
- Añade versión estable de vínculo CSRF a sesión/contexto, sobre sg2 temporal,
  padre único (`contextoReferencia @unique`), plaza IP y unidad activa del padre.
- Añade raíces en8 posiciones, usos por4dominios/raíz (32 escalares), admisión
  singleton y pool IP en300 posiciones. No nonce ledger ni fila por permiso/sobre.
- Extiende la intención PG-local existente con5 campos de reserva; no segunda
  T1/gate para el cifrado. Raíces/contadores/singleton NO se provisionan ahora ni
  mediante defaults/upsert al recibir tráfico.

Se reutilizan `SeguridadOperacionGlobal`, crypto/TOTP reales, los repos Prisma,
`ContextoTxSeguridadGlobal`, `ejecutarTrabajoSeguridad` y el protocolo existente
T1/T2/T3. La API interna de transacción deja de ser un stub503 para poder probar
los repos. **La UOW pública, protocolo/reserva públicos, harness y runner real
siguen bloqueados antes de claim/T1/conexión.** No switch/query/env de habilitación.

## 3. Matriz de cumplimiento honesta

`P` = preparado y probado con alcance indicado; `I` = falta implementar;
`R` = falta evidencia/permiso real, que las pruebas offline no sustituyen.
El test nuevo es `test/operacion-global/persistencia-auth-b1b.spec.ts` (33 casos).

| Requisito | Schema/SQL/repos/test/gate | Estado y frontera |
|---|---|---|
| Marca única/versionada | Derivación escalar; SQL `factor_marca_no_negativa`/trigger monotónico; `PrismaOperador` mapea escalar y detecta factor ambiguo; `PrismaSesion` CAS por marcaAnterior+factorVersion bajo ancla operador. Tests inspeccionan consulta/tx, replay/CAS y revocación/tombstone | **P/R**. Sin array paralelo. Confirmación de enrolamiento/CLI y custodia/rotación siguen sin acto/implementación administrativa completa; no se restablece versión vieja |
| sg2 PREAUTH/DESAFÍO/SESIÓN | Columnas privadas + mapeos; versión vínculo distinta de actividad. Guardar exige sg2; password consume/anula sobre padre y conserva hash navegador; hijo único con5min propios. Tests con AES/HKDF/TOTP Node reales, repo y TX dobles: reuse exacto/TTL, padre vencido con hijo vivo, actividad no altera sobre | **P/R**. No exposición real/TLS ni garantía de concurrencia/locks PG |
| Reserva previa | `RaizAeadGlobal`, `UsoAeadGlobal`,5 campos intención. `reservarUsoAeadEnT1` CAS q65536 exacto clave+dominio; `registrarPreparacionPgLocal` liga contador+intención+gate en el MISMO tx. Protocolo reserva T1 con ACK antes de devolver capacidad y reutiliza esa intención en T2/T3 | **P parcial/I/R**. Falta contabilidad conjunta de presupuesto; por ello no es habilitable. Helper/T1 y rollback ejercitados con dobles, NO COMMIT/WAL real |
| Capacidad de sellado | El objeto efímero de permiso se liga a esa T1 y se pasa a la UOW; otra petición sin él no puede consumir la intención pendiente. `permisoVigente` impide sellados antes del ACK/después de T3/fallo; WeakMap solo cuenta usos locales ya reservados, no autoridad durable. Cantidad sobrada no se devuelve | **P/R** del código preparado; prueba de invalidez con doble de gate, no ensayo multiproceso del protocolo completo. q agotado retorna conocido sin nueva intención; no equivale a COMMIT incierto. Sin retry/callbackretry/contador usado como nonce/default RAM |
| Ciclo raíces | PK posición1..8 + enum4 + PK compuesta =>≤32. No inserción/rotación/borrado desde reserva; raíz retirada/missing/cambiada falla. Grants candidatos solo SELECT raíz y SELECT/UPDATE usos, sin DELETE; historial/versiones se preservan | **P/R**. Material genuinamente nuevo/no relabel requiere custodia independiente, no probado por un ID. Sin generar claves hoy |
| Solicitudes | `AdmisionAuthGlobal`/`PlazaIpAuthGlobal`, métodos en repo existente;30/IP/min técnicas y120global/min incluyendo lecturas, con UTC observado/CAS. Arrays deslizantes, cero añadido/deadline movido al429. Tests30/120/recuperación/reloj/CAS | **P kernel/I integración**. No adaptador exterior persistente de `AdmisionAuthGlobal`, cobertura ACK ni idempotencia requestId sesión→bootstrap. No se vende como admisión completa |
| Emisiones/plazas |10/IP/5min,60global/min y nuevo contexto servidor solo una emisión (<5/contexto verificado). Reserva interna consumida al guardar PREAUTH;300/10 unidades padre-hijo; un hijo por padre implica cap desafíos≤300/10. Tests10/60 y pool300/reuso | **P kernel/I**. Falta coordinador que rechace cuotas/plazas conocidas ANTES de T1 y conserve503 de capacidad como temporal sin cerrar gate. Falta liberación autorizada de expirados. Kernel no evicta, ni siquiera para simular recuperación. No autoriza operar con ese coste conservador |
| Anillo/cardinalidad identidad | IP exige todos los alias servidor (1..8), encuentra una sola plaza y rechaza quitar alias retenido; no reset por activa nueva. Casos conservan referencia operador inmutable, un DESCONOCIDO y5/15min compartidos | **P parcial/I**. Admisión persistente/allowlist finita de32 operadores y eliminación segura de claves/residuos NO completas; los tests no prueban que strings externos puedan llegar aquí con confianza |
| Auditoría individual | Reutilizado repos original/allowlist/cap≤2048; eventos incluidos en T2 de admitidos, fallos incluidos. Tests de MFA/auditoría/rollback y regresiones J1. SQL candidato SELECT/INSERT evento, no UPDATE/DELETE app | **P/R** de append/atomía preparada; **I** retención/presupuesto/cobertura: no hay política aplicada ni prueba de90d |
| Cobertura6/agregado/rollover | Puertos/helpers B1-a conservados. **No nuevas columnas/modelos/repos de cobertura ni adaptador de12escalares/1activa1pendiente** en esta intervención | **I**: apertura y rollover por tráfico+flush, intervalo incierto ligado intención/ACK, agregados<=2048 y pausa temporal hasta ACK conocido. Sin pipeline/módulo por sujeto; no simularlo con evento genérico ni RAM como diario |
|100000filas/256MiB/reserva16+64KiB | Solo helpers previos; nuevo SQL manifiesta que NO es completo | **I**: contabilidad canónica conjunta de eventos/intervalos/slots/límites/intenciones/raíces/usos, CAS/margen de cierre y purga autorizada. No borrar<90d, intervalos sin fin, tombstones o gate para recuperar. No limpieza real ni procedimiento ejecutado |
| T2 y fallos | Serializable+ancla de identidad+versiones+CAS marca/desafío/padre/sesión anterior/nueva+auditoría. Revalidación final. SOLO_FALLO: cuatro fallos/quinta válida, quinto fallo anula hijo/padre y libera unidad; éxito no limpia fallos. Tests CAS/perdida diario/create/P2034/commit incierto | **P/R**. Rollback doble revierte marca/sesión/diario, barrera doble permanece cerrada; NO se describe watermark quemado tras rollback. Sin retry ni compensación automática |
| TTL/perfil |1h absoluta/15min idle, GET no actividad; versión de actividad separada. SHA1/160bits/6ASCII/30s/±1/T0=0 y vectores crypto existentes | **P/R**, sin enrolamiento real, semilla RFC pública de tests únicamente |
| Acreditación |`exigirPersistenciaAuthB1` sigue503; UOW/protocolo/reserva guard antes de PG. Runner/harness antiguos no modifican bloqueo. Test nuevo prueba cero TX/callback/claim en ruta operativa | **B1 NO operativo**. Clientes nuevos no levantan el guard; sin bypass en composición |

### Pendientes que son CÓDIGO, no solo pruebas reales

1. Completar admisión exterior con cobertura ACK e idempotencia acotada por petición,
   sin crear gate por un429/slot503 conocido; conectar kernels sin doble T1.
2. Cobertura/rollover/agregado/intervalo de incertidumbre en repos/UOW/SQL existentes,
  6 categorías,12escalares, sin tercera ventana ni registros por paquete denegado.
3. Contabilidad/purga autorizada conjunta y reserva de cierre, incluyendo TODO
   estado añadido y T1. No «resolver» con WAL/disco estimado ni purga por inicio de
   intervalo sin fin. Falta código que ejecute esa política bajo acto autorizado;
   no está pendiente únicamente ejecutarlo hoy.
4. Liberación segura de IP/unidades/contextos/desafíos expirados, preservando
   ventanas900000ms/atrasos/en vuelo y residuos7d; admisión de claves32 operadores.
5. Adaptar fixtures/harness históricos al nuevo contrato completo de reserva,
   sg2, admisión y snapshots escalares. No ejecutar los antiguos para producir
   otro PASS. Los paths de tests legacy solo recibieron cambios de tipos/marca;
   **no se acredita su comportamiento actual con la suite completa**.
   En particular, los snapshots SQL crudos de
   `harness/pg-local/resources.ts` y `harness/operacion-global/ejecutar.ts`
   todavía consultan `pasosConsumidos/cardinality`; el typecheck no valida
   strings SQL. No se ejecutaron ni figuran como compatibles con el DDL nuevo.
6. Completar/revisar SQL/grants/manifiesto cuando existan esos cambios. Este delta
   parcial no puede aprobarse como persistencia AUTH íntegra para aplicar.

### Pendientes de evidencia REAL, después de lo anterior

SQL syntax/runtime/constraints/triggers/grants/catálogo y COMMIT/WAL/durabilidad;
aislamiento Serializable, locks, revocación/concurrencia, ACK incierto y2procesos;
tiempo UTC/entropía/custodia/provisión. Ninguno demostrado por tipos/dobles.

## 4. SQL/manifiesto e integridad

`docs/borradores/B1_B_AUTH_PRIVADA.NO_EJECUTAR.sql` contiene DDL/constraints,
triggers monotónicos y grants literales **candidatos** `auth_lab_app` y
`auth_lab_verifier`; no CREATE ROLE/BD ni seed/operador/key/aplicación. No roles
elegidos realmente. Históricos G2_4v2 y PG_LOCALv1 permanecen intactos y se
identifican como precedencias de revisión para destino vacío, no autorización.
El propietario/creator/custodios/permisos completos quedan por designar/aprobar.

`B1_B_AUTH_MANIFIESTO.json` es **manifiesto de preparación PARCIAL**, no recibo
de build/SQL.9 fuentes hasheadas y46 artefactos privados (23+23) con hashes
individuales y digest del inventario de cada familia. Comprueba fuentes de
derivación y DDL, no certifica todos los fuentes runtime como build firmado.
`authManifest(root)` extiende el script de inventario existente sin cambiar
`inspect/load` históricos ni ampliar su lexer/regex a simular PostgreSQL. El
test nuevo compara el manifiesto literal completo con su cálculo offline.

| Objeto | SHA256 |
|---|---|
| SQL AUTH nuevo |`9c041a7fa115bc9b98857f251cecad38d4287d891e41068659911facc6016347` |
| Schema principal intacto (antes/después) |`8359ffe15e3eea5e47877aa707ca05d97998c2bdd42a8984d40a66ae11bff3ce` |
| Índice tipos cliente principal intacto |`6cbab1aaa7c62bb394bae1f33d33b89592425f66e32ca95468270dd3c5c8725d` |
| JS cliente principal intacto |`efc5a3dbb097996fced028d729b4c6e1a5ff81147b131d45af0591be1d54edbb` |
| Familia privada base,23archivos |`22d055665c445586bcab9d442a781a1afb6f3226f35c20602f247bb29c2c587f` |
| Familia privada PG-local,23archivos |`47f4bf89a3206fb3bc716cc004c9fa3dac0c2192b515dc3c39c473f5b4bf0f39` |

**No SQL aplicado.** El test del parser antiguo valida únicamente el inventario
histórico contra schema principal, no este delta. Ni esa pasada, ni los hashes
viejos, ni validate/generate demuestran SQL syntax runtime/grants/COMMIT/WAL.

## 5. Inventario EXACTO manual de escrituras (32 paths)

Relativo a Backend. Es inventario de esta intervención, no diff Git/baseline de
todo el árbol. `N` nuevo; todos los otros paths existían. Fuentes/tests legacy
se adaptaron solo donde requería tipo/carga escalar; no se afirma su suite PASS.

```text
eslint.config.mjs
prisma/auth-global-privado.prisma                                      N
prisma/ensayo-pg-local.prisma
scripts/global-private-auth-schema.cjs                                N
scripts/generate-global-private-client.cjs
scripts/generate-global-pg-local-client.cjs
scripts/global-private-sql.cjs
src/dominio/puertos/seguridad-operacion-global.port.ts
src/dominio/puertos/protocolo-pg-local.port.ts
src/aplicacion/operacion-global/seguridad-operacion-global.ts
src/infraestructura/operacion-global/criptografia-seguridad-global.ts
src/infraestructura/operacion-global/compatibilidad-auth-b1.ts
src/infraestructura/operacion-global/prisma-operador-global.repository.ts
src/infraestructura/operacion-global/prisma-sesion-operacion-global.repository.ts
src/infraestructura/operacion-global/prisma-seguridad-global.types.ts
src/infraestructura/operacion-global/transaccion-seguridad-global.ts
src/infraestructura/operacion-global/pg-local/protocolo-pg-local.ts
test/operacion-global/dobles-seguridad-global.ts
test/operacion-global/dobles-prisma-seguridad-global.ts
test/operacion-global/dobles-pg-local.ts
test/operacion-global/pg-local.spec.ts
test/operacion-global/prisma-seguridad-global.spec.ts
test/operacion-global/preparacion-global.spec.ts
test/operacion-global/persistencia-auth-b1b.spec.ts                       N
harness/pg-local/scenarios.ts
harness/operacion-global/ejecutar.ts
docs/borradores/B1_B_AUTH_PRIVADA.NO_EJECUTAR.sql                        N
docs/borradores/B1_B_AUTH_MANIFIESTO.json                               N
docs/B1_B_PERSISTENCIA_AUTH_PREPARACION.md                              N
docs/B1_A_SEGURIDAD_GLOBAL_OFFLINE.md
docs/orquestacion/ESTADO.md
docs/orquestacion/DECISIONES.md
```

### Familias automáticas, no fuentes/manuales ni evidencia PG

- `.artifacts/operacion-global-prisma/**`:23archivos (21cliente+schema copia+
  config inerte). Inventario/hash por archivo en el manifiesto.
- `.artifacts/operacion-global-pg-local-prisma/**`:23archivos, misma distribución.
- `.artifacts/jest-b1b-offline/**`:92archivos de caché offline de Jest.
  Incluye transformaciones/mapas/haste/perf de todas las iteraciones autorizadas
  de esta intervención; no build de apps, ni snapshots DB, ni recibos SQL.
- No emisión TypeScript/incremental/dist ni regeneración del cliente principal.

## 6. Verificaciones autorizadas — último run por comando

CWD Backend. Dependencias existentes. Sin npm/npx/hooks/pretest. Los comandos
de abajo no arrancan servicios ni ejecutan SQL. No se acumulan conteos de runs.

### Generación local segura G1/G2

Antes de invocar: comprobados por lectura/archivo CLI7.10.1, engine local
`schema-engine-windows.exe`, runtime de cliente y WASM PostgreSQL/schema. El
generador7.10.1 está integrado en `prisma/build/cli.js`, `requiresEngines:[]` y
su resolución de cliente falla si no lo encuentra (`autoInstall:false`). No hay
`@prisma/client/generator/client.js` ni query-engine DLL en esta instalación;
**no se intentó descargarlos**: no son necesarios para ese generador integrado.

Se reutilizan los dos scripts con prechecks antes de escribir. Entorno allowlist
del SO, `CHECKPOINT_DISABLE=1`, `PRISMA_HIDE_UPDATE_MESSAGE=true`, ruta explícita
al schema engine instalado. Config explícita en output privado/cwd privado,
sin dotenv/import de config raíz. URL literal dummy no secreta
`127.0.0.1:1/never_connect` en config de generación, no URL real/connection test.
Cada script invoca `validate` y `generate` por Node local, sin instalar engines.

```powershell
node scripts/generate-global-private-client.cjs
node scripts/generate-global-pg-local-client.cjs
```

Último G1/G2: validate PASS y generate PASS cada uno, Prisma7.10.1, exit0/0,
23/23archivos, sin skips. La URL dummy no concede permiso de conexión.

### Tests J1 / J2 / typecheck T1

```powershell
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --cacheDirectory .artifacts/jest-b1b-offline --runTestsByPath test/operacion-global/auth-b1-offline.spec.ts test/operacion-global/seguridad-operacion-global.spec.ts test/operacion-global/consultas-globales.spec.ts test/operacion-global/proteccion-consultas-global.spec.ts test/operacion-global/prisma-consultas-globales.spec.ts test/operacion-global/persistencia-auth-b1b.spec.ts
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --cacheDirectory .artifacts/jest-b1b-offline --runTestsByPath test/operacion-global/preparacion-global.spec.ts --testNamePattern 'criptografia real offline|inventario SQL estatico'
node node_modules/typescript/bin/tsc --project tsconfig.json --noEmit --incremental false
```

J1 incluye33 pruebas nuevas de repos/transacción/consumo/quotas/reserva/manifest
y294 regresiones seleccionadas. Crypto Node real; clock/Prisma/ACK/barrera/
autoridad/retención son dobles o contratos. No durabilidad por dobles.
J2 incluye28crypto+11parser SQL histórico.22skips deliberados:7reloj,
1cadena legacy,9filesystem/NTFS,5ACL. No se ejecutan pruebas de SQLapply,
HTTPboot, realDB ni suites legacy de harness/PG como aceptación B1.

### Lint L1, inventario43 paths

`$F`: exactamente los30 paths TS/CJS del §3 de B1-a (mismo orden), más:

```text
src/infraestructura/operacion-global/prisma-seguridad-global.types.ts
src/infraestructura/operacion-global/pg-local/protocolo-pg-local.ts
scripts/global-private-auth-schema.cjs
scripts/generate-global-private-client.cjs
scripts/generate-global-pg-local-client.cjs
scripts/global-private-sql.cjs
test/operacion-global/dobles-pg-local.ts
test/operacion-global/pg-local.spec.ts
test/operacion-global/persistencia-auth-b1b.spec.ts
eslint.config.mjs
.artifacts/operacion-global-prisma/prisma.config.ts
.artifacts/operacion-global-pg-local-prisma/prisma.config.ts
src/dominio/puertos/protocolo-pg-local.port.ts
```

```powershell
node node_modules/eslint/bin/eslint.js --no-fix --global require --global module --global process --global console --global Buffer --global __dirname --global __filename $F
```

Override exclusivamente `**/*.cjs` para `no-require-imports`, conforme permiso
nuevo; no debilita reglas TS ni añade eslint-disable/tsignore. Residual del
spec resuelto con `createRequire(__filename)` de Node y anotación de API, sin
castsany, conservando paths/carga CJS deliberada probada. Primer L1 aquí:
1error/0warnings (binding `name` sin uso en parser incorporado al inventario);
se cambió a iteración `models.values()` equivalente. Sin baseline previo no se
atribuye el diagnóstico a código ajeno/preexistente. No saneamiento amplio.

### Checks estáticos S / runner NO_OP N0/NP

```powershell
node --check scripts/global-pg-local-runner.cjs
node --check scripts/global-private-e2e.cjs
node --check scripts/global-private-auth-schema.cjs
node --check scripts/generate-global-private-client.cjs
node --check scripts/generate-global-pg-local-client.cjs
node --check scripts/global-private-sql.cjs
node --check eslint.config.mjs
$tokens=$null; $errors=$null
[System.Management.Automation.Language.Parser]::ParseFile((Join-Path (Get-Location) 'scripts/global-pg-local-launcher.ps1'),[ref]$tokens,[ref]$errors) > $null
node scripts/global-pg-local-runner.cjs
node scripts/global-pg-local-runner.cjs plan
```

No se ejecuta launcher ni build/verifyBuild/preflight/create/schema/exercise/
verify. Manifiesto nuevo no se inyecta en runner: mantiene STOP operativo;
su plan sigue histórico/bloqueado, no es recibo de compatibilidad B1-b.

| Último comando | Resultado | Exit |
|---|---|---|
|G1/G2 |validate+generate privados PASS cada uno,23+23archivos |0/0 |
|J1 |6suites PASS,327PASS,0FAIL,0skip,0snapshots |0 |
|J2 |1suite PASS,39PASS,0FAIL,22skip de61,0snapshots |0 |
|T1 |TypeScript proyecto completo noEmit/no incremental PASS |0 |
|L1 |43paths,0errores,0warnings, sin --fix |0 |
|S |7archivos Node sintaxis PASS, parserPS0errores; launcher no ejecutado |0 |
|N0/NP |NO_OP / OFFLINE_PLAN_BLOCKED_B1; runImplementado:false/runtimeExecuted:false ambos,3blockers históricos cada uno |0/0 |
|I0 |32manuales existentes/únicos,9fuentes+46artefactos manifiesto íntegro,92cachés,3hashes protegidos intactos |0 |

Los3blockers históricos declarados por N0/NP son
`AUTH_B1_SCHEMA_CLIENT_INCOMPATIBLE`, `AEAD_T1_RESERVATION_MISSING`,
`AUDIT_COVERAGE_SLOTS_MISSING`. No se reinterpretan como diagnóstico actualizado
de cada kernel: runner no incorporado/habilitado para el contrato completo B1-b.
Ningún PASS de esta tabla significa PASS integral de preparación o de B1 operativo.

I0 se ejecutó una vez por Node stdin, exactamente el comprobador siguiente
(envoltura PowerShell `@' ... '@ | node; exit $LASTEXITCODE`):

```javascript
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const doc=fs.readFileSync('docs/B1_B_PERSISTENCIA_AUTH_PREPARACION.md','utf8');
const block=doc.slice(doc.indexOf('## 5. Inventario')).match(/```text\n([\s\S]*?)\n```/)[1];
const manual=block.split('\n').map(l=>l.trim().split(/\s+/)[0]);
if(manual.length!==32||new Set(manual).size!==32||manual.some(p=>!fs.statSync(p).isFile()))throw Error('MANUAL_INVENTORY_FAIL');
const expected=JSON.parse(fs.readFileSync('docs/borradores/B1_B_AUTH_MANIFIESTO.json','utf8'));
const actual=require('./scripts/global-private-sql.cjs').authManifest(process.cwd());
if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('MANIFEST_FAIL');
const protectedFiles={ 'prisma/schema.prisma':'8359ffe15e3eea5e47877aa707ca05d97998c2bdd42a8984d40a66ae11bff3ce',
'node_modules/.prisma/client/index.d.ts':'6cbab1aaa7c62bb394bae1f33d33b89592425f66e32ca95468270dd3c5c8725d',
'node_modules/.prisma/client/index.js':'efc5a3dbb097996fced028d729b4c6e1a5ff81147b131d45af0591be1d54edbb'};
for(const [f,h] of Object.entries(protectedFiles))if(hash(f)!==h)throw Error('PROTECTED_HASH_FAIL');
const list=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?list(path.join(d,e.name)):[path.join(d,e.name)]);
const cache=list('.artifacts/jest-b1b-offline');
console.log(JSON.stringify({status:'PASS_STATIC_INTEGRITY_ONLY',manualFiles:manual.length,manifestSources:actual.fuentes.length,privateArtifactFamilies:actual.familias.map(f=>({dir:f.directorio,count:f.cantidad,digest:f.sha256Inventario})),cacheFamily:'.artifacts/jest-b1b-offline',cacheCount:cache.length,protectedHashesUnchanged:3,sqlApplied:false,runtimeExecuted:false},null,2));
```

Historial de verificaciones, no resultados vigentes: primer typecheck de esta
intervención detectó20errores de tipos legacy tras quitar el array privado;
corregidos campos/selects/expectativas escalares y dobles para compilar, sin
castsany. Último T1:0errores. Primer focal nuevo30PASS; con3casos adicionales,
último J1:327PASS (33nuevos), no se suman runs anteriores. El último L1 fue0/0
tras corregir el único binding no usado del primer run focal42paths; inventario
final43incluye también el puerto del protocolo. No se afirma full suite PASS.

## 7. Riesgos, complejidad evitada y siguiente permiso mínimo

Se evitó duplicar casos/repos/runner/schema de negocio, crear ledger nonce,
framework/pipeline por sujeto, caches permisivas y servicios nuevos. La
serialización conservadora existente sigue sin acreditar throughput. La
derivación estricta es pequeña pero depende de anclas textuales: drift=STOP,
prueba de derivación y manifiesto detectan copia/client desactualizados.

Se eligió **entregar PARCIAL** en lugar de inventar PASS de cuotas/diario por
puertos, guardar agregados falsos como eventos, o simular políticas reales con
dobles. Coste pendiente real: CAS/locks/T1/T2/T3 generan WAL, no«una write/min».
Ningún delta parcial se hace operativo a costa de omitir la contabilidad.

Antes de cualquier ensayo real, además de completar lo que falta de código:

1. Ratificación independiente de PG-local y sus exclusiones (PITR/rewind/restore/
   pérdida de historia/WAL/corrupción/failover) **O** barrera externa durable real.
   NTFS sigue **BLOQUEADA**; PG-local sigue propuesto, no hereda acreditación.
2. Destino **NUEVO sintético**, nombre/identidad/system_identifier/DATA/puerto/OID,
   roles creator/owner/app/verifier, operador/custodios/canal/provisionamiento
   seguros; aprobar fixture íntegro y procedencia. No datos/BD móvil previa.
3. Revisar/aprobar SQL literal completo/hash/orden/manifiesto/cliente actualizado.
   Luego permiso separado para **solo SQL aprobado**, sin reset ni heredarlo de
   las consultas PG históricas PASS, que no acreditan AUTH.
4. Permiso propio para pruebas finitas faults/2procesos/ACK, sin retry ante
   incertidumbre ni resembrado/cleanup del gate. No exigir HA productiva para LAB.
5. TLS/proxy/navegador/exposición tienen otro permiso; no arrancar todo aquí.

Responsable de código/contrato: Backend. Orquestador: recibe este estado y
solicita autorizaciones/evidencias pendientes; no interpreta hashes/clientes
como habilitación. **Se detiene la preparación aquí, sin avanzar operación.**

## 8. RECUPERADO — reanudación B1-b actual

### 8.1 Recibido, reutilizado y completado

Recuperación del orquestador:55entradas manifiesto,37coinciden/18MISMATCH/0missing
(4fuentes+14artefactos). El informe364líneas declaraba ausentes bloques YA escritos.
No inferir autor/fecha/pruebas por hash. Primer typecheck actual:8errores/exit1
en dobles sin reservaSolicitud/operadores/enVuelo/observadoEn/intervalos/cierreDiario.
327J1/39J2/0typecheck históricos NO eran resultado actual. Leídos AGENTS, DOCX XML
en memoria, adicendum, G0§11/G1.5 e informes; no AGENTS local adicional encontrado.
Normas intactas. No nuevos agentes ni Git; escrituras técnicas solo Backend.

**Reutilizado sin reescritura:** fragmentos/derivación Prisma/generadores privados,
watermark/CAS+ancla, sg2/TTL y T2 indivisible; q65536 ligado a intención T1 existente;
PrismaAdmisionAuthGlobal/conocida, DiarioPreCoreGlobal, DDL A–E, contador canónico/
triggers/intervalos/purga/grants candidatos. Override CJS y parser createRequire
tipado YA completados se conservaron. Guard incondicional503 intacto antesPG/T1.

**Corregido/completado AHORA:**
- Diario: cierre limpio MISMO minuto flushea y no reabre; agregado permite fin
  parcial conocido. Rollback UTC intraminuto cierra; ACK conocido tardío no sirve
  cobertura expirada y permite rollover en NUEVA petición. Error/ACK incierto de
  TX real sigue terminal sin retry; rechazo conocido PRE T1 restaura ventana.
- Admisión: dedup concurrente referencia servidor; sesión→bootstrap cuenta una,
  libera/reactiva vuelo contra BD y casos finalizan vuelo. Caché301solo-denegación
  no sobrescribe negativas vigentes/renueva deadline. Cuota de emisión no impide
  por caché reuso/lectura sin emisión. Cuotas T0 sobreviven al aborto T2 modelado.
- Recuperación normal: anula material vencido SIN borrar filas; padre mantiene
  hijo vivo con TTL propio. Reasigna IP solo sin ventanas900000ms/fallos/atrasos/
  unidades/vuelo vivos. Sin purga manual para salir de cuota/plaza normal. Residuos
  7d/diario90d conservan purga independiente autorizada, no evicción automática.
- SQL: sg2CHECK explícito IS NOT NULL; arrays sin NULL y fallos≤5; agregado parcial;
  precondición ejecutable de AUTHvacío antes de descartar array/inicializar contador;
  autoconteo canónico comprueba convergencia≤32iteraciones, margen inclusive16/64KiB
  y reserva cierre para intervalos ligados a intención de cierre; purga respeta
  fallos IP vivos y totaliza todas las bajas. Jamás borra gate/raíces/usos/factores/
  marcas/intervalos sin fin. ADD VALUE MANTENIMIENTO_CLI no se usa como enum en
  esa TX; función lo usa posteriormente. Aún SIN syntax/runtimePG acreditados.
- Ambos snapshots ya sin pasosConsumidos/cardinality: maxWatermark implica
  crecimiento/igualdad según commit, no cuenta de pasos ni incremento+1 supuesto;
  harness externo compara marca exacta elegida. Flujo doble prueba saltos de7.
- Dobles actuales y26tests añadidos:1en B1-b+25continuación. En nuevos paths lint,
  carga CJS conserva createRequire tipado; dos inicializaciones redundantes
  retiradas, sin debilitar reglas TS/config ni repetir saneamiento previo.

### 8.2 Inventario EXACTO manual de reanudación (22 paths)

Relativo a Backend; **separado de32históricos** de§5, no diff Git/atribución del
árbol recibido. `N` dos nuevos. No edición manual Prisma/generadores/eslintconfig,
principal/cliente principal/composición HTTP.

```text
src/aplicacion/operacion-global/error-seguridad-global.ts
src/aplicacion/operacion-global/seguridad-operacion-global.ts
src/infraestructura/operacion-global/transaccion-seguridad-global.ts
src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository.ts
src/infraestructura/operacion-global/prisma-sesion-operacion-global.repository.ts
src/infraestructura/operacion-global/pg-local/protocolo-pg-local.ts
test/operacion-global/dobles-prisma-seguridad-global.ts
test/operacion-global/dobles-pg-local.ts
test/operacion-global/persistencia-auth-b1b.spec.ts
test/operacion-global/continuacion-auth-b1b.spec.ts                       N
test/operacion-global/pg-local-runner.spec.ts
harness/pg-local/resources.ts
harness/pg-local/evidence.ts
harness/pg-local/flow.ts
harness/operacion-global/ejecutar.ts
docs/borradores/B1_B_AUTH_PRIVADA.NO_EJECUTAR.sql
docs/borradores/B1_B_AUTH_MANIFIESTO.json
docs/recibos/B1_B_REANUDACION_OFFLINE.json                                N
docs/B1_B_PERSISTENCIA_AUTH_PREPARACION.md
docs/B1_A_SEGURIDAD_GLOBAL_OFFLINE.md
docs/orquestacion/ESTADO.md
docs/orquestacion/DECISIONES.md
```

Generadores reemitieron23+23privados, cada familia21cliente+schema+config. No todos
se atribuyen como contenido cambiado respecto al recibido. Caché EXISTENTE
.artifacts/jest-b1b-offline:149archivos finales observados, no149nuevos sin baseline.
Sin dist/build/incremental/cliente principal. Recibo: docs/recibos/B1_B_REANUDACION_OFFLINE.json
(transcripción sanitizada de comandos/salidas, no reciboPG ni firma independiente).

### 8.3 Matriz P / I / R VIGENTE

P=preparado/ejercitado offline según alcance; I=falta código; R=falta evidencia o
permiso REAL. P/R nunca significa durabilidad por doubles.

| Requisito | Schema / SQL / repo / tests | Estado |
|---|---|---|
| Watermark/ancla/versionado | Derivación escalar/trigger monotónico; CAS marcaAnterior+factor+ancla/T2; replay/quinta/rollback | **P/R**; CLI/enrolamiento administrativo real no implementado aquí |
| sg2/TTL/padre-hijo | Columnas privadas, sg2 obligatorio,5min sin renovar/hijo5min/actividad separada; cryptoNode real+repos/TX dobles | **P/R**; custodia/TLS no acreditados |
| q65536/4×8raíces | PK/enum/FK≤32contadores, CAS/permiso T1exacta+ACK; abortoT2/ACKaplicado probados; sin ledgernonce | **P/R** helpers; provisiónTOTPfixture **I** (§8.4) |
| Admisión/cuotas | Singleton/plazas/allowlist32/enVuelo; conocida mismo claim PRE T1;30IP/120global,10emisionesIP/60global,contextoúnico<5; exterior probado con repos+TXdobles; cuotasT0sobrevivenT2abort | **P/R**; composición harness **I**;32LAB noRF |
| Identidad/anillo | Referencia inmutable/desconocido único,1..8alias sin retirar retenidos, sin keys por input no verificado; dedup servidor/cache301solo-denegación | **P/R**; peer/proxy/custodia no acreditados |
|300IP/300unidades/10IP | Recupera expirados por TX/CAS sin evictar ventana/fallos/vuelo/hijo vivos ni borrar residuos/diario | **P/R**; sin locks/concurrenciaPG probados |
| Individual90d | Append allowlist2048 en T2; SQLretención/purga con verificador independiente en repo, no string como autoridad | **P/R**; proveedor administrativo/custodios/acto real no acreditados; sin purga ejecutada |
|6categorías/12uint64 |1activa+1pendiente; cobertura/agregado tipados; T1abreROLLOVER sin fin,T3cierra trasACKT2; tests cierre/frontera/concurrencia/ACKtardío/incierto/reloj | **P/R** algoritmos; no cadenaPG íntegra ni conteo exacto durable por paquete |
|100000/256MiB/16+64KiB | SQL PG_JSONB_TEXT_UTF8_V1 UTC, contador propio+14tablasAUTH, triggers/CAS/reserva/purga; código verifica antes/final; tests margen/autoridad/texto | **P/R** literal; tipos/regex NO prueban syntax/triggers/autoconteo/grants/catálogo PG ni WAL/disco |
| T2/SOLO_FALLO | Marca+desafío+padre+sesiónprevia/nueva+diario en TX; quinta válida/falloscompartidos/quinto fallo libera; aborto/ACK sin retry | **P/R**; sin SSI/locks/WAL acreditados |
| Fixtures/runner | Snapshots/flujo adaptados; NO_OP/plan bloqueados intactos | **I/R** §8.4; no PASS cadena por assert503stub |
| Operación | Guard503incondicional intacto, ceroPG/T1 vía pública, sin rutas nuevas | **B1 NO operativo**; PG-local propuesto/NTFS bloqueada separados |

### 8.4 Faltas de CÓDIGO y evidencia REAL, separadas

**Preparación integral FAIL/PARCIAL, no simplemente «falta arrancar PG».**
1. harness/pg-local/scenarios.ts: crypto(m,usos?)/fixture SÍ reserva ahora
   sobre-totp en la MISMA T1 Serializable que provisiona raíces/usos/singleton/plaza
   sintéticas (harness/pg-local/provision-sellado.ts, reutiliza reservarUsoAeadEnT1),
   recibe el permiso solo tras ACK conocido y lo pasa a crypto(m,usos) para sellar en
   T2; sin permiso el sellado falla con 503 y el permiso no se reutiliza. Mismo
   patrón en harness/operacion-global/ejecutar.ts (guard 503 intacto). Actor aún sin
   componer PrismaAdmisionAuthGlobal+DiarioPreCoreGlobal+protocolo/reserva/hashdummy:
   esa integración sigue pendiente. Los dobles NO acreditan durabilidad ni ACK/WAL
   real de PostgreSQL; la reserva sintética no es provisión operativa.
2. config.ts/config.example y harness externo conservan perfil histórico
   (TODA_VERIFICACION/colisión sin monotonía): no son política/fixture vigenteB1-b.
   Integración de provisión/fixture exige código adicional reutilizando protocolo,
   SIN segundo coordinador/runner ni quitar guard. No se alteró/provisionó el
   fixture histórico de consultas para simular coherencia.
3. Falta ejercitar offline composición completa del harness con repos reales y
   ACKdobles, no helpers separados. J3 usa workers/TXdobles, no actor/fixture real.
No se declara toda la especificación implementada/validada offline ni se inventa
CLI/custodia. SQL A–E SÍ revisado/completado focalmente; no se paró por falta de
permiso para completarlo.

**R aparte:** syntax/runtimePG, canonicidad/autoconteo efectivo,constraints/NULL/
enum/triggers/ownership/search_path/grants/catálogo,90d/purga,SSI/locks/revocación/
concurrencia,T1/T2/T3/COMMIT/WAL/ACK/2procesos,UTC/entropía/custodia/provisión.
Ningún doble/hash/typecheck acredita esas propiedades.

### 8.5 Últimos comandos ACTUALES, no sumas históricas

CWD Backend/dependencias existentes, sin npm/npx/hooks/pretest/ensure-pg ni SQL/
conexiones/servicios/HTTPboot/NTFS. Sin fullsuitePASS. G1/G2conservan prechecks,
allowlist/cwd/configPRIVADOS/URLdummy127.0.0.1:1/never_connect; versión instalada
prisma/engines/client7.10.1 comprobada antes; sin descarga/autoInstall.

| Comando | Resultado último run | Exit |
|---|---|---|
| G1/G2del§6 |validate+generatePASS cada uno,7.10.1,23+23archivos |0/0 |
| J1del§6 + continuacion-auth-b1b.spec.ts al mismo runTestsByPath |7suitesPASS,353PASS/0FAIL/0skip,0snapshots; incluye34B1-b+25continuación |0 |
| J2del§6 mismo filtrocrypto+inventarioSQL |1suitePASS,39PASS/0FAIL/22skip de61,0snapshots |0 |
| J3abajo FaultController/FlujoDOBLES |1suitePASS,14PASS/0FAIL/63skip de77,0snapshots |0 |
| T1del§6 noEmit/noincremental |Proyecto completo0errores |0 |
| L1del§6 +5pathsabajo sin--fix |48paths,0errores/0warnings |0 |
| Sdel§6 7Nodecheck+parserPS |7/7Node sintaxis;0erroresPS,launcher no ejecutado |0 |
| N0/NPdel§6 |NO_OP/OFFLINE_PLAN_BLOCKED_B1,runImplementado:false/runtimeExecuted:false;3blockershistóricos,no diagnóstico kernelactual |0/0 |
| I0integridad |55/55coherentes=9fuentes+46privados;0missing/0mismatch;3protegidosintactos;149cachés |0 |

```powershell
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --cacheDirectory .artifacts/jest-b1b-offline --runTestsByPath test/operacion-global/pg-local-runner.spec.ts --testNamePattern 'FaultController real|Flujo escenarios'
# L1 añade a43pathsdel§6 exactamente:
# test/operacion-global/continuacion-auth-b1b.spec.ts
# harness/pg-local/resources.ts
# harness/pg-local/evidence.ts
# harness/pg-local/flow.ts
# test/operacion-global/pg-local-runner.spec.ts
```

Recibo citado conserva comandos completos/resultados-resumen. I0compara JSONliteral
con authManifest(process.cwd()),familias/SHAprotegidos; no rehash para fingir
semántica: validate/generate/J1 probaron derivación. Manifiesto conserva PARCIAL_V1.
Historia actual: J1/J2intermedio falló TS7023 por recursión sin tipo, corregido
Promise<void> sin any. Primer L1de48paths:10errores/0warnings, resueltos con
createRequiretipado/initializaciones redundantes; no atribuidos a otros autores.
La tabla recoge solo últimos resultados.

I0 reproducible (Node stdin, sin scripts nuevos; envolver con `@' ... '@ | node`):
```javascript
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const doc=fs.readFileSync('docs/B1_B_PERSISTENCIA_AUTH_PREPARACION.md','utf8');
const block=doc.slice(doc.indexOf('### 8.2')).match(/```text\n([\s\S]*?)\n```/)[1];
const manual=block.split('\n').map(l=>l.trim().split(/\s+/)[0]);
if(manual.length!==22||new Set(manual).size!==22||manual.some(p=>!fs.statSync(p).isFile()))throw Error('MANUAL_INVENTORY_FAIL');
const expected=JSON.parse(fs.readFileSync('docs/borradores/B1_B_AUTH_MANIFIESTO.json','utf8'));
const actual=require('./scripts/global-private-sql.cjs').authManifest(process.cwd());
if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('MANIFEST_FAIL');
const receipt=JSON.parse(fs.readFileSync('docs/recibos/B1_B_REANUDACION_OFFLINE.json','utf8'));
for(const [f,h] of Object.entries(receipt.integridad.protectedBaselineAndFinalEqual))if(hash(f)!==h)throw Error('PROTECTED_HASH_FAIL');
if(hash('docs/borradores/B1_B_AUTH_PRIVADA.NO_EJECUTAR.sql')!==receipt.integridad.sqlSha256)throw Error('SQL_HASH_FAIL');
const list=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?list(path.join(d,e.name)):[path.join(d,e.name)]);
const cache=list('.artifacts/jest-b1b-offline').length;
if(cache!==receipt.integridad.observedCacheFilesTotal)throw Error('CACHE_INVENTORY_FAIL');
console.log(JSON.stringify({status:'PASS_STATIC_INTEGRITY_ONLY',manualReanudacion:manual.length,manifestEntries:actual.fuentes.length+actual.familias.reduce((s,f)=>s+f.cantidad,0),cacheFiles:cache,protectedHashesUnchanged:3,sqlApplied:false,runtimeExecuted:false}));
```
Primer I0con recibo JSON nuevo detectó escape `\s` inválido/exit1; se corrigió
serialización del comando PowerShell, no los resultados. Último I0exit0.

| Objeto | Baseline recibida / finalSHA256 |
|---|---|
|schema principal |`8359ffe15e3eea5e47877aa707ca05d97998c2bdd42a8984d40a66ae11bff3ce`=igual |
|index.d.ts principal |`6cbab1aaa7c62bb394bae1f33d33b89592425f66e32ca95468270dd3c5c8725d`=igual |
|index.js principal |`efc5a3dbb097996fced028d729b4c6e1a5ff81147b131d45af0591be1d54edbb`=igual |
|SQL AUTHactual |`f89db67d711004b9ec0b5db9f2ddd7072f984e5fe2776c5c427d430ae8d3bb12` |
|familia base23 |`68c8d6072469edcec058aeeb3691caa0da67d485d20ff54b86904de48f1a9664` |
|familia PG-local23 |`9a7e100b9aa33ed70636f5d75c8209af29c1513d837bed68ce2b3d96658d85b7` |

### 8.6 Riesgo y siguiente permiso mínimo, no concedido

Primero cerrar CÓDIGO§8.4 sin nuevo modelo/coordinador/runner ni quitar guard.
Después, separadamente: ratificar PG-local/exclusionesPITR/rewind/restore/pérdida
historia/WAL/corrupción/failover O barrera externa durable real (NTFS BLOQUEADA);
ensayo sintético NUEVO con identidad/system_identifier/DATA/puerto/BD/OID,roles
creator/owner/app/verifier,operador/custodios/canal/provisión aprobados; aprobar
literalSQL/hash/orden/manifiesto/cliente/fixture y luego permiso INDEPENDIENTE de
SQLapply; faults finitos/2procesos/ACKsinretry/cleanup/reseedgate con evidencia
independiente. PromiseACKsuprimido no es corte físico/WALperdido. TLS/browser/
proxy/HTTP/exposición separado. No destinos/provisión hoy ni PASSPGporarrastre.

API/RF29–34 y5GET+4técnicas sin redefinir, ningún endpoint disponible nuevo.
Sin AppModule/main/composición HTTP/clientes modificados. Métricas sin cambios,
sin cálculosclientes. Coherencia3clientes **NO EJECUTADA**, sin servicios.
Se detiene aquí sin avanzar operación ni conceder autorizaciones por arrastre.
# Actualización focal posterior — saneamiento offline

Consultar [Corrección13 existente](B1_B_CORRECCION13_BLOQUEO_OFFLINE.md), sección
«Reanudación autorizada»: 11fallos actuales corregidos; dos suites completas
103PASS/0FAIL/0skip, integridad55/55 y bloqueo503 incondicional incluido preflight.
Hashes SQL candidatos actualizados allí; recibos/baselines anteriores son historia,
no certificación del candidato actual. NO PASS operativo B1-b; gate/epoch de
ReservaAeadProvision y composición/durabilidad siguen pendientes.

## 9. Composición privada autorizada — validación offline y límite restante

**PASS del núcleo/composición AUTH interna ejercitada; FAIL de la composición
completa fixture→actor del runner. NO PASS integral B1-b ni operativo.** Esta
sección es el resultado actual, no sustituye recibos ni cifras históricas.
Fuentes: AGENTS, DERCAS DOCX XML leído en memoria, adicendum1.2, G0§11/B0,
G1.5 y Reanudación autorizada de Corrección13. No memoria como fuente técnica.

### 9.1 Reutilización y cambios

- El algoritmo existente de ProtocoloPgLocal se conserva en
  `NucleoProtocoloPgLocal`, en el MISMO archivo. La clase pública conserva guards
  incondicionales para ejecutar/conocida/reservar/mantener y también para las
  entradas internas heredadas. No flag/env/query, mock del guard ni segundo
  pipeline de persistencia. El núcleo interno no construye clientes/conexiones.
- ReservaAeadProvision deja de autorizar mediante su booleano RAM: delega
  provisión/reserva a la preparación del protocolo, MISMA T1 con lock, gate,
  propietario/epoch, intención y presupuesto. Es single-use incluso ante ACK
  incierto. T2 revalida intención y gate antes del callback/cifrado; T3 sella esa
  intención, sin cerrar/reabrir ni crear otra T1. Contador CAS q65536,4dominios y
  posiciones1..8 reutilizados; ni sobrantes ni abortoT2 restituyen usos.
- Crypto retiene la reserva tras el ACK, pero comprueba permisoVigente en CADA
  consumo. El protocolo únicamente lo hace consumible durante la T2 revalidada:
  fuera de ella, tras T3, error o cambio de gate/epoch no se cifra. WeakMap limita
  consumos locales, no sustituye autoridad durable ni contiene nonce ledger.
- `componerAuthGlobalInterna` es la composición usada por el actor preparado y
  los tests, no otro coordinador: une SeguridadOperacionGlobal, protocolo/reserva,
  crypto/TOTP/bcrypt, PrismaAdmisionAuthGlobal y DiarioPreCoreGlobal existentes.
  Genera hash dummy bcrypt12 exclusivamente sintético, una vez por composición;
  no operador/custodia reales. UTC del diario pasa por conocida del MISMO claim.
  conocida inicializa el claim sin crear intención, antes de la cobertura inicial.
- Corrección directamente relacionada: una segunda solicitud mientras el diario
  verifica/rollover está en vuelo devuelve rechazo CONOCIDO temporal pre-T1;
  no marca admisión fallida ni envenena la primera solicitud sana. Error real/ACK
  incierto sigue terminal, sin retry ni nueva escritura de error.
- FaultController ahora identifica T1/T2/T3 observando los delegados de intención
  de la misma transacción, no contando también T0/reloj/admisión. No repite work.
  ACK suprimido es posconfirmación modelada, NO corte físico ni prueba WAL.
- Perfil privado/config/ejemplo: SOLO_FALLO, COMPARTIDA, mayor paso estrictamente
  mayor que marca, SHA1/T0=0, CSRF128/body8192 y bootstrap10/5/300000ms según
  G0§11.1–3/11.5. La etiqueta de colisión describe el contrato, no implementa un
  cálculo paralelo. Validadores por campo, CAS escalar, cuotas30/120/60,5/15min,
  TTL, plazas y presupuestos conjuntos existentes NO se reimplementaron.
  Estos valores del ejemplo no ratifican destino/operadores ni aprueban ejecución.
- Guard adicional al inicio de fixture/actor/probe: antes de leer sus parámetros,
  construir crypto o entrar a PG. Dispatcher/preflight conserva su guard anterior
  antes de config/FS/conexión; NO se repitió el saneamiento del parser/DDL aprobado.

### 9.2 Matriz de composición y alcance de evidencia

| Invariante | Evidencia offline actual | Límite |
|---|---|---|
| T1+ACK antes de cifrado | Provisión real/4usos/singleton/plaza, una intención; permiso no consumible entre T1/T2; lock/epoch antes de cifrado T2, T3 invalida sobrante | PG/COMMIT/WAL no ejercitados |
| Fencing | Mutaciones epoch/owner/activa/secuencia/intención deniegan antes de callback | Doble transaccional, no concurrencia PG |
| Reserva irreversible | AbortoT2 revierte diario pero conserva usos y PREPARADA; ACK incierto T1/T2/T3 no entrega ni reintenta | No quema ficticia de watermark tras rollback |
| Admisión+diario+hashdummy | Composición usada por actor, cobertura sellada antes de core, HMAC DESCONOCIDO único para dos inputs y comparación bcrypt12 real; evento401 confirmado | Peer/proxy/TLS/custodia no acreditados |
| sg2/TTL/quinta/CAS | Reuso exacto sin nueva emisión/sellado ni mover TTL; password/MFA/sesión/logout; cuatro fallos y quinta válida; watermark escalar | No listeners/HTTP ni habilitación de JWTworkspace |
| FaultController integrado | MFA real con admisiónT0 y reservaT1, ACK T1/T2/T3 o rollbackT2: estados/reserva/sesión/marca exactos, sinretry | No multiproceso/fault físico |
| Regresiones | Diez suites completas, sin testNamePattern ni skips; incluye111casos de las dos suites requeridas y suites provisión/continuación | No fullsuite de todo Backend |
| Frontera pública | Guard503 en dispatcher incl preflight, UOW/protocolo y fixture/actor/probe | Asserts503 NO son aceptación del núcleo; se prueban por separado |

**Diagnóstico HISTÓRICO, resuelto offline en §9.6:** fixture(c,m,owner)
usa owner y crea un protocolo; actor crea otro sobre app. El núcleo exige app sin
privilegio de propietario y no admite retomar un claim desde otra instancia.
Por tanto esa cadena NO está certificada ni se puede declarar lista levantando
el guard. No se relajó destino/owner/epoch, no se transfirió claim por config/IPC,
ni se inventó autoridad para provisión. Se debe resolver explícitamente la
composición de provisión y actor bajo el mismo claim/rol compatible, conservando
la provisión sintética aprobada y el gate no retomable. Los tests internos usan
un mismo núcleo/almacén y material sintético preprovisionado; NO certifican ese
handoff owner→worker. El harness NTFS histórico tampoco tiene un adaptador de
reserva externa acreditado: se retiró su uso del antiguo reservador sin gate;
sin reserva, crypto falla cerrado además del guard de entrada. NTFS sigue bloqueada.

### 9.3 Inventario EXACTO de escrituras manuales de esta composición

Relativo a Backend; no diff Git ni atribución de otros cambios. Único archivo
nuevo: test de composición. Sin editar manifiesto, SQL, schema o clientes.

```text
src/infraestructura/operacion-global/pg-local/protocolo-pg-local.ts
src/infraestructura/operacion-global/prisma-seguridad-global.types.ts
src/infraestructura/operacion-global/criptografia-seguridad-global.ts
src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository.ts
harness/pg-local/provision-sellado.ts
harness/pg-local/scenarios.ts
harness/pg-local/config.ts
harness/pg-local/config.example.json
harness/operacion-global/ejecutar.ts
test/operacion-global/dobles-prisma-seguridad-global.ts
test/operacion-global/dobles-pg-local.ts
test/operacion-global/provision-sellado-fixture.spec.ts
test/operacion-global/composicion-auth-harness.spec.ts
test/operacion-global/pg-local-runner.spec.ts
test/operacion-global/harness-global-privado.spec.ts
test/operacion-global/pg-local.spec.ts
test/operacion-global/auth-b1-offline.spec.ts
test/operacion-global/preparacion-global.spec.ts
docs/B1_B_PERSISTENCIA_AUTH_PREPARACION.md
docs/orquestacion/ESTADO.md
```

El test histórico conjunto sin reserva/admisión se adaptó al mismo núcleo y
composición reales; no se convirtió en assert503. La suite preparación completa
incluye ficheros one-shot con ACL/sync dobles, un subproceso Node offline y un
intento de sync de directorio sin fallback; sus temporales ahora están DENTRO
de Backend/.artifacts y se eliminan al terminar. No acredita barrera NTFS real.
Jest conserva su caché automática; no build/dist/incremental/generación.

### 9.4 Run anterior — comandos exactos, desde Backend

Dependencias instaladas, Node directo; no npm/npx/hooks/pretest/ensure-pg.

```powershell
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --runTestsByPath test/operacion-global/pg-local-runner.spec.ts test/operacion-global/harness-global-privado.spec.ts test/operacion-global/persistencia-auth-b1b.spec.ts test/operacion-global/continuacion-auth-b1b.spec.ts test/operacion-global/provision-sellado-fixture.spec.ts test/operacion-global/composicion-auth-harness.spec.ts test/operacion-global/auth-b1-offline.spec.ts test/operacion-global/pg-local.spec.ts test/operacion-global/preparacion-global.spec.ts test/operacion-global/seguridad-operacion-global.spec.ts
node node_modules/eslint/bin/eslint.js src/infraestructura/operacion-global/pg-local/protocolo-pg-local.ts src/infraestructura/operacion-global/prisma-seguridad-global.types.ts src/infraestructura/operacion-global/criptografia-seguridad-global.ts src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository.ts harness/pg-local/provision-sellado.ts harness/pg-local/scenarios.ts harness/pg-local/config.ts harness/operacion-global/ejecutar.ts test/operacion-global/dobles-prisma-seguridad-global.ts test/operacion-global/dobles-pg-local.ts test/operacion-global/provision-sellado-fixture.spec.ts test/operacion-global/composicion-auth-harness.spec.ts test/operacion-global/pg-local-runner.spec.ts test/operacion-global/harness-global-privado.spec.ts test/operacion-global/pg-local.spec.ts test/operacion-global/auth-b1-offline.spec.ts test/operacion-global/preparacion-global.spec.ts
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

| Último run | suites | tests | PASS | FAIL | skip | exit |
|---|---:|---:|---:|---:|---:|---:|
| Suites offline completas |10|435|435|0|0|0|
| Lint focal17fuentes/tests |—|—|—|0errores/0warnings|—|0|
| Typecheck proyecto noEmit |—|—|—|0diagnósticos|—|0|
| Integridad Node stdin |—|55entradas+3protegidos|55+3|0mismatch|0|0|

Iteraciones fallidas no se suman ni presentan como resultados actuales: se
corrigieron expectativas legacy de entradas bloqueadas, fixtures sin sg2/admisión,
conteo de fases que confundíaT0, identidad del reloj doble al envolver delegados,
el caso phase0/target0 y rechazo concurrente del diario. Sin filtros ni skips.

Integridad se comprobó con `assert.deepStrictEqual(authManifest(process.cwd()),
JSON.parse(fs.readFileSync('docs/borradores/B1_B_AUTH_MANIFIESTO.json','utf8')))`
mediante Node stdin, más SHA256 de los3protegidos contra los literales de§8.5.
**55/55,3/3 intactos.** Investigación previa a cualquier rehash: las9fuentes y
46artefactos de ese manifiesto NO incluyen los runtime modificados aquí; todos
sus contenidos siguen coincidiendo. Por ello **cero entradas afectadas, cero
rehash**, no ampliar/fingir una firma runtime. No nuevo SQL candidato necesario.
Orden prefijo11→globalv2→PG-local→AUTH y enumAEAD único en PG-local intactos.
Schema principal, cliente principal, clientes privados, AppModule/main/HTTP,
Frontend/AdminWeb, API/RF29–34, JWTworkspace y métricas no modificados. Ningún
endpoint nuevo disponible. No SQL aplicado/PG/conexión/migración/introspección,
servicios/HTTP/Nest/proxy/Vite, instalación/descarga/red, Git ni subdelegación.

### 9.5 Stop y permisos siguientes

El bloqueo de composición fixture→actor indicado en§9.2 se resuelve offline en
§9.6. Sigue pendiente ratificar perfilPG-local con exclusiones
PITR/restore/rewind/WAL/failover/pérdida de historia/corrupción O barrera externa
durable real (NTFS bloqueada). Destino NUEVO con identidad/system_identifier/
DATA/puerto/OID, roles y custodios designados, provisión sintética aprobada;
aprobar SQL literal/hash/orden/manifiesto y permiso SQLapply SEPARADO. Solo luego
ensayo real multiproceso/fault/ACK/noretry con autorización propia. Ningún
contrato/doble/PASS offline habilita esos pasos.

Trazabilidad de herramientas: se invocó Engram por instrucción superior de
persistencia; NO se usó como fuente de implementación. No es posible confirmar
«Engram NO invocado». Esta excepción se declara, no se oculta como cumplimiento.

### 9.6 Enlace fixture owner → activación/actor app — PASS de preparación offline

2026-12-05. **PASS acotado del enlace; NO PASS integral B1-b/operativo.** Única
intervención Backend, sin subdelegar. Leídos AGENTS, DERCAS DOCX/XML en memoria
sin extracción, adicendum1.2, G0§11/B0 y G1.5. Sin auditoría general repetida.
RF29–34/JWTworkspace no conceden autoridad global; esta superficie sigue separada.

#### Solución y justificación

1. `fixture` conserva su guard503 inicial. Su composición interna preparada
   `provisionarFixtureInterna` comprueba identidad owner **dentro de su TX** y
   provisiona las filas sintéticas existentes: raíz, cuatro usos en cero,
   admisión/plaza, operador/grant, factor **inerte** (confirmación/material/paso
   nulos) y datos de negocio. No instancia protocolo, reclama gate, reserva,
   cifra ni genera evento PROVISION que afirme una activación inexistente.
2. El actor conserva su guard503 inicial y usa solo cliente app no propietario.
   Crea **una** `NucleoProtocoloPgLocal`; `componerActorInterno` usa esa misma
   unidad primero en `activarFixtureInterna` y luego en la composición AUTH
   existente. Owner ya terminó; no se transmite protocolo/owner/epoch/claim por
   config, retorno, IPC ni credencial. El worker no recibe cliente owner.
3. Activación reutiliza reserva AEAD **T1+ACK**, T2 con gate/epoch/intención
   revalidados, comprobación de factor pendiente antes de cifrar, y CAS de la
   fila existente para confirmar sobre/marca anterior. PROVISION comparte esa
   T2 y su rollback; T3 sella antes de componer/devolver auth al actor. App hace
   UPDATE ya permitido, nunca INSERT de operador/factor/grant/negocio. No nuevos
   permisos, columnas, DDL, coordinador, seguridad duplicada ni takeover.
4. La prueba paralela de `exerciseFlow` permite la intención de activación ya
   sellada: `intents = sealed + 1`, con exactamente una PREPARADA/activa. El
   doble del runner ahora representa provisión owner inerte y activación app,
   no una provisión confirmada antes de que exista claim.

Esto conserva B0§11.2/11.3: el factor no sirve para autenticar antes de confirmar;
la reserva TOTP se consume antes del cifrado, no en el owner ni en T2 reversible;
q65536/dominio/raíz, cuatro dominios y hasta ocho raíces no se reinician. El
adaptador `ReservaAeadProvision` se conserva para las pruebas internas existentes,
pero no se utiliza para hacer pasar owner por una conexión app. El núcleo y los
controles de destino/claim/epoch **no se modificaron**.

#### Evidencia del flujo compartido y matriz

La nueva suite llama las funciones **usadas por fixture y actor preparados**,
no una réplica del enlace: provisión owner → activación/app → misma unidad en
AUTH real → PREAUTH/password bcrypt12/MFA TOTP/sesión/logout/401. Solo PG/TX/ACK
son dobles; no se mockea ni se levanta guard. Incluye 17 casos, dentro de las
185 pruebas del último run. Las consultas globales/HTTP/browser, procesos PG y
durabilidad física no forman parte de esta aceptación del enlace.

| Control | Flujo/negativo comprobado | Resultado offline |
|---|---|---|
| Identidades separadas | Owner provisiona sin claim/cifrado; app activa y autentica sin privilegio propietario ni INSERT elevados | PASS |
| Owner incorrecto | Login distinto falla antes de filas/claim/cifrado | PASS |
| App incorrecta | owner=true, role o login ajeno antes de T1: cero lock/reserva/cifrado/confirmación | PASS |
| Claim/epoch/identidad en T2 | Mutación tras ACK de T1: cero lectura/update de factor en callback, cero cifrado/evento; uso T1 retenido | PASS |
| Claim no retomable | Otra instancia tras activación sellada no ejecuta callback conocida ni reintenta SQL tras cierre | PASS |
| T1 | ACK incierto: no cifra, no entrega actor ni repite; presupuesto aplicado permanece | PASS |
| T2 | ACK incierto confirma sin entrega; rollback no confirma factor/evento pero no devuelve reserva T1 | PASS |
| T3 | ACK incierto sin entrega/retry; epoch alterado tras T2 conserva CONFIRMADA/activa y no entrega actor; permiso sobrante tras éxito no vuelve a cifrar | PASS |
| Budget | q agotado y margen retenido insuficiente rechazan antes de cifrar/confirmar; cuatro contadores/una raíz no se recrean | PASS |
| Frontera pública | Unidad pública rechaza enlace antes de SQL/claim/cifrado; guard503 de fixture/actor/probe conservado y suite runner completa | PASS |

#### Inventario EXACTO de esta intervención (7 archivos)

```text
harness/pg-local/scenarios.ts
harness/pg-local/provision-sellado.ts
harness/pg-local/flow.ts
test/operacion-global/enlace-fixture-actor.spec.ts
test/operacion-global/pg-local-runner.spec.ts
docs/B1_B_PERSISTENCIA_AUTH_PREPARACION.md
docs/orquestacion/ESTADO.md
```

Solo la suite enlace es nueva. En provision-sellado solo se corrigen comentarios
de la transacción de provisión owner previa al claim. Ningún core, contrato API,
schema principal/privado, SQL, manifiesto, cliente generado, endpoint, .env,
secreto real, frontend ni archivo raíz modificado. Sin Git/SQLapply/PG/conexiones,
servicios/red/instalación/migración/build. No nuevo endpoint disponible.

#### Selección y ÚLTIMO RUN exactos (desde Backend)

Cinco suites **completas**, sin filtros/testNamePattern/skips nuevos: enlace
(flujo nuevo), runner (fixture/actor y conteo paralelo cambiados), composición
AUTH y preparación (consumidores directos de composición exportada del módulo
scenarios), provisión/sellado (helper reutilizado por la provisión owner y su
reserva/guard). No se repiten las otras cinco de las diez suites anteriores:
sus fuentes/núcleos no cambiaron. Los435 anteriores son evidencia histórica,
no se suman a185 ni se atribuyen a esta ejecución.

```powershell
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --runTestsByPath test/operacion-global/enlace-fixture-actor.spec.ts test/operacion-global/composicion-auth-harness.spec.ts test/operacion-global/pg-local-runner.spec.ts test/operacion-global/preparacion-global.spec.ts test/operacion-global/provision-sellado-fixture.spec.ts
node node_modules/eslint/bin/eslint.js harness/pg-local/scenarios.ts harness/pg-local/provision-sellado.ts harness/pg-local/flow.ts test/operacion-global/enlace-fixture-actor.spec.ts test/operacion-global/pg-local-runner.spec.ts
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

| Último resultado | suites | tests/entradas | PASS | FAIL | skip | exit |
|---|---:|---:|---:|---:|---:|---:|
| Jest focal completo |5|185|185|0|0|0|
| ESLint cinco fuentes/tests |—|—|—|0errores/0warnings|—|0|
| TypeScript proyecto noEmit/noincremental |—|—|—|0diagnósticos|—|0|
| Manifiesto existente |—|55|55|0|0|0|

Comprobación manifiesto Node/stdin exacta: primero se inspeccionó la lista de
fuentes/familias de `authManifest` y se comprobó que los7archivos no son entradas;
solo entonces se validaron hashes **de las55entradas existentes**. Cero entradas
afectadas, cero rehash runtime fuera del manifiesto, cero actualización de
manifiesto/recibos históricos. No se calculan nuevos hashes de runtime protegido.

```powershell
@'
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { authManifest } = require('./scripts/global-private-sql.cjs');
const saved = JSON.parse(fs.readFileSync('docs/borradores/B1_B_AUTH_MANIFIESTO.json','utf8'));
const entries = [...saved.fuentes, ...saved.familias.flatMap(f => f.archivos)];
const changed = ['harness/pg-local/scenarios.ts','harness/pg-local/provision-sellado.ts','harness/pg-local/flow.ts','test/operacion-global/enlace-fixture-actor.spec.ts','test/operacion-global/pg-local-runner.spec.ts','docs/B1_B_PERSISTENCIA_AUTH_PREPARACION.md','docs/orquestacion/ESTADO.md'];
assert.equal(entries.length, 55);
assert.deepEqual(entries.filter(e => changed.includes(e.file)), []);
assert.deepEqual(authManifest(process.cwd()), saved);
console.log('MANIFEST: 55/55 PASS; affected entries=0; FAIL=0; skip=0; no runtime hashes/no rewrite');
'@ | node
```

Iteración inicial tsc FAIL: firma de reloj owner demasiado amplia y `findFirst`
no expuesto por el puerto mínimo. Corregidos a reloj estructural de BD y lookup
acotado `findMany/take:1`; últimos resultados anteriores son posteriores a ello.

#### Código pendiente frente a permisos/evidencia de ensayo

**Bloqueo de código del enlace §9.2: resuelto offline.** No se identifica otro
bloqueo de código en este enlace; no es auditoría de preparación integral ni
autorización para levantar las fronteras públicas que deliberadamente siguen503.
El adaptador de barrera NTFS real sigue bloqueado, no se sustituye por RAM/ACKdoble.
Separadamente falta, en orden: ratificación independiente del perfil PG-local y
exclusiones (PITR/restore/rewind/WAL/historia/corrupción/failover) **o** barrera
externa durable real; destino NUEVO con identidad/DATA/system_identifier/puerto/
OID y roles creator/owner/app/verifier, responsables/custodios/canal/provisión
sintética aprobados; SQL literal/hash/orden/manifiesto aprobado y **permiso
SQLapply separado**. Solo después ensayo real privado multiproceso/fault/ACK sin
retry, con autorización propia. B2/TLS/browser/exposición y cinco GET mantienen
sus permisos independientes. Ninguna durabilidad ni coherencia integral acreditada.

**Incumplimiento declarado:** Engram SÍ fue invocado en esta intervención para
captura interna; NO se usó como fuente técnica. No puede confirmarse «Engram NO
invocado» ni se presenta esa captura como autorización del usuario para hacerlo
o para ampliar el ensayo. Las demás fronteras operativas anteriores se mantienen.
