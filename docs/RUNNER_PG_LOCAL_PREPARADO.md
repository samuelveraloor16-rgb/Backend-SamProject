# Runner PG local reproducible — PREPARADO, NO EJECUTADO CONTRA PostgreSQL

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

<PID_LOCAL>-12-05. Autorizacion de esta entrega: archivos/tests con DOBLES, crypto/vector
offline y build aislado. **No autoriza conexiones, SQL, BD/roles/operadores, fixture,
keys operativas, escenarios reales o despliegue.** Los450 tests anteriores no eran
PG real. Esta entrega tampoco lo es. No se modifica protocolo T1/T2/T3, schema/DDL,
repos de consultas, barrera NTFS, custodia/defaults, HTTP/AppModule ni otras apps.

Esta preparacion sustituye solo el pendiente tecnico «no existe runner» del informe
anterior. Permanecen todas las aprobaciones operativas. PG unico store NO equivale
a barrera independiente: perfil propuesto excluye PITR/rewind/perdida de historia/
WAL/corrupcion/failover, y no resiste administrador DB/host/codigo confiado malicioso.
No detecta rewind propio; exigir esa amenaza requiere componente independiente.

## Piezas

- `scripts/global-pg-local-runner.cjs`: CLI nueva, default NO_OP, plan/build offline,
  verificacion de hash/build/config antes de cargar cualquier recurso real.
- `harness/pg-local/{config,evidence,catalog,resources,entry,flow,ipc,worker,scenarios}.ts`:
  configuracion/identidad, diario allowlist, catalogo nueve modelos, fases, procesos
  propios y escenarios. `tsconfig.json` emite solo `.artifacts/pg-local-runner`.
- `scripts/global-pg-local-launcher.ps1`: launcher futuro por terminal segura/pipe
  anonimo stdin. No ejecutado; solo sintaxis AST comprobada en esta entrega.
- `harness/pg-local/config.example.json`: **INVALIDO POR DISENO**, flag false,
  placeholders, sin passwords. No se carga por defecto; numeros/sha1 son ejemplo,
  no aprobacion de politicas TOTP/bootstrap/colision/intentos o valores productivos.
- `test/operacion-global/pg-local-runner.spec.ts`: flujo real de los modulos sobre
  DB/IPC/FS DOBLES. No fork, procesos, sockets, workers reales ni conexiones.

Se reutilizan crypto/bcrypt/TOTP/reloj BD/SeguridadOperacionGlobal/ProtocoloPgLocal y
consultas minimizadas existentes. No reimplementacion de repos ni nueva formula.
Prisma tiene tipos nominales de cliente: auth usa cliente aislado base+fragmento9;
consultas usan su cliente privado ORIGINAL base7, ambos reales sobre el mismo
destino autorizado. Se evitan casts de cliente y cambios al repositorio probado.
Pools separados auth3/query1 permiten la lectura RepeatableRead interna mientras
la UOW mantiene su TX. No cliente compartido/LAN, PrismaService, .env ni instalacion.
La identidad/DATA se comprueba DENTRO del tx de fixture y de cada TX pooled de
auth; el reloj inyectado a consultas comprueba identidad en su mismo snapshot
antes de muestrear reloj BD. Un preflight de otra conexion no se usa como binding
para un pool que puede abrir conexiones nuevas. No cambia la UOW/repos originales.

## Comandos IMPLEMENTADOS

Desde `Backend-SamProject`, solo offline (permitidos en esta entrega):

```text
node scripts/global-pg-local-runner.cjs
node scripts/global-pg-local-runner.cjs plan
node scripts/global-pg-local-runner.cjs build
```

Default no lee config/secretos ni construye PG/Prisma. Plan verifica hashes del
prefijo11 original + global v2 + delta PG, compatibilidad offline de fragmento y
enum/columnas/nulos/PK/indices/FK/CHECK. Build usa TypeScript instalado, sin pretest,
genera JS/recibo en directorio aislado propio (no dist), y liga hashes de fuentes,
dos clientes privados completos, SQL y manifiesto. Build NO conecta ni genera un
cliente por sorpresa: falta/staleness de cualquiera => STOP; generacion privada
existente requiere su permiso aparte. Rebuild reemplaza solo output generado propio;
no es limpieza de BD. Todo cambio fuente/launcher/SQL/cliente exige nuevo build/hash.
Congelar esos artefactos durante todas las fases del ensayo; no rebuild concurrente
con una ejecucion futura.

