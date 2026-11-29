# Módulo15 — bloque2D: protocolo candidato durable, entrega parcial / OFF

2026-11-27. Exclusivamente backend; dirty 2A/2B/2C/S3 preservados. Sin contrato público ni endpoints nuevos, DI, workers, instalación, credenciales, requests externos, PostgreSQL, MinIO, migraciones aplicadas ni Git write. Leídos AGENTS, DERCAS DOCX, adicendum, contrato §16, informes2A/2B/2C/S3, dominio/puertos/repositorios y memoria contexto-general/adminweb-scope.

## Archivos exactos de este incremento

Nuevos:
- `src/adjuntos/application/upload-intent.ts`
- `src/adjuntos/application/upload-intent.spec.ts`
- `prisma/migrations/20261127223000_adjuntos_bloque2d_offline/migration.sql`
- `docs/MODULO15_ADJUNTOS_BLOQUE2D.md`

Modificados sobre dirty previo, sin rehacerlo:
- `prisma/schema.prisma`: únicamente modelo independiente IntencionPutAdjunto.
- `src/adjuntos/application/ports.ts`: digest/tamaño esperados obligatorios en PUT interno; no cambia recordReceived ni acknowledge.
- `src/adjuntos/infrastructure/prisma-attachments.repository.ts`: persistUploadIntent, recordVersionVerified y rechazo explícito de intentos2D en las dos vías legacy de recepción/promoción.
- `src/adjuntos/infrastructure/idempotency-hmac.ts`: comprobación de huella/namespace de carga.
- `src/adjuntos/infrastructure/s3-private-storage.ts`: comparación exacta antes de SDK, maxAttempts1 efectivo y bloqueo de TODO DELETE físico.
- `src/adjuntos/infrastructure/persistence.spec.ts`: modelo de intenciones, rollback posterior a escritura y casos2D; conserva casos2B.
- `src/adjuntos/infrastructure/s3-private-storage.spec.ts`: expectativas de DELETE bloqueado, replay diferente y retries opacos.

No se modificaron package/lock, escritores generales, clientes o contrato durante 2D; sus dirty ya existían al comenzar.

## Incrementos implementados

1. **AntesPUT:** protocolo acumula como máximo tamaño esperado <=5MiB, exige digest SHA256 y tamaño exactos, namespace/HMAC de actor/operación/recurso/nombre/MIME/bytes/digest; falla antes de BD/red si replay distinto. La TX de intención reautoriza membresía/ubicación actual, archivo, claim/generación/fence/lease y marcador HMAC vigente ligado a la misma reserva. Persiste clave ya exclusiva de reserva, generación/fence y metadata/digest/tamaño esperados una vez; repetición exige igualdad de todos. Commit termina antes de PUT. Sin I/O remoto en TX ni cambios a cuota/auditoría/metadata visible por persistir intención.

2. **Durabilidad offline:** tabla sin FK destructiva; PK reserva y UNIQUE clave; trigger prohíbe DELETE, rebinding, cambio de expectativas o cambio de versión observada ya fijada. Se apoya en protección2B existente de reserva/clave y captura antes de cascadas. No se purga intención, reserva, orden ni deuda. Es expansión offline, no protección acreditada en PostgreSQL real. Conserva orden workspace→proyecto→tarea→reserva→marcador/intención.

3. **Separación de evidencias:** nuevo método interno tipado recordVersionVerified registra exclusivamente observación exacta de clave/versión/digest/tamaño de intención; allWritersEnded es literalmente **false**. Nunca escribe ioTerminadoEn, estado LISTO, metadata visible, ledger ni marcador confirmado. Observación puede persistirse después de tombstone/cascada; NO acredita autorización actual ni generación actual para confirmar. Una segunda versión distinta no sustituye la primera. Ausencia de intención/filas legacy no produce observación válida en esta vía. El método anterior recordReceived sigue exigiendo true real: NO se le pasa un falso true y NO se redefine esa verdad.

