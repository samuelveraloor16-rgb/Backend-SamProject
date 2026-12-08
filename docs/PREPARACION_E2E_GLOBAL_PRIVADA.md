# Preparacion conjunta global privada — NO EJECUTADA EN PostgreSQL

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

<PID_LOCAL>-12-04. Codigo/preparacion autorizados; no permiso de conexion, DDL, creacion
de BD/roles/operadores, claves operativas, servicios, HTTP, LAN o clientes.
**Ningun endpoint nuevo. Contrato REST sin cambios.** No se ejecuta AppModule.

## Cinco piezas entregadas

1. `docs/borradores/G2_4_operacion_global.NO_EJECUTAR.sql`, **v2 / NO APLICADO**.
   SHA-256 de bytes actuales:
   `656018b3209c5d68b12f4f4fb58cf8fa4ab269e5fb2d31c040dd02df531097eb`.
   Se agregaron exclusivamente cuatro valores enum, cuatro columnas CSRF de
   sesion, ocho columnas del vinculo/versiones del desafio y dos indices. No
   schema Prisma, tablas adicionales, restricciones nuevas ni migraciones oficiales.
   No modifica recibos/manifiestos historicos ni acredita que el SQL viejo se aplico.
2. `src/infraestructura/operacion-global/reloj-bd-global.ts`: tagged `$queryRaw`
   constante `SELECT pg_catalog.clock_timestamp() AS ahora`, en el **tx recibido**.
   Fuente comun a seguridad/consultas; Date UTC validada; errores503; sin host,
   cliente externo ni timestamp de transaccion congelado. Frontera tipada minima
   agregada en `prisma-seguridad-global.types.ts`. No SQL ejecutado hoy.
3. `criptografia-seguridad-global.ts`: opacos256 CSPRNG, HMAC-SHA256/HKDF por
   version/proposito, comparacion constante, AES256-GCM nonce96/tag128 para CSRF
   recuperable y semilla TOTP. AAD de factor ligado a operador/version. Anillo
   dedicado de seguridad, distinto del de consultas; clave activa explicita,
   lectura de versiones anteriores solo si siguen en el anillo. Clave ausente,
   tag/metadata invalida o sobre de otro proposito => rechazo cerrado. RFC4226/6238
   mediante node:crypto; algoritmo y T0 obligatorios, no default SHA1. Antirreplay
   sigue en el CAS del repositorio, no en el verificador ni cache RAM. bcrypt12
   existente se compone realmente, sin fake signin ni dependencia nueva.
4. `barrera-local-global.ts` y `scripts/collect-global-private-directory.ps1`:
   barrera LOCAL ONE-SHOT, collector de ACL de solo lectura y sync real. Nunca
   Set-Acl, mkdir de infraestructura, unlink, rename, TTL ni stale recovery.
5. `harness/operacion-global/ejecutar.ts`, su `tsconfig.json`,
   `scripts/global-private-e2e.cjs` y `global-private-sql.cjs`: CLI inerte por
   defecto, inventario/hash offline, build aislado y futura composicion real.

Consultas Prisma ahora importa **solo tipos** del mismo cliente privado que
seguridad. Evita incompatibilidad nominal entre dos clientes generados distintos;
no cambia queries, proyecciones, reglas o calculos. Los dobles correspondientes
usan los mismos tipos. No se toca el cliente compartido ni dist de LAN.

## Comparacion estatica completa, no por nombres de siete tablas

`global-private-sql.cjs` deriva los siete modelos/seis enums actuales y compara
con el DDL completo: columnas, tipos/arrays, nulabilidad, precision Timestamptz3,
ausencia de defaults SQL, PK/orden/nombres, FK/acciones RESTRICT e indices/nombres
con truncamiento63. Mantiene el orden enum y sus valores @map. Falla ante sintaxis
no reconocida o diferencias; no Prisma diff ni conexion. CUID es default del
cliente, no default SQL; las listas mantienen la nulabilidad fisica del DDL Prisma.

