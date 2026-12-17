# Asistente universal — contrato para frontend

Versión: `universal-v1`, actualización 17/12/2026. El payload público no cambia.
Requiere la migración fuente `20261215120000_asistente_universal_durable`, posterior
a `20261215000000_cuota_reservas_locales`. La migración nueva se aplicó únicamente
en PostgreSQL QA sintético aislado. No ejecutar migraciones operativas como parte
de esta entrega. No hay cambios móviles, inferencias Groq, SMTP ni activación de
otros módulos pausados. El módulo universal está registrado en AppModule. Un host
servidor protegido puede añadir interpretación Groq como fallback del mismo POST;
fuera de ese host el registro y el egreso permanecen OFF.

## Autenticación y transporte

Base `/api/v1`. Todas las rutas requieren el JWT ordinario vigente de SamProject.
Sin super-admin ni permisos de plataforma. El servidor revalida identidad,
membresía por espacio, existencia, flag `asistenteActivo`, relaciones consultadas
y alcance antes de devolver datos, también en replay e historial. Los roles no
confieren acceso a espacios ajenos. Respuestas `Cache-Control: private, no-store`.
La interfaz debe presentar texto plano, nunca interpretar la respuesta como HTML.

## POST `/asistente/universal/consultas`

Cabeceras: `Authorization: Bearer …`, `Content-Type: application/json`,
**`Idempotency-Key: <UUID v4 minúsculo>` obligatorio**. La clave la genera el
cliente una sola vez por intención; se conserva con el payload exacto hasta
resolver su resultado. No sustituirla tras timeout/503/202.

Primera consulta:

```json
{"pregunta":"avance","vista":{"tipo":"PROYECTO","id":"proyecto_1"}}
```

Siguiente turno, usando exclusivamente identificador/revisión devueltos:

```json
{"pregunta":"y las tareas pendientes","vista":{"tipo":"PROYECTO","id":"proyecto_1"},"conversacionId":"11111111-1111-4111-8111-111111111111","turnoAnterior":1}
```

- `pregunta`: string no vacío, máximo 2000 unidades UTF-16, sin coerción.
- `vista`: una de las formas exactas de la tabla inferior. Es una sugerencia de
  navegación, **no una credencial**. Campos desconocidos se rechazan.
- `conversacionId` y `turnoAnterior`: ambos presentes o ambos ausentes. UUID v4 y
  entero positivo. Una revisión atrasada devuelve409 sin crear otro turno.
- No acepta `usuarioId`, roles, historial, mensajes, herramientas, reloj ni zona
  de cuota en body/query. No confía en transcripciones del cliente.

### Contextos

| Vista exacta | Alcance del servidor |
|---|---|
| `{"tipo":"INICIO"}` | Proyectos no eliminados ni archivados de todos los espacios activos donde el actor es miembro. |
| `{"tipo":"ESPACIO","id":"…"}` | Proyectos actuales de ese espacio autorizado y activo. |
| `{"tipo":"PROYECTO","id":"…"}` | Información, métricas, tareas y subtareas de ese proyecto autorizado. |
| `{"tipo":"TAREA","id":"…"}` | Información de esa tarea y hasta20 subtareas; no métricas de todo el proyecto presentadas como si fueran de la tarea. |
| `{"tipo":"MI_DIA"}` | Solo tareas asignadas al actor, sin hacer, de proyectos no archivados/autorizados y espacios con asistente activo. Hoy por defecto; vencidas/próximas si se piden. |

Mi día reutiliza el experimento existente: límites civiles de hoy/mañana en zona
IANA, vencidas anteriores a hoy, próximas desde mañana e incluye sin fecha al
final, página1/tamaño20. Esa clasificación no reemplaza RF15 ni se convierte en
un cálculo alternativo de progreso personal. No se inventa un ritmo personal.

La pregunta puede cambiar contexto expresamente: `avance en el proyecto "Alfa"`,
`en el espacio "Equipo": tareas pendientes`, `avance en los proyectos "Alfa" y
"Beta"`, `avance en todos mis proyectos`. Los nombres se resuelven únicamente en
población autorizada y activa, sin regex/SQL interpolado. Homónimos, no encontrados
o población incompleta para resolver nombres solicitan aclaración sin cargo. No
se selecciona una coincidencia arbitraria. `SELECCION` es solo un alcance emitido
por servidor; no se acepta como vista cliente. Palabras globales dentro de un
nombre citado no amplían el alcance. Con sesión vigente, `y en el proyecto "Beta"`
puede reutilizar la pregunta previa **del servidor**, no una historia reenviada.

