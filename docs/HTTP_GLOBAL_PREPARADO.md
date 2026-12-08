# Vertical HTTP global preparada — NO operativa

2026-12-05. Autorización limitada a transporte aislado y pruebas simuladas en memoria.
**Barrera NTFS BLOQUEADA. Cero endpoints globales nuevos registrados/expuestos.**

## Archivos y alcance

Todos nuevos bajo `src/interfaces/http/operacion-global/`:

- `operacion-global.controller.ts`: cuatro rutas técnicas G0 y GET resumen, sin directorios ni workspace.
- `dtos-http-global.ts`: shape exacto, tipos y cotas explícitas, sin coerción ni eco de input.
- `guards-http-global.ts`: contexto de transporte obligatorio, preauth/CSRF acotados y guard de sesión persistente mediante caso privado existente. El guard no guarda grants: resumen vuelve a autorizar capacidad específica antes/después de lectura y tras auditoría.
- `cookie-http-global.ts`: solo cookies __Host, Secure/HttpOnly/Strict/Path=/ sin Domain, emisión/borrado; duplicados y JWT en cookie rechazados, no cookie-parser/dependencia nueva.
- `errores-http-global.ts`: filtro privado, envelope G0 con mensajes genéricos existentes, no-store, Retry-After429; sin logger ni error de proveedor/secretos. Rechazos de parser/frontera se auditan también por la unidad privada obligatoria, sin payload ni IP clara.
- `frontera-http-global.ts`: conexión/TLS/IP inyectados, Host exacto, Origin/Metadata, parser JSON acotado antes del parser general; puente privado por petición hacia ConsultasGlobales/AutorizacionPrivadaConsultasGlobal, sin JWT/workspace ni auth falsa.
- `operacion-global-http-preparado.module.ts`: factory explícita `prepararHttpGlobalPrivado(dependencias)`; retorna módulo privado y montaje de transporte. Sin @Global, provider global de autenticación, auto-registro/env flag/listener. Importar solo la clase vacía no crea rutas.
- `test/operacion-global/http-global-preparado.spec.ts`: pipeline Nest/Express sobre IncomingMessage/ServerResponse y Duplex en memoria. No llamadas directas a controllers, TCP, supertest/listen ni AppModule/jobs. Reutiliza dobles ya existentes exclusivamente en tests.

Documentos: `docs/orquestacion/CONTRATO_API.md`, G0 y esta nota. En la corrección GET posterior también se añade `HTTPS_MISMO_ORIGEN_PREPARADO.md` y un ejemplo denegado separado. Único cambio mínimo en caso privado: `ContextoSolicitudGlobal.origenGetVerificado` y su comprobación solo en prepararPreauth; Origin bruto no se sintetiza y nunca se omite en POST. No se modifican reglas MFA/credenciales/sesión, repositorios/queries, crypto/TOTP, barrera NTFS, schema/migraciones/clientes generados, fixtures DB, dependencias, app/main, servicios/LAN/supervisor o clientes web/móvil. Sin reinicio PG, DDL, conexiones/writes DB ni operadores reales.

## Corrección ratificada GET posterior (2026-12-05)

Soluciona la contradicción HTTP/bootstrap solo en implementación aislada. GET
sesión/resumen, incluido autenticado, exige destino TLS y origen HTTPS externo
verificados por adapter obligatorio, Host exacto y Metadata fetch coherente:
Site same-origin, Mode cors/same-origin, Dest literal `empty` (NO header vacío), User ausente.
Origin puede faltar solo con TODO ese conjunto; si está presente debe igualar
exactamente el aprobado (null/vacío/foráneo se rechaza incluso con same-origin).
No navegación (ni none/navigate ni same-origin navigate), no clientes sin
Metadata, no same-site/cross-site/bogus/listas/duplicados/ambigüedad ni confianza
en forwarding arbitrario. Solo contexto técnico preauth401, nunca autoridad,
negocio o renovación de inactividad por GET. El resultado interno de conexión
incluye ahora `origenHttpsVerificado`, no eco de Host/XFP. No adapter operativo
implementado: seguridad de transporte real sigue NO ACREDITADA.

Los POST mantienen Origin exacto presente + mismas señales Metadata + CSRF
ligado/contexto o sesión y JSON/cotas; iniciar202/MFA200/sesión200/logout204 y
cuerpos/cookies intactos. No-store y Vary Origin/Metadata/Cookie en respuestas;
sin acceso cross-origin ni claims nuevos. Política normativa exacta en G0 y
CONTRATO_API, no UA/Referer/header cliente para acreditar confianza.

## Composición futura obligatoria (NO realizada)

Factory exige, sin defaults/noop/defaultallow:

1. `DependenciasSeguridadGlobal`: unidad transaccional durable, primitivas, bcrypt, TOTP, política, autoridad administrativa de revocación y verificador de actividad explícita. Reutiliza SeguridadOperacionGlobal sin nueva lógica MFA.
2. Puertos de consultas existentes (`consultas`, `cursor`, `minimizacion`), obligatorios aunque solo se publique resumen en esta vertical. Autorización nunca es un callback de cliente: se crea por petición con contexto/cookie exclusiva y caso privado existente.
3. `transporte.maxBodyBytes` y `verificarConexion(req)`: debe obtener TLS, `origenHttpsVerificado` externo exacto e IP acreditados de conexión o proxy confiable aprobado, no de Host/cabeceras X-Forwarded-* arbitrarias. NO hay implementación operativa incluida ni conexión sintetizada fuera de Jest. El tipo privado cambió, no un DTO público. Peer127.0.0.1 y headers saneados son necesarios para diseño de proxy futuro, pero loopback solo no autentica proceso ni sustituye runtime identity/aislamiento.

El futuro host requeriría prefijo global `api/v1`, parser automático desactivado al construir Nest y montaje privado **antes** de parsers generales y `app.init`. Omitir el montaje hace fallar503, no acepta requests por DI sola. No se incluye una llamada de bootstrap productivo. No mezclar JwtAuthGuard móvil/claims workspace con esta superficie. No se modifica el `OperacionGlobalModule` antiguo vacío ni su estado desconectado.

## Dependencias concretas faltantes para exponer

1. **Barrera durable NTFS no operativa:** no hay acreditación PASS para sync durable del directorio real. `PrismaUnidadSeguridadGlobal` sigue exigiendo BarreraDurableSeguridadGlobal. Hace falta primitiva OS equivalente revisada/autorizada y prueba real de durabilidad/ACL en destino; no noop, bypass, directorio alternativo o mock declarado operativo. No se ejecutó ni relajó aquí.
2. **Composición auth/auditoría operativa ausente:** conectar expresamente unidad/repos privados + reloj BD + barrera operativa + cliente privado compatible/permisos mínimos. Las consultas Prisma reales anteriores (38/38,17páginas/94tests según entrega recibida) NO se rehacen, ni se extrapolan a prueba de auth/MFA/diario/commit/entrega HTTP. No se acreditó de nuevo ese antecedente en esta tarea.
3. **Configuración/custodia real ausente:** anillos dedicados de seguridad y consultas bajo custodio aprobado; perfil TOTP y política exacta con referencia aprobada (cotas, bootstrap por IP/contexto, agregación/intentos/ventana/atrasos/selección de paso), autoridadRevocacion y actividad de servidor. Valores de Jest son solo sintéticos. No secret discovery, .env, operador/config real inventados ni instalación nueva.
4. **Topología HTTPS no compuesta/acreditada:** origen https://localhost:8443 aprobado solo para esta preparación; siguen faltando certificado/confianza navegador, proxy/IP confiable y adaptador `verificarConexion` operativo. CORS sin wildcard/reflejo; parser/errores y cabeceras sin capa exterior que filtre secretos. RequestId público sigue sin header ratificado; se genera solo referencia interna. Ver `HTTPS_MISMO_ORIGEN_PREPARADO.md`: ejemplo NO ACTIVO con TODO /api404 antes de UI127.0.0.1:5173; backend privado3001 solo propuesta futura no autorizada/reservada.
5. **Contradicción bootstrap GET resuelta en preparación, no prueba navegador real:** usuario autoriza la política explícita superior. No se suplanta Origin desde JS ni se agrega endpoint. Metadata ausente/incorrecta sigue403; GET seguro sin Origin mantiene401/bootstrap. Ensayo HTTPS/browser real y demás gates siguen pendientes, sin declarar fixtures como evidencia runtime.
6. **Operador/MFA/concesión real no provisionados:** designación y autorización independiente por canal aprobado; CLI offline/custodia/auditoría operativas y confirmación TOTP antes de grant. No autoenrollment, HTTP de alta, usuario existente transformado, seeds/defaults o reutilización de operadores sintéticos previos.
7. **Verificación real pendiente:** persistencia de antirreplay/límites, rechazo y auditoría fail-closed, rotación/logout/revocación/versiones, commit incierto y frontera lectura/diario/entrega en destino autorizado. Pruebas simuladas no prueban garantías PG/FS/TLS ni aislamiento bidireccional frente al módulo móvil real; no se arrancó AppModule para fingirlo.
8. **Permiso independiente de exposición:** solo después de lo anterior, autorización explícita de wiring/listener/topología y ensayo HTTP real; todavía no concedida. No corresponde a Frontend sortear gates con mocks en modo real ni auth workspace. No despliegue/restarts.

## Contrato para Frontend

