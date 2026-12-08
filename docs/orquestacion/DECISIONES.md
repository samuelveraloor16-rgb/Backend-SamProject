# Decisiones Backend — B1-a acotado

## 2026-12-07 — CLI focal, sin nueva arquitectura

- Sustituir nombres libres por números 1–5 mapeados a capacidades existentes, sin preselección ni ampliar autoridad; reintentar sólo errores de selección anteriores a persistencia.
- No fusionar campos de paste ni revelar mensajes arbitrarios de errores. Mantener VERIFICADO, autorización independiente, contraseña exacta y confirmación TOTP obligatoria; URI sólo en archivo privado existente.
- Preparación y confirmación son transacciones separadas: un pendiente no está autorizado. No borrar/revocar cuentas ajenas ni reintentar alta automáticamente; recuperación sólo por custodio con verificación independiente, invalidación y nuevo TOTP. Evidencia agregada y límites en [nota CLI](../CORRECCION_CLI_OPERACION_MVP.md).
- 38 pruebas focales con dobles/seguridad, typecheck/build aislados y lint PASS no acreditan QA manual, coherencia entre clientes ni causa exacta del input histórico no registrado. Sin modificaciones de métricas/negocio, instalaciones ni reinicios.

2026-12-05. Fuentes: G0§11 / PLAN G1§G1.5 y restricción posterior del usuario. No se modifican esas normas ni se añaden RF/endpoints.

- Adoptar sg2 contextual y permisos efímeros de sellado **solo tras reserva durable confirmada exigida por puerto**. WeakMap no sustituye contador persistente; no default RAM ni ledger nonce. Custodia/T1/8raíces/32contadores siguen pendientes de adaptador.
- Representar antirreplay como marca escalar por versión y CAS esperado en el contrato; no convertir array Prisma en máximo ni esconder estado en JSON. Mantener incompatibilidad503 explícita exclusivamente global privada.
- Retirar segundo write503; separar cuota conocida temporal de gate incierto. Rollback doble revierte T2 y conserva gate, sin fingir quemas durables. Cobertura/rollover y presupuestos persistentes no se declaran implementados por helpers.
- Bloquear runners/launcher antes de manifests, secretos, build o conexiones mientras contrato/schema/cliente son incompatibles. NO_OP/plan offline no certifican PG.
- No tocar JWT/workspace, clientes, AppModule/main ni schema/SQL/migraciones. Sin permiso de generación/build ni B1-b inferido. Evidencia completa y limitaciones: [informe B1-a](../B1_A_SEGURIDAD_GLOBAL_OFFLINE.md).
- Saneamiento L1 limitado a correcciones neutrales (import no usado, `let`→`const`, alias de tipo, reasignación local sin uso): 5/23 resueltos. Los18 `require` CommonJS restantes NO se corrigen desactivando `@typescript-eslint/no-require-imports` ni convirtiendo formato/invocación; quedan documentados como residuales a la espera de autorización separada.

## Decisiones posteriores B1-b — solo preparación autorizada

- Derivar ambos clientes privados con una transformación estricta compartida del
  schema principal intacto y fragmento AUTH; no copiar reglas/negocio ni modificar
  migraciones generales. Manifiesto nuevo identifica DDL/clientes, NO SQL aplicado.
- Separar núcleo preparado del bloqueo de acreditación operativa: repos/transacción
  interna ejercitables con dobles, UOW/protocolo/reserva/harness/runner públicos
  bloqueados antes de PG. Sin flag/env/query que autoautorice habilitación.
- Integrar contador AEAD+intención+gate en la MISMA T1; capacidad efímera ligada a
  ella, no segunda T1 que cierre/reabra antes de cifrar. Sin ledger nonce/default
  RAM/callbackretry. Presupuesto conjunto sigue pendiente, por eso entrega parcial.
- Usar kernels de cuotas en repos existentes; no venderlos como admisión exterior
  completa ni convertir slots503 conocidos en permiso de cerrar terminalmente.
  Cobertura/rollover/retención/contabilidad/liberación autorizada siguen por código.
- Aplicar nueva autorización ESLint SOLO CommonJS; TS conserva reglas. Carga CJS
  en spec mediante createRequire Node tipado, comprobada deliberadamente offline.
- Backend entrega [informe B1-b](../B1_B_PERSISTENCIA_AUTH_PREPARACION.md) PARCIAL;
  orquestador no habilita por hashes/tipos/dobles. NTFS bloqueada, PG-local sin
  ratificar, destino/roles/custodia/SQL/ensayo reales requieren permisos propios.

## RECUPERADO — decisiones de continuidad B1-b

- Leer el código actual, no reconstruir bloques desde las ausencias del informe
  histórico. Reusar admisión/conocida/diario/presupuesto/purga A–E ya escritos.
- Separar rechazo conocido PRE T1 de excepción de TX real/ACK incierto. Diario
  permite fin parcial de cierre y pausa temporal por ACK conocido tardío, jamás
  sirve cobertura vencida ni reintenta transacción incierta.12uint64 fijos, no
  diario RAM alternativo ni exactitud durable por paquete.
- Finalizar vuelo de casos sin perder idempotencia servidor sesión→bootstrap;
  negativas301nunca autorizan/evictan otras vigentes. Recuperar posiciones solo
  legítimamente expiradas, sin ventanas/fallos/atrasos/hijo/vuelo vivos. No borrar
  residuos ni diario como recuperación de cuota normal.
- Mantener el DDL como literal candidata: canonicidad UTC/autoconteo convergente,
  NULL failclosed/reserva cierre/purga90d con autoridad independiente verificada.
  Sin parserregex promovido a sintaxisPG ni dobles promovidos a COMMIT/WAL real.
- Snapshots watermark no son cantidad de pasos quemados. Manifiesto coherente y
  clientes aislados23+23 no son habilitación. No tocar principal ni guard503.
- Preparación integral sigue PARCIAL/FAIL por CÓDIGO pendiente en fixture/harness
  (provisión/reservaT1TOTP/composición/política), separado de R operativo. Sin otro
  coordinador/modelo/runner/CLI para ocultarlo. Primero completar eso offline;
  luego permisos independientes de destino NUEVO, perfil durable, SQL literal,
  faults/2procesos/ACK y solo después TLS/browser. [B1-b §8](../B1_B_PERSISTENCIA_AUTH_PREPARACION.md).
