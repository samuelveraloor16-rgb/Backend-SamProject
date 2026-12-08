# B1-a — seguridad global privada / evidencia offline

**Glosa posterior B1-b (2026-12-05):** la nueva autorización concede exclusivamente
preparación privada schema/SQL/manifiesto/clientes y saneamiento CJS, NO creación
de destino/aplicación SQL/ensayo. Ver [informe B1-b](B1_B_PERSISTENCIA_AUTH_PREPARACION.md).
Las restricciones/resultados inferiores se conservan como historia de B1-a;
el estado posterior es PARCIAL/FAIL integral de preparación, no B1 operativo.
El lint residual tiene resolución posterior acotada, sin borrar su FAIL histórico.

**Reanudación B1-b recuperada:** el estado vigente está en §8 del informe enlazado.
Admisión exterior, diario, presupuesto y purga ya existían en disco pese al informe
anterior; fueron reutilizados/corregidos. Últimos runs: J1 353PASS; J2 39PASS/22skip;
J3 14PASS/63skip; typecheck0errores; lint48paths0/0. **PARCIAL/FAIL de preparación
integral** por faltas de CÓDIGO de integración/provisión del harness, distintas de
evidencia PG pendiente. Guard503/runnerbloqueado intactos, B1 no operativo. Los
resultados y las ausencias descritas más abajo se conservan como HISTORIA B1-a.

2026-12-05. **B1-a PARCIAL. PASS de las verificaciones offline seleccionadas; NO PASS integral B1-a, PG, TLS ni operación.** Lint focal: FAIL por18 residuales estructurales de CommonJS (`require`), tras aplicar 5 correcciones neutrales; sin baseline Git ni ejecución de lint previa, los23 diagnósticos originales se clasifican por lectura del propio archivo, no se afirman preexistentes. No se fuerza su aprobación ni se suprimen reglas.

## 1. Mandato y frontera

Fuentes leídas: AGENTS raíz, DERCAS DOCX (XML extraído en memoria), adicendum1.2, G0§11 y PLAN G1§G1.5. No AGENTS adicional encontrado dentro de Backend. Rige el permiso del usuario, más restrictivo que el plan: **sin modificar schema Prisma, SQL/borradores/migraciones ni generar clientes**. Una sola intervención Backend, sin otros agentes.

Solo cambios Backend. Sin tocar AppModule/main, móvil/AdminWeb/frontend, servicios/LAN ni barrera NTFS original. Sin conexiones PG/HTTP/red, instalación, credenciales operativas, lectura de .env, Engram o Git. Sin npm scripts/pretest/ensure-pg, hooks, build de aplicación/harness, listener ni ejecución de preflight/create/schema/exercise/verify. Jest transforma fuentes para sus tests: esas cachés no son un build desplegable ni cliente Prisma generado.

Se conservan cinco GET contractuales y cuatro técnicas, superficie global independiente de RF29/JWT workspace. No RF nuevo ni step-up adicional. Ningún endpoint global queda disponible/registrado por esta intervención. GET sin Origin y POST con Origin conservan sus reglas; cookies __Host/Secure/HttpOnly/Strict/Path=/, JSON/envelopes y estados no se amplían. Polling no renueva actividad. Contrato API raíz y normas G0/PLAN **no modificados**.

## 2. Implementado frente a contratos/dobles y bloqueos