### FUTURO, NO AUTORIZADO NI EJECUTADO HOY

Un directorio local **ya existente**, seleccionado/permitido expresamente ANTES
de escribir, llamado `pg-local-<nonce32hex>`. Configs y recibos alli; no se crea
directorio ni se cambia ACL. Referencia en config no prueba permiso real de tool,
custodia o autorizacion humana. No apuntar a apps, repositorios de secretos o
infraestructura previa. Ruta absoluta sin UNC/reparse/symlinks; cadenas verificadas
por lstat/realpath, sin pretender certificacion NTFS/ACL ni resolver TOCTOU de host
malicioso. No se requiere el gate/directorio NTFS ni un backup restaurado Android.
Custodia de terminal, cuentas DB, keys RAM, dumps/APM y evidencia sigue obligatoria.

Completar COPIAS revisadas del template, una por fase. Nunca hay config default.
El unico protocolo admisible es PG_UNICO_STORE_LOCAL_SINTETICO_V1, aprobacion de
ejecucion true PARA ESA FASE, `profileApproved:true`, referencia de perfil y
exclusiones exactas; `policy.approvedForTrial:true` y su referencia separada. Config
estricta sin campos extra/recovery/mock/owner reclamable. Nombre de BD exacto
`samproject_g0_pg_<nonce>`; host127.0.0.1, puerto explicitamente aprobado, texto
system_identifier y DATA EXACTOS, sin aliases/fallback; maintenance solo `postgres`.
Creator/owner/app/verifier son cuatro roles existentes distintos y aprobados;
`postgres`/`samapp_expo` como roles y todas las BD ajenas estan rechazados.

Los siguientes comandos EXISTEN, pero solo se ejecutaran con permiso posterior
individual y rutas realmente seleccionadas (las rutas siguientes son placeholders):

```powershell
.\scripts\global-pg-local-launcher.ps1 -Phase preflight -ConfigPath 'C:\RUTA_PERMITIDA\pg-local-NONCE\preflight.json'
.\scripts\global-pg-local-launcher.ps1 -Phase create -ConfigPath 'C:\RUTA_PERMITIDA\pg-local-NONCE\create.json'
.\scripts\global-pg-local-launcher.ps1 -Phase schema -ConfigPath 'C:\RUTA_PERMITIDA\pg-local-NONCE\schema.json'
.\scripts\global-pg-local-launcher.ps1 -Phase exercise -ConfigPath 'C:\RUTA_PERMITIDA\pg-local-NONCE\exercise.json'
.\scripts\global-pg-local-launcher.ps1 -Phase verify -ConfigPath 'C:\RUTA_PERMITIDA\pg-local-NONCE\verify.json'
```

Launcher invoca exactamente `node scripts/global-pg-local-runner.cjs <fase> --config
<ruta-absoluta>`. Solicita credenciales SIN eco, solo las de fase: creator en
preflight/create; owner en schema; owner+app+verifier en exercise; verifier en verify.
JSON stdin tiene cuatro campos Password, vacios los no usados. No password en argv,
env, archivo, .env, config, logs o transcript. No usar echo/historial para el pipe.
Entorno hijo allowlist SO, sin NODE_OPTIONS/PG*/DATABASE_URL; no trust por env.
Secretos/strings JS/.NET pueden persistir en memoria; no prometer borrado completo.
Custodio debe impedir dumps/APM y captura de terminal. El launcher solo publica
envelope allowlist y hash de recibo, nunca excepciones, stdout/stderr arbitrarios.

## Fases/procedencia: pasos exactos y finitos

