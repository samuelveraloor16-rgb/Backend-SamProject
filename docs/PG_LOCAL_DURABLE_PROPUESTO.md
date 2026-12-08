# PG durable — preparacion de ensayo LOCAL SINTETICO, NO OPERATIVO

**Actualizacion posterior de preparacion:** [RUNNER_PG_LOCAL_PREPARADO.md](RUNNER_PG_LOCAL_PREPARADO.md)
documenta CLI/runner separado ya implementado para futura autorizacion, con workers
propios/IPC, fases y escenarios. Se sustituye solo el pendiente tecnico historico
«no existe runner» inferior. No se ejecutaron conexiones/SQL/E2E ni se aprobaron
perfil/policies/provisioning/despliegue. CLI plan anterior sigue siendo offline;
la nueva CLI distingue NO_OP/plan/build de fases reales futuras explicitas.

2026-12-05. Preparar codigo/dobles/modelo/borrador fue autorizado. El perfil
PG-unico-store es **PROPUESTO PARA PRUEBA**, no equivalencia productiva, permiso
de SQL, despliegue, provisioning, operadores o ejecucion real. Ninguna ruta nueva.

## Contrato original preservado y diferencia deliberada

`prisma-seguridad-global.types.ts: BarreraDurableSeguridadGlobal` sigue exigiendo
gate **externo**, persistido antes de PG, exclusivo entre procesos/reinicios y sin
TTL. `barrera-local-global.ts`, configuracion activa, scripts/collector/preflight y
harness NTFS NO se modifican. Su custodia/durabilidad NTFS siguen BLOQUEADAS, no
certificadas por este trabajo. No hay fallback NTFS->PG ni seleccion por env.

El nuevo puerto `ProtocoloPgLocalSintetico` y su adaptador NO implementan aquel
puerto externo: implementan el contrato funcional de UOW bajo el alcance reducido
del ensayo. `UnidadSeguridadOperacionGlobal` permite quemas persistentes **o**
bloquear hasta reconciliacion (puerto:76-91). PG conserva el segundo mecanismo
fuera del rollback operativo, pero NO fuera del almacenamiento PostgreSQL.

Referencias: `CONTRATO_OPERACION_GLOBAL_G0.md` secciones3/7;
`PERSISTENCIA_SEGURIDAD_GLOBAL_PRIVADA.md:47-65`;
`PREPARACION_E2E_GLOBAL_PRIVADA.md:58-88,191-230`;
`../../docs/orquestacion/CONTRATO_API.md` vertical preparada/errores.

| Garantia deseada original (NTFS NO acreditado) | Propuesta PG |
|---|---|
| Cierre durable anterior a callback PG | T1 confirmada en TX distinta, antes de T2 |
| Consumir o no admitir otro intento tras rollback | T1 PREPARADA + claim permanecen; no afirma quema TOTP si T2 revierte |
| Exclusividad/restart conservador | Una fila global, owner/epoch no retomables, locks/CAS |
| Evidencia separada ante restauracion de BD | **Se pierde**: puede retroceder junto con datos/diario |
| No entrega con commit/gate incierto | ACK conocido T1/T2/T3; error congela instancia; otro proceso no toma claim |

Perfil propuesto EXCLUYE PITR/rewind/restauracion/rollback de backups, perdida de
historia, corrupcion/perdida de WAL/cluster y failover asincrono. PG-only no detecta
su propio rewind completo; si hay que cubrirlo, se necesita componente/epoch
independiente y congelacion al arrancar. Tampoco resiste administrador DB/host o
codigo servidor confiado malicioso. Esas exclusiones no certifican NTFS frente a
administrador local malicioso ni hacen equivalentes ambos almacenamientos.

## Archivos/modelo, sin modificar schema compartido

- `prisma/ensayo-pg-local.prisma`: fragmento con **DOS modelos nuevos**, gate e
  intento. Composicion global: siete previos + dos = NUEVE (no siete invariantes).
  Gate separado evita reutilizar sesiones/limites como cerrojo; historial separado
  conserva todas las intenciones sin sobrescribir evidencia de la anterior.