Fuente única: [CONTRATO_API.md](../../docs/orquestacion/CONTRATO_API.md), sección «Vertical preparada». Contiene rutas completas, payloads/éxitos, cookies/headers bootstrap401→202→MFA200→sesion200→resumen200→logout204, errores sanitizados, expiración/capacidades y objeto stock estructural exacto actual. No progreso RF22 añadido. Estado consumible para preparación de interfaz, **no permiso de integración real ni endpoint operativo**.

## Prueba manual HTTP real futura — BLOQUEADA, NO ejecutada

Requiere todos los puntos anteriores resueltos, operador/custodios aprobados, barrera PASS real y autorización separada. No se dan comandos para arrancar servicios ni enrolar por esta entrega.

1. Verificar certificado/autoridad/Host localhost:8443 exactos y adapter proxy/TLS/IP acreditado. Bootstrap fetch sin Origin, con Site same-origin/Mode cors o same-origin/Dest literal empty/User ausente:401 genérico + header CSRF y cookie preauth segura, ningún dato global. Origin presente debe ser exacto; ausente no sustituye Metadata. Origin/Metadata/Host/forwarded falsos o ambiguos:403 sin contexto utilizable; diario caído:503 sin cookie. No navegación ni excepción nonbrowser.
2. Iniciar con CSRF ligado y password correcto:202/desafío5min; ausencia de operador/capacidades/cookie privilegiada. CSRF/origen erróneos no verifican password. Credenciales erróneas401 genérico.
3. MFA válida:200, consume desafío/antirreplay y rota cookie; fallo/replay/expiración rechazan sin sesión concedida. GET sesión200 retorna CSRF nuevo, referencias/capacidades mínimas y expiración1h/15min; no refresh por polling.
4. Resumen200 solo con `plataforma:resumen:leer`: snapshot/backend exacto, sin RF22/PII. JWT móvil/cookie inválida/sin MFA401; capacidad ausente403; auditoría/autoridad no verificable503 sin parciales. Comprobar separación real de ambos canales sin modificar reglas móviles.
5. Verificar antes/después de entrega la revocación/versiones y los límites persistentes/Retry-After; nunca asumir que leer403/503 implica rollback de todos los efectos.
6. Logout con CSRF actual204 sin body, borrado misma cookie/atributos e invalidación comprobada servidor; replay401. Sin CSRF403 no invalida/renueva. Conservar evidencia mínima sin cookies/password/TOTP/secretos.

## Verificación local ejecutada

Únicamente comandos directos, sin npm/pretest/ensure-pg:

```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/operacion-global/http-global-preparado.spec.ts --silent --noStackTrace
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

Antecedente de la preparación anterior: **1 suite /67 tests PASS**, TypeScript **exit0** sin emisión ni incremental. Se conservan esas regresiones actualizando únicamente la expectativa histórica contradictoria de GET sin Origin y el fixture a Metadata fetch completa (GET ya omite Origin por defecto). Cobertura previa: anónimo/JWT móvil firmado fixture, cookies inválidas/duplicadas, ausencia de MFA, CSRF/origen/metadata/host/TLS, bootstrap401, límites de payload/parser, desafío5min/5intentos, versiones/revocación/capacidad antes y después de consulta, fallos de auditoría/commit/lectura, rotación/logout/expiraciones, resumen exacto y composición ausente/incompleta. Ningún test HTTP real/TLS/PG/NTFS operativo; no se cambian las evidencias históricas de otras capas.

### Resultado de corrección GET y ejemplo HTTPS NO ACTIVO

Última ejecución directa, sin pretest/PG:

```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/operacion-global/http-global-preparado.spec.ts test/operacion-global/seguridad-operacion-global.spec.ts test/operacion-global/https-mismo-origen-preparado.spec.ts --silent --noStackTrace
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

**3 suites /198 tests PASS, TypeScript exit0.** Además de las67 regresiones:
GET sin Origin con Metadata estándar (`Sec-Fetch-Dest: empty`, literal, no header
vacío) →401 preauth y200 con sesión; GET con Origin exacto sigue requiriendo
Metadata; Origin inválido no se salva por same-origin; navegación/none/same-site/
cross-site/Metadata ausente o ambigua/duplicados rechazados incluso con sesión.
Host, aliases/rebinding/puerto, origen externo del adapter ausente/inválido y
forwarded forjado no sustituyen TLS/autoridad. Flujo sintético específico
localhost:8443 verifica bootstrap401/iniciar202 y rechazos de alias/otros puertos.
POST de las tres rutas conserva Origin presente, CSRF/contexto/sesión; JWT móvil
no concede autoridad. Prueba de caso privado acredita que la evidencia GET no
habilita iniciar/MFA sin Origin. Ejemplo HTTPS:3 pruebas textuales de defaults,
loopback/origen únicos,404 API antes del único upstream UI y ausencia de proxy
backend; **no parser/validación Caddy ni ensayo realTLS**. No se ejecutó Nest
AppModule, realTCP, TLS, navegador, SQL/PG, NTFS ni provisioning/servicios.