| Requisito | Resultado real de esta intervención | Límite / pendiente |
|---|---|---|
| AEAD contextual | Primitiva existente extendida a sg2: HKDF/AAD ordenados exactamente por clase/fila/versión/tiempos. AES256GCM, nonce96 CSPRNG, tag128, HMAC por propósito. TOTP conserva sobre-totp/sg1 separado. Apertura rechaza trasplantes, claves/formato/vínculos alterados | Pruebas con crypto Node real, no custodia ni entropía acreditada |
| Reserva previa | API obligatoria de reserva confirmada antes de sellar. Permiso efímero por instancia/clave/dominio/cantidad, consumido antes de RNG/cifrado y nunca devuelto tras fallo. Los casos reservan antes de su UOW T2; reuse/apertura no reservan | **Puerto durable sin implementación**. q65536/clave,32contadores/8raíces, tombstones e integración en intención T1/budget solo contractuales. Dobles modelan quema/agotamiento/ACK perdido; no prueban durabilidad. WeakMap guarda permisos efímeros, NO contadores de uso persistente ni nonces |
| Riesgo nonce | No ledger de nonces ni promesa de unicidad perfecta | Bajo independencia/uniformidad96bits, q65536 implica colisión<2^-65/clave y unión32<2^-60. AAD no evita colisiones; no cubre RNG roto, rollback ni uso fuera del contador. No rotar/relabel/reset para eludir q |
| PREAUTH reuse | Mismo cookie/token y expiración original5min. Recuperación de sobre + HMAC; cookie inválida/desconocida/vencida401 sin nueva emisión en esa respuesta. Señal interna permite borrado, sin ampliar envelope. Padre consumido con hijo vivo conserva cookie, GET401 sin revelar CSRF hijo. Password consume padre y anula CSRF/sobre al crear hijo con5min propios | Campos de vínculo/sobre solo en contrato de dominio y doble. Adaptador legacy no los persiste ni se inventan columnas. Lookup padre-hijo requerido y comprobado en doble |
| Solicitudes/emisiones/plazas | Separación explícita en puerto AdmisionAuthGlobal; cálculo puro deslizante común, sin futuros y sin deadline pushing, RetryAfter ceil≥1. Entrada de usuario/cookie no crea claves de fallo arbitrarias | **No implementada la admisión persistente**30/IP/min técnicas+rechazos,120global/min namespace;10/IP/5min,5/contexto servidor/5min,60global/min;300/10 unidades padre-hijo y desafíos; pool300 IP sin evicción vigente; fixture32 operadores/no límite producto. Idempotencia por petición sesion→bootstrap, slots, CAS/purga y deduplicación entre versiones son obligación del adaptador. El doble de admisión normal no simula estos límites |
| Fallos password/MFA | Referencia inmutable del operador en ambas fases; único bucket DESCONOCIDO. Dummy bcrypt12 servidor inyectado bajo presupuesto, sin provisionarlo. Éxito no limpia fallos. HMAC usa anillo servidor finito para no olvidar presupuesto al activar otra clave conocida.5/15min compartidos IP/identidad;1/2/4/8/16s como rechazo, sin sleep. Cuota conocida no inicia reserva/T2 | Persistencia de límites/IP/canonización estable entre rotaciones y conservación del anillo durante todas las ventanas: pendiente de adaptador/custodia. No promesa de tiempos idénticos ni ocultación202/401 |
| Quinta MFA | SOLO_FALLO: cuatro fallos y quinta válida completa si gates permiten; quinto fallo invalida en doble. Shape/CSRF no consumen fallos ni invocan verificador. Password anterior puede agotar legítimamente presupuesto y dar429 a una quinta válida | Ningún éxito salta expiry/revocación/replay/cuota. Inutilización material atómica del quinto fallo en adaptador real: bloqueada |
| TOTP | Verificador existente restringido al perfil LAB explícito SHA1/T0=0/semilla20bytes,6ASCII/30s/±1. Función HOTP genérica conserva vectores RFC6238 SHA1/256/512,6/8d para comprobación offline | Sin enrolamiento/provisioning/secretos operativos ni bypass |
| Watermark | Registro dominio tiene **único ultimoPasoAceptado**, no array. Casos eligen mayor coincidencia admisible>marca, revalidan y envían marcaAnterior al CAS de sesión. Carreras, reutilización real TOTP y fallo CAS ejercitados con UOW doble | **Schema/clientes heredados tienen array y no CAS escalar**. No se transforma array en máximo ni se mapea a JSON/clase/límite. Repos/UOW globales incompatibles fallan503. Ancla/versiones/diario/sesión/T1+T2+ACK reales pendientes |
| Rollback/incertidumbre | Eliminado segundo intento de escritura503. El doble revierte marca/sesión/diario al fallar T2 y conserva gate cerrado; no finge quema persistida ni auto reconciliación. Reserva crypto y gate simulado comparten cierre en pruebas | Un doble mutex/copia de estado NO demuestra TX/locks, ACK ni almacenamiento. Ningún callback se reintenta |
| Entradas/parser | Validadores escalares Unicode, identificador1..128cp≤256B sin C0/C1, password alta≥15cp≤72B/login no vacío≤72B sin mínimo retrospectivo ni truncado; tokens43 canónicos32B, CSRF≤128ASCII y formato43, MFA6ASCII. Lexer plano string→string detecta claves duplicadas incluso escapadas, extras/nesting/BOM/UTF8 inválido/surrogates. raw parser privado inflate:false/8192, chequeo stream por raw-body, framing/CT/headers/target/cookies/raw duplicates. IP peer IPv4-mapped/IPv6 canónica sin zona | Alta/cambio: helper probado, **no CLI implementada**. Stream real/Node/proxy no ensayados; límites on-wire y orden frente al parser global requieren adaptador. Middleware privado bloquea instalar si falta cobertura/max8192; no toca parser/listener móvil |
| Diario/flood | Contratos cobertura/rollover seis categorías fijas, contador uint64 saturante y cálculo de presupuesto100000filas/256MiB con reserva16filas/64KiB. Validador individual≤2048. Rechazos pre-core ya no escriben por cada paquete; transporte exige cobertura confirmada y distingue primera causa. Core admitido conserva evento individual | **No implementados apertura/rollover y contabilidad/purga persistentes**.1activa+1pendiente/12escalares,90d/intervalos inciertos sin fin, espera temporal→ACK conocido, presupuesto y reservas comunes: contratos, no evidencia. Sin cobertura real proxy/parser no hay operación. No se afirma conteo exacto durable de cada negativa |
| Runners | NO_OP y plan offline declaran runImplementado:false/bloqueos. build/verifyBuild y demás fases cierran antes de manifests/config/secretos/PG. Launcher PS cierra antes de Read-Host/procesos; entry/harness históricos también bloqueados antes de efectos | No manifiesto/catálogo/hash/snapshot nuevo de persistencia. Clientes y builds anteriores **no acreditan** contrato B1-a; no regenerados ni ejecutados |

