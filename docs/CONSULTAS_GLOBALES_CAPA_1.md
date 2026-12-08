# Consultas globales — primera capa aislada

2026-12-04. **Implementación interna con dobles, NO habilitada. Ningún endpoint nuevo disponible.**

## Archivos

- `src/dominio/operacion-global/consultas-globales.ts`: proyecciones permitidas, totales, corte/posición internos y paginación.
- `src/dominio/puertos/consultas-operacion-global.port.ts`: lecturas/snapshot, autorización-auditoría obligatorias, cursor y minimización.
- `src/aplicacion/operacion-global/consultas-operacion-global.ts`: `ConsultasGlobales.obtenerResumen`, `listarUsuarios`, `listarEspacios`.
- `src/infraestructura/operacion-global/prisma-consultas-operacion-global.ts`: consultas Prisma reales definidas, NO ejecutadas contra BD.
- `src/infraestructura/operacion-global/proteccion-consultas-global.ts` y `src/dominio/puertos/claves-consultas-global.port.ts`: protección AEAD aislada con material obligatorio inyectado; sin custodia/provider de producción.
- `test/operacion-global/{dobles-consultas-global,consultas-globales.spec,prisma-consultas-globales.spec}.ts`: solo datos/dobles sintéticos.

Se preservaron sin modificación la autenticación parcial anterior, sus dobles y `OperacionGlobalModule` vacío/desconectado. No providers, controllers, guards, AppModule, HTTP, scripts PG, SQL, schema, migraciones, cliente generado, dependencias o clientes web/móvil modificados.

## Tres capacidades, sin autoridad derivada de workspace

| Caso de uso | Capacidad exacta | Categoría mínima de auditoría solicitada |
|---|---|---|
| Resumen | `plataforma:resumen:leer` | PLATAFORMA |
| Usuarios | `plataforma:usuarios:leer-mascarado` | USUARIO |
| Espacios | `plataforma:espacios:leer-estructura` | ESPACIO |

`AutorizacionConsultasGlobal` se inyecta por petición desde futura composición confiable. Ningún método recibe identidad operadora, autorización resuelta, sesión, MFA o rol desde parámetros cliente. No existe defaultallow, fallback workspace, caché permisiva o provider sintético. Falta de autorización/error de dependencia =>503 antes de Prisma. Sesión/MFA/clase/grant inválidos =>401; capacidad insuficiente =>403, antes de datos. El puerto exige revalidación antes de liberar, cuota50/min agregada, auditoría durable antes de resolver, rechazos auditados sin payload y ningún refresh por GET automático. El callback recibe solamente referencias técnicas servidor de operador/sesión para vincular cursor, nunca cookies/identificadores/hash de sesión. La implementación persistente de ese puerto **falta**; la clase parcial `SeguridadOperacionGlobal` no se compone como si ya lo implementara.

Las pruebas ejercitan la clase de seguridad parcial con su unidad en memoria mediante un puente EXCLUSIVO TEST. No demuestran MFA/antirreplay/grants/auditoría persistentes ni atomicidad de revocación/entrega. Normalizan solo el reloj del doble previo porque structuredClone de Node bajo Jest entrega Date de otro realm; no se modificó el código parcial anterior ni se relajaron sus validaciones.

## Consultas y proyecciones exactas

Todas las lecturas de una invocación comparten una transacción Prisma `RepeatableRead`. `RelojBdConsultasGlobal.ahora(tx)` es obligatorio y debe obtener UTC BD del mismo tx; no implementación SQL ni fallback local añadido. Si reloj/lectura/commit fallan,503 sin ceros sustitutivos ni parciales.

**Resumen (3 agregaciones, sin cargar entidades):**

1. `usuario.count`: `creadoEn <= corte`.
2. `espacioDeTrabajo.groupBy(esPersonal)`, `_count._all`, mismo corte: máximo2 grupos. Existentes = personales + equipo, sin multiplicar membresías ni inventar estado activo.
3. `proyecto.groupBy(archivado, esBandejaDeEntrada)`, `_count._all`, `eliminadoEn:null`, mismo corte: máximo4 grupos. Ordinarios activos/archivados por separado; Bandejas activas/archivadas aparte, existentes = ambas. No se infiere una Bandeja por espacio.

`definicionVersion=global-stock-v1`, `ventana=null`, `asOf` del reloj BD. `poblacion` es representación descriptiva interna de las cuatro poblaciones ratificadas: `{usuarios:"EXISTENTES",espacios:"EXISTENTES_PERSONALES_Y_EQUIPO",proyectos:"ORDINARIOS_NO_ELIMINADOS",bandejas:"NO_ELIMINADAS_SEPARADAS"}`. No acredita un nuevo contrato HTTP desplegado. Sin tareas/progreso/vencidas/ritmo/estimaciones globales.

