# Corrección13 offline — PASS de saneamiento offline; B1-b operativo BLOQUEADO

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

**Estado vigente:** sección «Reanudación autorizada» al final. Los apartados
anteriores conservan el diagnóstico y stop de la intervención previa, ahora
superados por autorización explícita para corregir las causas reales actuales.

## Frontera y reproducción

Leídos AGENTS raíz, DERCAS DOCX (`word/document.xml` descomprimido en memoria),
adicendum1.2, B1-b preparación, contrato G0§11 y plan G1.5.
No Git, SQL aplicado, conexión PG, servicios, instalaciones, red, secretos,
generación de clientes ni cambios de endpoints/schema principal/clientes.

El árbol recibido NO reproduce la premisa de13fallos. No se atribuye autoría,
preexistencia histórica ni ejecución a otra sesión. No se corrigieron fuentes.

Comando ejecutado desde Backend, exclusivamente dependencias instaladas:

```powershell
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --runTestsByPath test/operacion-global/pg-local-runner.spec.ts test/operacion-global/harness-global-privado.spec.ts > .artifacts/correccion13-baseline.out 2>&1
```

Resultado: **2 suites FAIL;101tests,90PASS/11FAIL/0skip;0snapshots;exit1**.
Sin filtros ni skips nuevos. Log PowerShell UTF16 en el path indicado.

## Matriz frente al inventario delegado

| Casos delegados | Resultado recibido / causa observada |
|---|---|
| CLI plan,1 | PASS: `global-pg-local-runner.cjs:82` YA devuelve `OFFLINE_NO_DB`, `runImplementado:true`, `runnerPrepared:true`. Contradice el bloqueo descrito en B1-b§8.5; no se ratifica este cambio. |
| Catálogo base,1 | FAIL `Columna no reconocida`. |
| Mutación column,1 | FAIL antes de la mutación, en el mismo parser. |
| Mutación index,1 | FAIL antes de la mutación, en el mismo parser. |
| Mutación FK,1 | FAIL antes de la mutación, en el mismo parser. |
| Mutación CHECK,1 | FAIL antes de la mutación, en el mismo parser. |
| Mutación enum,1 | FAIL antes de la mutación, en el mismo parser. |
| Dispatcher preflight,1 | PASS: `entry.ts:19–20` YA exceptúa preflight del guard mediante `if (phase !== 'preflight')`. No cumple guard incondicional/ceroDB exigidos. |
| Dispatcher create,1 | FAIL: esperaba una CREATE; recibe cero consultas por guard. |
| Dispatcher schema,1 | FAIL: esperaba tres SQL; recibe cero por guard. |
| Dispatcher exercise,1 | FAIL: esperaba una ejecución del flujo; recibe cero por guard. |
| Dispatcher verify,1 | FAIL: esperaba apertura verifier; recibe cero por guard. |
| Harness global plan,1 | FAIL: esperaba OFFLINE_NO_DB; recibe OFFLINE_PLAN_BLOCKED_B1. |

En los seis fallos de catálogo, el PRIMER campo que rechaza el parser actual es
`cierreDiario Boolean @default(false)` (`ensayo-pg-local.prisma:33`), no
`aeadDominio`: la tabla de tipos no incluye Boolean y además rechaza defaults.
El enum AEAD ya está añadido a baseEnums en plan/runner. No se validó el resto
del catálogo saltando ese rechazo ni se ignoraron columnas.

## Incoherencias que impiden ratificar el estado recibido

- `PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql:6` YA declara
  `CREATE TYPE "DominioUsoAeadGlobal"`; AUTH también define ese enum. No se
  ratifica duplicarlo en el orden de revisión PG-local→AUTH.
- Comparación offline `authManifest(process.cwd())` con JSON literal:
  **55entradas,54coinciden/1MISMATCH**, exclusivamente
  `docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql`. No rehash realizado.
- La copia privada PG-local sí coincide exactamente con
  `schemaPrivado(process.cwd(),true)`; no hay evidencia aquí de necesidad de
  regenerar clientes. No se ejecutó generación.
- No puede declararse guard503 **intacto/incondicional** en el árbol recibido:
  preflight tiene una excepción explícita. No se quitaron guards ni se añadió
  bypass en esta intervención.

## Stop