Inventario derivado y comprobado offline: **82 columnas, 41 NOT NULL, 7 PK, 4 FK,
13 indices explicitos (4 unicos/9 no unicos), 20 indices contando PK, 6 enums**
con 5/3/5/9/7/3 valores. No CHECK/triggers globales ni indice parcial nuevo.
Esto no prueba catalogo real, locks, SSI, grants, append-only ni retencion90d.
El harness tambien compara columnas/defaults/enums/PK/FK/indices del futuro
catalogo de las siete tablas, sin reauditar todo el backend.

## Barrera: garantia acotada y limite Windows explicito

Directorio aprobado, local y exclusivo de este nonce, ACL protegida de un unico
custodio con FullControl heredable. Ancestros sin reparse y con propietarios/
escritores dentro de la allowlist SID **explicitamente aprobada**. Config y recibo
previo tambien se verifican por ACL OS; no se acepta un JSON como prueba de ACL.
Los escritores confiables del host y el codigo servidor quedan dentro de la
frontera de confianza; no resiste un administrador local malicioso.

Antes de PostgreSQL, `adquirir` crea `one-shot.claim` con O_EXCL, escribe/sync de
archivo, sync de directorio y marcador `<n>.closed` igualmente sincronizado.
Solo tras commit conocido se escribe/sincroniza `<n>.commit`; solo la instancia
viva puede admitir la proxima TX. Error => instancia cerrada. Claim permanente:
otra instancia/proceso/reinicio **no retoma ni siquiera un ensayo terminado bien**.
Todos los procesos de esta superficie deben usar ese mismo directorio; no crear
otra barrera para eludirlo sobre la misma BD. No servicio distribuido ni HA.

`SyncDirectorioGlobal` usa open+fsync del directorio SIN fallback. **No se ha
acreditado que esta operacion sea soportada/durable en el volumen Windows de una
ejecucion futura**. Si Windows/FS la rechaza, la CLI se detiene antes de conectar.
Close, rename, write-through o un mock de fsync no sustituyen esa evidencia.
Si la plataforma no lo admite, hace falta una primitiva OS revisada/autorizada
equivalente; no esta implementada como supuesto fallback. Esta limitacion puede
bloquear el ensayo Windows aun con todas las demas autorizaciones.

Commit incierto no equivale a rollback ni quema durable. No se entregan resultados;
se conservan claim/diario/evidencia y se detiene. Reconciliacion manual autorizada:
identificar entorno/artefactos/intento, SELECT independiente, contrastar consumos,
sesiones/grants y evidencia; no volver a presentar credenciales ni borrar lock.
El harness no implementa recuperacion/reapertura. Un nuevo ensayo exige BD/nonce/
directorios nuevos; el anterior se conserva, sin DROP/cleanup automatico.

## Destino futuro: nuevo y totalmente sintetico

No es el antiguo procedimiento G2.8 dirigido a samproject_expo. No usar
samproject_expo, samproject_restore anteriores, sandbox LAN, Android ni backups.
No se presupone backup restaurable; **no se exige restaurar produccion**.

Orden obligatorio, todo pendiente de permiso operativo separado:

1. Aprobar ejecutante/autorizador/custodio, hashes SQL/build, politica exacta,
   identidad clúster/system_identifier/DATA/loopback/puerto y limites de carga.
   Designar roles existentes separados owner y app. CREATEDB, permisos de DDL,
   pg_control_system y data_directory **no se presumen**. No elevar privilegios.
2. Autorizar y crear externamente una BD NUEVA cuyo nombre exacto sea
   `samproject_g0_<nonce32hex>`. Verificar ausencia antes de CREATE, registrar
   intencion, resultado conocido, OID nuevo y procedencia; sin retry si incierto.
   Clúster actual solo si permite aislamiento por BD y carga/timeouts aceptados;
   no promete impacto cero. Si no basta, preferir clúster separado aprobado, sin
   ampliar infraestructura aqui. No comprobar ni arrancar servidores hoy.
