# Módulo 15 — Bloque 2A: persistencia y puertos internos

2026-11-27. Base preservada: historial publicado `2482d92`. **NO API DE ADJUNTOS IMPLEMENTADA. Cargas productivas OFF.** Sin módulos Nest registrados ni cambios a writers de historial, métricas, clientes o endpoints existentes. Diseño histórico en MODULO15_DISENO_CONTRACTUAL.md se conserva; el delta aprobado v1.14 §16 y este informe describen este bloque.

## Archivos exactos

- `prisma/schema.prisma`: Adjunto expansivo (url opcional, vínculo nullable exclusivo a reserva); enum privado, ReservaAdjunto, LedgerAdjuntosEspacio, LedgerAdjuntosTarea, IdempotenciaAdjunto, OrdenEliminarAdjunto.
- `prisma/migrations/20261127193000_adjuntos_bloque2a_offline/migration.sql`: borrador migración **sin aplicar**, tablas, CHECK e índices.
- `src/adjuntos/domain/attachment.ts`: funciones puras, tipos e invariantes.
- `src/adjuntos/domain/attachment.spec.ts`: 11 pruebas focales.
- `src/adjuntos/application/ports.ts`: interfaces únicamente, no implementaciones ni mocks runtime.
- `docs/MODULO15_ADJUNTOS_BLOQUE2A.md`: este informe.
- Fuera del backend, único cambio permitido: `docs/orquestacion/CONTRATO_API.md`, delta mínimo aprobado v1.14 §16; sin alterar cursorhistorial publicado.

## Decisiones e invariantes implementadas

Reserva lógica 5 MiB y slot antes I/O; cuota workspace 100 MiB y 10 slots/tarea. La función pura convierte máximo a tamaño real (no suma ambos); limpieza pendiente conserva bytes/slot hasta ausencia acreditada Y fin de todos los escritores. Límites exactos/+1 comprobados; BigInt evita overflow JS de Int64, PostgreSQL BIGINT limita almacenamiento. CHECK numéricos locales no acreditan sumas entre filas.

Reserva independiente de Adjunto y sin FK a tarea/proyecto/autor/espacio conserva siempre clave opaca y contexto mínimo incluso tras cascadas existentes. FK Adjunto→reserva RESTRICT impide eliminar reserva referenciada, pero NO bloquea borrar Adjunto. Esta es la alternativa de **clave durable en reserva independiente**, no la alternativa de modificar/bloquear writers actuales. Una cascada puede dejar reserva sin Adjunto y sin orden; no pierde clave ni capacidad contabilizada. El futuro capturador/reconciliador deberá detectar y resolver ese caso; no hay limpieza automática prometida. Órdenes/ledger/marcadores sin FK destructivas. No copiar datos personales libres ni detalles de historial.

Legacy conserva URL y reserva null, sin backfill, descarga, promoción o exposición nueva; nuevos registros deben usar reserva y no URL. Este último protocolo de escritura y la exclusión legacy en respuestas requieren adaptador futuro: no hay endpoint nuevo. SQL exige al menos URL legacy o reserva; no demuestra procedencia histórica por sí solo.

Máquina CUARENTENA→ANALIZANDO→LISTO solo con evidencia limpia de digest/versión finales exactos, motor/política identificados. Infectado/desconocido/indisponible rechazan; transición a eliminación incrementa generación y no resucita. Claim incrementa fence acotado Int64. Lease 120 s renovable no demuestra fin I/O; ack stale/duplicado/ausencia incierta falla sin liberar. CHECK LISTO exige evidencia/campos/tamaño/fin I/O y timestamps de liberación coherentes. CHECK no demuestra que scanner sea real ni generación monotónica: eso necesita CAS y evidencia del adaptador.

Scope replay actor/operación/recurso/contenido/namespace versionado; 24 h desde commit BD en contrato/SQL. La función decide replay/conflicto/en curso/vencido; no autoriza, firma ni persiste. Se requiere HMAC con secreto configurable servidor, no clave cliente en claro ni secreto fijo. Eliminar marcador nunca elimina deuda/reserva. Claves storage servidor únicas por intento, inmutables/no-clobber; puertos representan resultados presente/ausente confirmado/incierto y cancelación/fin I/O tardío.

Nombre Unicode hasta180 puntos sin controles/separadores; función probada. Multipart aprobado un archivo/sin campos, overhead64KiB, headers8KiB/boundary70 y cursor adjuntos2048 quedan **especificados, sin parser/endpoints implementados**. Ingesta60s especificada; lease120s puro; backoff1min→1h puro sin descarte. Alarma24h y operación manual desarrollo/supervisada producción no activas.

## Evidencia local y límites

- Jest DIRECTO `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/adjuntos/domain/attachment.spec.ts`: **11/11 PASS**. No npm test/pretest/ensure-pg.
- `tsc --noEmit --target ES2023 --module commonjs --strict --skipLibCheck` sobre los tres archivos nuevos TS: PASS.
- ESLint focal sobre los mismos tres archivos: PASS.
- `node node_modules/prisma/build/index.js validate`: schema válido; sin conexión/consulta SQL, generate ni migración aplicada.
- `git diff --check`: PASS (aviso Git de conversión LF→CRLF no es error).
- SQL revisado textualmente: CHECK, FK, nombres/tablas/índices alineados con schema. **No evidencia de ejecución SQL ni concurrencia**, ni regresión global. Ninguna suite completa/servicio/BD real/install/Git write.

## Pendientes y gates obligatorios

Repositorios transaccionales SQL reales: locks ordenados, ledger SUM/slots, dedup/HMAC, replay con autorización actual, CAS, release-once, rollback de evento/outbox/reserva y consistencia del contexto. Probar carreras/cascadas con PostgreSQL real antes de habilitar. Estados/fence/clave inmutable no son garantía contra updates SQL arbitrarios; CHECK no acredita monotonicidad. Futuro driver debe convertir BigInt sin pérdida y jamás serializarlo/keys en payload público.

Storage local privado **solo desarrollo**, sustituible por puerto, todavía no implementado; no rutas públicas/URLs cliente. Faltan filesystem/S3, no-clobber real, barreras de cancelación y prueba ausencia, scanner real aislado/política PDF/imágenes y evidencia final; fake solo tests nunca seguridad. Faltan processor/workers/reconciliador, alertas24h, supervisión y retención operacional. Nada registrado en scheduler. Faltan endpoints, parser multipart, descarga autenticada, cuotas concurrentes, dedup real, permisos y auditoría mínima atómica. Ningún writer actual se adaptó a captura pre-cascada.

Migración offline requiere revisión/aprobación, aplicación controlada y pruebas SQL reales/compatibilidad antes de uso; no rollback destructivo sobre deuda. §16.8 continúa OFF aunque un flag cambiase; este bloque no es producción ni completa RF34/AdminWeb.
