# 17C — Cuota durable privada (D17-03)

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno. IA **PARCIAL, pendiente de validación integral**. Los estados activos/desplegados descritos son históricos, no acreditación del estado actual; esta publicación no habilita egreso ni modifica gates OFF.

## Alcance y estado — 2026-11-30

Implementación local conforme a CONTRATO_API §19 v1.18.17B.1-R. Autorización: código y **nueva migración preparada offline**, NO aplicación. Leídos agents.md, DERCAS DOCX completo, adicendum v1.2, contrato y schema vigentes, memorias `samproject/contexto-general` (#13) y `samproject/adminweb-scope` (#15).

No hay endpoint nuevo/disponible, mapper HTTP, DI pública, registro AppModule, proveedor/SDK/red, chat ni activación. 17A y 16B–F, RF22, métricas, módulo15, historial, clientes y contrato/decisiones no se modifican. No se cierra RF24/25/27 ni Fase4.

## Inventario exacto de esta entrega

Nuevos (rutas relativas a Backend-SamProject):

1. `src/dominio/puertos/cuota-asistente-17c.port.ts`: puerto de reserva, puerto privado de precondiciones y dos errores propios de admisión.
2. `src/aplicacion/asistente/admision-17c.ts`: wrapper privado; espera precondiciones y reserva confirmada antes del trabajo. No cambia17A.
3. `src/infraestructura/repositorios/prisma-cuota-asistente-17c.ts`: adaptador raw tipado, SQL parametrizado, transacción corta y purga explícita.
4. `src/infraestructura/repositorios/prisma-cuota-asistente-17c.spec.ts`: única suite focal17C (42 casos).
5. `prisma/migrations/20261130180000_asistente_cuota_diaria_17c/migration.sql`: nueva, escrita manualmente OFFLINE, NO aplicada.
6. `docs/ASISTENTE_17C_CUOTA_DURABLE.md`: este informe.

Modificado: `prisma/schema.prisma`, únicamente relación inversa Usuario y modelo CuotaAsistenteDiaria.

`../docs/orquestacion/ESTADO.md`: actualización pendiente del orquestador. La herramienta denegó la edición conjunta del informe/estado y no se aplicó aquel patch. No se reintentó editar ESTADO por otra vía. Texto sugerido exclusivamente para sección17C: implementación local privada y migración offline preparadas;42/42pruebas, typecheck/lint correctos; pendiente PGreal, aplicación, ejecución operativa de purga y revisión. Las demás entradas no se modificaron.

Sin cambios en migraciones anteriores, dependencias, package/lock, outputs generados o .env.

## Garantía propuesta y SQL

- Identidad única global: PK `(usuarioId,diaUTC)`. No proyecto/espacio en clave ni datos de consulta/contenido/hash/replay. DATE sin hora derivado de UTC del reloj BD. CHECK consumidas1..20, CHECK día finito, índice por día para purga, FK mínima a usuarios con DELETE/UPDATE RESTRICT, sin cascadas. RESTRICT impide borrar físicamente usuarios con contadores retenidos; no agrega limpieza de usuarios ni toca otras tablas.
- Cada transacción adquiere **LOCK TABLE cuotas_asistente_diarias IN SHARE ROW EXCLUSIVE MODE** antes de capturar tiempo. Lock PostgreSQL compartido por todas las instancias, no mutex en memoria. Admisión y purga usan el mismo protocolo. Estos locks son mutuamente excluyentes y bloquean escritores concurrentes de la tabla durante la transacción.
- Bajo ese lock, un statement con `clock_timestamp()` en CTE MATERIALIZED; de la misma captura calcula día UTC y `GREATEST(1, CEIL(segundos hasta siguiente medianoche UTC))::integer`. No now()/CURRENT_TIMESTAMP obsoleto de inicio de transacción. Espera al obtener el lock ANTES de capturar tiempo.
- `INSERT ... SELECT usuarioId,dia,1 ... ON CONFLICT (usuarioId,diaUTC) DO UPDATE SET consumidas=consumidas+1 WHERE consumidas<20 RETURNING consumidas`. Usuario es parámetro Prisma.sql ($1), nunca interpolación de texto SQL. No lectura previa/check-then-act. Unicidad y upsert condicional garantizan el techo; lock adicional coordina retención/reloj y serializa incluso distintos usuarios.
- SELECT final devuelve exactamente una fila con boolean admitida (EXISTS sobre RETURNING) y Retry-After entero. Fila inexistente/malformada o error no equivale a límite alcanzado. Un false válido se convierte en CuotaAgotada17C después de confirmar transacción.
- Config local: lock_timeout1000ms, statement_timeout2000ms, synchronous_commit=on; Prisma maxWait1000ms/timeout3000ms/ReadCommitted. Confirmación durable depende también de PostgreSQL/almacenamiento correctamente configurados (fsync, WAL, políticas de failover); no promete supervivencia a restaurar backups o perder un primario no replicado.
- No reintentos, reembolso, decremento, deduplicación ni replay. Excepción de commit puede haber consumido unidad: indisponible, NO trabajo ni nueva reserva. Cualquier fallo posterior conserva consumo. Reiniciar/recrear adaptador no altera contadores.

### Reloj, frontera y purga concurrente

Capturar tiempo tras lock evita que una admisión en espera use un día antiguo ya purgado. Una vez capturado, el lock permanece hasta commit/rollback: la purga no puede borrar ese día y permitir recrearlo en paralelo. Si cruza medianoche, la admisión pertenece al día de captura; purga posterior retiene ayer o elimina un día fuera de retención, sin duplicar cupos de un día activo. Mismo protocolo entre usuarios/instancias. No hay transacción durante17A/proveedor.

Límite deliberado: lock global de tabla incluso entre usuarios. Favorece demostrabilidad/correctitud frente a throughput; contención puede producir503. No se acredita rendimiento ni se promete lock por usuario. Todos los escritores/purgadores de negocio deben usar este adaptador; DML administrativo arbitrario puede destruir cualquier cuota. Se presupone reloj BD operativamente estable: retroceder artificialmente varios días/restore no conserva garantías históricas tras purga; no se guarda watermark perpetuo ni se inventa autorización para ello.

**Estrategia ejecutable explícita:** `PrismaCuotaAsistente17C.purgarDiasAnterioresAAyer()` realiza transacción con mismos settings/lock y DELETE con reloj BD materializado y condición estricta `diaUTC < diaActualUTC - 1`. No borra actual/ayer ni resetea contadores. Invocable solo por mantenimiento servidor explícitamente autorizado, p.ej. `await new PrismaCuotaAsistente17C(prisma).purgarDiasAnterioresAAyer()` con cliente servidor configurado. No se invocó contra BD; no cron/scheduler/AppModule/ruta pública. Tras futura aplicación y autorización operativa deberá invocarse al iniciar el tercer día UTC y en recuperación si se omitió; sin ejecutor autorizado no se afirma retención física automática a medianoche. Si espera durante frontera, captura día nuevo después del lock. Si falla conserva filas; falla cerrado. Optimización por lotes/locks distintos requiere diseño y evidencia nueva.

## Frontera privada y permisos

PrecondicionesAdmision17CPort.verificarActual es exclusivamente servidor: implementación futura debe comprobar body exacto, JWT vigente, proyecto visible, membresía y flag actuales antes de retornar usuario autenticado. **No hay implementación de guardas HTTP en17C ni input cliente que acredite esos checks.** Wrapper sin parámetro usuario/proyecto cliente; no reemplaza guardas17A/revalidaciones pre/postproveedor/descarte integral. Trabajo inyectado privado; futura composición debe ser orquestador17A original, no tools/proveedor directo. No existe aún cableado productivo ni vía pública para usar wrapper.

CuotaAgotada17C es rechazo de admisión separado de seis errores17A: futura frontera traducirá a429 y Retry-After positivo según19.3. CuotaIndisponible17C deberá traducirse a503 genérico, nunca429 supuesto/fail-open; no contiene causa/SQL/contenido. No mapper HTTP ni séptimo Resultado.tipo. No endpoint saldo. Presupuestos SQL/admisión no forman parte de deadline15s17A; futura integración debe acotar extremo a extremo y trasladar restante sin ampliar core.

## Validación ejecutada (sin BD)

Desde Backend-SamProject, binarios locales directos sin hooks npm:

```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/infraestructura/repositorios/prisma-cuota-asistente-17c.spec.ts
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js src/dominio/puertos/cuota-asistente-17c.port.ts src/aplicacion/asistente/admision-17c.ts src/infraestructura/repositorios/prisma-cuota-asistente-17c.ts src/infraestructura/repositorios/prisma-cuota-asistente-17c.spec.ts
```

Resultado final: **1 suite/42 pruebas correctas**,0 snapshots,8.706s; typecheck proyecto exit0 sin emisión, lint exclusivamente4archivos17C exit0 sin diagnósticos. Pasadas intermedias:39/39 antes de agregar3casos;42/42 antes del ajuste synchronous_commit; última42/42 sobre implementación final. No suites17A/globales/16B–F.

Casos:20/21,80 reservas con dos instancias/doble compartido, otro usuario/reinicio objeto, usuario común entre proyectos/espacios, fronteraUTC/ceil1s, retención actual/ayer para dos usuarios, orden purga/admisión y espera cruzando dos días, fallos lock/query/purga, sin fila/malformada, commit incierto tanto admisión como rechazo sin retry, trabajo tras confirmación,6rechazos previos sin consumo,6fallos posteriores con consumo, dos ejecuciones sin replay, compatibilidad estructural PrismaService vigente sin instanciar, inspección estática SQL/valores/lock/settings y migración/schema.

**Dobles NO ejecutan SQL ni acreditan atomicidad/concurrencia real PostgreSQL, WAL, cancelación SQL, locks o migrabilidad real.** El doble serializa operaciones deliberadamente: prueba flujo/especificación, no integración. No Prisma validate/generate/diff ni migrate/db/status/introspect. No PostgreSQL, ensure-pg, npm test/pretest, instalaciones, despliegues, operaciones Git o conexiones externas.

## Pendientes antes de producción

1. Revisar migración y autorizar separadamente aplicación; probar PGreal multiconexión/instancia upsert20/21, UTC/purga, FK, constraints, rollback/commit incierto, timeout/WAL y carga.
2. Autorizar ejecución operativa de purga y monitorización privada sin contenido; no retención automática habilitada.
3. Frontera HTTP privada, DTO/mapper/guardas y composición cuota/proveedor NO configurado503 requieren etapa/autorización posterior; no registrar AppModule.
4. Proveedor real, minimización/terceros/región, historial RF27, espacio/RF32, estimación real/P6 y coherencia integral móvil/IA/AdminWeb pendientes. Métricas/servicios existentes intactos.

## Única validación PostgreSQL real autorizada — 2026-11-30 — STOP por permisos

**Resultado: NOTRUN.** Primer bloqueo preparatorio: herramienta `patch`, `permission.rejected`, mensaje exacto `Permission denied: edit`, al solicitar creación de un arnés nuevo propio bajo `<RUTA_PRIVADA_LOCAL>` (`validate.cjs`, `run.ps1`). La herramienta devolvió `content: []`; no se acreditó creación del arnés. No se corrigió, reintentó ni se utilizó otra vía. No se ampliaron permisos/configuración ni se solicitó bypass. Este registro no convierte el bloqueo en fallo del producto o PostgreSQL.

### Lecturas y comprobaciones realmente ejecutadas antes del bloqueo

- AGENTS.md, DERCAS DOCX completo (lectura ZIP/XML en memoria), adicendum v1.2, CONTRATO_API §19, este informe y procedimiento READINESS de `docs/MODULO15_ADJUNTOS_VALIDACION_PG.md:52–111`, sin modificar esas fuentes.
- Engram: contexto, memorias obligatorias #13/#15 y memoria17C #243 completas.
- Comando saneado: `Get-Date -Format o` y consulta de identidad/token mediante `WindowsIdentity`/`WindowsPrincipal`; inicio registrado `2026-11-30T13:45:37.1221325-05:00`, `TokenElevated=False`.
- Puerto55432 libre por dos vías: `Get-NetTCPConnection -State Listen` filtrado por LocalPort55432 y `netstat -ano -p tcp` filtrado por `:55432`/LISTENING. Ambos sin listeners en ese instante; no demuestra estado posterior.
- Presencia únicamente comprobada de `C:/PostgreSQL/bin/{initdb,postgres,pg_ctl}.exe`; no ejecutados. Nunca se leyó/tocó `C:/PostgreSQL/data`.
- Inventario por lectura: **15 directorios de migración vigentes**, incluida `20261130180000_asistente_cuota_diaria_17c`; **0/15 aplicadas**.
- Se leyó el adaptador original, puerto, wrapper y migración17C; no importados/ejecutados. Sin AppModule, PrismaService automático, generación, dependencias, Git, unitarias ni conexiones/red pública.

### Matriz de evidencia

| Caso | Resultado real |
|---|---|
| Token no elevado, binarios presentes, puerto libre por ambas vías | PASS de preflight parcial por comandos anteriores |
| Permiso para crear arnés temporal nuevo | FAIL preparatorio: `permission.rejected` |
| Canonical/reparse0/marcador owner exacto del arnés | NOTRUN |
| `node --check` todos JS, AST PowerShell, imports/selfcheck sin conexión | NOTRUN |
| initdb SCRAM, proceso/handle/streams, arranque/readiness autenticado/identidad | NOTRUN |
| Migraciones vigentes y comprobación17C aplicada | NOTRUN (0/15) |
| Concurrencia >20 con clientes independientes,20 éxitos/resto CuotaAgotada/contador20 | NOTRUN |
| Usuarios20 cada uno; ámbito global entre proyectos/espacios | NOTRUN |
| Retry-After BD/ceil UTC | NOTRUN |
| Fallo posterior consume, sin reembolso/replay; reinicio cliente no resetea | NOTRUN |
| Purga original: retiene hoy/ayer y elimina anteayer, varios usuarios | NOTRUN |
| SQL nativo/constraints1..20/FK | NOTRUN |
| Frontera de medianoche natural y reloj controlado/fixtures/TZ | NOTRUN; fixtures o reloj controlado no acreditarían cruce natural del reloj productivo |
| Commit incierto500/503 | NOTRUN; no se desestabilizó PostgreSQL para probarlo |

**SQL realmente ejecutado: ninguno.** Referencias SQL originales leídas: `src/infraestructura/repositorios/prisma-cuota-asistente-17c.ts` (`lockCuota17C`, `reservaCuotaSql17C`, `purgaCuotaSql17C`, settings locales) y `prisma/migrations/20261130180000_asistente_cuota_diaria_17c/migration.sql`. Sin SQLSTATE/PrismaMeta nativos: no hubo conexión. Los comandos de validación proyectados en el patch denegado no son ejecuciones ni resultados.

**Limpieza y tiempos:** 0 initdb,0 servidores iniciados,0 conexiones,0 bases creadas,0 credenciales generadas por ejecución. No hubo proceso PG propio que detener. `TEMP_EXISTS=False`, ausencia final de procesos/listeners y `postmaster.pid=False` **NO VERIFICADOS**: no se ejecutaron comprobaciones posteriores al STOP, ni se afirma limpieza acreditada por inferencia. No se borró ningún recurso. Fin del procedimiento inmediatamente tras la denegación; no se midió duración total ni se acredita objetivo≤5min. La comprobación inicial del puerto no es una comprobación final. La única escritura adicional solicitada es este registro, expresamente permitida; ESTADO/DECISIONES corresponden al orquestador. Toda integración PG17C sigue pendiente y requiere nueva autorización, no sustitución por el orquestador ni reintento de esta corrida.
