# Módulo15 — bloque2C-S3: candidato interno, BLOQUEADO / OFF

2026-11-27. Solo backend. Preservados dirty 2A/2B/2C, cuotas, validación, repositorios y migraciones offline **no aplicadas**. Sin contrato/endpoints nuevos, DI, scanner, workers, Docker, servicio externo ni Git write. MinIO aprobado únicamente para desarrollo; **no se certificó ningún proveedor**. No se supone equivalencia con AWS/R2.

## Archivos exactos de esta entrega

- `src/adjuntos/infrastructure/s3-private-storage.ts`
- `src/adjuntos/infrastructure/s3-private-storage.spec.ts`
- `package.json`: única dependencia directa añadida `@aws-sdk/client-s3`.
- `package-lock.json`: dependencia y transitivas normales (25 paquetes instalados).
- `docs/MODULO15_ADJUNTOS_BLOQUE2C_S3.md`

## Garantías del candidato y límites

Implementa `PrivateObjectStorage`, sin registro runtime. La fábrica rechaza siempre; una configuración declarativa no habilita el adaptador. La clase candidata requiere cliente SDK explícito exclusivamente para futura integración supervisada/pruebas; no construye cliente, descubre credenciales ni inicia requests al importarse. Futuro cliente debe usar `maxAttempts: 1`, endpoint aprobado, TLS y secretos servidor; no presign ni credenciales cliente.

Consume las claves opacas `adjuntos/<UUIDv4>` ya emitidas por la reserva 2B, nunca filename/ruta cliente. No rehace la generación ni confía en UUID como única protección: PUT incluye `IfNoneMatch: '*'`. Un único PUT con buffer acotado a 5MiB evita multipart/lib-storage y objetos multipart incompletos. El productor puede bloquear esperando un chunk: deadline/abort no prueba fin del productor ni barrera remota. El timeout aborta la solicitud PUT cuando existe; no hay Promise.race que invente settlement.

Provisional es **cuarentena lógica privada**, no objeto públicamente accesible ni copy/rename. Solo la futura promoción transaccional tras validación estructural y scanner real puede producir LISTO; el adaptador no promueve estado ni integra scanner. La atomicidad del PUT y cumplimiento condicional del proveedor necesitan prueba real: los dobles solo comprueban comandos/decisiones.

PUT perdido/conflicto409/412 intenta observar metadata de intento, tamaño y SHA256; nunca interpreta conflicto como objeto ajeno automáticamente ni ausencia. HEAD exige versión no vacía/no `null`, checksum SHA256 base64 canónico de 32 bytes normalizado a hex y metadata concordante; rechaza `COMPOSITE`. ETag no se usa como digest. Si falta versión en respuesta PUT exitosa se cierra sin confirmar. Cuando se conoce versión se observa esa versión exacta. Lectura GET siempre usa VersionId; acumula acotadamente, comprueba versión/checksum/tamaño y calcula digest integral antes de entregar un solo byte. Truncamiento, error, abort o corrupción rechazan; reintento es nueva lectura integral, no mezcla rangos/versiones.

**No hay evidencia durable de todos los escritores terminados.** Por eso todas las observaciones presentes mantienen `ioEnded:false`, `cancelAndSettle` siempre devuelve incertidumbre y no afirma barrera remota. HEAD404 nunca produce ausencia confirmada. DELETE solo envía VersionId explícito, sin delete-marker ni borrado de versión corriente por omisión; aun con ausencia de esa versión conserva incertidumbre/deuda por versiones desconocidas y PUT tardíos. Fallo de red tampoco libera. Repetir delete exacto es seguro según semántica de VersionId aún pendiente de acreditar en proveedor; no equivale a certificar eliminación física global. No existe aquí rama `absent-confirmed`; por tanto **este candidato no puede completar recepción/liberación 2B**, deliberadamente. Falta protocolo durable/remote de escritores y reconciliación de todas las versiones antes de poder habilitarlo. No se atribuye atomic rename/copy/conditional delete universal.