Se mantiene el alcance conversacional si la vista de origen no cambió. Navegar a
otra vista cambia el contexto inicial del turno; una petición expresa prevalece.
La continuidad usa estado durable aislado por `(usuario, conversación)` y revisión
optimista, con vigencia de24h desde el último turno confirmado. Cambiar contexto
no amplía permisos. El intérprete es determinista/conservador; no promete entender
cualquier frase. Consultas de escritura piden precisión sin egreso.

La resolución es **local primero**: si el catálogo backend resuelve la pregunta, no
se consulta proveedor externo ni se requiere su consentimiento. Solo una pregunta
no resoluble localmente, representable por las cinco herramientas de un único
proyecto, puede usar el fallback protegido. Alcances de varios proyectos, TAREA y
MI_DIA no se agregan mediante el modelo.

No existe una ruta Groq paralela. El fallback comparte este `Idempotency-Key`, una
sola admisión de cuota, conversación, revisión y resultado durable. Máximo tres
llamadas al proveedor, una tool por llamada, sin retry automático. Las cifras y el
texto factual liberado se obtienen exclusivamente de las cinco tools backend: la
salida remota selecciona IDs opacos de referencias ofrecidas, el servidor los
traduce y el renderer17A vuelve a validar rutas y datos. Tool desconocida, argumentos
extra, múltiples llamadas, refusal, respuesta incompleta, prosa factual o referencia
no ofrecida producen503 sanitizado, nunca reparación ni cifras del modelo.

Antes de cualquier egreso se revalidan JWT, contexto servidor, membresía, flag,
consentimiento `groq-aviso-v1.0`, presupuesto y gate operativo; consentimiento y
fencing se comprueban de nuevo en cada despacho y antes de confirmar la respuesta.
Sin consentimiento se devuelve orientación200 gratuita (`consultaCobrada:false`),
sin red ni aceptación automática. Retirarlo o cambiar la versión bloquea despachos
posteriores. Si el fallback está OFF, la consulta desconocida conserva orientación
local gratuita.

### Respuesta200 — ejemplo sintético

```json
{
  "respuesta":"El proyecto lleva un 50 % de avance.",
  "conversacionId":"11111111-1111-4111-8111-111111111111",
  "turno":1,
  "contextoEfectivo":{
    "alcance":{"tipo":"PROYECTO","id":"proyecto_1"},
    "proyectos":[{"proyectoId":"proyecto_1","espacioId":"espacio_1","nombre":"Alfa","espacioNombre":"Equipo"}],
    "completo":true,
    "limiteProyectos":20,
    "instantaneasIndependientes":true,
    "zonaHoraria":"UTC"
  },
  "consultaCobrada":true
}
```

Orientación gratuita conserva esta forma, con `consultaCobrada:false`; antes de
crear conversación, `conversacionId:null` y `turno:0`. Se guarda su clave/resultado
idempotente sin incrementar cuota. No crea un turno conversacional de negocio.
`Idempotency-Replayed:true|false` se devuelve en cabecera.

Límites: hasta20 proyectos por turno (orden estable por ID), máximo500 registros
por proyecto para resolver nombres/filtros, hasta20 elementos presentados por
listado/tarea/Mi día. Los listados clásicos pueden usar página1/tamaño20 del tool
existente. Un corte/truncación se marca `completo:false` y se advierte en texto;
no se presenta como total global. No hay suma/promedio nuevo entre proyectos:
se presentan sus resultados por separado. Para ir más allá del límite, consultar
el contexto específico. Cada herramienta mantiene su instantánea; no se promete
un snapshot SQL conjunto. Deadline aplicativo15s, sin SLA de entrega HTTP completa
ni cancelación retroactiva de una consulta SQL ya iniciada.

