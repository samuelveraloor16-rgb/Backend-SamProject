# Restauración aislada con custodia integrada

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

Herramienta de mantenimiento aislada, sin importar Nest, Prisma, supervisor LAN ni workers. No instala paquetes, modifica ACL/roles/permisos ni arranca/detiene servicios. No ejecuta migraciones, SQL de invitaciones/global ni consulta filas de aplicación. Requiere autorización explícita nueva para **cada** ejecución con escritura.

## Fases y controles

1. Consulta OS de metadatos de `<RUTA_PRIVADA_LOCAL>`: cadena completa canónica sin reparse, propietario usuario actual, directorio protegido y exactamente usuario/SYSTEM/Administradores con FullControl propagable. No modifica permisos ni crea carpetas. Cualquier denegación detiene, sin fallback. Crea exclusivamente un archivo nonce `wx`, fsync y readback **línea a línea JSONL** tras cada append, antes de toda conexión.
2. Invoca **`checkCredentialAcl` del validador existente** con su recolector real `collect-credential-acl.ps1`. No reproduce el predicado efímero, no amplía el validador y admite la herencia segura ya autorizada. Custodia solo consulta metadatos. En fallo conserva política esperada y metadatos observados sin leer valores ni conectar. Revalida inmediatamente antes de la única lectura de credenciales.
3. Respaldo fijo `backups/samproject_expo_20261203_120350_d3db839e358848c7a8412d32997d16b2.dump`, 81884 bytes, PGDMP, SHA-256 `<SHA256_RESPALDO_LOCAL>`. Herramientas privadas en `tools/postgresql-18.7/pgsql/bin`, versiones 18.7. Verifica TOC y representación **solo schema** sin ejecutarlos. Rechaza tipos TOC ajenos, extensiones y funciones/triggers fuera de los dos acreditados de baseline. Funciones revisadas: excepción append-only y predicado SQL inmutable de forma JSON; triggers locales de protección append-only, sin llamadas externas.
4. Procedencia acotada: evidencia retrospectiva `G2_10_RESTAURACION_VERIFICADA.txt`, recibo anterior `restore_current_20261204T031552388Z_dc36b64b8b994e6db626545f967c3a2d.jsonl` (hash/tamaño/clúster; aquel intento **no creó BD ni restauró**), baseline y reporte de once aplicaciones del sandbox, SQL originales solo para cotejar hashes, inventario `structure-expected.json`. El TOC debe contener exclusivamente las 30 tablas baseline y el propietario aplicativo. No exige un exit histórico de restore inexistente: esta ejecución produce evidencia nueva. La procedencia retrospectiva no se presenta como prueba criptográfica de captura histórica.
5. Identidad actual por SELECT de mantenimiento: endpoint literal `127.0.0.1:55432`, identificador **texto** `<IDENTIDAD_CLUSTER_LOCAL>`, DATA exacto del sandbox `postgres-data`, PG18.7. Correlaciona postmaster.pid **actual**, proceso `postgres.exe` con DATA y listeners exclusivamente loopback; no depende de PID histórico. No controla servicios. Conexiones propias con timeout y sin reconexión/retry.
6. Crea solo `samproject_restore_probe_<nonce128>` tras comprobar ausencia en pg_database/pg_stat_activity y cerrar la conexión readonly. La conexión administrativa de escritura a `postgres` solo envía SELECT de revalidación y un `CREATE DATABASE ... OWNER samapp_expo TEMPLATE template0`. No toca objetos/permisos existentes.
7. Relación de restauración: usa únicamente la credencial bootstrap ya existente (`credentials.json.bootstrap`) en RAM, después de ACL PASS. **No lee** credencial app ni el resto de secretos para otros usos. El administrador existente autentica; `pg_restore --role=samapp_expo` hace SET ROLE al aplicativo existente, sin elevarlo ni otorgar permisos. Se comprueba previamente esa relación con `pg_has_role(...,'SET')`. Así el DDL restaurado se ejecuta como el dueño aplicativo, no como superusuario. `--no-owner --no-acl` evita reproducir propietarios/grants del archivo y conserva propiedad del rol efectivo.
8. Antes de restaurar comprueba `current_database()` exactamente nonce, owner aplicativo, `public` de `pg_database_owner` y esquema vacío. Ejecuta el restore de datos **una vez**: `-d <nonce> --role=samapp_expo --no-owner --no-acl --no-password --exit-on-error --single-transaction`. Nunca `--create`, `--clean` ni base original como destino. Credencial solo en entorno privado del proceso hijo, nunca argv/URL/log. Entorno PG construido de cero sin redirects heredados.
9. Guarda exit/signal/stdout/stderr depurados (tamaños, sin contenido potencialmente privado) y hash antes/después. Con exit fallido se detiene sin usar counts como prueba de éxito. Conserva BD aun ante error: no retry/drop ni afirmación de rollback no observado. Después de exit0 consulta solo catálogos reales en conexión readonly: tablas/columnas/nulabilidad, nombres y tipos de restricciones, índices y definiciones. Espera 30/226, PK30/FK31/UNIQUE4/CHECK31/índices76. NOT NULL de PG18 se desglosa separadamente y se coteja con attnotnull, no se confunde con extras. Inventario completo en recibo privado; no se consultan datos Android ni se envían avisos.

