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

## Autorización futura (no ejecutada)

1. Aprobar por separado el SQL exacto y la identidad del target (host, puerto,
   base, esquema y versión), con evidencia sin credenciales; confirmar que no
   se apunta a datos reales/LAN/sandbox por inferencia. Inventariar columnas,
   enum y FK existentes: abortar si no coincide el baseline, no usar IF NOT EXISTS
   para ocultar drift. No ejecutar migrate diff/dev/deploy/db push.
2. Backup restaurable y restauración ensayada en target autorizado, ventana de
   mantenimiento y revisión de locks/tiempos. DDL requiere locks exclusivos;
   FK valida referencias. No aplicar parciales ni arrastrar SQL G2 pausado.
3. La línea aislada previa usó SQL directo sin `_prisma_migrations`: mantener
   ese hecho explícito, no insertar ni resolver entradas ficticias. Acordar
   reconciliación futura de historia antes de cualquier deploy Prisma global.
4. Detener escritores viejos para activar semántica nueva. El default permite
   escritura legacy, pero código legacy ignora RECHAZADA y puede reaceptar;
   convivir a largo plazo o hacer rollback de código no es seguro. Autorizar
   cliente/build nuevos en ubicación aislada y sincronización LAN aparte.
5. Ejecutar el borrador completo dentro de su transacción solo con aprobación;
   comprobar columnas/defaults/FK y conteos legacy sin imprimir hashes/correos.
   Verificar en entorno autorizado carreras con conexiones reales: aceptar vs
   aceptar/rechazar, otros actores, duplicados y rollback por unique conflict.
6. Antes de COMMIT, error -> ROLLBACK de toda la TX. Tras COMMIT, preferir corrección
   hacia adelante conservando resoluciones; rollback a binario legacy exige
   congelar aceptación/rechazo. No proporcionar DROP ni borrar evidencia. Una
   restauración de backup requiere aprobación separada y reconciliar escrituras
   posteriores. No hay script de rollback destructivo incluido.

Pruebas de mocks/política no demuestran locks ni concurrencia real PostgreSQL.
No se ejecutó este SQL ni se sincronizó ningún backend LAN en esta tarea.

## Validación local ejecutada

Desde `Backend-SamProject/`, sin scripts npm/pretest/predev:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
=> exit 0 (sin emitir dist ni tsbuildinfo)

node node_modules/jest/bin/jest.js --runInBand --no-cache --runTestsByPath src/dominio/invitaciones/resolucion-invitacion.spec.ts src/infraestructura/repositorios/prisma-espacio.invitaciones.spec.ts src/aplicacion/espacios/espacios.service.spec.ts
=> 3 suites, 47 pruebas aprobadas

node node_modules/prisma/build/index.js validate --config prisma/invitaciones-offline.config.ts
=> schema válido
```

La config offline fija URL ficticia puerto 1 y no importa dotenv: no lee `.env`
ni intenta conexión. No se instaló ni generó cliente/herramientas. No hubo
pruebas SQL reales, migración, PG sandbox, deploy, cambios a compilado ni Git.
Las dos fixtures existentes de calendario/tareas solo cambian el nombre del
método del puerto para conservar TypeScript; no se ejecutaron esas suites.
