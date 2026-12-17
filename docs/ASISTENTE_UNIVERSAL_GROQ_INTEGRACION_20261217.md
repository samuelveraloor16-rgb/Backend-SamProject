# Integración Groq en el asistente universal — 17/12/2026

## Resultado de código

- El fallback opcional se integra dentro de `POST /api/v1/asistente/universal/consultas`.
- La ruta histórica `POST /proyectos/:id/asistente/consultas` de Groq ya no se monta
  en el módulo privado. El módulo protegido publica únicamente los endpoints de
  consentimiento y registra el adaptador para el motor universal.
- La resolución local conserva prioridad y cero egreso. Solo una pregunta no
  catalogada, representable por las cinco tools y con un único proyecto efectivo,
  es elegible. No se delegan agregaciones de varios proyectos, TAREA ni MI_DIA.
- Se reutilizan `ProveedorGroqChat`, `TransporteGroqHttps`, el presupuesto
  `CUOTA_EXTERNA`, cuarentena/fencing y consentimiento existente. No se crea cuota,
  ledger, conversación ni idempotencia paralelos.
- JWT/contexto/flag/consentimiento/gate se verifican antes de admitir el fallback,
  antes de cada despacho y antes de liberar. El bloqueo transaccional del
  consentimiento permanece inmediatamente antes del transporte. Reserva externa
  sin envío se cancela; tras intento de envío un fallo queda incierto.
- La fase final ofrece IDs canónicos enumerados en JSON Schema. El backend los
  traduce a referencias exactas y mantiene parser y renderer17A como autoridad.
  No se admite prosa factual, rutas inventadas, duplicados ni reparación.

## Validación ejecutada

- `fallback-universal-seleccion.spec.ts`: 2 PASS.
- `proveedor-groq-referencias-canonicas.spec.ts`: 2 PASS.
- `asistente-groq-interno.module.spec.ts` y `registro-groq-privado.spec.ts`: PASS
  en la corrida focal conjunta.
- Caso focal HTTP universal de cuota/idempotencia/continuidad: 1 PASS, 28 omitidos.
- ESLint focal de los archivos modificados: PASS.
- Typecheck focal de los ocho archivos productivos modificados: PASS.
- El primer typecheck/build general quedó bloqueado por el cliente Prisma generado
  ausente `.artifacts/operacion-global-pg-local-prisma/client`. Se ejecutó su generador
  local existente (schema validado, sin DB ni migración); después typecheck general,
  `nest build` y build aislado `.artifacts/groq-cierre` finalizaron PASS.
- Diagnóstico de custodia: `CUSTODIA_METADATOS_OK_SIN_CREAR_LEER_NI_DPAPI`.
- El preflight del host fijo fue denegado porque este worktree no contiene su sandbox
  fijo `.expo-go-sandbox-b679e217`; no se copió la custodia/sandbox privada de otro
  checkout, no se leyó secreto y no se inició Nest ni un listener.

No se repitieron suites históricas, no hubo migración, red al proveedor, lectura de
DPAPI, clave, SMTP ni datos reales. Los tres untracked preexistentes se preservaron.

## Estado operativo y decisión

**Fallback Groq OFF.** No se ejecutó el único ensayo remoto sintético: aunque build y
metadatos de custodia pasaron, el host fijo no acreditó su sandbox en este worktree.
No se debe activar hasta resolver esa precondición sin copiar/mover secretos y
completar una única consulta sintética no resoluble localmente con concurrencia1 y
límites Free vigentes. Cualquier fallo o ambigüedad mantiene OFF, sin segundo intento
automático.