### Bloqueos de persistencia concretos

1. Watermark escalar/versionado y CAS contra marca anterior no representables en cliente/esquema actual. El camino array-push se retiró del repositorio MFA; queda cerrado, no se sustituye por cast ni JSON.
2. PREAUTH/desafío necesitan sobre recuperable, versión estable de vínculo y atribución/plaza padre-hijo; no hay mapeo nuevo al cliente legacy. Versión de vínculo de sesión es distinta de actividad.
3. Reserva de uso AEAD debe estar confirmada en T1 antes de T2 y sobrevivir rollback/reinicio, con8raíces/32contadores escalares/tombstones y presupuesto común. Ningún adaptador proporcionado.
4. Admisión técnica/global/IP, emisiones/contextos/desafíos y pool IP requieren estado persistente finito compartido, UTC fiable y CAS; el cálculo puro no los convierte en resueltos.
5. Diario necesita cobertura/agregado/rollover/intención y contabilidad de retención/cierre. Helpers/puertos no acreditan filas, permisos append-only,90d ni recuperación tras crash.
6. Proxy/Node/parser anteriores al core necesitan cobertura y límites físicos verificables. La frontera preparada rechaza configuración sin ese adaptador; ningún TLS/proxy/browser real probado.

La falta de schema **no** se marcó resuelta mediante dobles. El guard de incompatibilidad afecta exclusivamente AUTH/sesión/seguridad GLOBAL privados, no JWT/workspace ni consultas de negocio existentes. No se elimina la coexistencia RF29 ni se crea una app de stubs.