Las cinco herramientas locales y el motor existente siguen siendo la autoridad.
RF22 determina progreso/pendientes/vencidas, sin doble conteo del padre. Ritmo y
estimación continúan indisponibles si la cobertura no está acreditada. No números
calculados por cliente ni por un modelo externo. Un replay conserva el resultado
histórico de esa intención, **no actualiza sus métricas**: otra lectura actual
requiere otra clave/pregunta, no un replay usado como refresh.

## Idempotencia, cuota y recuperación

Diez consultas por usuario y ventana, comunes a universal y las fábricas históricas
por proyecto/local/remota. Una pregunta compuesta o varios proyectos cobran una
unidad, no una por herramienta. Una reserva provisional ya ocupa saldo. Resultado
público renderizado, confirmación y avance de conversación se confirman en una
transacción PostgreSQL corta. No hay transacción abierta durante el motor/proveedor.

- UUID ligado al actor y SHA-256 de ruta/payload/contexto; usarlo con otro payload
  da409. Un UUID de otro usuario no permite consultar ni devolver su crédito.
- Fallo técnico **antes de confirmar**: libera su reserva identificada una vez.
  Si falla la comunicación de liberación, el lease de30s permite recuperarla en
  la siguiente admisión/lectura. Reintentar una liberada usa otra generación; el
  proceso viejo no puede confirmar ni liberar la nueva. No se borra el ledger.
- Resultado de COMMIT incierto:503; reintentar **misma ruta, clave y payload**.
  Si se confirmó, recupera el mismo resultado, sin motor ni otro cargo; si no,
  informa EN_CURSO o permite reejecutar tras expirar la reserva. El cargo confirmado
  nunca se compensa a ciegas. Se reautoriza también la salida recuperada.
- Una revocación posterior a confirmación puede impedir entrega/replay aunque el
  resultado durable y cargo existan. No se promete exactamente una entrega HTTP,
  éxito tras latencia ilimitada ni cargo0 para todo503. La recuperación resuelve
  incertidumbre, no concede nuevos créditos. Si se revocó el acceso, no se devuelve
  el texto retenido; no se fuerza una excepción de permisos para recuperar datos.

Mientras otra ejecución mantiene la reserva: **202**, `Retry-After:1`:

```json
{"estado":"EN_CURSO","reintentarConMismaClave":true}
```

Ante503 de dependencia/incertidumbre: `Retry-After:1` y
`X-Sam-Request-Status: REINTENTAR_MISMA_CLAVE`. Reintentos del cliente deben ser
acotados y conservar la intención; no son un permiso de polling ilimitado ni de
crear claves nuevas para intentar saltarse la cuota.

### Errores

Formato `{statusCode,message,error}`, sin causas SQL ni secretos:

| Código | Significado |
|---|---|
|400|DTO/header/clave/zona/parámetros inválidos; JSON malformado.|
|401|JWT ausente, inválido o revocado; usuario ya no vigente.|
|403|Espacio/contexto desactivado o relaciones/autorización retiradas antes de entrega.|
|404|Contexto ajeno/inexistente/eliminado/archivado o conversación ajena/no vigente, indistinguibles.|
|409|Clave con otro payload/contexto o revisión de conversación incompatible. Consultar historial antes de crear otro turno.|
|429|Cuota confirmada agotada, `Retry-After` de su ventana; o throttling técnico independiente, cuyo texto/ventana propios se conservan.|
|503|Dependencia/lectura no acreditable, timeout o commit incierto; no respuesta parcial.|

Cuota: `{"statusCode":429,"message":"Límite de consultas del asistente alcanzado","error":"Too Many Requests"}`.
503 sanitizado: `{"statusCode":503,"message":"Servicio no disponible","error":"Service Unavailable"}`.

## Consentimiento de procesamiento externo (registro protegido)

Estas rutas solo existen cuando el módulo protegido de fallback está registrado;
no activan por sí mismas el egreso ni sustituyen los gates servidor:

| Método/ruta | Entrada exacta | Respuesta200 |
|---|---|---|
|GET `/asistente/consentimiento`|JWT propio; sin query/body|`{"version":"groq-aviso-v1.0","aceptado":boolean}`|
|POST `/asistente/consentimiento`|JWT propio; `{"version":"groq-aviso-v1.0"}`|mismo DTO, con `aceptado:true`|
|DELETE `/asistente/consentimiento`|JWT propio; sin query/body|mismo DTO, con `aceptado:false`|