| Fase | Precondicion / accion futura | Resultado obligatorio |
|---|---|---|
| preflight | Config/phase/profile/build/policies/ruta aprobados; creator conecta SOLO maintenance. Identidad clúster/DATA/host/puerto/rol/settings; roles existentes y target AUSENTE. | Solo SELECT, PASS identity-roles-new-target-absent; no CREATE. |
| create | Hash aprobado de preflight.jsonl, mismo scope y target aun AUSENTE; creator CREATEDB y SET del owner expresamente permitidos. | Un CREATE DATABASE, sin IF NOT EXISTS. ACK conocido + SELECT nuevo OID/owner; PASS con OID. |
| schema | OID positivo del recibo create, su hash aprobado, misma identidad/owner, BD vacia de relaciones public. | Exactamente13 literales: once hashes en orden original, global v2 y delta. Intento/confirmacion por archivo; respeta TX internas. Catalogo9 + POSTSELECT antes de PASS. |
| exercise | Hash schema/PASS/OID, build/identidad intactos, permisos efectivos y tablas vacias de negocio/seguridad. | Fixture->scenarios->verificador en UNA ejecucion inseparable, keys solo RAM; un escenario por BD/nonce. |
| verify | Hash schema y hash exercise aprobados; rol verifier independiente. | Solo SELECT + evidencia; compara estado/antes/despues. Receipt incierto/incompleto => observar STOP, nunca declarar rollback/commit/reabrir. |

Al avanzar, el operador revisa recibo JSONL linea por linea y fija su SHA256 en
`provenance.receipts.<fase>` de la config siguiente. A partir de schema, fija OID
nuevo en target. Hash scope une protocolo, nonce, escenario, clúster/DATA/roles,
ruta, politicas y hashes SQL/build; fase/OID se vinculan por recibos. No inventar
procedencia, copiar intentos como confirmaciones ni fabricar historial Prisma.
Cada fase crea `<fase>.jsonl` con O_EXCL, escribe INTENT antes de conectar/escribir,
sin truncar/reintentar una anterior. Cada linea completa se sincroniza como fichero;
eso NO certifica durabilidad independiente NTFS/directorio frente a power loss.
Fallo parcial, timeout o ack incierto => STOP, conservar BD/recibos, NO repetir
comando ni continuar a otra fase automaticamente. Un recibo ausente no es rollback.

Catalogo verifica101 columnas/53 NOT NULL,7 enums con valores/orden,9PK,20 indices
explicitos (29 con PK),6FK RESTRICT no diferibles y7CHECK validados, con nombres.
CHECK se compara mediante AST limitado que preserva precedencia y tolera casts/
ANY de PG18, NO quitando parentesis. Sintaxis no soportada => STOP para revision,
nunca acceptance heuristica. No reaudita negocio general; hashes preservan baseline11.
No deploy/db-push/reset/resolve, invitaciones/12-15/17C o otras migraciones.

Antes de fixture se verifican permisos, NO se conceden automaticamente: creator
CREATEDB/SET owner, otros sin poderes elevados/owner membership; app negocio SELECT;
seguridad SELECT/UPDATE, INSERT solo sesiones/contextos/limites/gate/intentos; sin
DELETE/TRUNCATE; diario SELECT/INSERT sin UPDATE/DELETE/TRUNCATE; verifier SELECT
sin escrituras; sin CREATE public para app/verifier/PUBLIC. Se exigen permisos de
lectura de identidad (`pg_control_system`, DATA/settings) aprobados, sin asumirlos
ni elevarse. Owner crea schema/fixture; no cuentas, grants o claves predeterminados.
Preparacion/aplicacion de estos permisos requiere aprobacion administrativa aparte;
NO hay comando ficticio de grant ni bypass owner cuando falla app/verifier.

Readiness exige primario, fsync/on, synchronous_commit/on, full_page_writes/on. No
SET para cambiar servidor, no failover/recovery. No demuestra WAL/storage/hardware
realmente durables; el custodio debe acreditarlos. pg.Client/PrismaPg usan conexiones
explicitamente acotadas, timeouts, sin loops de reconnect/replay/callback retry;
error termina fase y protocolo bloquea. No se afirma exactly-once de red.

## Fixture, IPC y escenarios REALES FUTUROS