- `docs/borradores/PG_LOCAL_BARRERA_v1.NO_EJECUTAR.sql`: delta SOLO sobre prefijo11
  + global v2, fuera de `prisma/migrations`, NO APLICADO.19 columnas,2PK,7indices
  explicitos,2FK RESTRICT,7CHECK y1enum. Sin defaults SQL, cascadas, DROP, TTL,
  purge, seeds, grants o SET. Compatible en forma con PG18; catalogo real pendiente.
- `scripts/generate-global-pg-local-client.cjs`: copia base+fragmento a
  `.artifacts/operacion-global-pg-local-prisma`, genera cliente AISLADO con Prisma
  instalado y entorno SO allowlist; no .env/DB/instalacion/cliente compartido.
  El schema base y los siete modelos historicos permanecen sin cambios.
- `scripts/global-pg-local-plan.cjs`: inventario offline de columnas/nulos/enums/
  PK/indices/FK/CHECK y hashes, verifica los once hashes y baseline global v2.
  No interpreta el delta como migracion aplicada. No tiene comando de ejecucion.

FK gate->intento activo e intento->gate mantienen referencias; CHECK limita gate
a id=1 y valida estados/tiempos/referencias. La igualdad epoch/secuencia y las
transiciones requieren CAS del adaptador; CHECK/FK no bastan contra abuso owner.
Auditoria/resultado son referencias logicas sin FK destructiva, compatibles con
retencion independiente. Audit id procede del INSERT de T2 y se contrasta en T3;
resultadoReferencia es referencia interna de sesion, NUNCA su token/hash o respuesta.

## Protocolo implementado, sin retry/recuperacion

`src/infraestructura/operacion-global/pg-local/protocolo-pg-local.ts`:

1. **Seleccion explicita:** factory `componerPgLocalSintetico`, protocolo literal
   PG_UNICO_STORE_LOCAL_SINTETICO_V1, `propuestaLocalAprobada:true`, referencia de
   aprobacion, exclusiones exactas, nonce y destino nuevo `samproject_g0_pg_<nonce>`.
   Config estricto/copias privadas; flags/referencias NO acreditan consentimiento
   humano ni permiten un target antiguo. No Nest/provider/AppModule/HTTP/env.
2. **Claim:** owner y epoch CSPRNG privados, creados por instancia, no aceptados
   desde config ni serializados para continuar. Gate unico id=1 para TODA la
   superficie del ensayo, no uno por peticion/nonce. No takeover, lease o borrado.
3. **T1 Serializable distinta:** comprueba primario/identidad/settings; lock gate
   `FOR UPDATE` (o INSERT unico si aun no existe), verifica owner/epoch y reserva
   PREPARADA + correlacion interna + secuencia mediante CAS. Espera ACK ANTES de T2.
   Si T1 falla/incierta: no callback, no T2, no segunda T1 en esa instancia. Una
   T1 abortada puede no dejar fila; no hubo consumo operativo ni quema inventada.
4. **T2 Serializable:** lock/fence owner+epoch+secuencia+intento, mismos repos,
   reloj BD, CSRF/capacidad, ancla identidad, CAS TOTP/desafio/contexto, sesiones,
   contadores y auditoria existentes. Recibo CONFIRMADA se escribe en ESTE tx.
   CONFIRMADA significa resultado tecnico confirmado, incluso rechazo401/403/429,
   no necesariamente autenticacion exitosa. Rollback elimina recibo y cambios de
   T2, pero conserva PREPARADA de T1 y gate ocupado. No se reejecuta el callback.
5. **T3 Serializable:** requiere ACK conocido T2, lock/fence y recibo exacto;
   contrasta evento/actor/operacion/codigo/capacidad/requestId. Para entrega sensible
   exitosa revalida sesion/version/audiencia/MFA, identidad/grant/factor, tiempos,
   capacidad especifica y ventana TOTP cuando corresponde, con anclas originales.
   Sella SELLADA y limpia solo activaReferencia en la MISMA TX. Espera ACK T3
   antes de devolver cualquier valor/material de transporte.
6. **T3 aplicado con ACK perdido:** PG puede mostrar SELLADA y gate libre. Eso
   NO basta para admitir trabajo: owner/epoch permanecen; instancia viva queda
   terminal por error; otra instancia genera otro owner y es rechazada. Incluso
   restart limpio esta prohibido. La inhibicion RAM no se presenta como durable:
   el claim PG permanente es lo que impide takeover entre instancias/procesos.