El recibo no es atómico con PostgreSQL: si CREATE se envió sin confirmación, existencia incierta. Si pg_restore confirmó exit0, fallos posteriores no se etiquetan rollback. La BD queda para inspección posterior; cualquier eliminación requiere otra autorización.

## Entradas explícitas

- `node scripts/restore-backup-isolated.cjs --preflight`: genera recibo y hace solo lecturas/SELECT; **no crea BD ni restaura**.
- `node scripts/restore-backup-isolated.cjs --restore-authorized`: exige autorización externa vigente; corre las mismas guardas y solo después crea/restaura. No usar como reintento automático.

Pruebas sin hook `pretest`, sin iniciar PostgreSQL:

```
node node_modules/jest/bin/jest.js --config scripts/restore-backup-isolated.jest.config.cjs --runInBand --no-cache
node --check scripts/restore-backup-isolated.cjs
```

El harness no modifica el contrato REST ni lógica de negocio. La salida pública final contiene únicamente identidad técnica, hash/tamaño/exit/counts y ruta de recibo; todos los detalles estructurales quedan privados.

## Identidad ejecutable y propietario del proceso (bloqueada hasta acreditar digest)

`restore-process-policy.psd1` fija una expectativa **independiente del proceso observado**:
`C:\PostgreSQL\bin\postgres.exe`, derivada de `pg-start.ps1:9`, `pg-create.ps1:7,27`
del sandbox y del procedimiento de arranque del manifiesto. No se sustituye por la otra
distribución de herramientas privadas G2_9. SID custodio fijado desde los metadatos
del recibo inicial `restore_acl_2026-12-04T03-33-12-480Z_a5c18713-2464-415b-bff8-053287ed8439.jsonl`;
la creación documentada del sandbox se hizo para ese custodio. Esto no presupone que
el propietario real de un proceso sea el dueño de un archivo: se consulta `GetOwnerSid`.

**Falta una baseline SHA-256 independiente aprobada del ejecutable** en las fuentes
acotadas revisadas. `Sha256` y `Sha256ApprovalReference` quedan explícitamente null;
`ExpectedExecutableHashNotApproved` bloquea sin autoenrolamiento ni fallback. Solo
una aprobación posterior, con evidencia de procedencia independiente y actualización
controlada de esa política, podrá completar ambos campos. No obtener la expectativa
del propio archivo/proceso observado y tratarla automáticamente como confiable.
La política comparte la frontera de confianza del código del harness; no tiene firma
criptográfica propia y no se afirma Authenticode ni identidad de editor acreditada.

Con política completa, `restore-process-identity.ps1` exige ruta local absoluta íntegra
normalizada Windows, cadena canónica sin reparse en configuración/archivo/ancestros,
SHA-256 contra la baseline independiente y tamaño/metadatos estables. Mantiene abierto
el archivo en lectura con FileShare.Read (sin compartir escritura/borrado) durante
las lecturas que coteja. Compara PID, nombre, ruta y CreationDate UTC entre snapshots
CIM; consulta GetOwnerSid antes/después, exige éxito y SID exacto aprobado. Error,
denegación, null, username sin SID o contradicción bloquean sin elevar permisos.
El recolector además relee los campos de identidad de postmaster.pid y rechaza cambios.
Se conservan las guardas DATA, PID, puertos, aislamiento, custodia y credenciales.

Los recibos futuros incluyen `host.processIdentity` con expectativa, observación y
razón saneadas, nunca CommandLine/env/credenciales. Son comprobaciones puntuales:
no atestiguan memoria cargada, firma del fabricante ni eliminan toda carrera sobre
ancestros después de cerrar el handle; tampoco equivalen a permisos reales probados.
En esta corrección solo se ejecutan fixtures/dobles y checks sintácticos, **no** el
harness, consultas reales de proceso, lectura de binarios instalados, SQL o restauración.