Campos extra, versión distinta o query→400; JWT inválido→401; almacenamiento no
acreditable→503. La retirada es idempotente. El cliente debe mostrar el aviso vigente
y requerir una acción explícita; nunca aceptar, reenviar ni actualizar versión de
forma automática.

## GET `/asistente/universal/consumo`

Sin body/query/usuario/paginación; no cobra. Snapshot propio de consultas, no de
tokens del proveedor. Ejemplo sintético:

```json
{"limite":10,"consumidas":3,"saldo":7,"zona":"America/New_York","inicio":"2026-12-15T05:00:00.000Z","refillEn":"2026-12-16T05:00:00.000Z","retryAfterSegundos":12345}
```

`consumidas` incluye reservas vigentes y resultados confirmados. Recupera leases
abandonados; saldo no acredita permisos de una futura pregunta. No calcularlo en
cliente, no sumarlo entre dispositivos. `Retry-After` del POST es la autoridad ante
un rechazo, no un contador actualizado localmente.

## Zona configurada por usuario

No existía una preferencia horaria persistida en perfil/esquema: se añade
`preferencias_zona_usuario`, que solo puede gestionar el propio usuario autenticado.
UTC se usa **solo cuando no hay preferencia**; zona inválida no se sustituye en
silencio. Validación/canonicalización IANA en servidor y aceptación de PostgreSQL.
Un header de zona no configura cuota. La interpretación de fechas del universal
usa la preferencia solicitada vigente, visible en `contextoEfectivo.zonaHoraria`.

- **GET `/asistente/universal/zona-horaria`**, sin body/query:
  `{zonaSolicitada:string, ventana:<DTO de consumo>}`.
- **PATCH misma ruta**, JSON exacto `{"zona":"America/New_York"}`:
  `{zonaSolicitada,zonaEfectiva,aplicaDesde:string|null}`. No acepta actor en body.

La ventana de cuota congela zona/inicio/fin usando reloj de BD. No cambia al editar
la preferencia. Al finalizar, la siguiente usa la nueva zona. **Transición exacta:**
su fin es la más tardía de las siguientes medianoches de zona nueva y anterior;
después retorna a medianoches de la nueva. Esta ventana puede alargarse, nunca
acortarse para regalar una reposición anticipada. Alternar zonas/dispositivos no
reinicia la ventana ni crea filas superpuestas. No se añade un cooldown arbitrario.
Dos medianoches civiles se convierten por separado: días DST normales23/25h.
Retroceso del reloj anterior al inicio de la ventana falla cerrado, sin restaurar
ventanas históricas. `aplicaDesde:null` indica que todavía no se fijó una ventana.

La primera ventana hereda cargos del contador UTC anterior vigente (recuperando
reservas caducadas), sin borrarlo; si heredó cargo, su fin no precede a la próxima
medianoche UTC. Las ventanas/solicitudes posteriores quedan en el ledger nuevo.
El despliegue operativo pendiente debe **detener admisiones de la versión anterior
y resolver/dejar vencer sus reservas antes de migrar**, no mantener escritores
antiguos y nuevos simultáneos: el protocolo viejo no conoce ventanas zonificadas.

## GET `/asistente/universal/conversaciones/:id`

Historial propio servidor de sesión vigente; no cobra. Único query opcional
`antesDeTurno=<entero positivo>`; página fija de20 mensajes confirmados, en orden
cronológico dentro de la página. Sin cursor de cliente inventado. Respuesta:

```json
{"conversacionId":"11111111-1111-4111-8111-111111111111","mensajes":[{"pregunta":"avance","resultado":{"respuesta":"…","turno":1,"conversacionId":"11111111-1111-4111-8111-111111111111","contextoEfectivo":{"alcance":{"tipo":"INICIO"},"proyectos":[],"completo":true,"limiteProyectos":20,"instantaneasIndependientes":true,"zonaHoraria":"UTC"},"consultaCobrada":true}}],"meta":{"tamanoPagina":20,"siguienteAntesDeTurno":null}}
```