Una peticion simultanea pierde admision con503 sin envenenar el trabajo sano;
solo una operacion ADMITIDA puede estar en vuelo. No cola/espera automatica de
peticiones, throughput/HA ni coste comercial acreditados. Un serializable abort
o P2034 no se reintenta. Driver/pool real sin reejecucion automatica de DML sigue
siendo precondicion a verificar, no propiedad demostrada por los dobles.

Los estados INCIERTA/FALLIDA_CONOCIDA estan reservados al futuro dictamen manual;
no hay un DML de diagnostico adicional del que dependa el bloqueo. PREPARADA
durable ya bloquea cuando ni siquiera puede escribirse INCIERTA. SELLADA NO
significa recibida por navegador ni exactly-once de red; no hay EXPUESTA engañosa.
No se guarda resultado recuperable, token claro, password, semilla/codigo MFA,
hash de credencial ni sincronizador en estas tablas. IDs/correlacion solo internos,
sin endpoint/header publico, claves de idempotencia o replay de resultado.

Los repos se construyen desde `transaccion-seguridad-global.ts`, extraido de la
UOW anterior sin cambiar orden de auth/CAS/diario/controles finales. Contexto y
auditoria capturan solo recibo/testigo privado para T3. UOW original sigue usando
su puerto EXTERNO y NTFS conserva su implementacion/configuracion. No mezclar
ambas composiciones sobre una misma BD ni usar otra barrera para eludir el claim.

## Reconciliacion: definida, NO implementada

`ReconciliacionManualPgLocal.dictaminarSinReabrir` exige acto independiente,
referencias internas y evidencia de nodo autoritativo/TX finalizada/revocaciones
y consumos; devuelve estado BLOQUEADO y referencia auditada. No CLI, boton, env,
super-admin, grants nuevos o metodo unlock. Consulta en primario y lock de la fila
deben esperar a la TX anterior; ausencia en snapshot/replica mientras sigue en
vuelo NO demuestra rollback. Si no se acredita, conserva INCIERTA/bloqueo.

Sesiones emitidas sin entrega deben revocarse/reconciliarse, no reemitirse desde
recibo; un rollback puede haber perdido el paso TOTP y aun asi no permite volver
a probarlo mientras el gate este bloqueado. Politica de pasosConsumidos original,
sin introducir maximo monotono ni confundir doble MFA con retry idempotente.

## Durabilidad y permisos FUTUROS, no configurados aqui

Readiness dentro de cada TX verifica BD/OID/system_identifier/puerto/loopback,
login/role app esperados, no recovery/owner/superuser/CREATEDB/CREATEROLE/BYPASSRLS,
`fsync=on`, `synchronous_commit=on`, `full_page_writes=on`. No ejecuta SET.
Requiere permiso efectivo de lectura de identidad; no se presume ni eleva.
Estas consultas NO prueban almacenamiento/WAL/hardware durables, backups ni HA.
El custodio debe acreditar esos supuestos y ausencia de failover antes del ensayo.

Roles propuestos separados: owner exclusivamente preparacion autorizada; app
SELECT negocio, CRUD tecnico minimo ya requerido, SELECT/INSERT/UPDATE sin DELETE/
TRUNCATE sobre dos modelos nuevos, diario SELECT/INSERT SIN UPDATE/DELETE;
sin propiedad/membresia owner/DDL/CREATE public. Revisar permisos efectivos y
append-only, no inferirlos del API tipado. Sin GRANT/REVOKE real en esta entrega.
Claves de seguridad/consultas siguen separadas y fuera de BD. Anillos existentes
no resuelven custodia/provisionamiento/rotacion. No keys/operador reales hoy.

## Plan finito E2E real POSTERIOR y autorizaciones separadas

1. Ratificar para ensayo el perfil/exclusiones/claim no retomable/gate global;
   designar autorizador/ejecutor/custodio y aprobar politicas exactas pendientes.
2. Autorizar identidad/roles/readiness/carga/timeouts y CREACION externa de BD
   NUEVA sintetica exacta. Verificar ausencia antes y OID nuevo despues. No usar
   samproject_expo/restore/LAN/Android ni refixture de datos previos. No necesita
   backup restaurado ni barrera NTFS: ese requisito no se traslada al nuevo perfil.