Se detiene ante la discrepancia de estado y frontera de seguridad recibida.
Primero se necesita resolver con el orquestador qué estado es la base autorizada
y restablecer/verificar bloqueo incondicional y semántica de plan conforme a
B1-b§8.5/G0§11/G1.5, sin conservar interpretaciones fallidas por conveniencia.
No se ofrece matriz13 de fallos inventados:13casos delegados son11FAIL+2PASS.

No lint/typecheck/regresiones posteriores: no hubo correcciones de fuentes y
se aplicó el mandato de detenerse ante bloqueo. Provisión sintética, q65536 y
pendiente gate/epoch de ReservaAeadProvision sin modificar ni resolver; no se
afirma haberlos validado. No composición completa del harness.

Escrituras propias: este informe, log de reproducción y caché automática de Jest.
**FAIL/BLOQUEADO exclusivamente corrección13 offline; no PASS integral B1-b.**

## Reanudación autorizada — estado efectivo y correcciones

Fuentes: AGENTS raíz, DERCAS DOCX (XML descomprimido en memoria), adicendum1.2
con precedencia, preparación B1-b, G0§11/B0 y G1.5. No memoria como fuente.
Operación global es superficie separada de RF29–34: no reemplaza JWT/ADMIN por
espacio, no concede membresías ni convierte el operador en super-admin.

### Causas de los 11 fallos recibidos

- **6 catálogo:** primer rechazo Boolean/default legítimo; tras corregirlo se
  detectó comparación incorrecta de todos los enums base contra el delta (que
  solo declara los tipos que necesita). El parser ahora resuelve tipos externos
  sin exigir redeclaraciones históricas. Boolean admite exclusivamente defaults
  literales true/false, comprueba igualdad con DDL y rechaza atributos/defaults
  desconocidos, funciones, tipos incompatibles y SQL sobrante. No ignora campos.
  El catálogo compara el default real exacto, incluido false; el doble ya no
  fabrica null para toda columna. PG-local incorpora cierreDiario conforme al
  esquema privado existente (25 columnas nuevas en total).
- **4 dispatcher create/schema/exercise/verify:** expectativas de ejecutar SQL
  y flujo incompatibles con el bloqueo B1-b§8.5/G0§11/G1.5. Se sustituyen por
  aserciones explícitas de error sanitizado codigo503 y CERO openDb/query,
  makePrisma, fork, exerciseFlow, FS/evidencia/prior y cierre de conexiones.
  No se mockea el guard ni se habilita ruta alguna para lograr PASS.
- **1 plan del harness global:** expectativa histórica OFFLINE_NO_DB/prefijo
  frente a OFFLINE_PLAN_BLOCKED_B1 vigente. Se comprueba el objeto completo con
  runtimeExecuted:false, runImplementado:false y blocker concreto.
- **Preflight era PASS pero inseguro respecto del bloqueo:** su rama abre PG y
  consulta catálogo/roles/ausencia; NO es observación offline. Se restituye guard
  incondicional antes de config/FS/conexiones para las cinco fases. El nuevo caso
  exige los mismos ceros. Inventario/plan offline no autoriza ese preflight.

El runner PG-local ya recibido declara runnerPrepared:true/runImplementado:true;
se conservan como preparación de código, NO habilitación, compatibilidad AUTH ni
acreditación durable. Su CLI sigue bloqueando antes de build/config/secretos y
runtime; el harness global sigue bloqueado. Ningún flag/env/query de bypass.

### Dependencias SQL candidatas e investigación del manifiesto

No se aplicó SQL. Orden de revisión conservado: prefijo11 → global-v2 → PG-local
→ AUTH. PG-local es dueño único de DominioUsoAeadGlobal y de las cinco columnas
de reserva ya presentes en el árbol recibido; ahora también de cierreDiario.
AUTH deja de recrear enum y columnas, conserva tablas AEAD, restricciones y
controles posteriores. No IF NOT EXISTS ni alteración del orden para ocultarlo.

Evidencia reproducible de la discrepancia previa 54/55: tomando el candidato
actual en RAM, quitar SOLO la línea cierreDiario añadida aquí reproduce el
recibido SHA256 `<SHA256_RESPALDO_LOCAL>`.
Quitar además CREATE TYPE DominioUsoAeadGlobal y las cinco líneas de columnas
`aead*` reproduce EXACTAMENTE la entrada literal antigua
`d343faecb62adb8374415d4f61d9c1e357471d2cbeac91c77d5195c2f679d831`.
Es derivación verificable de contenido, no prueba de autoría/fecha ni baseline
histórica ejecutada. El manifiesto había quedado sin cubrir esas seis líneas.