4. **Reconciliación explícita:** UploadIntentProtocol.reconcile es invocable internamente sin worker, HEAD/observe únicamente, con versión exacta opcional, sin otro PUT ni DELETE. Tras respuesta PUT perdida intenta observar; errores/abort/deadline/mismatch siguen inciertos. Igualdad observada no certifica inmutabilidad remota: el nombre VersionVerified representa el cotejo de identidad, NO acreditación VERSIONESTABLE del proveedor. Reconciliar jamás confirma ni libera bytes/slot. No recuperación automática de autoridad expirada.

5. **S3 candidato:** PUT verifica bytes/digest esperados antes de emitir SDK y consulta configuración resuelta maxAttempts===1; configuración ausente/inconclusa/retries opacos bloquea. Sigue IfNoneMatch y sin multipart. CAS durable previo al PUT tiene TOCTOU y **no es fencing remoto**. La clase sigue siendo candidato inyectable para pruebas; ninguna factory/DI se habilita. No hay forma disponible de acreditar todos los writers terminados. Por ello deleteExact ahora devuelve incertidumbre **sin enviar DeleteObject**, aun con VersionId: borrar versión corriente podría reabrir clave a PUT tardío. Ni rechazo scanner ni HEAD404/abort/lease provocan cleanup físico. acknowledge2B conserva íntegra su barrera real, sin bypass nuevo.

## Incrementos bloqueados explícitamente

**ConfirmaciónBD2D NO implementada como vía exitosa:** validación estructural2C continúa unsupported; faltan scanner real y capacidades provider acreditadas. Por tanto no se fabrica evidencia ni se añade constructor runtime de aprobación. Intenciones2D son rechazadas por recordReceived/finalize legacy incluso si se pasa una fixture clean o allWritersEnded true. La confirmación futura deberá exigir identidad de versión exacta, expectativas completas, validación estructural integral acreditada, scanner limpio ligado a digest/versión/motor/política, capacidad de versión estable acreditada y CAS/autorización actuales. No basta MIME/firma/metadata, booleans declarativos ni configurar MinIO. Las vías históricas2B conservan su frontera interna de confianza para pruebas anteriores, no se acreditan ni habilitan como alternativa productiva.

VERSIONESTABLE y TERMINACIONFISICA son conceptos separados: este incremento persiste cotejo de versión pero NO certifica ninguno. No se modifica el CHECK LISTO antiguo para fingir fin de writers; no hace falta relajar schema mientras confirmación2D está bloqueada. No hay adaptación operativa de scanner/descarga/transportes, certificación de inmutabilidad, barrera remota, enumeración de versiones ni terminación física. Las factories local y S3 siguen rechazando siempre. Ningún flag permite abrirlas. Sin cuota doble: toda incertidumbre mantiene reserva inicial5MiB y slot; solo ack2B futuro con prueba real podría liberar una vez.

## Pruebas ejecutadas

### Corrección mínima previa a PostgreSQL (offline)

- Trigger2B de metadata: la relación explícita es `Adjunto.reservaId` (nullable legacy), no igualdad entre PKs. `to_jsonb(OLD)->>'reservaId'` evita resolver un campo inexistente en los otros cuatro tipos de OLD, independientemente de evaluación OR; NULL legacy no enlaza una reserva por coincidencia accidental de id. Se conservan estado, generación, clave, contexto de outbox y captura durable precascada, sin I/O físico.
- Ventana actual: al crear, el marcador pendiente expira a las 24h; al confirmar se establece `confirmadoEn` y `expiraEn = confirmadoEn + 24h` (CHECK actual). Lookup/replay reautoriza acceso actual, no reinicia la ventana. Vencer/reemplazar el marcador no borra reserva, deuda ni clave del objeto. Namespace HMAC de clave por actor/operación, sin recurso en su PK; recurso/contenido/versión se comprueban en scope y un mismatch vigente devuelve conflict, nunca replay. Sin cambio semántico: se corrige la fixture de colisión para usar otra tarea autorizada del mismo espacio; la anterior mezclaba el caso con un rechazo 404 de autorización de otro espacio.
- Pruebas nuevas: inspección SQL y doble de especificación para metadata.id distinto de reserva.id, legacy NULL y otras ramas sin reservaId; doble FIFO para colisión pendiente/confirmada sin mutación de cuota. **No son ejecución de triggers ni evidencia PostgreSQL real.**
- **LISTO2D BLOQUEADA; physical DELETE OFF; liberación sin barrera real bloqueada.** No se redefine ni se fabrica `allWritersEnded=true`. Pendientes: pruebas autorizadas con PostgreSQL real de triggers/cascadas/rollback/locks y acreditación de proveedor, estructura/scanner y barrera física real. No nuevos endpoints ni contrato público.

