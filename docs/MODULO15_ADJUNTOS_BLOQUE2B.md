# Módulo 15 — Bloque 2B: persistencia transaccional interna

2026-11-27. **Cargas OFF. Sin API nueva, DI, worker, storage ni scanner. No desplegar estos escritores sobre una BD sin el esquema 2A/2B previamente aprobado/aplicado.** Este trabajo no aplicó migraciones ni abrió PostgreSQL. Preserva el dominio, informe y migración offline 2A; no rehace el historial publicado ni modifica contrato, clientes, dependencias o RF22.

## Archivos de este bloque (rutas relativas al backend)

Nuevos:
- `src/adjuntos/infrastructure/idempotency-hmac.ts`
- `src/adjuntos/infrastructure/transaction-helpers.ts`
- `src/adjuntos/infrastructure/prisma-attachments.repository.ts`
- `src/adjuntos/infrastructure/prisma-deletions.repository.ts`
- `src/adjuntos/infrastructure/persistence.spec.ts`
- `prisma/migrations/20261127203000_adjuntos_bloque2b_offline/migration.sql`
- `docs/MODULO15_ADJUNTOS_BLOQUE2B.md`

Modificados:
- `src/adjuntos/application/ports.ts`: id de reserva, recepción interna/renovación y barrera explícita de todos los escritores en ack.
- `src/infraestructura/repositorios/prisma-historial-append.ts`: escritor ADJUNTO tipado en el **mismo** journal y fence general 151613; no nuevo historial.
- `src/infraestructura/repositorios/prisma-tarea.repository.ts`: captura pre-cascada en la TX existente.
- `src/infraestructura/repositorios/prisma-proyecto.repository.ts`: captura pre-cascada en la TX existente.
- `src/infraestructura/repositorios/historial-atomicidad.spec.ts`: adaptación del doble y tres casos nuevos para escritores reales.
- `prisma/schema.prisma`: únicamente índices actorId/tareaId de reservas, declarados en la nueva migración. No cambio destructivo de 2A.

## Matriz de operaciones

| Operación | Implementación local | Límites / bloqueo runtime |
|---|---|---|
| Reserva POST | TX, autorización actual, máximo 5 MiB + slot antes de IO, 100 MiB/espacio y 10/tarea | Sin ruta ni ingesta. Requiere esquema offline y SQL real validado |
| Recepción | Reautoriza y CAS vigente; 5 MiB se sustituye por bytes reales, no se suma; metadata + marcador + auditoría atómicos | Evidencia interna de objeto inmutable y todos los escritores terminados; ningún adaptador la produce hoy |
| Promoción | CAS, lease BD, versión/digest exactos y motor/política; fail-closed a tombstone/outbox si scan no limpio | No scanner. Fixtures de evidencia solo en pruebas; no certifican seguridad |
| Renovación upload | Solo autoridad vigente, sin acreditar fin IO | No temporizador automático ni recuperación de upload expirado; capturador interno puede ordenar limpieza |
| Idempotencia | HMAC server inyectado sin secreto por defecto; namespace/actor/op/recurso/contenido persistidos; pendiente/conflicto/replay/vencido explícitos | Futuro transporte calcula huella de bytes completos y construye respuesta allowlist; repo no es DTO HTTP |
| DELETE adjunto interno | Autor/admin actuales, archivo y visibilidad; tombstone/fence + orden + evento + marcador en una TX | No endpoint. Replay válido reautoriza aunque metadata haya sido borrada físicamente; padres eliminados siguen 404 |
| DELETE tarea/subtarea | Escritor existente captura toda la familia permitida (un nivel de subtareas), incluyendo intentos invisibles, antes de cascada | Necesita esquema nuevo antes de desplegar; no promesa de concurrencia SQL acreditada |
| DELETE proyecto | Escritor existente captura reservas de tareas/hijas antes de cascada, junto a historial general previo | Misma condición de despliegue; Bandeja no eliminable se preserva |
| DELETE usuario/espacio | No hay API/escritor de borrado de estas entidades en los repositorios actuales | Migración añade guardas que **rechazan** borrado con reservas sin captura. No implementa baja de cuenta/espacio ni simula auditoría de una operación inexistente |
| DELETE SQL directo/metadata | Guardas offline exigen tombstone y orden con clave/contexto/generación antes de borrar | No hacen IO ni toman ledger después de locks de padres. Sin ejecutar triggers en BD real, no se afirma protección runtime demostrada |
| Claim/renew/retry/ack | Reloj BD, fence monotónico de orden, lease120s; retry acotado1min–1h sin descarte; ack CAS + barrera todos los escritores + ausencia exacta libera una vez | Solo repositorio; no worker/scheduler/alerta24h/lector de trabajo para storage. Puede haber contención/head-of-line, no se promete rendimiento paralelo |

## Protocolo y decisiones

Todas las sentencias nuevas usan SQL parametrizado/`Prisma.sql` y `Prisma.TransactionClient`; sin `$queryRawUnsafe`, IO ni generación de cliente. Las consultas iniciales son pistas, no autoridad. Se bloquea ledger workspace independiente → proyectos en orden → tareas en orden → reservas/marcadores/órdenes. La autorización se revalida bajo locks; no se consulta capacidad hasta autorizar. Falta de cuota produce conflicto409 indistinguible. BigInt permanece interno y no se convierte a Number excepto bytes **ya validados <=5 MiB**, para metadata/JSON de auditoría; claves, digest, versión y BigInt no se serializan públicamente.

