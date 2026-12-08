# Revalidacion REAL SOLO LECTURA — PASS

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

UTC **2026-12-05T04:57:26.471Z–04:57:28.903Z**. Una unica corrida real.
BD existente conservada e intocable:
`samproject_query_d666761695c94cd79e5585b95d5d889e`, **OID<OID_LOCAL>**.
PID<PID_LOCAL>, listener127.0.0.1:55432, DATA/ejecutable/propietario/epoch y cluster
texto `<IDENTIDAD_CLUSTER_LOCAL>` revalidados; procedencia/hash historicos y fuentes
productivas/cliente privado comprobados antes de abrir la conexion.

**SQL de escritura ejecutado:0.** Sin CREATE, migraciones, seed, DML, DDL,
GRANT/REVOKE, cambios ACL/config persistente o servicios. Sin conexion a
samproject_expo, maintenance u otra BD. Solo conexiones propias cerradas.

## Siete rechazos, causa comprobada por forma y evento

La evidencia historica NO guardaba SQL/params crudos. No se inventan ni se
reescribe esa corrida: sigue STOP con el mismo hash. La reproduccion offline
con compilador real/driver doble y la nueva observacion **real** concordaron en
las sentencias completas y sus binds. Las siete comparten la misma causa:
regla antigua `params[limitIndex] !== 3`, esperado **numero3**, observado
**string `"3"`**, representacion bigint de Prisma. ORDER BY creadoEn/id ASC,
LIMIT3 y OFFSET0 eran correctos; no eran writes ni controles transaccionales.

| Evento nuevo | Pagina | Forma exacta | LIMIT/OFFSET | Observado limite |
|---|---|---|---|---|
| 6 | users.page1 | users.base | $2 / $3 | string `"3"` |
| 7 | users.page2 | users.keyset | $5 / $6 | string `"3"` |
| 8 | users.afterEnd | users.keyset | $5 / $6 | string `"3"` |
| 9 | users.referenceExact | users.exact | $3 / $4 | string `"3"` |
| 10 | users.missing | users.exact | $3 / $4 | string `"3"` |
| 11 | users.cut.page1 | users.base | $2 / $3 | string `"3"` |
| 12 | users.cut.page2 | users.keyset | $5 / $6 | string `"3"` |

Hashes SQL completos por forma (en el recibo cada evento lleva parametros
saneados por posicion/tipo, fechas como UTC_TIMESTAMP y solo IDs mock/flags):

- users.base: `7054d360c845d71df17af236bd82d718cf6e144c1e5719f602598a26086d70f9`
- users.keyset: `95d75e52bf74598cb82ae8f7dab796fb0641801fadf5c134de460437d8bc8a3d`
- users.exact: `c2fec3198bc8cdf90369ea80b6c42ef2b5c2e8591a0ab63f664739b637105039`

Ademas las **10paginas de espacios** eran omitidas por detectar un GROUP BY
anidado en el conteo de membresias. La nueva allowlist reconoce la estructura
completa, no esa heuristica. BEGIN/SET TRANSACTION no aparecen en eventos Prisma
porque PrismaPg los envia directamente: el guard **antes del driver real** vio
BEGIN1, SET TRANSACTION ISOLATION LEVEL REPEATABLE READ1 y COMMIT1. Sin PREPARE
textual ni nombre de sentencia preparado configurado; no hay allowlist generica.

## Resultado funcional y limites

- **38/38 comparaciones PASS, todas persistidas**, mas verificaciones de guardas.
- **17/17paginas acotadas**,7usuarios/10espacios, take3/limite2/offset0.
  Referencia exacta, inexistente, personal true/false y referencia+tipo,
  corte temporal, orden empatado creadoEn/id, keyset, dedup y fin/null PASS.
- Stock inicial/final en misma instantanea esperado=observado:
  usuarios4, espacios4(personales2/equipo2), proyectos ordinarios activos2/
  archivados2, Bandejas existentes3(activas2/archivada1). Sin doble conteo por
  membresias, borrados logicos excluidos, espacio vacio y usuario sin membresias.
- Campos minimos, email `***@***` y referencias AEAD reales con clave fixture
  RAM: PASS. Nada de nombres/emails reales/passwords/sesiones/cookies en evidencia.
- **Antes y despues**:16columnas/tipos requeridos concordantes, fixture exacta
  **4usuarios/4espacios/6membresias/9proyectos** inalterada y owner/OID iguales.
- Sesion `default_transaction_read_only=on`, TX `transaction_read_only=on`,
  **RepeatableRead** y destino/OID afirmados desde la BD; reloj BD real en TX.
- Driver Prisma:35sentencias conocidas(32SELECT+3fronteras),0rechazos;
  eventos Prisma:33(omiten BEGIN/SET). Preflight/postflight:16SELECT+4fronteras.
  Ninguna sentencia arbitraria, funcion lateral, escritura o SQL multiple enviado.
  Los eventos son observacion **posterior**, no firewall; el rechazo antes del
  driver y el read-only de BD son defensas independientes de esta instrumentacion.

No acredita autenticacion/MFA/auditoria, revocacion, cursor publico ligado a
sesion, least privilege del rol app, MVCC con mutacion concurrente, NTFS durable,
HTTP/TLS o AdminWeb. Ninguno fue conectado/habilitado. Contrato/endpoints y
adapter productivo sin cambios. No reintentos ni otro ensayo real.

## Archivos, comandos y evidencia

Nuevos: `sql-policy.ts`, `driver-guard.cjs`, `compiler-capture.cjs`, `readonly.cjs`,
`tsconfig-readonly.json`, `readonly.test.cjs`, `READONLY.md`, este informe y recibo.
Actualizados: CLI/guardas para dispatch explicito, queries para observador y
persistencia inmediata de comparaciones, observer.spec.ts y config Jest focal.

Comandos efectivos desde Backend-SamProject:

```text
node test/integration/prisma-consultas-local/compiler-capture.cjs
node test/integration/prisma-consultas-local/cli.cjs prepare-readonly
node node_modules/jest/bin/jest.js --config test/integration/prisma-consultas-local/jest.config.cjs --runInBand --no-cache
node node_modules/typescript/bin/tsc --noEmit --incremental false
node test/integration/prisma-consultas-local/cli.cjs readonly --run-id <RUN_ID_LOCAL> --expected-pid <PID_LOCAL> --ack EXISTING_26279_READONLY_NO_CREATE_NO_SEED
```

**94tests/3suites PASS**, sintaxis CJS correcta, TypeScript noEmit/build aislado
exit0. La primera preparacion offline detecto Date nativo en argumentos del
compilador; se cubrio explicitamente sin coercion y se corrigio antes de PG.
No se ejecutaron suites generales/pretest/ensure-pg ni generacion/instalacion.

Build nuevo (con13formas SQL revisadas y metadata del compilador offline):
`.artifacts/prisma-consultas-readonly/build-receipt.json`, SHA256
`<SHA256_RESPALDO_LOCAL>`.
Build original intacto, sin tocar dist LAN/cliente compartido.

Recibo **nuevo**,44lineas JSONL/fsync/cadena SHA256 verificada:
`evidence-readonly-8ffa38fbdf38409cba023630ad94d479.jsonl`, SHA256
**`<SHA256_RESPALDO_LOCAL>`**.
Recibo original preserva SHA256
`<SHA256_RESPALDO_LOCAL>`
y STOP historico; no PASS retroactivo. **Detenido.**