## 3. Inventario exhaustivo de esta intervención

Relativo a Backend-SamProject. Inventario de las escrituras realizadas, no auditoría Git del árbol previo. `N` nuevo; los demás existentes. Los30 paths TS/CJS siguientes son exactamente `$F` del comando de lint, en este orden:

```text
src/dominio/operacion-global/entradas-auth-global.ts                         N
src/dominio/operacion-global/registros-internos.ts
src/dominio/puertos/seguridad-operacion-global.port.ts
src/dominio/puertos/sesion-operacion-global.repository.ts
src/dominio/puertos/auditoria-operacion-global.repository.ts
src/aplicacion/operacion-global/seguridad-operacion-global.ts
src/aplicacion/operacion-global/error-seguridad-global.ts
src/infraestructura/operacion-global/criptografia-seguridad-global.ts
src/infraestructura/operacion-global/compatibilidad-auth-b1.ts                N
src/infraestructura/operacion-global/prisma-unidad-seguridad-global.ts
src/infraestructura/operacion-global/transaccion-seguridad-global.ts
src/infraestructura/operacion-global/prisma-operador-global.repository.ts
src/infraestructura/operacion-global/prisma-sesion-operacion-global.repository.ts
src/infraestructura/operacion-global/prisma-auditoria-operacion-global.repository.ts
src/interfaces/http/operacion-global/parser-auth-global.ts                  N
src/interfaces/http/operacion-global/dtos-http-global.ts
src/interfaces/http/operacion-global/cookie-http-global.ts
src/interfaces/http/operacion-global/frontera-http-global.ts
src/interfaces/http/operacion-global/operacion-global.controller.ts
test/operacion-global/auth-b1-offline.spec.ts                                N
test/operacion-global/dobles-seguridad-global.ts
test/operacion-global/seguridad-operacion-global.spec.ts
test/operacion-global/preparacion-global.spec.ts
test/operacion-global/prisma-seguridad-global.spec.ts
test/operacion-global/consultas-globales.spec.ts
harness/pg-local/entry.ts
harness/pg-local/scenarios.ts
harness/operacion-global/ejecutar.ts
scripts/global-pg-local-runner.cjs
scripts/global-private-e2e.cjs
```

Adicionales (cuatro archivos, total34 fuentes/tests/scripts/docs):

```text
scripts/global-pg-local-launcher.ps1
docs/B1_A_SEGURIDAD_GLOBAL_OFFLINE.md                                       N
docs/orquestacion/ESTADO.md                                                N
docs/orquestacion/DECISIONES.md                                            N
```

Cambios de tests: doble de crypto/UOW y dominio escalar; expectativas shape400/SOLO_FALLO/gate sin quema ficticia actualizadas. Una regresión de consultas que mezclaba fallo de dependencia y revocación pasó a dos escenarios independientes, sin reabrir el gate averiado. El test Prisma legacy solo recibió marcaAnterior para compilar el contrato: **no fue convertido en prueba de persistencia B1 ni ejecutado**. Los dos harness conservan sus fixtures/SQL históricos no ejecutados; solo adaptación de literal de dominio y guard de incompatibilidad. Ningún .sql ni Prisma/schema/client generado modificado.

### Artefactos automáticos de Jest (84 archivos)

Son cachés de transformación/mapas, haste y rendimiento del test offline; NO recibos de build/SQL/seguridad y sus nombres no son hashes de conformidad. No regeneran `.artifacts/operacion-global-prisma`, `.artifacts/operacion-global-pg-local-prisma`, clientes ni dist. Prefijo **A** = `.artifacts/jest-b1-offline`. Prefijo **T** = `A/jest-transform-cache-46de685a8b445dca4dab2da560b427e9-33e9a252a52783adb262261baf4dff05/` (sustituir A por su valor).