Verificación exclusiva de esta corrección (no sustituye resultados históricos2D):
```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/adjuntos/infrastructure/capture-trigger-offline.spec.ts src/adjuntos/infrastructure/persistence.spec.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/prisma/build/index.js validate
node node_modules/eslint/bin/eslint.js src/adjuntos/infrastructure/capture-trigger-offline.spec.ts src/adjuntos/infrastructure/persistence.spec.ts
git diff --check
```
Resultado: **44/44 PASS, dos suites**; tsc, Prisma validate, lint focal y diffcheck PASS (avisos LF/CRLF previos). Sin pretest/ensure-pg ni suite global. Archivos de esta corrección: migración offline2B, persistence.spec.ts, nuevo capture-trigger-offline.spec.ts y esta nota; todo lo demás dirty2A–2D se preserva.

Desde `Backend-SamProject/`, comandos finales:

```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/adjuntos/application/upload-intent.spec.ts src/adjuntos/infrastructure/persistence.spec.ts src/adjuntos/infrastructure/s3-private-storage.spec.ts src/adjuntos/application/block2c.spec.ts src/adjuntos/domain/attachment.spec.ts src/infraestructura/repositorios/historial-atomicidad.spec.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/prisma/build/index.js validate
node node_modules/eslint/bin/eslint.js src/adjuntos/application/upload-intent.ts src/adjuntos/application/upload-intent.spec.ts src/adjuntos/application/ports.ts src/adjuntos/infrastructure/prisma-attachments.repository.ts src/adjuntos/infrastructure/persistence.spec.ts src/adjuntos/infrastructure/idempotency-hmac.ts src/adjuntos/infrastructure/s3-private-storage.ts src/adjuntos/infrastructure/s3-private-storage.spec.ts
git diff --check
```

**143/143 PASS, seis suites**, tsc proyecto, Prisma validate y lint focal PASS. Diffcheck PASS con avisos LF/CRLF de archivos previamente dirty. Pases previos:67/67 tres suites y142/142 seis suites; último pase añade verificación de versión PUT exacta. Ningún npmtest/pretest/ensure-pg ni suite global.

Cobertura: PUT perdido→observación invocable sin segundo PUT; mismatch digest/tamaño/versión y metadata S3 existente; replay contenido/HMAC/namespace distinto antes de red; maxAttempts opaco; binding/generación obsoleta/marker expirado/autorización revocada; rollback tras INSERT y tras UPDATE de evidencia; rechazo explícito de bypass de estructura/provider/scanner aun con clean fixture; supervivencia tras captura/cascada y writersended falso/bytes/slot retenidos; deleteExact nunca toca red (no reabre clave ante PUT tardío). Casos2B de rollback metadata/auditoría/ledger y ack con barrera se reejecutaron, no se sustituyeron.

**Límites de evidencia:** dobles FIFO/SDK no ejecutan SQL, triggers, locks, constraints, concurrencia PG, proveedor ni PUT tardío real. La prueba de borrado demuestra rechazo antes del SDK, no una barrera remota. Prisma validate no valida semántica SQL. Revisar/aprobar migración y probar PG/proveedor reales antes de despliegue autorizado. No apply/generate/install ni servicios. Cargas/§16.8 OFF. Entrega parcial para revisión: detenerse, no conectar candidato a runtime.