Fixture autorizado: password/seed/raices distintas generadas RAM, bcrypt12, AEAD,
confirmacion TOTP real con reloj BD y generador HMAC independiente, consumo de paso
previo admisible antes de grant. Un operador sintetico fixture, grant exacto de
tres lecturas usadas, dos usuarios/espacios ficticios, dos proyectos y dos Bandejas.
No recovery/provisioning real ni default login. Fixture es una TX con diario;
si su commit es incierto no inicia workers ni repite seed. Contexto CLI interno
solo instrumenta transporte: NO evidencia TLS/Origin/cookie ni guard allow HTTP.
Autoridad administrativa no provista falla cerrada, no hay revocacion CLI defaultallow.

Worker actor REAL futuro usa PG/Prisma/reloj/crypto/auth/repos existentes. Cadena:
preauth+CSRF/password/challenge/TOTP -> session -> stock/usuarios paginados/espacios
minimizados -> logout -> rechazo401. No resultados, tokens, codigo o datos de
negocio en IPC/diario. Ramas terminales preparan otro desafio con un paso no
consumido, fijan baseline antes de MFA y jamas repiten esa credencial.

Padre genera keys RAM y las comparte solo al actor via canal IPC heredado privado
de `fork` propio; nunca argv/env/archivo/socket LAN. Sin inspector/execArgv heredado.
Probe recibe solo password app, no seed/keys/token. READY/INIT unico, mensajes
allowlist/checkpoints/CONTINUE, deadlines; stdout/stderr hijo descartados, nunca
reenviados. Solo se termina handle de worker creado por este runner, nunca PID
configurable, procesos ajenos, cluster o servicio. RAM del padre no se serializa
para reanudar; tras parada, claim permanece incluso limpio. No NTFS adaptado.
Perdida del canal del padre termina inmediatamente ESE worker; una TX ya enviada
puede quedar incierta, no se afirma rollback ni se admite trabajo posterior.

| Escenario (cada uno BD/nonce NUEVOS aprobados) | Punto / PASS futuro exigido | Evidencia / limite |
|---|---|---|
| success | Cadena completa;1MFA,4lecturas,1logout,1denial, sesion anulada; intents SELLADA/gate sin activa. Nuevo proceso rechazado. | SELECT independiente compara conteos/consumos/material anulado; no browser/HTTPS. |
| two-processes | Actor pausado despues T1 conocida, antes T2; segundo proceso propio distinto intenta gate y falla sin entrar callback; actor termina cadena. | Procesos simultaneos reales y efecto unico; no se afirma prueba de carrera inicial de INSERT en gate vacio. |
| rollback-t2 | Excepcion controlada DENTRO callback T2 despues de repos/recibo, antes COMMIT. | PG rollback real futuro; PREPARADA T1 permanece, sin nueva sesion/paso/audit MFA200. |
| audit-denied | Owner REVOKE INSERT real al llegar audit-ready; SELECT verifier acredita denegacion efectiva. | T2 falla/cambios revierten, gate pendiente; permiso queda retirado, NO restauracion automatica. |
| ack-t1 | Promise T1 real ya confirmada, wrapper suprime entrega de ACK. | PREPARADA, sin T2/callback ni nuevo MFA; no repetir T1. |
| ack-t2 | Promise T2 real confirmada, ACK suprimido antes T3. | CONFIRMADA, sesion/paso/audit persistidos, SIN token entregado, gate activo. |
| ack-t3 | Promise T3 real confirmada, ACK suprimido antes devolver al caso. | SELLADA/gate libre no concede takeover; claim owner persiste y nuevo proceso rechazado. |
| kill-t1 | Worker confirma T1, informa checkpoint y espera; padre termina abruptamente ESE worker. | Claim/PREPARADA PG sobreviven; nuevo proceso rechazado sin entrar callback. |
| kill-t2 | Worker confirma T2, informa checkpoint antes T3/entrega, padre termina ESE worker. | Recibo/session/MFA persistidos; gate CONFIRMADA bloquea restart. No se mata PG. |

