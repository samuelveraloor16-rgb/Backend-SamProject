# Resolución de invitaciones — preparada, NO aplicada

## Baseline y alcance

Baseline lógico preciso: `Invitacion` del schema de trabajo anterior a esta tarea,
con `id/tokenHash/email/rol/espacioId/invitadoPorId/expiraEn/aceptadaEn/creadoEn`,
índices de espacio/correo y token único. No es un baseline global de la BD.
Los objetos G2 ya presentes en el schema NO forman parte del SQL ni se autorizan.
`invitaciones-resolucion.sql` es un borrador fuera de `prisma/migrations`:
no se fabricó historia Prisma ni se editaron migraciones existentes.

Solo añade enum y tres columnas, más FK opcional al actor. Sin DML/backfill:
`resultado=PENDIENTE`, actor/fecha nulos permiten convivir con escritor legacy.
`aceptadaEn != null` prevalece en la lectura y significa consumida aunque el
resultado almacenado sea PENDIENTE. No se infiere actor de correo ni membresía.
Una aceptación legacy sin actor acreditado devuelve 400 al reintentar.
La FK `ON DELETE SET NULL` conserva el consumo pero pierde la acreditación de
idempotencia al borrar usuario; `ON UPDATE CASCADE` sigue su ID. No requiere
índice adicional: resolución por PK/hash único y duplicados serializados por
espacio. No se impone unicidad nueva sobre pendientes legacy.

## Atomicidad y compatibilidad

El puerto `resolverInvitacion` admite selector ID/hash, ID de sesión y resolución;
no correo ni rol entrantes. El adaptador usa TX READ COMMITTED, locks en orden
usuario -> espacio -> invitación, reloj BD después de locks, UPDATE condicional
pendiente/no consumida/vigente y creación de membresía en la misma TX.
Lee el correo actual del usuario bloqueado y normaliza trim/lowercase. No agrega
verificación de correo. El rol se obtiene solo de la invitación persistida.
La restricción única de membresía es respaldo ante escritores externos; un
P2002 revierte consumo y se traduce a 409, sin upsert ni promoción de rol.
El lock de espacio serializa duplicados incluso para usuarios distintos con
direcciones normalizadas iguales. El segundo aceptar devuelve 409 si ya hay
membresía; no consume la otra invitación ni fusiona/promueve su rol.
La comprobación incluye membresías de otros IDs legacy con igual correo
normalizado. Si otra invitación de ese correo/espacio fue aceptada después de
emitirse la pendiente, esta duplicada no acredita reingreso tras desmembresía
(409, sin consumir ni inferir actor legacy). Reingreso exige invitación nueva
posterior a aquel consumo; se conserva el control de membresía actual.

Misma resolución repetida solo es éxito con actor y fecha acreditados y correo
actual coincidente. Aceptación repetida requiere membresía actual, devuelve su
rol actual (no restaura rol antiguo); desmembresía -> 409 sin recrearla. Rechazo
no crea ni borra membresías y puede repetirse sin membresía. Contrapuesta u otro
actor -> 409 (403 si correo ajeno), nunca éxito. Resoluciones ya acreditadas no
caducan por pasar expiraEn; una pendiente vence cuando expiraEn <= reloj actual,
sin escritura ni job. Estados terminales conservan su resultado.

Las consultas SQL parametrizadas quedan en el adaptador; permiten locks y leer
columnas nuevas sin regenerar el cliente Prisma compartido. Los tipos de dominio
son explícitos; no hay casts `any` del modelo. Esto NO acredita compatibilidad
runtime con una BD sin columnas: no activar este backend antes de autorización
y aplicación. El endpoint token existente se adapta; ID/rechazo quedan como
operaciones de aplicación/puerto, sin rutas HTTP nuevas ni listados.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