Dos archivos simples bajo A:

```text
haste-map-46de685a8b445dca4dab2da560b427e9-b2ed11da2d4d35102209e97621941210-4fecf6979c381e835caffd0e4e5b0f1a
perf-cache-46de685a8b445dca4dab2da560b427e9-da39a3ee5e6b4b0d3255bfef95601890
```

Cada línea siguiente identifica **exactamente dos archivos** bajo T: el nombre mostrado y ese mismo nombre con sufijo `.map` (40 pares =80 archivos):

```text
01/authb1offlinespec_01684df8c62a6b2b37b16163ae01d541
01/prismasesionoperacionglobalrepository_0183fdfe71ee042423bb0928e59b998a
07/prismaauditoriaoperacionglobalrepository_079bd56dfa52d4de28fb846248c98cf0
16/autorizacionconsultasglobal_1685392801c37a5043653b7aa9f8fcb3
1f/proteccionconsultasglobal_1ff8d8f9e73bb029daea35129e9a9c73
2b/doblesconsultasglobal_2bfeacc9fd9ccf45e6a33c6e120247e5
33/consultasoperacionglobal_3340612bc4eb41ca4b0587b134285343
34/relojbdglobal_342f500a22edb94936c6190934208693
3d/criptografiaseguridadglobal_3db33721f96aee5fbe816353cb357818
3f/seguridadoperacionglobalspec_3f5807fab50ae591f46f87be8b8ab4da
49/capacidadoperacionglobal_491d6fc91da325e50261e8565ca911e8
53/doblesseguridadglobal_5339187f7f5bd4178e0dc7e40952469d
54/doblesseguridadglobal_54a4af0e04c8b55004bc6c5e12f49593
5c/transaccionseguridadglobal_5ce7e9b9956595c70cd1a70c3963ed6c
62/entregacontroladaglobal_62f01d393b0b87facba311704f2893f3
69/cookiehttpglobal_69dc5821a1ea2adfc8f49b38f4ffd513
71/prismaunidadseguridadglobal_712b38f1d611980588f6a66db9420f92
72/dtoshttpglobal_729e946025a28d44002cf77f1d745ff1
7a/doblesprismaseguridadglobal_7adef9fe6db24cc47cb072c145dd8663
84/compatibilidadauthb1_842374528dd171ef29c7e00fc88af6b2
88/entradasauthglobal_88d2c32bf97fdf10450878610d45375d
97/criptografiaseguridadglobal_975a44e986b8989cc164b86ffe92445f
98/prismaconsultasoperacionglobal_9832eea265f54b47458e9dcec7713592
9a/prismaoperadorglobalrepository_9a581d9ad2f12a9637000d34c30ccc91
9b/consultasglobalesspec_9bfa5c4bb8f9d34042d8b8411ae65664
a0/prismaseguridadglobaltypes_a0e30a5b3e69224326a07fb01c3ead2b
a3/proteccionconsultasglobalspec_a392b6a042eaab8d0c5908dcd781fcb2
a4/prismaconsultasglobalesspec_a4d81ff56df68c0801bae7b608b16bf1
a7/seguridadoperacionglobal_a7be64da076f8cc58dafcb2c2888139d
a9/auditoriaoperacionglobalrepository_a919f59a30382775149a57d80220f4d4
af/bcryptpasswordhasher_afbc20e4ca890eded4f8be9af9911130
c0/errorseguridadglobal_c0afbba77c9044dcc897d118e8e7451a
d4/parserauthglobal_d43b10a4b83ef207bdf0cc06c6035800
da/seguridadoperacionglobal_da12484a8456b5b3f9071fd0a78ca435
de/consultasglobales_defc1766bcdd8abeca02e9bf018bef1f
de/entradasauthglobal_de5d1872fe09b25b6dd870e39a95e54e
de/preparacionglobalspec_de173546838302f0774612e2f8b1ec65
e1/authb1offlinespec_e1e8f96bda8b2cb06e57ce28167e572d
eb/preparacionglobalspec_eb4fca7b100dec846977c86c3fba386f
ef/barreralocalglobal_ef6255833bbeccc1594e794fe10f0bca
```

