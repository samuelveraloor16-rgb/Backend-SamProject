# B1 — Cableado DI interno real, producción OFF

## Recuperación y estado — 2026-12-01

Recuperación tras agotamiento de crédito de la sesión anterior, limitada a Backend-SamProject. Se leyeron completos los dos archivos B1 ya existentes **antes de editar o ejecutar pruebas**. Ambos resultaron compatibles y completos: **no se sobrescribieron, duplicaron ni modificaron**. El único archivo creado en esta recuperación es este informe.

Se consultaron AGENTS.md, DERCAS DOCX mediante ZIP/XML en memoria, adicendum v1.2, memorias #13/#15 completas, CONTRATO_API §19, informes17B2/17C y las dependencias concretas del grafo. No se reabrieron decisiones ratificadas. La búsqueda de memoria B1 y los informes locales consultados no aportaron evidencia de pruebas B1 backend completadas en la sesión anterior; tampoco existía este informe. Las aprobaciones históricas17B2/17C **no acreditan B1**. No se puede determinar con esta evidencia si la sesión anterior llegó a lanzar algún comando; no se le atribuye una aprobación.

**Resultado actual: preparación interna validada; producción cerrada. Ningún endpoint nuevo disponible.** No hay autorización de activación ni de proveedor real. No se declara cierre RF24/25/26/27, RF28 o Fase4.

## Archivos exactos de B1

Rutas relativas a Backend-SamProject:

1. `src/interfaces/http/asistente-17b2/asistente-b1.module.ts`: recuperado sin cambios (65 líneas).
2. `src/interfaces/http/asistente-17b2/asistente-b1.module.spec.ts`: recuperado sin cambios (220 líneas).
3. `docs/ASISTENTE_B1_CABLEADO_INTERNO_OFF.md`: nuevo, este informe.

No se modificaron contrato/orquestación, clientes, módulos ratificados17A/frontera17B2/17C, AppModule/main, filtro global, RF22/módulo15/RF28, schema/migraciones, dependencias/configuración ni env.

## Composición y compatibilidad

- `registroProductivoAsistenteB1` tiene una barrera de autorización constante `ACTIVACION_PRODUCTIVA_AUTORIZADA_B1=false`. Devuelve módulo vacío incluso con configuración explícita true o env ordinario true. No existe selector de proveedor ni env que abra esa barrera; cambiarla requeriría autorización posterior.
- `prepararModuloInternoAsistenteB1` solo construye metadatos completos con el **booleano true** explícito. Ausente/undefined, false, strings incluso 'true', número, null u objeto dan módulo vacío, sin imports/providers/controlador ni reserva de cuota. La prueba inicializa únicamente ese módulo vacío y observa404 y ausencia de dependencias.
- El grafo interno completo usa ConfigModule, PrismaModule, PassportModule y JwtModule; JwtStrategy/Jwt17B2Guard reales; PrismaUsuarioRepository ligado por useExisting; PrismaAccesoResumenProyecto y PrismaCuotaAsistente17C originales por factories DI; controlador17B2, FronteraAsistente17B2 y componerAsistente17A originales.
- Existe una sola cuota Prisma en el grafo preparado y el único proveedor registrado es **ProveedorNoConfigurado17B2**, sin SDK, fallback falso, red o selección comercial. El grafo no contiene dobles de cuota/driver; estos existen exclusivamente en el spec.
- El registro completo es solo una preparación **interna**, no un bootstrap listo para producción. Para su init aislado requiere configuración JWT servidor y transporte privado17B2 instalado antes del parser global y de init. Importar PrismaModule sin override podría construir/conectar PrismaService; **eso no se hizo** en estas pruebas. La ruta productiva OFF ni siquiera importa ese módulo mediante metadatos.
- AppModule y main no importan/invocan ninguna entrada B1 ni instalan el transporte. No se ejecutó ninguno de ambos.

## Wire conservado, solo en prueba interna

`POST /api/v1/proyectos/:id/asistente/consultas`, Bearer, body exacto `{pregunta}`; no nuevo contrato ni endpoint activo. Se reutiliza transporte/parser17B2 previo con Express real y streams IncomingMessage/ServerResponse/Duplex en memoria, **sin listen, sockets TCP, supertest ni servidor activo**.

Se ejercitan JWT firmado real y firma inválida, búsqueda actual de usuario/tokenVersion, acceso Prisma con membresía del espacio, flag solo después de visibilidad,404 indistinguible, revalidación17A posterior a reserva, cuota17C original,429 de negocio con Retry-After123 del fixture,503 genérico del proveedor OFF sin reembolso, commit incierto sin retry/proveedor, JSON malformado PRE-parser sin autenticación ni reserva,500 saneado y throttler real100/min con su Retry-After sin reserva diaria. Se verifica Cache-Control private,no-store y ausencia de logs Logger.error/console.error en esos casos, sin afirmar cobertura de infraestructura externa.

