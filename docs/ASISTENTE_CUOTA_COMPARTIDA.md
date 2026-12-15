# Cuota compartida del asistente — 2026-12-15

**Precedencia posterior:** `ASISTENTE_UNIVERSAL_API.md` sustituye la ventana UTC
por zona configurada/ventanas persistentes y añade resultado idempotente durable
recuperable ante commit incierto, también en las fábricas históricas. Este informe
conserva la evidencia de `4b4c9c9`; no describe por sí solo la API nueva ni despliegue.

## Alcance

Diez consultas por usuario y día calendario UTC, compartidas entre dispositivos,
proyectos y las composiciones existentes B1/legacy, local determinista, proveedor
local y remoto. No se añade endpoint universal, cliente móvil, despliegue ni
habilitación de Groq. Los gates y el transporte externo permanecen sin activar.

## Contrato conservado

- `POST /api/v1/proyectos/:id/asistente/consultas`: `{pregunta}` → 200 `{respuesta}`.
- `GET /api/v1/asistente/consumo`: mismo DTO y autorización propia; muestra el
  mismo contador común, incluidas unidades temporalmente reservadas. No cobra.
- 429 de cuota confirmada conserva envelope y `Retry-After` hasta medianoche UTC.
  Un fallo no verificable devuelve 503, nunca acceso ilimitado.
- Orientación/aclaración no admitida sigue siendo gratuita. Una consulta compuesta
  cobra una unidad, no una por herramienta. Permisos, flag y revalidaciones siguen
  siendo obligatorios. El consentimiento versionado se exige solo para egreso
  externo, conforme a la precedencia ya publicada; no hay aceptación automática.

## Reserva, confirmación y liberación

`PrismaCuotaReservas` usa el contador existente `cuotas_asistente_diarias` y un
ledger de UUID emitidos por el servidor, vinculados a usuario/día original.
Admisión, finalización y recuperación usan locks PostgreSQL en orden común,
reloj de BD, transacciones cortas, timeouts y commit durable. No hay mutex de
proceso ni transacción abierta durante el proveedor.

La reserva incrementa provisionalmente el contador, hasta diez. Se confirma
únicamente tras resultado válido y revalidado; un fallo técnico libera esa reserva
identificada una sola vez. Una reserva liberada/caducada no puede confirmarse
tardíamente. Un UUID ajeno no puede devolver crédito. La lectura propia y la
siguiente admisión recuperan reservas abandonadas vencidas. El lease es de 30 s;
el deadline aplicativo existente sigue siendo de 15 s, sin ampliación.

Un resultado incierto del commit no permite publicar la respuesta ni compensar
a ciegas. Puede permanecer una reserva temporal hasta recuperación; una
confirmación durable incierta puede estar cargada. 503 no es una garantía de
ausencia instantánea de efectos ante fallo de comunicación con la BD. No se
reintenta automáticamente una consulta ni se devuelve una unidad confirmada.

Los presupuestos de tokens/rates conservan su política conservadora independiente:
un error sin usage acreditado no inventa tokens ni libera presupuesto remoto.
Las composiciones usan `CUOTA_EXTERNA` al reservar tokens para evitar un segundo
incremento de consultas. El puerto primitivo 17C de incremento se conserva para
compatibilidad interna, pero no es la admisión de las fábricas HTTP actualizadas.

La migración fuente `20261215000000_cuota_reservas_locales` añade solo el ledger;
raw SQL no requiere generar otro cliente Prisma. No aplicada en BD operativa.
Desplegar estas fuentes sin aplicar antes la migración en una etapa autorizada
fallaría cerrado; esta entrega no autoriza ni realiza ese despliegue.

## Regresión y evidencia

Se conservaron las preguntas, los casos de autorización y las aserciones de
cuota, sin cambiar catálogo, renderer ni política de alcance. Causas verificadas:

1. El doble SQL antiguo no reconocía reloj, ledger, finalización ni recuperación;
   convertía esas consultas válidas en 503. Ahora modela esas operaciones.
2. El bloqueo remoto provisional impedía integrar la reserva; ahora todas las
   ramas usan el ledger y el presupuesto remoto no cobra de nuevo.
3. Faltaban listados y conteos físicos en dobles. También había expectativas
   anteriores de consentimiento local, textos y zona UTC que no correspondían
   al contrato/catálogo ya publicados. Se verifican los datos y la cuota actuales;
   la prueba de ventanas indica UTC explícitamente. No se cambió el motor.
4. B1 y proveedor local explícito no transfieren datos externamente: ya pueden
   alcanzar el motor OFF/local y liberar cuota ante su fallo; no aceptan por ello
   consentimiento externo. La composición remota conserva sus controles propios.

Validaciones en runtime privado protegido, sin reinstalación:

- Híbrido HTTP y frontera: **385/385** pruebas Jest aprobadas.
- Módulo B1: **22/22** aprobadas; proveedor OFF real, JWT/guardas reales,
  driver SQL doble, sin transacción durante proveedor y con liberación.
- Admisión de reservas: **7/7** aprobadas.
- PostgreSQL real sintético: **6/6** aprobadas en una corrida y el caso nuevo de
  tres fábricas **1 aprobado/6 omitidos** en la corrida focal posterior. Son siete
  casos distintos acreditados, no una afirmación de suite completa final 7/7.
  Carrera real de 24 reservas/dos instancias: exactamente 10 admitidas y 14
  rechazos de cuota; aislamiento, idempotencia, UTC, lease, lectura común y cargo
  único. Las tres fábricas usan ledger PG real; proveedor y presupuesto remoto
  son **dobles**, no una prueba de Groq, tokens externos ni entrega física.
- Typecheck focal y ESLint de los archivos de cuota aprobados. El typecheck
  general detectó clientes Prisma generados de operación-global ausentes en este
  sandbox; no se generaron ni se intervinieron esos módulos ajenos.
- Resúmenes stdout/stderr y exit del QA conservados privadamente; clúster
  sintético detenido en cada corrida. No se publican rutas privadas ni artefactos.

Las primeras dos corridas históricas con exit0 perdieron stderr: no se les
atribuye conteo ni cobertura recuperada.