Los escritores existentes usan proyecto antes de tarea y usuario/membresía. DELETE tarea adquiere proyecto exclusivo antes de familia ordenada: impide altas/movimientos mientras toma locks de padre/hijas sin invertir su orden. DELETE proyecto también bloquea el proyecto exclusivo. El capturador llamado desde ambos usa **el mismo TransactionClient**, no su wrapper standalone. Ambos conservan append general previo al DELETE y no escriben EventoFinalizacionTarea. La finalización y el borrado de adjuntos toman ledger antes de padres; el procesador físico solo requiere ledger/reserva/orden durable, incluso sin padres. El append usa el mismo fence compartido de historial, cuyo lector mantiene su protocolo existente.

Marcadores ausentes se serializan además con advisory lock transaccional de actor/op/HMAC, después de contexto: evita que dos recursos de espacios distintos sobrescriban simultáneamente una misma intención. Posibles colisiones de hash solo añaden contención. Expirar/reemplazar el marcador no borra deuda, no asume que IO acabó y genera siempre UUID/key distintos; la reserva antigua permanece contabilizada. Ventana24h ligada al instante de confirmación BD escrito en la transacción de aceptación; no se usa reloj cliente ni caché. No se ha medido diferencia respecto al instante físico de COMMIT.

Tombstone incrementa generación y fence; ningún finalize tardío lo revierte. Orden copia clave/versión privada antes de cascada, aun sin Adjunto visible. Se conserva capacidad hasta ausencia inequívoca y barrera acreditada de **todos** los puts tardíos; lease vencido/cancelación solicitada no son prueba. Acknowledge requiere claim vigente, libera ledger/slot una sola vez, completa orden, elimina metadata y escribe evento SISTEMA atómicamente. Reintentos y replay no duplican trabajo ni decrementos. Reservas/keys durables no tienen purga; la migración impide borrarlas y cambiar identidad o retroceder generación/fence. Ledger/órdenes no tienen FK destructivas a espacios.

Las guardas SQL son defensa fail-closed para escritores sin adaptar, **no un sustituto de la captura transaccional**. Para usuarios/espacios no se inventó un writer/endpoint; una futura operación deberá capturar todos sus intentos bajo el mismo orden y TX antes de borrar. No se libera deuda por eliminar padres. Metadata legacy sin reserva no se descarga, promueve ni convierte en clave. No se atribuyen garantías frente a superusuario que deshabilite triggers o escrituras SQL arbitrarias en ledgers.

## Evidencia local de esta ejecución

Desde `Backend-SamProject/`, sin npm test/pretest/ensure-pg:

```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/adjuntos/infrastructure/persistence.spec.ts src/infraestructura/repositorios/historial-atomicidad.spec.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/prisma/build/index.js validate
node node_modules/eslint/bin/eslint.js src/adjuntos/infrastructure/*.ts src/adjuntos/application/ports.ts src/infraestructura/repositorios/prisma-historial-append.ts src/infraestructura/repositorios/prisma-tarea.repository.ts src/infraestructura/repositorios/prisma-proyecto.repository.ts src/infraestructura/repositorios/historial-atomicidad.spec.ts
git diff --check
```

Resultado final: Jest **67/67, dos suites** (30 persistencia; 37 historial/escritores, incluidos tres nuevos). Typecheck del proyecto completo, Prisma validate y ESLint focal: PASS. Diff check: PASS (avisos LF/CRLF no son errores). Un primer pase detectó un error en el dispatcher del doble histórico (Array.values confundido con Prisma.Sql.values) y un import no usado; ambos corregidos antes de esta evidencia final. No se atribuyen aquí pruebas viejas no ejecutadas de dominio 2A.

Recuperación tras interrupción por cuota del proveedor: se inspeccionó `git status --short` y se preservaron todos los archivos anteriores de 2A y 2B, sin reimplementarlos. Se volvieron a ejecutar los cinco comandos anteriores: Jest **67/67 PASS** (10,028 s), tsc, Prisma validate, ESLint focal y diff check sin errores. Esta recuperación no habilitó cargas ni aplicó SQL; tampoco modificó contrato, dependencias o clientes.

Los dobles modelan rollback, cuotas, identidad, expiración con IO activo, programación FIFO de carreras finalize/delete, stale ack/lease, release-once, cascadas de hijos y supervivencia sin padres. **FIFO NO demuestra locks, concurrencia real, SQL, triggers, FKs ni ausencia de deadlocks PostgreSQL.** Prisma validate valida schema, no ejecuta ni valida semánticamente las funciones SQL de la migración. No suite completa, instalación, BD real, migrate/generate, AppModule, HTTP, malware, filesystem/S3, Git add/commit/push.

## Pendientes antes de habilitar

Revisión/aprobación y pruebas PostgreSQL reales de ambas migraciones, guardas, locks/carreras y compatibilidad de escritores existentes; aplicación controlada previa al despliegue. No instalar este código sobre esquema viejo esperando que una flag compense tablas ausentes. Faltan almacenamiento privado/no-clobber/versionado, evidencia real de cancel-and-settle y ausencia exacta, scanner aislado y política de formatos, lectura privada de trabajo/servicio de orquestación, workers/reconciliador/alertas, límites multipart y transporte, serializadores allowlist y snapshot de replay HTTP, descargas autenticadas y gate operacional. Secret HMAC debe inyectarse desde configuración servidor al futuro adaptador, nunca desde cliente. El repositorio acepta scopes/evidencias internos, no valida un supuesto payload público de scanner. §16.8 sigue OFF; ningún flag aislado acredita seguridad ni operación.
