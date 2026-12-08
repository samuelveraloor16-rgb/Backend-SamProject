# Persistencia de seguridad global — adaptadores privados, NO activados

**Actualizacion posterior de preparacion conjunta (2026-12-04):** ver
`PREPARACION_E2E_GLOBAL_PRIVADA.md`. Se implementaron reloj BD, crypto/TOTP,
barrera local one-shot y harness privado por fases; borrador SQL v2 actualizado
NO APLICADO. Sin conexion PG ni seguridad operativa acreditada. Las secciones
inferiores conservan el estado historico de la entrega de312 tests; sus menciones
de adaptadores ausentes y SQL antiguo quedan sustituidas por esa preparacion,
no por una activacion o ejecucion real. Cliente de consultas usa ahora tambien
tipos privados; no se modifica el cliente compartido ni contratos REST.

2026-12-04. Consultas Prisma escritas y tipadas; **solo ejecutadas contra dobles**.
Sin HTTP, providers nuevos, AppModule, conexiones PG, SQL, migraciones, operadores,
enrolamiento, semillas, servicios ni cambios LAN/clientes. Contratos públicos intactos;
**ningún endpoint nuevo disponible**. No se declara seguridad real acreditada.

## Archivos y frontera

- `src/infraestructura/operacion-global/prisma-operador-global.repository.ts`: identidad
  independiente de Usuario; grant/factor activos únicos (ambiguos => denegar).
- `prisma-sesion-operacion-global.repository.ts`: preauth/desafíos, contadores CAS,
  consumo TOTP, creación/rotación, actividad y revocación técnica.
- `prisma-auditoria-operacion-global.repository.ts`: append tipado, sin JSON libre;
  allowlist runtime de tipos/estructura/actor exclusivo/código/CLI antes de persistir.
- `prisma-unidad-seguridad-global.ts` y `prisma-seguridad-global.types.ts`: una
  transacción **Serializable durante TODO el callback** y diario antes de resolver.
  Cada lectura de identidad toma ancla de escritura neutra en OperadorGlobal
  (`credencialVersion increment 0`); grant/factor/versiones se consultan dentro de
  esa misma transacción, sin caché ni validación previa presentada como atómica.

CAS de factor usa versión activa y `NOT pasosConsumidos has paso`; desafío exige
consumo nulo/intentos/versiones; contexto exige navegador y consumo previo exactos.
Un CAS perdido tras escribir lanza503 para abortar todo. Se revalida identidad,
audiencia, grant, factor, tiempos y versiones también en confirmación y control
final. TOTP ±1paso; no se adopta máximo monótono pendiente. Actividad actualiza
solo actividad/version, nunca creación o expiración absoluta; GET no la infiere.
Revocación de operador revoca identidad/grants/factor, borra sobres utilizables y
anula sesiones/desafíos/contextos vinculados. Logout afecta solo su sesión.
No se consulta/escribe Usuario ni tokenVersion/JWT móvil.

Los puertos expuestos dejan de funcionar al terminar el callback. Falta de evento
de auditoría, error de dependencia incluso capturado por el callback, conflicto o
commit fallido impiden toda entrega. No retries automáticos (incluido P2034).
Los callbacks son código servidor confiable: no deben efectuar entregas, I/O
externo ni emitir credenciales antes de que `ejecutar` se resuelva.

## Commit incierto: bloqueo obligatorio, no una falsa quema durable

Un rollback PostgreSQL **no conserva** por sí solo pasos/desafíos quemados. Para
cumplir la alternativa del puerto de bloquear cerrado hasta reconciliación, la
UOW requiere `BarreraDurableSeguridadGlobal`, **sin implementación ni default**:
debe cerrar persistentemente ANTES de entrar en PG, excluir TODOS los procesos/
reinicios de esta superficie, y reabrir solo tras commit conocido. No mutex local,
TTL autoexpirable ni reapertura al reiniciar. Ante fallo permanece cerrada hasta
reconciliación administrativa de material nuevo/revocado y consumos pendientes.
La serialización exclusiva global es conservadora; no acredita throughput.