## Probes privados explícitos, no ejecutados

`probePrivateBucket` solo se ejecuta si se invoca explícitamente con cliente y bucket. Revisa `GetBucketVersioning` Enabled, `GetBucketPolicyStatus` no público y los cuatro bits `GetPublicAccessBlock`. Error/unsupported/inconcluso bloquea, incluso MinIO sin esas APIs; sin fallback. Resultado `necessary-checks-pass` NO certifica privacidad ni capacidades de PUT/read/delete y no abre fábrica. No se usa ACL de petición como prueba de privacidad.

Pendiente revisión real de IAM/bucket policy/ACL de bucket y objetos, ausencia de acceso anónimo/listado/CDN, privilegios mínimos, separación de operadores, prevención de suspensión versioning/bypass, retención/object-lock, borrado físico, cifrado en tránsito/reposo y gestión de secretos. Estas necesidades no están demostradas por los probes ni implementadas como política remota. AWS/R2 u otro proveedor necesitan autorización y evaluación propias, no heredan aprobación MinIO.

Ejemplo conceptual de configuración **solo servidor**, sin valores ni loader/flag habilitante:

```dotenv
ATTACHMENT_STORAGE_PROVIDER=
ATTACHMENT_STORAGE_ENDPOINT=
ATTACHMENT_STORAGE_REGION=
ATTACHMENT_STORAGE_BUCKET=
ATTACHMENT_STORAGE_ACCESS_KEY_ID=
ATTACHMENT_STORAGE_SECRET_ACCESS_KEY=
```

## Comandos y resultados locales

Desde backend:

```text
npm install @aws-sdk/client-s3 --ignore-scripts --no-audit --no-fund
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/adjuntos/infrastructure/s3-private-storage.spec.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js src/adjuntos/infrastructure/s3-private-storage.ts src/adjuntos/infrastructure/s3-private-storage.spec.ts
git diff --check
```

Instalación autorizada: 25 paquetes añadidos; sin lifecycle scripts. Resultado final: **Jest23/23 PASS**, tsc y ESLint focal PASS, diffcheck PASS (avisos LF/CRLF). Primer intento detectó tipo metadata potencialmente undefined; corregido alineando clave con emisor 2B antes del pase final. No npmtest/pretest/ensure-pg ni suite global. Dobles modelan conflicto, replay ambiguo, checksum/ETag/versiones inválidas, capacidad privada inconclusa/unsupported, ausencia y red en delete, abort/HEAD404 sin barrera y lectura parcial/corrupta/reintento. No son evidencia de atomicidad, proveedor ni PostgreSQL. Ninguna conexión storage/PG ni credencial utilizada; solo descarga de dependencia autorizada.

## Gates reales pendientes — detenerse OFF

Con aprobación explícita futura de requests activos sobre MinIO desarrollo: configurar privacidad/IAM/cifrado/versioning; probar concurrent conditional PUT sin overwrite, pérdida de respuesta y replay409/412, checksum real full-object y versiones exactas, lectura corrupta/parcial, borrado físico exacto y versiones desconocidas, requests tardíos tras abort y evidencia durable/remote de todos los escritores. Resolver APIs MinIO incompatibles antes de cualquier activación; no degradar probes. Lifecycle multipart no necesario porque aquí no se usa multipart; retención de versiones y reconciliación requieren política operacional propia.

Revisión/aplicación controlada y pruebas reales PostgreSQL de migraciones2A/2B, cuotas/locks/CAS/cascadas siguen pendientes. Validación estructural2C sigue `unsupported`; falta scanner real aislado y política aprobada, orquestación transaccional, reconciliador y operación supervisada. Nada de lo anterior se implementa mediante fixtures. **Bloque2C completo no terminado; cargas y §16.8 permanecen OFF.**