**Usuarios:** `usuario.findMany` con `select:{id,creadoEn,email,_count:{select:{membresias:true}}}`. Solo se leen email para máscara servidor, ID para referencia opaca/keyset y fecha para orden; nunca se seleccionan nombre/foto/passwordHash/tokenVersion/resetTokenHash/MFA. TotalEspacios = conteo backend de membresías únicas usuario/espacio. Se entregan exactamente `{referencia,emailMascarado,totalEspacios}`. No se procesa la fila centinela. Se rechaza máscara idéntica al email o referencia idéntica al ID interno, sin inventar algoritmo nuevo.

**Espacios:** `espacioDeTrabajo.findMany` con `select:{id,creadoEn,esPersonal,_count:{select:{membresias:true}}}`. Una sola agregación `proyecto.groupBy(espacioId,esBandejaDeEntrada)` sobre IDs visibles de la página, `eliminadoEn:null`, sin filtro archivado: incluye ambos estados. Máximo100 IDs/200 grupos; no consulta por espacio, base completa ni roster. Entrega exactamente `{referencia,esPersonal,totalMiembros,totalProyectosOrdinarios,totalBandejas}`. Conteos relacionados corresponden al snapshot actual de esa página, no historial reconstruido al corte de una página anterior.

Todos los DTO se construyen por allowlist, nunca spreads de entidades. Correos completos y campos internos de orden no salen del adaptador/DTO. Sin logs, payload de auditoría o caché de resultados añadidos. IDs/máscaras/conteos siguen correlacionables, no anónimos.

## Filtros, orden, cursor

- Resumen sin filtros. Usuarios: `limite,cursor,referencia` exacta. Espacios: los mismos + `esPersonal`. Sin q/search/email/nombre/regex/orden/columnas/roles/capacidades arbitrarios.
- Entrada de aplicación: límite numérico entero1–100/default20 y booleanos verdaderos, sin coerción truthy. La futura coerción HTTP exacta sigue pendiente; no se fija aquí un formato de URL nuevo.
- `MinimizacionConsultasGlobal.idDesdeReferencia` resuelve exacto a ID indexable; no escanea todas las filas para enmascarar/buscar. Referencia de formato inválido =>400; listados sin coincidencias quedan vacíos, sin ruta de detalle nueva.
- `take=limite+1`, orden fijo `creadoEn asc,id asc`. Keyset: fecha mayor al ancla, o misma fecha e ID mayor; `creadoEn <= corte` siempre. Sin offset ni dependencia de que sobreviva el ancla. Solo se sella el último visible si hay centinela.
- Cursor obligatorio opaco/autenticado por puerto, sin clave ni provider predeterminados. Se comprueban operador/sesión/capacidad/ruta/filtros/límite/corte, ancla válida y fecha de emisión. Rechazo en `ahora >= emitidoEn+900000ms`; emisión futura/corte posterior a emisión/ancla posterior al corte inválidos. Una continuación conserva el corte y obtiene su propia emisión; ninguna modifica la vigencia del cursor presentado.
- Reautorización por página, sin continuar tras revocación. Corte excluye nuevas filas del directorio, no es snapshot inmutable entre páginas ni garantiza supervivencia de borrados. No se comparte snapshot con resumen posterior.

## Verificación local

Desde Backend-SamProject, invocación directa para NO ejecutar pretest/ensure-pg:

```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/operacion-global/proteccion-consultas-global.spec.ts test/operacion-global/prisma-consultas-globales.spec.ts test/operacion-global/consultas-globales.spec.ts --silent
node node_modules/typescript/bin/tsc --noEmit --incremental false
```

Regresión de la primera capa: **2 suites /58 tests PASS** conservados. Resultado ampliado al pie. Durante elaboración se corrigieron errores de tipado locales y la incompatibilidad de realm del reloj/cursor en los dobles nuevos; no se corrigió ni dio por terminada la autenticación anterior. Ninguna prueba DB integration/HTTP/TLS ejecutada.

## Bloqueos y pendientes, sin habilitar por inferencia

- Autoridad independiente persistente, repositorios de operadores/sesiones/grants, MFA vigente/antirreplay, límites y auditoría append-only durable antes de entrega. Frontera de revocación/consulta/diario/entrega real por implementar/probar.
- Adaptador AEAD/referencias implementado únicamente aislado, no conectado; custodia/provisionamiento y aprobación de política de máscara G1 pendientes. Los dobles originales de mapas/máscara constante siguen exclusivamente en tests; NO son fallback.
- Reloj BD transaccional real y pruebas de snapshot/consultas/volumen autorizadas pendientes.
- El cliente Prisma existente tipa los modelos estructurales usados (tsc PASS), pero su declaración generada NO incluye los modelos globales G2 presentes en schema. No se regeneró ni se usaron esos modelos. La futura persistencia auth/global queda bloqueada hasta compatibilidad/autorización de generación/aplicación aislada; este trabajo no prueba compatibilidad con una BD real ni aplica SQL G2.
- SQL/migraciones/aplicación real, primer operador/MFA/provisioning, origen HTTPS/TLS/proxy, no-store éxito/error, CSRF, guards exclusivos, aislamiento bidireccional, composición/HTTP y despliegue siguen fuera de esta capa y requieren sus permisos. No arrancar AppModule/servicios ni conectar este adaptador a datos reales sin completar y verificar esos controles.