Los ack-* son **inyeccion CONTROLADA posconfirmacion sobre PG real futuro**, no
corte fisico de red ni incertidumbre del servidor demostrada. El inyector conoce
el commit inferior; la UOW no recibe confirmacion. **Proxy/socket-disconnect fisico
queda diferido y NO tiene escenario/flag implementado** (se rechaza). No confundir
kill de cliente propio despues de commit conocido con prueba de corte durante
COMMIT/energia. DNS/timeout no bastan para esa afirmacion. No mockserver en real.

Antes de cada observacion de exercise, owner hace SELECT FOR UPDATE del gate
(sin DML) para esperar TX anterior; luego conexion verifier distinta hace un SELECT
agregado coherente. Si no se obtiene lock/identidad, STOP; ausencia sola no decide
rollback aun en vuelo. En puntos controlados actor esta pausado/terminado, sin
trabajo admitido posterior. Despues del terminal solo observaciones y probe de
rechazo SIN credenciales MFA/replay; se verifica que no cambia conteo/estado.
Probe no reconcilia ni libera, incluso si T3 dejo gate libre. Cada rama terminal
va ULTIMA tras cadena exitosa en su propia BD: no seguir con otra rama tras claim
incierto, no TTL, borrar gate, reset epoch, unlock, cleanup/drop o resembrado.

Snapshot/evidencia solo allowlist de contadores/estados, OID/nonce/hashes/referencias
administrativas sanitizadas; sin PII/payload/hash de credencial/password/codigo/
semilla/cookies/tokens/sobres. Sesion no entregada requiere futura revocacion y
reconciliacion manual autorizada, no reemision desde recibo. Port original de
reconciliacion sigue solo definicion; no CLI nueva ni super-admin.

## Pruebas y estado de esta entrega

Se ejecutaron SOLO NO_OP/plan/build, TypeScript/sintaxis y tests con dobles/vectores.
Los casos de tests del runner NO son escenarios PG reales, no abren sockets ni
forks; procesos son EventEmitter/puertos simulados. Las regresiones anteriores
conservan sus alcances originales y tampoco certifican PG/custodia NTFS.
Resultado final: **527 tests PASS /10 suites**,77 nuevos y450 regresiones focales;
TypeScript noEmit y build aislado exit0; sintaxis CJS y AST PowerShell correctos
(no ejecucion del launcher). Ninguna prueba E2E real PASS.

Build-receipt SHA256 observado:
`add47b1696c174f5b9c1cfdef7e8c964839fd1e9f6a57b02e1786a4401091dd8`.
Es identidad del build offline, NO aprobacion de ejecucion. No se genero cliente
compartido, instalo dependencia, conecto DB o ejecutaron workers/SQL/servicios.

Comandos de validacion sin pretest/ensure-pg:

```text
node --check scripts/global-pg-local-runner.cjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/operacion-global/pg-local-runner.spec.ts test/operacion-global/pg-local.spec.ts test/operacion-global/pg-local-plan.spec.ts test/operacion-global/prisma-seguridad-global.spec.ts test/operacion-global/seguridad-operacion-global.spec.ts test/operacion-global/consultas-globales.spec.ts test/operacion-global/prisma-consultas-globales.spec.ts test/operacion-global/proteccion-consultas-global.spec.ts test/operacion-global/preparacion-global.spec.ts test/operacion-global/harness-global-privado.spec.ts
```

### Pendientes OPERACIONALES, no permiso derivado de preparacion

Ratificar perfil local/exclusiones; politicas exactas TOTP/bootstrap/contadores;
designar custodios/ejecutor/autorizador y ruta permitida; target/clúster/roles y
privilegios/readiness reales; aprobar hashes/build y CREATE/DDL individualmente;
fixture operador sintetico y keys RAM; escenario concreto (incluido REVOKE/kill/
supresion controlada cuando corresponda); despues autorizar ejecucion de cada fase.
No tomar references/flags del template como consentimiento. HTTP/TLS/browser y
proxy de corte fisico requieren trabajo/permiso posterior separados. No claves
prod, PG servicios, Ubuntu/Docker, Android, bases previas, LAN ni cambios NTFS.
