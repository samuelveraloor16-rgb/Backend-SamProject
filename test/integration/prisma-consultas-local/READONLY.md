# Correccion focal y revalidacion SOLO LECTURA de fixture existente

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

**No autoriza ni invoca create/seed/migraciones.** Modo independiente `readonly`
del CLI testinfra; destino literal unico:
`samproject_query_d666761695c94cd79e5585b95d5d889e`, OID<OID_LOCAL>, cluster texto
<IDENTIDAD_CLUSTER_LOCAL> y DATA/PID/epoch originales. Ninguna conexion a maintenance,
samproject_expo u otra BD. Credencial INFRA existente solo RAM tras guardas de
custodia existentes. No nuevos roles/grants/ACL/servicios/clientes ni auth.

## Evidencia y causa, sin reconstruir historia

El recibo original SHA256
`<SHA256_RESPALDO_LOCAL>`
**no contiene los SQL/params historicos**; sigue intacto y STOP. No se afirma
inspeccion retroactiva de lo que no se guardo. `compiler-capture.cjs` reproduce
las formas con **compilador Prisma real y driver DOBLE offline que siempre lanza
antes de cualquier I/O**; jamas se carga como driver de la revalidacion real.
El build nuevo conserva13formas compiladas/sentencias y metadata sintetica de
binds, sin passwords/emails reales ni datos de app.

La reproduccion muestra LIMIT como parametro Prisma **bigint string `"3"`**,
offset `"0"`, ORDER BY creadoEn/id ASC correcto. Compararlo con numero3 mediante
`!==` provoca los7rechazos de usuarios; la nueva corrida contrasta esas mismas
formas y reproduce cada rechazo antiguo sobre los eventos nuevos. Las10paginas
de espacios eran ignoradas por el detector anterior porque detectaba GROUP BY
**anidado** del conteo de membresias y lo confundia con agregado principal.
No se reabren stock/filtros/minimizacion ni se modifica el adapter productivo.

PrismaPg7 inicia BEGIN/SET TRANSACTION en su driver directamente, sin eventos
Prisma correspondientes. No se exige que aparezcan en `$on(query)`: se verifican
**antes del driver real**, y aislamiento/read-only/nombre/OID se afirman por
SELECT dentro de la propia instantanea. COMMIT/ROLLBACK son fronteras, no DML.
No PREPARE textual observado/configurado; nombre preparado inesperado se rechaza.

## Defensa y reglas estrictas

- `sql-policy.ts`: igualdad de **sentencia completa** contra13formas compiladas
  revisadas + clock/settings y fronteras exactas; scopes, columnas, joins, aliases,
  operadores, placeholders y clausulas fijos. Sin normalizacion de whitespace,
  stripping de comentarios, SELECT generico, SQL multiple o algoritmo aprendido
  de la BD. Un cambio de compilador debe fallar cerrado hasta revision.
- Binds por posicion: limite3/offset0 canonicos (`3`/`"3"`, `0`/`"0"`), booleanos
  primitivos, timestamps UTC/Date reales, IDs solo dataset aprobado, fechas del
  ancla iguales y <=corte, IN de1/2espacios sin duplicados. No email/nombre/search,
  columnas sensibles, funciones arbitrarias o SQL por parametros.
- `driver-guard.cjs` envuelve SOLO pg.Client.query de las conexiones propias:
  rechaza **ANTES** de llamar al driver ante SQL/binds desconocidos. No modifica
  modulo pg global ni usa mocks en el realrun. Los eventos Prisma siguen siendo
  **observacion posterior, no firewall**. Se conservan ambos registros saneados.
- Todas las conexiones nacen con `default_transaction_read_only=on`, search_path
  pg_catalog,public y timeouts; metadatos/fixture en TX RepeatableRead READ ONLY,
  adapter en su RepeatableRead real y read-only afirmado desde BD. No se fuerza
  READ WRITE ni se cambia configuracion persistente. No se intenta DML negativo
  en BD; rechazos de writes solo en pruebas offline con driver doble.

## Procedencia, fixture y recibos nuevos

Antes de conectar se exige hash/cadena del recibo historico, OID/nonce/owner y
commit original, hash de schema/baseline/global, cliente privado original y fuentes
productivas intactos. Se conserva tambien el build original; el nuevo build va a
`.artifacts/prisma-consultas-readonly`, no dist LAN ni cliente compartido.

Antes y despues del adapter, **solo SELECT** comprueba16columnas/tipos relevantes,
identidad exacta, owner y fixture completa predeterminada de4usuarios/4espacios/
6membresias/9proyectos. Email se compara con el sintetico esperado **en SQL y solo
devuelve booleano**; no se seleccionan nombres/passwords ni filas de auth global.
Valores observados imprevistos no se imprimen. No se reseedea ni corrige fixture.

Recibo nuevo prefijado en repo `evidence-readonly-<run-id>.jsonl`, O_EXCL/fsync y
cadena SHA256; no fallback de permisos/ruta. Compara y persiste cada resultado
inmediatamente, incluso antes de retornar runQueries; total esperado38comparaciones,
17paginas(7usuarios/10espacios), limites y filtros exactos originales. Incluye
categorias/hash por SQL, posiciones/tipos de parametros y valores solo seguros
(mock IDs, flags, limite/offset; fechas redactadas como UTC_TIMESTAMP). SQL no
reconocido solo hash/regla, no contenido ni parametros en claro. Si falla, STOP
sin retry; conservar fixture y recibo, cerrar solo conexiones propias.

## Comandos realmente implementados (desde Backend-SamProject)

```text
node test/integration/prisma-consultas-local/compiler-capture.cjs
node test/integration/prisma-consultas-local/cli.cjs prepare-readonly
node node_modules/jest/bin/jest.js --config test/integration/prisma-consultas-local/jest.config.cjs --runInBand --no-cache
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

Tras tests/build correctos, una sola revalidacion real explicita autorizada:

```text
node test/integration/prisma-consultas-local/cli.cjs readonly --run-id <32hexNUEVOS> --expected-pid <PID_LOCAL> --ack EXISTING_26279_READONLY_NO_CREATE_NO_SEED
```

Default sigue NO_OP. **No ejecutar `run` ni `prepare` historicos** para este
trabajo: son la ruta anterior de BD nueva, no esta revalidacion. No npm/pretest,
ensure-pg, harness NTFS/auth o HTTP. Resultado se documenta en archivo nuevo;
no convertir el STOP anterior en PASS retroactivo. No acredita MFA, auditoria,
sesion/cursor publico, least privilege, NTFS durable o AdminWeb.
