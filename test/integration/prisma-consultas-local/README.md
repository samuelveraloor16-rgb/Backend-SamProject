# Integracion LOCAL directa Prisma consultas — NO AUTH / NO HTTP

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

Instrumentacion exclusiva de repositorio, no exportada a composicion operativa.
Invoca `PrismaConsultasOperacionGlobal` + `RelojBdGlobal` reales sobre el cliente
Prisma privado existente. Ningun caso de uso autenticado, defaultallow, operador,
sesion, fakeauth, AppModule, scheduler, correo, HTTP o cliente web/movil.

## Precondiciones y limites

- Instancia manual YA activa; PID explicitamente indicado, unico listener
  `127.0.0.1:55432`, ejecutable `C:\PostgreSQL\bin\postgres.exe`, propietario SID
  del custodio actual, DATA exacto del sandbox y cadena sin reparse. Compara PID,
  puerto, direccion, estado ready y epoch de `postmaster.pid` con metadata OS y
  `pg_postmaster_start_time()`. No inicia/detiene PG ni modifica DATA/config.
- Solo tras custodia de credenciales (predicados exclusivos existentes de
  `identity-readonly-once.cjs`) lee `bootstrap` en RAM de credentials.json. Nunca
  imprime valores/DSN, hashes de password ni logs crudos; no lee credencial app
  separada, .env, claves globales o configs del harness de seguridad. No ejecuta
  collector, barrera NTFS, ni altera ACL.
- Maintenance **solo postgres**: SELECT identidad, system_identifier TEXTO exacto
  `<IDENTIDAD_CLUSTER_LOCAL>`, DATA, login/current role, metadatos de roles LOGIN sin
  passwords, ausencia exacta del nombre nuevo. No conecta a `samproject_expo`,
  restores o ninguna otra BD previa de aplicacion, ni cuenta sus datos.
- Usa el rol INFRA **ya existente** para CREATE/owner/fixture; las consultas
  Prisma usan ese mismo rol en sesiones `default_transaction_read_only=on`.
  No presupone necesidad de roles separados para este test sin auth, ni crea
  roles/grants/contraseñas. No es evidencia de least privilege/autorizacion real.
  Falta de LOGIN/CREATEDB (o superuser existente) => STOP antes de CREATE.
- Nombre exacto `samproject_query_<nonce32hex>`, ausencia catalogo + CREATE
  conocido + OID/owner/cluster + recibo previo son obligatorios, no basta prefix.
  Template0 vacio, SQL de escritura SOLO nueva BD. Una ejecucion, sin retry,
  restore, drop o cleanup. Conserva BD/recibo aun al fallar; solo cierra conexiones.

## Recibo elegido ANTES de probar permisos

Se fija **desde el diseño** `test/integration/prisma-consultas-local/evidence-<nonce>.jsonl`,
metadata no secreta en repo. No se intenta primero un arbol privado ni se cambia
de ruta para eludir denegaciones. O_EXCL, escritura/fsync de archivo real antes
de CREATE y cada fase, JSONL con UTC y cadena SHA256. Denegacion => STOP; no
fallback. File sync **no** acredita directory sync/power-loss ni barrera admin.
El recibo registra hashes fuentes/build/cliente/manifiesto/11SQL/global, identidad
verificada, capacidades infra, intencion previa, OID, commits conocidos y estado
exacto si falla; comparaciones solo conteos, mockDatasetId y mascara, no PII.

## SQL y fixture

El usuario autoriza expresamente baseline11 + global actual. Para solo estas
lecturas bastaria init; se conserva **prefijo11 completo autorizado** como baseline
coherente ya revisada, no se finge que #2–11 sean dependencias del adapter.
Once SQL ORIGINALES con nombres/orden/SHA del manifiesto, sin editar bytes, con
transaccion por archivo salvo #10 que conserva BEGIN/COMMIT originales. No
`migrate deploy`, `db push`, `_prisma_migrations` ni migraciones12+/17C/invitaciones
nuevas. Estructura legacy invitaciones incluida en init queda sin datos/uso.

Global actual SHA256 `<SHA256_RESPALDO_LOCAL>`:
comparator offline existente contrasta DDL/schema completos de7modelos,6enums,
82columnas. Se aplica porque el usuario lo autoriza/pide; **no lo requieren las
queries**. PostSELECT de catalogo limitado a esas estructuras, nunca filas auth.
No creacion/consulta de operadores, grants, sesiones, MFA o auditoria de negocio.

Fixture pequena:4usuarios,4espacios(2personales/2equipo),6membresias,9proyectos
(4ordinarios vigentes,3Bandejas vigentes,2borrados logicos). Cuenta sin membresias,
espacio sin proyectos, miembros multiples, archivados y Bandejas separados.
Nombres obvios FIXTURE, emails usuarios.invalid, hash fixture NO bcrypt/login;
sin altas por API, cuentas admin, tareas, invites o envios. EXPECTED fijo en
queries.ts ANTES de lecturas; no calculado desde catalogo/resultados observados.

Prueba snapshot **RepeatableRead + read-only observados desde mismo TX** y reloj
BD real. Resumen exacto repetido dentro de esa instantanea; no prueba carreras
MVCC concurrentes. Listas acotadas limit2/take3, orden `(creadoEn,id)` con empates
e insercion inversa, dedup, final vacio/null, referencias AEAD y mascara reales
con raiz fixture efimera RAM; filtros exactos, personal true/false y corte.
El keyset interno del adapter SI se prueba; cursor publico ligado a una sesion
autenticada NO se fabrica ni se presenta como acreditado.

## Comandos (desde Backend-SamProject)

Preparacion sin PG/secretos, solo compilado en `.artifacts/prisma-consultas-local`;
no genera ni modifica cliente compartido/privado o dist LAN:

```text
node node_modules/jest/bin/jest.js --config test/integration/prisma-consultas-local/jest.config.cjs --runInBand --no-cache
node node_modules/typescript/bin/tsc --noEmit --incremental false
node test/integration/prisma-consultas-local/cli.cjs prepare
```

Default CLI es NO_OP. Ejecucion **explicita una vez** tras preparar/verificar:

```text
node test/integration/prisma-consultas-local/cli.cjs run --nonce <32hexNUEVOS> --expected-pid <PID_LOCAL> --ack LOCAL_NEW_SYNTHETIC_DB_DIRECT_QUERY_ADAPTER_ONLY
```

No `npm test/pretest/ensure-pg`, full suites ni exercise del harness global.
Cada nonce/recibo es one-shot; no repetir tras fallo ni escoger otro como retry.
Resultado real se registra por separado, nunca se infiere de tests con dobles.