No se compensa un commit desconocido reejecutando credenciales ni se promete que
un503 carezca de efectos. Puede existir una sesión sin entregar o una revocación
persistida; el gate impide usar incluso sesiones antiguas hasta reconciliar. Si
se abortó la transacción, las quemas pueden NO existir y el gate debe seguir
cerrado. Fallo de auditoría no confirma revocaciones parciales, pero deja bloqueada
la superficie. **Sin barrera durable real acreditada la integración está BLOQUEADA**;
los tests usan solo un modelo de esa obligación. No es persistencia operativa
completa ni garantía distribuida probada con PostgreSQL.

## Tiempo, schema y cliente aislado

`TiempoBdSeguridadGlobal.ahora(tx)` es obligatorio y todavía **sin adaptador SQL**.
Debe muestrear UTC autoritativo actual dentro de ese tx, no hora local ni
transaction_timestamp congelado. La UOW rechaza hora inválida/regresiva y los
repositorios vuelven a muestrear tras lecturas y antes de consumo/actividad,
además del control final. No garantiza atomicidad con el instante de red/commit.

Se reutilizan exactamente los **siete modelos** actuales. Delta mínimo necesario
en `prisma/schema.prisma` para representar puertos ya existentes: cuatro valores
de enum (PREAUTH/SESION y dos límites bootstrap), cuatro columnas de sobre CSRF
de sesión, ocho columnas nullable del vínculo/desafío/versiones y dos índices.
Sin tablas nuevas, FK destructiva para actor, JSON libre, SQL o migración. Los
borradores SQL anteriores NO incorporan este delta: revisar manifiesto/schema/
destino expresamente antes de cualquier futura aplicación, sin aplicar a ciegas.

`scripts/generate-global-private-client.cjs` copia schema a
`.artifacts/operacion-global-prisma/`, cambia SOLO el output en la copia y genera
con Prisma ya instalado/config local inerte y entorno SO allowlist, sin .env.
Cliente generado y copia ignorados; el schema fuente no se cambia al generar.
Los imports del adaptador son **solo tipos** desde ese output. No se construye
PrismaClient ni se sobrescribe el cliente compartido `node_modules/.prisma`.
Generar tipos **no aplica schema a una BD ni autoriza SQL**. Un checkout limpio
necesita esta generación local antes de TypeScript/Jest; no se cambia pretest.
Verificación SHA256 antes/después de generar: schema fuente y
`node_modules/.prisma/client/index.d.ts`/`index.js` permanecieron idénticos.

## Verificación offline

Desde Backend-SamProject (sin npm test/pretest/ensure-pg):

```text
node scripts/generate-global-private-client.cjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/operacion-global/prisma-seguridad-global.spec.ts test/operacion-global/seguridad-operacion-global.spec.ts test/operacion-global/consultas-globales.spec.ts test/operacion-global/prisma-consultas-globales.spec.ts test/operacion-global/proteccion-consultas-global.spec.ts
```

Resultado: generación local correcta, TypeScript exit0; **312 tests PASS** (80
nuevos sobre adaptadores reales/dobles TxClient/CAS + 232 de regresión focal).
Pruebas de commit aplicado/abortado incierto, rollback/auditoría/creación fallidos,
conflicto sin retry, replay, cambios de identidad/grant/factor, actividad, bordes
temporales, clases de sesión, minimización/tipos de auditoría. Los dobles NO son
evidencia de locks, SSI, durabilidad ni concurrencia real PG. No full suite.

Pendiente con permisos propios: revisión/aplicación SQL y compatibilidad real;
pruebas PostgreSQL de aislamiento/concurrencia/commit; implementación y custodia
de barrera durable/reconciliación y tiempo BD; criptografía/custodia de claves,
autoridad administrativa sin TOCTOU, provisioning separado; composición privada,
HTTP/TLS/guards. Retención append-only90d/grants90d y residuo7d siguen contrato,
no permisos DB ni purge/cleanup automático implementados. Ninguna activación.