Dos archivos simples adicionales bajo T, **sin .map**:

```text
c4/globalprivatesql_c47e3cb414a29e12d9f6adf030193ec9
cc/globalpglocalrunner_cc9357d0371c556aae4c2ed275ac56f2
```

La presencia de módulos transformados de reloj/barrera/parser SQL se debe a imports de suites existentes; **no se ejecutaron** los tests de filesystem/NTFS/SQL ni una consulta real. Las primeras iteraciones de Jest usaron su caché temporal administrada por la herramienta; las verificaciones finales usan el directorio Backend inventariado. No son artefactos de cliente ni evidencia PG.

Comprobación adicional solo lectura con Node vía stdin: expansión del inventario anterior frente a existencia de sus34 archivos y listado recursivo limitado a A; **último resultado PASS, exit0,84 artefactos,0faltantes y0cachés no listadas**. Un primer comprobador usó un separador con acento a través del pipe PowerShell y falló exit1; se sustituyó ese separador por ASCII, sin modificar archivos ni cambiar el inventario para ocultar diferencias.

## 4. Verificaciones — último run de cada comando, no acumuladas

CWD de todos: Backend-SamProject. Dependencias ya existentes. No se usó npm/npx ni scripts con hooks.

**J1**
```powershell
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --cacheDirectory .artifacts/jest-b1-offline --runTestsByPath test/operacion-global/auth-b1-offline.spec.ts test/operacion-global/seguridad-operacion-global.spec.ts test/operacion-global/consultas-globales.spec.ts test/operacion-global/proteccion-consultas-global.spec.ts test/operacion-global/prisma-consultas-globales.spec.ts
```

**J2**
```powershell
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --cacheDirectory .artifacts/jest-b1-offline --runTestsByPath test/operacion-global/preparacion-global.spec.ts --testNamePattern 'criptografia real offline'
```

**T1**
```powershell
node node_modules/typescript/bin/tsc --project tsconfig.json --noEmit --incremental false
```

**L1** (`$F` son exactamente los30 paths TS/CJS del inventario, sin columna N; no búsqueda amplia ni archivos ajenos):
```powershell
node node_modules/eslint/bin/eslint.js --no-fix --global require --global module --global process --global console --global Buffer --global __dirname --global __filename $F
```

**N0 / NP** (solo NO_OP/plan; cada uno ejecutado una vez como CLI):
```powershell
node scripts/global-pg-local-runner.cjs
node scripts/global-pg-local-runner.cjs plan
```

**S1 / S2** y parser estático PowerShell (no ejecutar launcher):
```powershell
node --check scripts/global-pg-local-runner.cjs
node --check scripts/global-private-e2e.cjs
$tokens=$null; $errors=$null
[System.Management.Automation.Language.Parser]::ParseFile((Join-Path (Get-Location) 'scripts/global-pg-local-launcher.ps1'),[ref]$tokens,[ref]$errors) > $null
```

| Comando | PASS / FAIL / skip del último run | Exit |
|---|---|---|
| J1 |5suites PASS,294tests PASS,0FAIL,0skip,0snapshots |0 |
| J2 |1suite PASS,28tests PASS,0FAIL,33skip de61,0snapshots |0 |
| T1 |Proyecto completo TypeScript sin emisión ni incremental: PASS |0 |
| L1 |18errores,0warnings; **FAIL**, no --fix ni reglas apagadas; 5/23 corregidos neutralmente, 18 residuales `no-require-imports` |1 |
| N0 |NO_OP, runImplementado:false, runtimeExecuted:false, tres bloqueos declarados |0 |
| NP |OFFLINE_PLAN_BLOCKED_B1, runImplementado:false, runtimeExecuted:false, tres bloqueos declarados |0 |
| S1/S2 |Sintaxis Node PASS cada script |0/0 |
| Parser PS |0errores de parseo; comando compuesto de sintaxis PASS |0 |

