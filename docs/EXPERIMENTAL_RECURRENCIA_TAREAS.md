# Experimento: recurrencia de tareas v1

Extensión opcional de creación/edición RF12 y transición RF14, autorizada como experimento, **sin nuevo RF ni modificación del DERCAS**. Publicar fuentes no despliega endpoints. Requiere revisión/aplicación de la migración y despliegue posterior expresamente autorizado.

## Contrato exacto para clientes

Mismo JWT, permisos y rutas existentes; prefijo `/api/v1`. Sólo miembros actuales del espacio pueden escribir. Proyecto archivado: sólo lectura, escrituras 400. Actor ajeno/revocado: 404; JWT ausente/inválido: 401. No cambia paginación de lecturas.

- `POST /api/v1/proyectos/:proyectoId/tareas` → **201 Tarea**.
- `PATCH /api/v1/tareas/:id` → **200 Tarea**. No cambia estado/proyecto/padre.
- `PATCH /api/v1/tareas/:id/estado` con `{"estado":"HECHA"}` → **200 Tarea original**, nunca la próxima en lugar de la original. También acepta los estados existentes `PENDIENTE` y `EN_CURSO`.
- `GET /api/v1/tareas/:id`, listados existentes de proyecto/bandeja y calendario conservan su contrato; añaden los campos de respuesta indicados abajo. No hay endpoint nuevo ni scheduler.

Campos **opcionales de entrada** de POST/PATCH de principal:

```json
{
  "titulo": "Revisar presupuesto",
  "fechaLimite": "2026-01-31T15:30:00.000Z",
  "recurrencia": "MENSUAL",
  "zonaHoraria": "America/Guayaquil"
}
```

`titulo` sólo es obligatorio en POST; el resto de campos RF12 mantiene sus límites y semántica. `recurrencia`: **`NO_REPETIR | DIARIA | SEMANAL | MENSUAL`**, no admite null. Omitida en POST = `NO_REPETIR`; omitida en PATCH = conservar regla. `zonaHoraria`: string IANA explícita obtenida del dispositivo, máximo 100, no admite null ni offset numérico. Al activar se exige zona válida y fecha límite; al editar una regla activa puede omitirse la zona para conservar la guardada. No hay zona de usuario persistida ni fallback a zona del servidor. No enviar zona cuando la regla efectiva sea `NO_REPETIR` (400).

Las fechas enviadas al configurar/editar una recurrencia activa son instantes ISO8601 completos con `Z` u offset `±HH:mm`; no fechas solas ni horas sin offset. La zona civil es independiente del offset del instante. El backend persiste fechaLimite siguiendo la convención UTC existente en `timestamp(3)`; no se cambian tipos de fechas preexistentes. `fechaLimite:null` exige desactivar en ese mismo PATCH si había recurrencia activa. Una regla activa sin fecha es 400. **Omitir una fecha no editada en PATCH**: enviar explícitamente fechaLimite reinicia las anclas civiles, incluso si coincide con el valor anterior.

Desactivar principal pendiente:

```json
{"recurrencia":"NO_REPETIR"}
```

La respuesta Tarea conserva todos sus campos existentes y añade:

```json
{
  "recurrencia": {
    "frecuencia": "MENSUAL",
    "zonaHoraria": "America/Guayaquil",
    "diaAncla": 31,
    "horaAncla": "10:30:00.000"
  },
  "proximaTareaId": null
}
```

`diaAncla` y `horaAncla` son metadata de **sólo lectura**, no aceptar en payloads. Al no repetir: `{"frecuencia":"NO_REPETIR","zonaHoraria":null,"diaAncla":null,"horaAncla":null}`. `proximaTareaId` es null hasta la primera generación confirmada; después conserva el ID aunque se borre o mueva la próxima (GET puede devolver 404). El cliente puede tratar ambos campos como opcionales para convivir con servidor anterior; ante rechazo/no disponibilidad **no fingir que se guardó la regla**, ni reenviar sin regla silenciosamente. Consultar próxima por GET existente si se necesita mostrarla. No es obligatorio abrirla automáticamente.

Errores 400: frecuencia desconocida/null, zona ausente/inválida, fecha requerida/sin offset, regla en subtarea, propiedades no admitidas o validación RF12 existente. Los errores usan el envelope HTTP existente `statusCode`, `message`, `error`. Los controles de acceso se mantienen antes de revelar detalles. El endpoint `/tareas/:id/subtareas` no acepta campos de recurrencia; PATCH de hija con esos campos también es 400. Cliente antiguo que no envía campos nuevos conserva su funcionamiento.

## Generación y desactivación: semántica por ocurrencia

Al hacer una transición real hacia HECHA se genera **como máximo una** próxima tarea principal ordinaria, PENDIENTE, en el proyecto actual. La próxima copia la configuración para continuar la secuencia cuando se complete a su vez; **no es una serie administrable globalmente**. No hay serieId, cancelación global, fin de serie ni backfill.

