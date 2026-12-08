# Primera ejecucion REAL — STOP, no PASS integral

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

UTC: **2026-12-05T04:36:59.412Z–04:37:06.488Z**. Unica ejecucion,
sin reintentos, remediacion del runner, DROP, cleanup, arranque/parada PG ni
conexion a bases previas de aplicacion. Contrato REST/endpoints sin cambios.

## Destino creado y conservado

- BD: `samproject_query_d666761695c94cd79e5585b95d5d889e`, OID **<OID_LOCAL>**.
- PID manual **13304**, listener unico **127.0.0.1:55432**, ejecutable/owner/SID,
  DATA sandbox canonico/no-reparse/ready y epoch OS/SQL revalidados antes de CREATE.
- System identifier SQL **texto**: `<IDENTIDAD_CLUSTER_LOCAL>`.
- Maintenance `postgres`, rol INFRA existente `sandbox_bootstrap`: LOGIN/CREATEDB
  y superuser observados. Sin crear/alterar roles, grants o passwords.
  Misma credencial infra para owner/fixture y Prisma read-only: **no** demuestra
  least privilege, autenticacion, autorizacion o privilegios del rol aplicativo.
- Ausencia exacta del nombre comprobada en catalogo antes de CREATE; recibo
  previo sincronizado, CREATE conocido, owner/OID registrados y verificados.

## SQL aplicado y resultados

- **11/11 SQL originales** del manifiesto, orden/hashes comprobados, commits
  confirmados. #10 conserva su transaccion original. No migrate/dbpush ni historial
  Prisma fabricado; no migraciones12+/17C o nueva migracion de invitaciones.
- Global actual aplicado con commit confirmado y SHA256
  `<SHA256_RESPALDO_LOCAL>`.
  Comparator offline completo y postSELECT limitado a7modelos/82columnas/6enums
  concordantes. Sus tablas **no son necesarias para estas queries** y quedaron
  sin operadores/sesiones/datos auth. Ninguna lectura de filas de auth global.
- Fixture commit confirmado; conteos independientes **esperado = observado**:
  **usuarios4, espacios4, membresias6, proyectos9**.
- **Consultas Prisma reales: SI**. Recibo observa30SELECT de negocio
  (usuarios9, espacios12, proyectos9),1settings snapshot,1clock real y1COMMIT.
  Las aserciones de settings en el TX comprobaron RepeatableRead, read-only y
  nombre/OID nuevos. Sin excepcion SQL registrada; todos los SQLSTATE del runner
  PG estan vacios. Ninguna TX de escritura quedo abierta: ultimo estado
  `fixture:COMMIT_KNOWN`; rollback no necesario, conexiones propias cerradas.

## Bloqueo exacto y alcance de evidencia

La corrida termino **despues del callback de consultas y su COMMIT**, al verificar
el observador local: campo **`sql.allowlistedStatements`**, esperado asercion PASS,
observado FAIL. El recibo registra **7 `unbounded_or_unordered_page`** y
**boundedPages=0**, frente a17paginas esperadas por el test. No se capturaron
sentencias/parametros crudos para diagnosticar mas, ni se corrige/repite SQL.
Tampoco aparecen eventos BEGIN/SET de aislamiento en ese observador; los settings
de la propia BD si fueron consultados y afirmados antes de lecturas de negocio.

El codigo ejecuto las aserciones funcionales anteriores (stock inicial/final,
7paginas de usuarios y10de espacios, referencias exactas, personal true/false,
corte, dedup, null/fin y campos minimos) sin excepcion antes de ese control final.
**Pero el resultado comparativo completo no se escribio**, porque `runQueries`
lanzo antes de retornarlo: la salida indica comparisons=0. No reconstruir un
recibo esperado/observado a posteriori ni presentar filtros/paginacion como PASS
integral. La causa exacta del rechazo del observador queda pendiente; no se
concluye que el adaptador emitiera SQL sin limites ni se declara un falso PASS.

## Artefactos y pruebas

- Runner/guardas: `cli.cjs`, `preflight.cjs`, `queries.ts`, `tsconfig.json`, README.
- Pruebas: `preflight.test.cjs`, `observer.spec.ts`, `jest.config.cjs`:
  **33tests/2suites PASS** (solo preparacion, sin PG en esos tests).
- `node --check` CJS y TypeScript `--noEmit --incremental false`: exit0.
  Build aislado test exit0; no regeneracion Prisma, dist LAN o cliente compartido.
- Build receipt SHA256:
  `680b632cf6d0faa3d30401910e05338dd317d779dd1cabb1088f4263b096c25c`.
- Recibo real: `evidence-d666761695c94cd79e5585b95d5d889e.jsonl`, **32lineas**,
  cadena SHA256 verificada offline tras STOP, SHA256 completo:
  **`a5e0670f30bc8bc21537aa4db70f2c1b5f773bd86ea8a348d1c45b1917aaa2eb`**.

AUTH/MFA/auditoria, custodia/durabilidad NTFS admin, HTTP/TLS y AdminWeb siguen
pendientes, independientemente de que SQL real se haya ejecutado. Ninguna
composicion operativa conectada, ningun servicio detenido/reiniciado. BD y
evidencia conservadas para inspeccion autorizada posterior. **Detenido.**
