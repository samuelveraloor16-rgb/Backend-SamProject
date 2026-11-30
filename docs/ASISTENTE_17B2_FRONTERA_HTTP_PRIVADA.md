# 17B2 — Frontera HTTP privada del asistente

## Entrega local y límites — 2026-11-30

Implementación privada conforme a `CONTRATO_API.md` §19 v1.18.17B.1-R y autorización específica del usuario. **No hay endpoint disponible ni activación**. El controlador tiene metadatos Nest, pero ningún módulo productivo lo registra/importa. Tampoco se creó un módulo productivo del asistente. Proveedor real **OFF** incondicionalmente.

Leídos `agents.md`, DERCAS DOCX, adicendum v1.2, §19 completo, memorias `samproject/contexto-general` (#13) y `samproject/adminweb-scope` (#15), fuentes JWT/acceso/filtro/main/AppModule/17A/17C y mapping Prisma de cuota. No se editaron contrato, ESTADO, DECISIONES, clientes, módulos previos, schema, migraciones, dependencias/package/lock, env, main, AppModule ni filtro global. ESTADO queda exclusivamente al orquestador.

## Inventario exacto: nueve archivos nuevos

Rutas relativas a `Backend-SamProject/`:

1. `src/interfaces/http/asistente-17b2/asistente-17b2.controller.ts`: metadatos privados POST relativo, HttpCode200, guard, pipe y filtro locales.
2. `src/interfaces/http/asistente-17b2/consulta-17b2.dto.ts`: DTO estructural/pipe sin coerción y validación de transporte.
3. `src/interfaces/http/asistente-17b2/jwt-17b2.guard.ts`: subclase del JwtAuthGuard existente; captura privada de credencial después de Passport y normalización local401.
4. `src/interfaces/http/asistente-17b2/errores-17b2.ts`: seis mapeos, errores controlados locales y validación estructural de Resultado antes de desenvolverlo.
5. `src/interfaces/http/asistente-17b2/frontera-17b2.ts`: precondiciones servidor, AdmisionAsistente17C y fábrica privada con PrismaCuotaAsistente17C/componerAsistente17A originales.
6. `src/interfaces/http/asistente-17b2/transporte-17b2.ts`: filtro local que delega al filtro global real sin entregarle errores crudos; adaptación privada PRE-parser.
7. `src/infraestructura/seguridad/proveedor-no-configurado-17b2.ts`: implementación de PuertoProveedorIA que rechaza sin declarar/guardar argumentos, red, SDK, env ni proveedor ficticio.
8. `src/interfaces/http/asistente-17b2/frontera-17b2.spec.ts`: única suite nueva focalizada.
9. `docs/ASISTENTE_17B2_FRONTERA_HTTP_PRIVADA.md`: este informe.

## Wire implementado, exclusivamente en composición aislada

- Metadatos relativos `POST proyectos/:id/asistente/consultas`; con prefijo global ya existente resulta `/api/v1/proyectos/:id/asistente/consultas`, sin duplicarlo. ID opaco preservado, sin UUID ni normalización.
- `application/json`, body obligatorio exacto `{pregunta}`; string no vacía/blancos, máximo2000 unidades UTF-16 por `string.length`.1000 emoji aceptados,1001 rechazados. No truncado/trim destructivo/conversión. Extras, identidad, mensajes/historial/tools/configuración y query params rechazados, aunque sus valores sean null/arrays/objetos. DTO400 usa `message:["Argumentos no válidos"]`.
- Éxito explícito200 bare exacto `{respuesta}`. Solo se admite forma interna válida, sin getters; nunca se publican ok/datos/testigos/contexto/cuota ni campos extra. No streaming, parciales, historial o replay.
- Los seis errores internos conservan exactamente su clasificación: VALIDACION400/«Argumentos no válidos», NO_AUTENTICADO401/«Autenticación requerida», NO_ENCONTRADO404/«Recurso no encontrado», NO_PERMITIDO403/«Asistente desactivado», NO_DISPONIBLE503/«Servicio no disponible», INTERNO500/«No se pudo completar la solicitud». Excepciones Nest específicas, en particular **ServiceUnavailableException** para503. No se utiliza el mensaje interno recibido para construir la respuesta.
- Fallos ajenos se convierten en500 controlado genérico. El filtro local entrega exclusivamente excepciones saneadas al `HttpExceptionFilter` **original**, sin cause, payload o stack de dependencia. No hay console/loggers/captura de contenido en los archivos productivos nuevos.
- Cuota agotada confirmada:429 exacto `{statusCode:429,message:"Límite de consultas del asistente alcanzado",error:"Too Many Requests"}` con Retry-After entero positivo procedente de17C/BD. Error/commit incierto/malformed de cuota:503, sin core ni retry. No séptimo error17A.

### Throttler y no-store

Se **hereda** el APP_GUARD ThrottlerGuard existente, grupo default100/60000ms, tracker IP/handler. No se añadió UseGuards(ThrottlerGuard), decorador de cuota/minuto, storage alternativo ni segunda bolsa. Código instalado `@nestjs/throttler` **6.8.0**, `dist/throttler.guard.js` líneas129–145: emite `Retry-After` para default antes de lanzar el429. La prueba101 peticiones lo ejercita realmente y verifica entero positivo sin reserva diaria.

**Wire real observado, no cambio contractual/global:** ThrottlerException instalada tiene response string; el filtro global original toma `exception.name`. Su429 resulta `{statusCode:429,message:"ThrottlerException: Too Many Requests",error:"ThrottlerException"}`. Se conserva ese comportamiento real localmente; no confundirlo con el429 de cuota cuyo `error` sí es «Too Many Requests». No se modifica el filtro global para uniformarlos.

`Cache-Control: private, no-store` se establece en transporte/guard/controlador/filtro local. Probado para éxito, errores DTO, JWT, visibilidad/flag, cuota, core, errores ajenos y429 del guard global anterior al JWT.

**Precondición de composición privada para malformed JSON:** `instalarTransportePrivado17B2(app)` debe ejecutarse **antes de app.init y antes de cualquier parser global**. Instala únicamente bajo la ruta efectiva un parser Express ya instalado y tratamiento local de sus errores de entrada. JSON malformado/null/array/body vacío se prueba con el parser real; errores de parseo conocidos se convierten en DTO400 y errores ajenos en500 genérico, sin contenido. Un filtro de controlador por sí solo NO puede capturar errores de parser que ocurren antes del routing. Este instalador **no se llama desde main/AppModule ni desde código activo**; registrar solo el controlador sin esta adaptación no acredita esa cobertura. No se cambió la configuración de la API activa ni se instaló dependencia alguna.

## Identidad, acceso y orden de admisión

1. Throttler global actual; luego Jwt17B2Guard reutiliza **super.canActivate** del JwtAuthGuard/Passport y la **JwtStrategy existente**. Firma/expiración/usuario/tokenVersion actuales se prueban, no se simula autorización con req.user.
2. Credencial Bearer exacta capturada en servidor y vinculada al id que acaba de autenticar Passport en WeakMap privado por Request. No acepta req.user sin ese vínculo; se elimina al finish/close de respuesta. No se publica ni envía el token al proveedor.
3. Validación local de body/query/content-type; precondición17C vuelve a comprobar DTO/transporte y usa **JwtIdentidadAsistente** sobre esa misma credencial, sin caché. Rechaza identidad distinta del vínculo inicial.
4. **PrismaAccesoResumenProyecto original** resuelve proyecto no eliminado y membresía actual del espacio. Null es404 idéntico para inexistente/ajeno/eliminado/membresía revocada. Solo entonces se comprueba flag y se obtiene403. No exige ProyectoMiembro del actor ni rol admin-only, no filtra archivado/Bandeja. El espacio nunca viene del body.
5. Contexto inmutable `{proyectoId,espacioId,usuarioId}` construido con esas lecturas actuales. **AdmisionAsistente17C original** espera reserva **PrismaCuotaAsistente17C original**, incluyendo resolución/confirmación de su `$transaction`, antes de construir/invocar17A.
6. Fábrica privada crea **componerAsistente17A original**, con identidad/acceso/contexto ligados y **ProveedorNoConfigurado17B2**. La pregunta literal se pasa a ejecutar; no se llama directamente a ninguna tool ni se reconstruyen métricas/evidencias.
7. Guardas/revalidaciones17A originales intactas. Pruebas de integración con17A real revocan identidad/membresía/flag/espacio tanto después de reserva antes del proveedor como durante una llamada con doble exclusivamente de test: se descarta la salida completa.

No SQL copiado ni algoritmo alternativo de reserva. El éxito del doble de transacción se confirma antes del proveedor; commit incierto del repositorio17C original impide crear core. Cada tentativa reservada consume también OFF503, validación posterior,500 o revocación. Sin retries/reembolso/replay/dedupe. El caso20/21 usa doble de cuota, no pretende acreditar concurrencia PostgreSQL ni repite la suite17C histórica.

### Presupuesto y privacidad

La frontera usa un presupuesto lógico máximo15000ms **desde la entrada al servicio**, no desde llegada HTTP. El resto entero positivo después de prechecks/reserva se transfiere a deadlineTotalMs de17A (nunca lo amplía); maxIteraciones3 sin modificación de17A. Timeout lógico impide comenzar trabajo tras confirmación tardía y descarta resoluciones tardías observadas. Los límites SQL existentes de17C permanecen intactos.

**No se acredita un SLA end-to-end15s**, ni cancelación retroactiva de SQL ni tiempo de transporte/parser/guards previos. Las pruebas de agotamiento simulan el reloj local y verifican ausencia de core (sin reserva si se agotó en precondiciones; una tentativa si se agotó al confirmar cuota). No constituyen prueba de cancelación real ni de temporización bajo carga.

OFF no tiene constructor/configuración/env/SDK/red ni campos que retengan contenido. Su rechazo es clasificado por17A original como NO_DISPONIBLE y la frontera responde503. No existe proveedor ficticio productivo. Datos de la operación y credencial solo viven en memoria, sin historial o transcripciones/logs nuevos; no se promete borrado físico inmediato del heap. Captura de SDK/APM/proxy, minimización concreta y condiciones/retención de un futuro tercero siguen sin aprobar ni acreditar: el código OFF no prueba privacidad de una infraestructura futura.

## Pruebas y comandos realmente ejecutados

Directamente desde `Backend-SamProject/`, sin hooks npm:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js "src/interfaces/http/asistente-17b2/*.ts" "src/infraestructura/seguridad/proveedor-no-configurado-17b2.ts"
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/interfaces/http/asistente-17b2/frontera-17b2.spec.ts
```

Resultado final: **typecheck exit0**, **lint ocho archivos nuevos exit0**, **1 suite /93 pruebas correctas /0 snapshots**, última ejecución15.471s. La duración de la suite NO es latencia del asistente. La penúltima ejecución también93/93 (15.398s).

Trazabilidad de pasadas intermedias: primer typecheck detectó un cast del fixture Request, corregido solo en test; tres ejecuciones totales de tsc (una fallida y dos correctas), tres de lint (todas correctas). Primera ejecución Jest completa se interrumpió a120000ms por arnés in-memory incompleto. Tres diagnósticos acotados usaron el mismo archivo con `--testNamePattern "200 exacto" --testTimeout 5000`: dos fallidos y uno correcto (83 omitidos). Se corrigió el fixture IncomingMessage marcando complete=true para evitar que Node destruyera su transporte al terminar de leer. Posterior pasada completa84 casos:83 correctos y una expectativa de error Throttler incorrecta; corregida según filtro instalado real. Se añadieron nueve casos nuevos y se completaron las dos pasadas finales93/93. **Ninguna suite17A/17C/global fue ejecutada**.

Cobertura real: Nest TestingModule aislado, Express/router/parser y pipeline de guards/pipe/filtro reales, prefix/global ValidationPipe/global HttpExceptionFilter iguales a los vigentes, Passport-JWT/JwtService/JwtStrategy y ThrottlerGuard/storage instalados reales. HTTP sintético sobre **IncomingMessage/ServerResponse reales y Duplex de memoria**; ningún listen/puerto/TCP/supertest/red. No se importa AppModule/PrismaModule ni se construye/conecta PrismaService real. Fábrica productiva se prueba con Prisma raw/proyecto/usuarios doblados,17A/17C originales y OFF real. Éxito wire y seis errores se prueban también con core doblado; eso no es evidencia de respuesta comercial ni de métricas PostgreSQL. Las93 pruebas combinan casos HTTP, unitarios y estáticos; no se midió porcentaje de cobertura instrumental.

Casos: DTO exacto y getters/coerción/UTF-16; body malformado y query/content-type; JWT inválido/expirado/revocado/usuario eliminado; cambios tokenVersion entre Passport y prechecks; req.user falsificado; binding actual;404 antes de flag;403 visible; seis errores exactos y salida inválida; errores ajenos sin logger del filtro; reserva/confirmación ordenadas y commit incierto;20/21/Retry-After;100/101 Throttler real; OFF con composición17A real y cuota17C original; revalidaciones antes/después del proveedor; restante de presupuesto y no-exposición/imports.

No se ejecutaron `npm test`, pretest, ensure-pg, PG, migraciones, Prisma generate/validate/diff, instalaciones, llamadas externas, Git, suites previas ni pruebas de clientes.

## Prueba verificable de no exposición e integridad

- Test recorre transitivamente imports relativos desde **main.ts**, incluye AppModule y más de30 fuentes alcanzadas: ninguna ruta17B2 ni módulo asistente alcanzable. Inspecciona además todos los TS productivos (excluye specs) para prohibir imports de proveedor-falso/test/helpers y referencias17B2 desde fuentes ajenas al directorio privado/adaptador OFF. No hay barrel/export/import nuevo en código activo.
- main.ts y AppModule carecen de referencias a asistente/17b2; no se añade controlador a ningún módulo activo, ni instalador a bootstrap. Los únicos registros de controlador/fábrica son los del módulo efímero del **test**, sin listener.
- Comparación SHA256 de baseline previo guardado en TEMP aprobado: **250 archivos preexistentes** de src/test/prisma y package/lock/env verificados; **0 modificados/eliminados**. Solo ocho nuevos TS, más este documento. Esto incluye17A y17C locales completos, schema/migraciones, RF22/16B–F/módulo15 y configuración protegida. Las42 pruebas históricas17C se preservan, no se repiten.
- SHA256 verificados antes/después:
  - main.ts: `56D0F46A66F525CDD9F84FA915ADD3B015ADA313EE688B3A60F6BAAA28F315BE`
  - app.module.ts: `41A428CE1B322CFF921E731E37A24D3A3D653B4A0C238BBBFA76A246ADE286B0`
  - http-exception.filter.ts: `E35360D5193AFA4F107DF090F30D3FE1D323C9468F9341F8577B7925F2A8B220`

El contraste de hashes usó únicamente Get-Content/Get-FileHash/Test-Path/Get-ChildItem sobre baseline; no Git. Extracción DERCAS por lectura ZIP/XML local. No se expusieron valores env.

## Pendientes y entrega al orquestador

1. Revisión de esta frontera privada y actualización **por el orquestador** de ESTADO/decisiones que correspondan; ninguna ruta se declara disponible.
2. Mapping/migración de cuota: schema ya contiene CuotaAsistenteDiaria → cuotas_asistente_diarias; se reutiliza superficie raw17C compatible con cliente actual **sin regenerarlo**. `prisma/migrations/20261130180000_asistente_cuota_diaria_17c/migration.sql` permanece offline **NO aplicada**. Compatibilidad efectiva con BD, DDL/constraints/FK/WAL, concurrencia multiconexión20/21, purga operativa/retención y temporización/cancelación reales requieren revisión, autorización y ensayos PostgreSQL separados. No se acredita durable real con mocks.
3. Minimización concreta, aviso/base pertinente, selección/verificación de proveedor/modelo/región/coste/retención y sanitización SDK/APM/proxy pendientes **antes de red/activación**. Sin proveedor real configurable en esta entrega.
4. Historial visible/contrato de sesión RF27 diferidos; modalidadA no lo satisface. Ámbito/agregado por espacio/RF32, estimación real/P6 y demás pendientes anteriores intactos.
5. Clientes y sus contratos/métricas no fueron tocados: no nueva incoherencia de cálculo introducida, pero **coherencia integral móvil/asistente/AdminWeb NO verificada ni cerrada**. No se cierra RF24/25/26/27 ni Fase4.

**Detenido al completar esta entrega privada. Activación, aplicación de migración y conexión a proveedor requieren autorizaciones separadas.**