- Se avanza **una** fecha desde fechaLimite programada, nunca desde fecha de finalización/ahora. Si quedó atrasada, la próxima también puede quedar vencida. No saltar fechas ni crear varias para ponerse al día.
- Original mantiene estado HECHA/fechaFinalizacion y su historia existente. Repetir HECHA no modifica nada. Reabrir/recompletar registra los eventos actuales pero **no crea otra próxima**, ni siquiera si se borró la próxima anterior.
- Copiar título, descripción, prioridad, etiquetas todavía existentes del mismo espacio y responsable **sólo si continúa siendo miembro actual de ese espacio**, bajo bloqueo. Si perdió membresía, próxima sin responsable. No exigir membresía de proyecto ni copiar/crear membresías o permisos.
- No copiar comentarios, adjuntos, finalización ni historial a la próxima. No copiar subtareas; una principal con hijas usa exactamente la semántica actual de cambio de estado: no completa automáticamente las hijas. La próxima no tiene hijas. RF11/15 y métricas canónicas permanecen intactos; una próxima es una tarea ordinaria nueva y cuenta según las reglas existentes.
- Desactivar sólo afecta a **esa ocurrencia**. Si la original HECHA ya generó otra, la siguiente sigue existiendo con su configuración, sin borrarse ni cambiar historia. La UI debe explicar: **«Para detener próximas repeticiones, desactiva la repetición en la siguiente tarea pendiente»**. Editar la original no reconfigura tareas ya creadas. Si la siguiente también está completada, seguir el enlace hasta la pendiente actual; nunca prometer «detener toda la serie» con PATCH de la original.
- Al desactivar siguiente pendiente, queda tarea ordinaria sin repetición y al completarla no crea más. El historial de las anteriores se conserva. No borrar tareas automáticamente.

## Calendario civil determinista

DIARIA = siguiente día civil; SEMANAL = siete días civiles; MENSUAL = siguiente mes civil, manteniendo hora civil y día ancla original. Fin de mes se limita al último día: 31ene→28feb→31mar (29feb en bisiesto). La regla guarda hora original con milisegundos; un salto DST no altera esa ancla. En hora duplicada elegir el primer instante (offset anterior); en hora inexistente desplazar hacia adelante por la duración del salto, recuperando hora ancla en la siguiente ocurrencia. Ejemplo Nueva York: 07mar2026 02:30→08mar03:30→09mar02:30. Sin librería/dependencia externa, resolución por Intl con zona explícita. Cambiar fecha o zona/frecuencia reinicia anclas; reenviar misma frecuencia/zona sin fecha conserva anclas.

## Atomicidad, persistencia y QA

`prisma/migrations/20261213210000_recurrencia_experimental/migration.sql`: seis columnas aditivas, CHECK de regla y UNIQUE de `recurrenciaOrigenId`/`proximaTareaId`; **pendiente en producción**. IDs escalares sin FK nueva para no impedir borrados/cascadas RF09 ni borrar ocurrencias por eliminar el origen. La unicidad de origen en la próxima protege DB; el marcador persistente en la original evita regenerar incluso tras borrar la próxima. No se permite editar ninguno por API.

Se reutiliza lock de proyecto y `FOR UPDATE` de tarea, revalidación transaccional de actor/archivo, evento de finalización y auditoría actuales. Estado, fechaFinalizacion, evento, auditoría, próxima, etiquetas y marcador confirman o revierten juntos. Reintentos HTTP/reapertura no duplican. No egreso IA/SMTP/push durante QA; se conserva el encolado transaccional de asignación existente, sin proveedor externo.

Pruebas: `src/dominio/tareas/recurrencia.spec.ts` (calendario), `src/interfaces/http/tareas.recurrencia.spec.ts` (JWT/DTO con servicio doble), extensión de `src/aplicacion/tareas/tareas.service.spec.ts` (puertos dobles), `test/integration/recurrencia-pg.spec.ts` (PostgreSQL real opt-in). QA exige URL y directorio explícitos, puerto55433, usuario `qa_sam_isolated`, BD `sam_rfqa_push`, systemIdentifier `7718055417743005888`; clona sólo estructura en esquema aleatorio propio, con tipos/FKs locales y sin copiar datos. Aplica ahí la migración revisable, usa dos clientes/pools distintos, commits y UNIQUE reales, fallo SQL de próxima con rollback del conjunto, replay/reapertura, eliminación de próxima, revocación, filtrado de etiquetas, subtareas/contabilidad, archivo/acceso y cascada de proyecto preservando eventos. Elimina exclusivamente su esquema y cierra pools. No acredita despliegue, UI física ni auditoría general.

Verificación del 13/12/2026: **9 suites / 81 pruebas PASS, cero omitidas**, incluida la prueba PostgreSQL real descrita (el resto son unitarias/HTTP con dobles). Typecheck, compilación del grafo focal y ESLint focal PASS. QA iniciada exclusivamente para estas pruebas y detenida con éxito; ausencia posterior de listener55433 y pidfile verificada. No se ejecutó cadena migratoria completa desde cero ni suite global; sus bloqueos preexistentes (cliente pg-local/fixtures IA) no se corrigen en este experimento. Migración productiva, despliegue y aceptación física permanecen pendientes.