3. Preparar recibo externo privado durable ANTES de writes. Aplicar SQL directos
   **literales y en orden** del prefijo11 del manifiesto
   `docs/orquestacion/MANIFIESTO_BD_AISLADA_EXPO_GO.md` (#1 init hasta #11 2A),
   contrastando los once hashes originales, mas este global v2 revisado/hash.
   Respetar transacciones internas, fronteras, CHECK/FK/triggers existentes.
   No migrate deploy general, db push/reset/resolve ni historial Prisma fabricado.
   No 12–15/17C, B3 ni servicios. DDL y grant de permisos requieren su aprobacion.
4. Verificar por SELECT independiente identidad/catalogo despues de COMMIT
   confirmado. Ante commit incierto: detener y reconciliar solo lectura, no
   reaplicar. Aprobar permisos app: negocio SELECT; seguridad CRUD requerido;
   auditoria SELECT/INSERT sin UPDATE/DELETE; sin propietario/superuser/CREATEDB/
   CREATEROLE/BYPASSRLS ni membresia owner. Schema public sin CREATE para PUBLIC.
   Acceso custodio a diario es offline, no nueva capacidad de negocio.
5. Autorizar por separado fixture, claves efimeras RAM, rama de fallo terminal y
   lanzamiento `exercise`. Gate/evidencia locales NUEVOS `gate-<nonce>` y
   `evidence-<nonce>` ya preparados por el custodio con ACL aprobada; esta CLI no
   los crea ni cambia ACL. Base vacia de negocio/seguridad; no datos Android.

**create/schema no estan implementados por esta CLI**: no hay comandos con esos
nombres. Son pasos operativos externos anteriores que deben autorizarse y
ejecutarse con evidencia, no hechos satisfechos por este documento.

El recibo de procedencia es JSONL, cada linea objeto completo terminado en LF;
NO JSON.parse de todo el archivo como un unico JSON. Ultima linea requerida:
`kind: "schema-confirmed-synthetic-new"`, nonce, database, databaseOid, systemId,
globalSqlSha256, `commitKnown:true`, `postSelect:true`, `prefix:[{name,sha256},...]`
exactamente en orden/hashes originales del `plan`. SHA256 del recibo completo
aprobado en config. Ese recibo es declaracion custodio/evidencia externa: no es
atomico con PostgreSQL ni reemplaza verificar identidad/catalogo dentro del harness.
No inventarlo ni transformar intentos en aplicaciones confirmadas.

## Configuracion y comandos realmente implementados

Desde Backend-SamProject, sin npm test/pretest/ensure-pg:

```text
node scripts/global-private-e2e.cjs
node scripts/global-private-e2e.cjs plan
node scripts/global-private-e2e.cjs prepare
```

- Sin argumento: NO_OP; no importar runner/Prisma/PG, construir clientes ni leer .env.
- `plan`: solo parser y hashes SQL/manifiesto original; estado NO_APLICADO.
- `prepare`: tsc instalado hacia `.artifacts/operacion-global-harness/`, no dist
  LAN. Verifica schema privado fuente/generado completo (permite solo orden de
  lineas model/datasource, conserva orden enum), registra hashes fuente/JS/cliente/
  scripts/collector/configs en build-receipt y devuelve buildSha256. No conecta.
  Usa cliente privado ya presente. Si falta, detener; el comando existente
  `node scripts/generate-global-private-client.cjs` solo puede ejecutarse bajo
  autorizacion de generacion aislada, nunca prisma:generate compartido.

UNICO comando de ejecucion real futura, **NO EJECUTADO NI AUTORIZADO HOY**:

```text
node scripts/global-private-e2e.cjs exercise --config C:\RUTA_PRIVADA_APROBADA\config.json
```

Requiere launcher privado que provea por stdin pipe no interactivo y acotado
`{appPassword,ownerPassword}`; nunca passwords/DSN en argv, .env, defaults, logs o
config. No se entrega aqui un launcher ni se leen credenciales existentes.
CLI no conecta por import, default, tests ni fases incompletas/desconocidas.

Config estricta, sin campos extras ni secretos: ver tipo `ConfigEnsayoGlobal`.
Referencias de aprobacion son obligatorias, **no prueban por si mismas consentimiento**;
el custodio debe contrastarlas con autorizacion externa concreta. Contiene:
- target literal/nuevo/OID/systemId/DATA y roles; nonce y ack exacto
  `SYNTHETIC_NEW_DB_ONLY_NO_HTTP_NO_RESUME`;
- custody con referencias, allowlist SID y directorios explicitos;
- provenance con ruta/SHA recibo, globalSqlSha256 y buildSha256 aprobado;
- phases exactamente `["seed","run","verify","terminal-failure"]`;
- policy: referencia aprobada, origen HTTPS de instrumentacion, longitudes,
  umbrales/periodo bootstrap, agregacion fallos, politica intentos, ventana
  `MOVIL_EXCLUYE_BORDE`, cinco atrasos positivos crecientes <=30s, seleccion
  `MAYOR_NO_CONSUMIDO_SIN_MONOTONIA`, TOTP `{algoritmo:sha1|sha256|sha512,t0:0}`.
  Estas elecciones siguen necesitando aprobacion expresa antes del run; no se
  convierten en norma ratificada por existir en codigo. MFA6d/30s/±1,5intentos,
  fallos5/15min,lecturas50/min,expiracion1h/15min permanecen sin cambios.
- terminalFailure explicitamente `audit-insert-denied` O `commit-ack-suppressed`.

Seed/run/verify son fases internas inseparables de exercise para mantener claves
solo RAM; no hay comandos seed/run/verify sueltos. No serializar estado para
continuar en otro proceso. Cada rama terminal exige otro entorno nuevo.

## Una cadena funcional futura, sin HTTP y sin dobles de persistencia/auth

Tras preflight y recibo durable: provision transaccional fixture con password
aleatorio RAM/bcrypt12, semilla TOTP aleatoria RAM/AEAD y verificacion real de un
paso anterior admisible antes de activar grant. Consume ese paso; no lo borra.
No enrollment productivo, operador real, ruta de alta ni cambio MFA de terceros.
Dos usuarios/espacios sinteticos, dos proyectos ordinarios (uno archivado) y dos
Bandejas. Grant fixture solo las tres capacidades usadas, sin wildcard.

preauth+CSRF → password → challenge → TOTP calculado independientemente con
semilla RAM y **paso del reloj BD real** → sessioncap → Prisma resumen/directorios
paginados → logout → rechazo de session revocada. Resumen/mascara/conteos se
afirman internamente contra fixture conocida, nunca imprimen datos/tokens.
Negativos CSRF ajeno, sesion ajena/cursor, capacidad insuficiente y replay de
desafio. SELECT independiente acredita filas revocadas/material anulado, pasos
consumidos y eventos de lectura. No acredita todas las carreras concurrentes PG.

El contexto CLI es instrumentacion interna de transporte (tlsVerificado=true,
origen aprobado); **NO es evidencia de TLS/Origin/cookie/guard HTTP reales**.
No se modifica ninguna guarda ni hay testauth/fake signin. Revocacion CLI
administrativa fuera de alcance se deniega; GET nunca renueva actividad.

Fallo final, despues de otra autenticacion real usando un paso aun no consumido:
- audit: owner REVOKE INSERT real de auditoria para app; confirmar permiso
  efectivo retirado; SELECT de negocio ocurre y append falla;503 sin entrega,
  barrera cerrada y SELECT independiente sin evento exitoso. Permiso queda
  retirado, sin restauracion/cleanup automatico. Requiere aprobar ese REVOKE.
- commit: **inyeccion explicita de perdida de entrega de confirmacion** despues
  de una $transaction REAL ya confirmada abajo. UOW recibe error, no resultado;
  gate permanece cerrado y POSTSELECT observa evento persistido. No reemplaza
  Prisma/PG ni datos con mocks. No simula ni demuestra corte de red/energia real:
  el inyector conoce el commit inferior, la UOW no recibe su confirmacion.

Rechazar nueva adquisicion y nueva instancia tras cualquiera de ambos fallos.
No reconectar para repetir credenciales/negocio. La verificacion independiente es
solo lectura. El output/JSONL solo permite status/phase/runId/referencias aprobacion/
hashes; nunca resultados, PII, tokens, codigo, QR, semilla, hashes de password o
sobres. Claves nativas/strings JS no garantizan borrado total: Buffers se limpian
en finally, proceso termina; custodia debe impedir dumps/APM/captura/archivos de
memoria. No prometer produccion/rotacion por tener anillo efimero RAM.

## Verificacion de preparacion y pendientes

Pruebas offline en `preparacion-global.spec.ts` y `harness-global-privado.spec.ts`:
RFC6238 SHA1/256/512, AEAD/versiones/contextos, reloj tagged sobre tx DOBLE,
parser completo/mutaciones, CLI inert/plan/denegaciones, barrera con ficheros
locales temporales y proceso hijo real que no retoma claim. **ACL y sync de
directorio usan dobles en las pruebas de barrera**; no son evidencia de custodia
ni durabilidad Windows. No nuevas ACL reales. Composicion auth conjunta usa
bcrypt/crypto/TOTP/repos reales sobre PG/reloj/barrera dobles; no E2E PostgreSQL.
Se conservan las312 regresiones focales anteriores. No full suite ni aceptacion
funcional de Fase5/IA/movil.

Resultado final de preparacion (2026-12-04): **397 tests PASS / 7 suites**,85 de
preparacion y312 de regresion. TypeScript noEmit exit0, build aislado exit0,
`node --check` de ambos CJS exit0 y parser PowerShell sin errores (no ejecuta el
colector). CLI NO_OP y plan offline comprobados. Comandos efectivos:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/global-private-e2e.cjs prepare
node --check scripts/global-private-e2e.cjs
node --check scripts/global-private-sql.cjs
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/operacion-global/preparacion-global.spec.ts test/operacion-global/harness-global-privado.spec.ts test/operacion-global/prisma-seguridad-global.spec.ts test/operacion-global/seguridad-operacion-global.spec.ts test/operacion-global/consultas-globales.spec.ts test/operacion-global/prisma-consultas-globales.spec.ts test/operacion-global/proteccion-consultas-global.spec.ts
```

Build-receipt SHA256 observado:
`303d9550f9bc59755020bb0b23af3e4bd5a84a7c5fca96a933222e6ce0038acb`.
Es identidad de artefacto offline, NO aprobacion de ejecucion. Artefactos
generados ignorados bajo `.artifacts/operacion-global-harness/`; se reutilizo el
cliente privado presente sin regenerar ni modificar cliente compartido/schema.
No hubo $connect, queries PG, SQL aplicado, BD/operadores/claves reales, nuevas
ACL, servicios, instalaciones, Git o cambios de clientes. Los fallos iniciales
de pruebas/tipos durante preparacion se corrigieron; no se presentan como pruebas
PostgreSQL ni se reescriben evidencias de ejecuciones historicas.

Pendientes antes de E2E real: autorizacion e identidad/permisos/destino nuevos,
aplicacion y POSTSELECT SQL reales, recibo/custodia/launcher privado, aprobacion
de perfil/politicas aun propuestas, y sync durable de directorio acreditado en
plataforma concreta (o adaptacion OS revisada si no soportado). Produccion agrega
proveedor/rotacion/custodia permanente, reconciliacion y topologia definitiva;
HTTP/TLS/cookies/guards siguen sin conectar. No se afirma que E2E real ya pase.