**Pruebas unitarias ≠ integración BD ≠ autenticación real ≠ endpoint disponible.**

## Ampliación aislada — protecciones de consulta (2026-12-04)

- `ProteccionConsultasGlobal` implementa los dos puertos existentes y exige `AnilloClavesConsultasGlobal`: raíz dedicada de32bytes por keyId público (allowlist1–8, id ASCII1–32), activa obligatoria. No proveedor de custodia disponible: no puede construirse sin inyección confiable. No env/archivos/BD/red, claves reales, default secrets ni reutilización JWT. Material artificial solo en memoria de Jest. Las raíces suministradas se copian/derivan, no se retienen; KeyObjects en campos privados no serializables.
- **AES-256-GCM**, no HMAC etiquetado como cifrado. HKDF-SHA256 estándar separa claves por versión/keyId/propósito: cursor, referencia USUARIO, referencia ESPACIO y comprobación. Nonce96bits aleatorio de `node:crypto`, tag128bits; versión/keyId/propósito autenticados en AAD. No negociación de algoritmo cliente. Formato interno `gq1.kid.nonce.ciphertext.tag` / `gr1...`, base64url canónico. Sin comparación de firma JS: autenticación GCM en OpenSSL. Cambiar kid por otro permitido tampoco valida el tag.
- Tupla cifrada del cursor con versión1, definición stock y orden **fijos**, vínculo técnico autorizado operador/sesión, capacidad/ruta, filtros exactos/límite, corte/emisión/ancla. No cookie/hash/credencial de sesión ni grant cliente. El puerto actual no expone referencia grant: su vigencia/versiones siguen siendo comprobación obligatoria de autoridad por página, no una autoridad derivada del cursor. Se conserva el control de expiración15min de aplicación/reloj BD (`>=`), sin reloj local nuevo.
- Cotas previas: cursor4096 caracteres, referencia1024, plaintext3000bytes antes de JSON.parse, IDs/vínculos128bytes, máscara entrada320bytes; tuplas de escalares exactas/canónicas, fechas enteras válidas, nonce/tag de longitudes fijas. Extras/algoritmos/orden/versiones/tipos/encoding malformados se rechazan sin reflejar entrada. `verificarDisponibilidad` obligatorio en ambos puertos antes del snapshot: preflight RNG/AEAD sin caché; errores503 sanitizados. Si se produce un fallo posterior al preflight, tampoco se entrega información parcial (no se promete que el hardware no pueda fallar tras leer).
- Referencias **aleatorizadas**, opacas/reversibles indexables por entidad y clave, sin PII ni ID legible, sin tabla ni nuevos campos Prisma. Mismo ID puede producir referencias distintas; G0 no exige determinismo/estabilidad ni ID público CUID. Cualquier referencia emitida bajo clave permitida resuelve el mismo ID exacto (filtro usable copiando referencia). Categoría/propósito separados criptográficamente; no sirven como autorización. Rotación: nueva instancia confiable escribe activa/lee allowlist; retirada invalida cursores **y referencias** de esa clave. Custodio/cadencia/ventana de conservación por aprobar, no rotación operativa implementada.
- Máscara de seguridad aislada = **redacción total `***@***`**: no conserva usuario, dominio ni longitud, no identidad/anonimización. Entrada vacía/desmesurada/control o colisión con el propio literal =>503 cerrado, nunca email completo. La política funcional exacta estaba pendiente en G0 y **sigue requiriendo aprobación antes de integración**; no se ratifica por estos tests ni se infieren nuevas búsquedas/PII. No se incorporó nombre de usuario ni nuevos campos de respuesta.
- Selects/DTOs, stock/filtros/orden, permisos y dependencia de auditoría originales intactos. `OperacionGlobalModule`, auth/MFA parcial anterior y trabajos LAN/IP no modificados. Sin HTTP/AppModule/PG/schema/migraciones/generación Prisma/instalaciones/servicios/clientes.
- Tests adicionales ejecutan el adaptador real con claves fixture y Prisma doble: alteración nonce/cifrado/tag/keyId, formato/tipos/versiones/orden/canónico/UTF8/cotas, rotación/separación, cruces de contexto/filtros/límite/ruta, emisión futura/expiración exacta, minimización/colisiones, errores sin secretos y preflight antes de query. No acreditan persistencia auth/grant/MFA, diario durable, reloj BD real ni frontera transaccional de revocación/entrega. Esos bloqueos de la sección anterior permanecen.
- Verificación final con los comandos anteriores: **3 suites /151 tests PASS =58 previos +93 nuevos**. TypeScript `--noEmit --incremental false`: **exit0**, sin emisión. Durante elaboración se corrigió el tipado del doble Prisma y el spy de RNG del módulo CommonJS en Jest; la última ejecución completa de las tres suites es verde. Sin pretest/PG ni suites generales.