J1 incluye casos reales con crypto/TOTP Node y repos/UOW/admisión **dobles**; además regresiones de consultas/protección/Prisma de lecturas sin conexión. No se suman sus pasadas a J2 ni a iteraciones previas como si fueran pruebas distintas de persistencia.

Los33 skip J2 son deliberados por filtro:7reloj,1cadena conjunta legacy,9barrera/filesystem,5ACL,11inventario SQL. No prueba ni modificación NTFS. La cadena conjunta legacy y suites antiguas `prisma-seguridad-global`, `pg-local`, `harness-global-privado` no se ejecutaron como aceptación B1 porque sus supuestos de persistencia quedaron incompatibles. La suite HTTP que prepara/arranca Nest tampoco se ejecutó. No se declara verde la suite completa del repositorio.

### Diagnósticos separados (saneamiento focal)

Los23 diagnósticos de L1 se localizan por lectura del propio archivo y por los paths del inventario; **no** por un baseline Git ni una ejecución de lint anterior al trabajo, que no existen, por lo que no se etiqueta ninguno como «preexistente». En esta pasada se corrigieron5 con cambios neutrales (sin cambio de comportamiento) y los18 restantes quedan como residuales estructurales. Ningún diagnóstico permanece en los cuatro archivos nuevos de código/tests.

| # | Archivo:línea | Diagnóstico | Estado | Justificación |
|---|---|---|---|---|
| 1 | `harness/pg-local/entry.ts:2` | import `fs` no usado | corregido | Import eliminado; `fs` no aparecía en ninguna otra línea del archivo. Sin efecto runtime. |
| 2-10 | `scripts/global-pg-local-runner.cjs:4,5,6,7,16,17,85,86,94` | 9 `require` CommonJS | residual-estructural-documentado | `.cjs` invocado como `node scripts/global-pg-local-runner.cjs`; corregir exige desactivar `@typescript-eslint/no-require-imports` para `**/*.cjs` o convertir a ESM/TS, ambos prohibidos. |
| 11 | `scripts/global-pg-local-runner.cjs:101` | asignación `input=''` no usada | corregido | Se retiró la reasignación; variable local sin uso posterior. Sin efecto observable. |
| 12-19 | `scripts/global-private-e2e.cjs:3,4,5,6,11,64,71,72` | 8 `require` CommonJS | residual-estructural-documentado | Mismo caso que #2-10; la invocación documentada y el formato CJS se conservan. |
| 20 | `scripts/global-private-e2e.cjs:68` | asignación `input=''` no usada | corregido | Se retiró la reasignación; `input` sigue siendo `let` por el bucle de lectura. Sin efecto observable. |
| 21 | `src/dominio/operacion-global/registros-internos.ts:16` | interfaz vacía equivale a su supertipo | corregido | `interface SecretoTotpCifrado extends SecretoServidorCifrado {}` → `type SecretoTotpCifrado = SecretoServidorCifrado`. Alias equivalente, usado solo como anotación de tipo; sin cambio de contrato ni runtime. |
| 22 | `test/operacion-global/preparacion-global.spec.ts:198` | `require` legacy del parser SQL | residual-estructural-documentado | `require` deliberado del `.cjs`; convertirlo a `import` cambia el formato/resolución del parser bajo ts-jest y la carga del módulo. No se fuerza. |
| 23 | `test/operacion-global/seguridad-operacion-global.spec.ts:49` | `let entrada` no reasignado | corregido | `let` → `const`; solo se mutan propiedades del objeto, nunca el binding. Equivalente. |