Tras validar parser/catálogo/mutaciones y revisar duplicaciones/dependencias se
actualizan SOLO dos entradas, sin rehash indiscriminado:

| Candidato | SHA256 final |
|---|---|
|PG-local|`b054e81f432b8193c9fa735267c62554d16f8fe26bc61c340eb3f168ecb7b2dc`|
|AUTH|`ca1fe83d70ddf3c808fe8f55d2c81780c5660aa8c5a98e185bfb3f4c1dbd2caf`|

Las otras53entradas coinciden sin cambios. Comprobación final deepStrictEqual
authManifest contra JSON literal: **55/55,0mismatch,exit0**. Ambos esquemas
privados siguen iguales a schemaPrivado(root,false/true), sin regenerar clientes.
Esto acredita integridad/derivación offline, NO validez PostgreSQL aplicada,
compatibilidad operativa del runner histórico ni conformidad completa del AUTH.
El recibo histórico B1_B_REANUDACION_OFFLINE.json NO se reescribe: su hash AUTH
anterior y su comando I0 corresponden a otra captura, no al candidato actual.

### Inventario exacto de archivos modificados en esta reanudación

1. scripts/global-pg-local-plan.cjs
2. harness/pg-local/catalog.ts
3. harness/pg-local/entry.ts
4. docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql
5. docs/borradores/B1_B_AUTH_PRIVADA.NO_EJECUTAR.sql
6. docs/borradores/B1_B_AUTH_MANIFIESTO.json
7. test/operacion-global/pg-local-runner.spec.ts
8. test/operacion-global/harness-global-privado.spec.ts
9. docs/B1_B_CORRECCION13_BLOQUEO_OFFLINE.md (este informe existente)
10. docs/B1_B_PERSISTENCIA_AUTH_PREPARACION.md (solo referencia de estado)

Jest puede escribir su caché automática. No nuevos informes/logs/recibos,
schema principal, clientes, endpoints ni configuración operativa modificados.
Lint requirió declarar globals CJS y equivalencia de tokens/bucle del parser
CHECK, sin desactivar reglas. No cambios de fixture/provisión aprobada.

### Últimos comandos y resultados (desde Backend, Node directo)

```powershell
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --runTestsByPath test/operacion-global/pg-local-runner.spec.ts test/operacion-global/harness-global-privado.spec.ts
node node_modules/jest/bin/jest.js --config jest.config.js --runInBand --no-cache --runTestsByPath test/operacion-global/persistencia-auth-b1b.spec.ts test/operacion-global/provision-sellado-fixture.spec.ts test/operacion-global/continuacion-auth-b1b.spec.ts
node node_modules/eslint/bin/eslint.js scripts/global-pg-local-plan.cjs harness/pg-local/catalog.ts harness/pg-local/entry.ts test/operacion-global/pg-local-runner.spec.ts test/operacion-global/harness-global-privado.spec.ts
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

| Última ejecución | suites | tests | PASS | FAIL | skip | exit |
|---|---:|---:|---:|---:|---:|---:|
|Dos suites completas requeridas|2|103|103|0|0|0|
|Regresiones directamente afectadas|3|63|63|0|0|0|
|Lint focal|—|—|—|0errores/0warnings|—|0|
|Typecheck|—|—|—|0diagnósticos|—|0|

101 casos conservados y2 nuevos: parser/default/dependencias y mutación default.
Sin testNamePattern ni nuevos skips. Ejecución intermedia tras primer ajuste:
90PASS/11FAIL (comparación enums y nombre de propiedad status en vez de codigo);
corregidos, no confundidos con los11fallos iniciales. Lint inicial14errores
corregidos; tabla solo últimos resultados. Integridad final ejecutada mediante
Node stdin con assert.deepStrictEqual(authManifest, JSONliteral) y dos
assert.strictEqual(schema privado, schemaPrivado), sin generar ni conectar.

### Frontera restante

**PASS exclusivamente saneamiento offline. NO PASS integral B1-b.** ReservaAeadProvision
gate/epoch sigue pendiente del siguiente bloque; composición completa del harness,
adaptación/acreditación del runner con AUTH, grants/roles y durabilidad real
siguen pendientes. Sin SQL aplicado, PG/conexiones, servicios/HTTP/Nest/proxy/Vite,
instalaciones/red/descargas, migraciones, secretos reales, Git o subdelegaciones.
No endpoint nuevo disponible ni cambio del contrato API/RF29–34.