Si hay anteriores, `siguienteAntesDeTurno` es el mínimo turno de la página actual;
enviarlo sin cambiar conversación. Cada resultado se reautoriza; una revocación
descarta toda la página, no filtra silenciosamente aparentando historial completo.
No se entregan testigos privados, claves de reserva, huellas ni tokens. La sesión
de24h limita continuidad/listado, no elimina el ledger idempotente. No se introduce
purga de resultados/ledger en este bloque; su eliminación exige política posterior
explícita compatible con recuperación. No hay logs de preguntas/respuestas.

## Compatibilidad de las entradas anteriores

Las fábricas B1/legacy, proveedor local y Groq reutilizan el ledger común, conservan
`POST /proyectos/:id/asistente/consultas`, body `{pregunta}` y éxito `{respuesta}`.
**Ahora requieren Idempotency-Key** y pueden devolver202/409 como arriba. Clientes
anteriores que no la envíen reciben400; no se genera una clave nueva por retry.
Sus claves son distintas por ruta/payload y no se reutilizan para el universal.
El replay legacy usa además huella privada conservadora de relaciones autorizadas;
un cambio puede impedirlo aunque el usuario todavía vea parte del proyecto.

El GET histórico de consumo mantiene campos y añade `ventanaConsultas` con el DTO
común zonificado. `refillEn` superior describe consultas; `tokens.refillEn` conserva
reposición UTC de tokens. Tokens/rates conservan su política independiente ante
usage incierto. El presupuesto remoto no incrementa otra consulta. Límites remotos
más estrictos siguen siendo aplicables sin confundirlos con diez créditos globales.
La primitiva17C antigua se conserva para compatibilidad interna, no es la admisión
HTTP de las fábricas actualizadas. No se habilita por esto el endpoint Groq.

## Evidencia y límites de validación

- Cierre técnico 15/12/2026: HTTP universal **28/28 PASS**, incluidos espacio
  autorizado vacío y deadline con liberación; regresión afectada legacy/híbrido/
  frontera/motor **410 PASS**. La corrida previa de policy/controller/HTTP/motor
  tuvo39 PASS; no se suman por solapamiento. PostgreSQL durable **11/11 PASS**;
  tras generalizar la guarda de identidad DATA se ejecutó solo el caso afectado
  de recuperación de COMMIT confirmado con ACK perdido: **1 PASS, 10 omitidos**.
  Typecheck focal PASS y ESLint de31 archivos PASS, con revisión focal posterior
  de los tres archivos tocados al cierre. Sin reinstalaciones ni suite general.
- HTTP Nest/Express/JWT reales sobre streams RAM: registro del módulo, DTO, cinco
  herramientas, contextos, cambios, homónimos, continuidad, cruces, revocación,
  quota/replay/202 y preferencia. Sin sockets/proveedor ni cuentas reales.
- PostgreSQL QA existente: ledger, concurrencia entre instancias, commit exitoso
  con ACK perdido, recuperación/refund/fencing, ventanas/DST/transición y cuota
  común de cuatro fábricas. El proveedor y presupuesto de tokens son dobles en
  esa integración. Fechas de calendario se inyectan solo en el driver de prueba;
  conversiones/DST se ejecutan en PostgreSQL, sin cambiar reloj operativo.
- Igualdad RF22/asistente comprobada con fixture canónica y regla padre/subtareas.
  AdminWeb ya consume el servicio RF22; **no se ejecutaron clientes móvil/AdminWeb
  ni se certifica coherencia completa de los tres runtimes**.
- Typecheck/lint focales. El typecheck general tiene bloqueos previos por clientes
  Prisma generados de operación-global ausentes; no se intervienen esos módulos.
- Integración fallback17/12/2026: pruebas focales de selección local→remoto,
  ausencia de egreso sin consentimiento, wiring sin ruta Groq paralela y referencias
  canónicas PASS. El ensayo remoto sintético único y la activación siguen pendientes;
  por tanto el estado operativo del fallback permanece OFF.
- No QA física, despliegue ni migración operativa. No pruebas repetidas atribuidas
  a las corridas antiguas que perdieron stderr; evidencias nuevas privadas conservan
  stdout/stderr/resumen/exit y parada limpia del mismo clúster sintético.