La prueba positiva del recorrido OFF observa reserva confirmada una sola vez, cierre de transacción antes del proveedor, revalidaciones reales y503 exacto `{statusCode:503,message:"Servicio no disponible",error:"Service Unavailable"}`. No se sustituye17A por acceso directo a herramientas ni se recalculan métricas.

## Comandos y resultados realmente ejecutados en esta recuperación

Desde Backend-SamProject, binarios locales directos, sin hooks npm:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js src/interfaces/http/asistente-17b2/asistente-b1.module.ts src/interfaces/http/asistente-17b2/asistente-b1.module.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/interfaces/http/asistente-17b2/asistente-b1.module.spec.ts
```

- Typecheck de proyecto sin emisión: **exit0**, sin diagnósticos, una ejecución.
- Lint focal exclusivamente los dos archivos B1: **exit0**, sin diagnósticos, una ejecución.
- Única suite B1 nueva: **1 suite aprobada,20/20 pruebas,0 snapshots,19.936s**, una ejecución, sin fallos ni correcciones posteriores. La duración de la suite no es latencia del asistente.
- No se ejecutaron suites anteriores93/107/42,17D ni suite global. Typecheck analiza tipos, no ejecuta esas suites.

Los20 casos corresponden a ocho variantes OFF, barrera productiva/env y root, inspección del grafo, y diez escenarios de integración interna. Overrides exclusivos de PrismaService (driver/lecturas BD sintéticos) y ConfigService con secreto fixture; no instancia/conexión del PrismaService real. Cuota/acceso/repositorio/JWT/17A/frontera/controller/proveedor OFF son implementaciones reales. El spy del proveedor es call-through, no proveedor falso. La respuesta de reserva del driver y su Retry-After son fixtures: **no SQL ejecutado ni garantía durable real**.

## Comprobación focal de integridad

Get-FileHash SHA256 sobre estos cinco archivos, sin operaciones Git:

| Archivo | SHA256 |
|---|---|
| src/main.ts | 56D0F46A66F525CDD9F84FA915ADD3B015ADA313EE688B3A60F6BAAA28F315BE |
| src/app.module.ts | 41A428CE1B322CFF921E731E37A24D3A3D653B4A0C238BBBFA76A246ADE286B0 |
| src/interfaces/http/http-exception.filter.ts | E35360D5193AFA4F107DF090F30D3FE1D323C9468F9341F8577B7925F2A8B220 |
| src/interfaces/http/asistente-17b2/asistente-b1.module.ts | 753292F25BDE28613CE426CF1C5768CD427581BE5D5F50E7007C51776566B8C9 |
| src/interfaces/http/asistente-17b2/asistente-b1.module.spec.ts | C7C5BD11D91201652FF83F7EE8FD0167048CAB244193DC832C591A756EB9FEBC |

Los tres primeros coinciden con los hashes históricos documentados17B2. Esto es comprobación focal, no una auditoría general del repositorio. La suite también verifica por lectura que main/AppModule no referencian B1/transporte privado.

## Límites y pendientes reales

1. **17C sigue sin SQL validado ni migración aplicada.** No PostgreSQL/ensure-pg, SQL, generate/validate/migrate, instalación, SDK, llamadas de red, lectura de env real, bootstrap/listen ni Git add/commit/push. Los mocks no acreditan locks, concurrencia multiconexión20/21, reloj UTC real, WAL, constraints, commit durable ni purga operativa/retención. Validación/aplicación requieren autorización separada.
2. Proveedor real, minimización concreta, aviso/base pertinente, región/coste/retención y sanitización SDK/APM/proxy siguen pendientes antes de conexión/activación. Ni env true ni asistenteActivo del espacio autorizan producción.
3. El límite ratificado20 por usuario/día UTC compartido entre proyectos se conserva por reutilizar17C; no nueva cuota en memoria productiva, no saldo cliente, replay, reembolso ni agregado por espacio/RF32.
4. P6 permanece aislada. RF27 volátil y pantalla ya existentes no se reimplementaron ni verificaron; este informe no los retrocede al estado histórico de §19 ni declara completitud. No se habilitan estimaciones reales/RF28 ni se modifica RF22/módulo15.
5. Contrato_API no cambia; endpoints productivos nuevos: **ninguno**. Registro de estado/decisiones de orquestación corresponde al orquestador. Coherencia integral móvil/asistente/AdminWeb no verificada aquí.

**Entrega detenida con B1 interno validado y barrera productiva cerrada; sin nuevos prototipos ni activación.**