3. Autorizar por hashes prefijo11, global v2 y delta PG local; aplicar literalmente
   en ese orden mediante procedimiento aparte, sin deploy/reset/resolve/12-15/17C/
   invitaciones. COMMIT conocido y SELECT independiente de identidad/catalogo/
   permisos/CHECK/FK/indices. Incertidumbre DDL: STOP, no reaplicar. Nada aplicado hoy.
4. Autorizar completar runner PG separado (NO adaptar/bypassear harness NTFS),
   launcher seguro y fixture una sola vez, passwords/semillas/keys efimeras solo
   RAM, bcrypt/AEAD/TOTP reales. No serializar claves para restart. Custodia de
   claves/logs/dumps sigue exigible aunque ya no haya un directorio NTFS de gate.
5. Autorizar ejecucion: preauth+CSRF/password/challenge/TOTP -> sesion/capacidad ->
   consultas minimizadas/auditadas -> logout/rechazo. Un actor ejecutor del escenario;
   helpers/verificador separados con fines acotados, sin segundo actor de negocio.
   SELECT independiente acredita eventos auth/lectura/logout, consumos y anulacion.
6. Matriz finita: MFA concurrente y revocacion/lectura; audit INSERT denegado; corte
   antes/durante COMMIT; perdida REAL de ACK T1/T2/T3; muerte cliente tras COMMIT
   antes de entrega; proceso abrupto/restart con claim persistente. Barreras de
   fase explicitas, helper/identidad backend PG, proxy/socket/driver controlado y
   evidencia servidor para atribuir commit. No detener cluster ni usar mockserver.
   Timeout/DNS solo prueba fallo soft; suprimir ACK tras una Promise confirmada
   es inyeccion de entrega, NO corte real de red. Si no se acredita si TX termino,
   resultado INCIERTO. Antes de otra escritura, conservar registros y comprobar
   el rechazo esperado del gate. No reruns sobre entorno incierto; otra rama
   terminal requiere otra BD/nonce nuevos. No cleanup/restauracion automatica.

No existe runner PG real/fault-proxy/launcher operativo en esta entrega: es un
bloqueo explicito, NO se evita agregando mocks ni afirmando E2E real. Browser,
HTTPS/proxy/cookies/guards y exposicion se verificaran por permiso posterior.

## Verificacion ejecutada SOLO offline

Cliente AISLADO generado; TypeScript noEmit exit0; **450 tests PASS /9 suites**,
53 nuevos en2 suites y397 regresiones relacionadas. Las53 pruebas nuevas usan
adaptador/repos reales sobre DOBLES de transaccion atomica, persistencia de estado
entre objetos y concurrencia/ACK/rollback. No prueban PG, red, filesystem o procesos
reales; no se agrego un fixture en disco para fingir restart durable. Las regresiones
conservan los alcances originales (incluidos temporales/proceso hijo de las pruebas
NTFS anteriores, que tampoco certifican custodia/fsync Windows). Una expectativa inicial
de inventario21 columnas se corrigio a19; resultado final es el citado arriba.

Comandos implementados/ejecutados, desde Backend-SamProject:

```text
node scripts/generate-global-pg-local-client.cjs
node scripts/global-pg-local-plan.cjs
node scripts/global-pg-local-plan.cjs plan
node --check scripts/generate-global-pg-local-client.cjs
node --check scripts/global-pg-local-plan.cjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/operacion-global/pg-local.spec.ts test/operacion-global/pg-local-plan.spec.ts test/operacion-global/prisma-seguridad-global.spec.ts test/operacion-global/seguridad-operacion-global.spec.ts test/operacion-global/consultas-globales.spec.ts test/operacion-global/prisma-consultas-globales.spec.ts test/operacion-global/proteccion-consultas-global.spec.ts test/operacion-global/preparacion-global.spec.ts test/operacion-global/harness-global-privado.spec.ts
```

Default es NO_OP; plan da PROPUESTA_OFFLINE_NO_APLICADA. run/exercise/apply/prepare
son STOP/no implementados; tests lo verifican. No npm test/pretest/ensure-pg,
SQL ejecutado, conexion, servicio, build activo/LAN, migracion aplicada o cliente
compartido regenerado. Ningun endpoint disponible nuevo ni cambio de wire REST.