Total:23 (5 corregidos, 18 residuales estructurales, 0 ajenos). Los18 residuales son todos `@typescript-eslint/no-require-imports`. Opción mínima recomendada para una autorización separada: un bloque de configuración ESLint limitado a `**/*.cjs` que desactive únicamente `@typescript-eslint/no-require-imports` (o excluya las reglas TS de esos archivos). **No aplicada**: el mandato prohíbe apagar reglas, overrides de configuración que las desactiven y cambios de formato/invocación de módulo.

Historia de iteración, no resultados vigentes: el primer focal tuvo49PASS/1FAIL por spy sobre namespace crypto no redefinible; se corrigió el import del test. Una regresión intermedia de5suites tuvo272PASS/11FAIL por expectativas antiguas400/401, contador toda-verificación, recuperación automática de gate y hash-cost inválido. Se actualizaron exclusivamente los escenarios afectados a la norma y se mantuvo rechazo401 genérico con dummy para hash-cost no admisible. **Último J1:0FAIL**. No se atribuyen esos fallos funcionales intermedios a defectos preexistentes ajenos.

## 5. Criterios de entrega y permisos siguientes

- Quinta TOTP válida tras cuatro fallos: demostrada en casos + TOTP real/UOW doble, condicionada a todos los gates; agregado agotado mantiene429. Quinto fallo invalida; replay/máximo y CAS perdido rechazan.
- Reuse preauth: par/TTL idénticos sin emisión/sellado; vínculo hijo sobrevive al TTL padre. Reuse TOTP entre desafíos no crea otra sesión; un paso posterior sí puede admitirse.
- AEAD bindings: derivación/AAD contrastados con descifrado independiente, trasplantes fallan; reserva previa/consumo único/RNG fallido/agotamiento/ACK perdido ejercitados. **No reserva durable real**.
- Flood: helpers verifican ventanas que se recuperan sin empujar deadline y el core no escribe otro503 ni inicia T1/T2 al recibir429 conocido. **Cobertura/rollover, slots, contabilidad y recuperación multiproceso persistentes siguen bloqueados**. No conteo exacto por paquete ni promesa de disponibilidad bajo flood.

Siguiente permiso mínimo: **revisión y cambio expresamente autorizados del schema privado, borradores literales y manifiesto AUTH B0, más generación aislada del cliente si se autoriza**, sin conexión/aplicar SQL. Esta intervención NO tiene ese permiso y no crea los artefactos. Después, en orden y separadamente:

1. **B1-b NO AUTORIZADO:** ratificar PG-local con exclusiones o barrera externa durable real; elegir BD sintética NUEVA/identidad/DATA/system_identifier/OID/roles y custodia; aprobar exactamente delta/manifiesto/hash/orden/fixture. Creación/aplicación SQL necesitan autorización propia. No heredar hashes/clientes/catálogos anteriores ni usar DB móvil.
2. **B1-c NO AUTORIZADO:** runner y credenciales efímeras por canal seguro, ensayos reales finitos auth/sesión/MFA/diario/locks/revocación/dos procesos/faults en ese destino, verificación independiente sin retries/resembrado/cleanup del gate. No es TLS/browser.
3. **B2 NO AUTORIZADO:** composición/listener privado, CA/custodia/confianza/proxy y navegador loopback por permiso propio. No AppModule completo duplicado, LAN ni Internet.
4. **B3 NO AUTORIZADO:** cinco lecturas existentes con formatos/máscara/cursor y capacidad/diario por página; sin sexta lectura ni métricas nuevas. Provisionamiento del primer operador/custodios requiere acto administrativo independiente y pruebas críticas reales antes de habilitación.

NTFS permanece BLOQUEADA, PG-local PROPUESTO/no acreditado. Se detiene aquí sin forzar PASS integral, sin avanzar B1-b ni dar autorización por inferencia.
