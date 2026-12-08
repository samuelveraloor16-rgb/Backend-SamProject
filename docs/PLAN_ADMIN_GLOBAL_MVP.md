# Administración global — plan de reemplazo MVP académico

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

2026-12-06 · **Dirección y documentación aprobadas; NO implementación ni habilitación.**

## Alcance y precedencia

Este plan sustituye, para el futuro MVP, la arquitectura especializada G0–B1 incompatible con el reemplazo convencional descrito aquí. G0 conserva sus payloads, errores, minimización y controles compatibles; G1 y B0/B1 quedan como historia técnica, no como otra secuencia obligatoria paralela. No se declara ningún PASS operativo.

La aprobación actual NO autoriza código, operadores/grants, claves, configuración TLS, DDL/applySQL, conexiones, pruebas reales, servicios ni retirar el bloqueo503. No se toca el laboratorio: sus gates permanecen íntegros y su código apartado de la futura composición MVP. No sustituir el diseño completo por desactivar validaciones individuales.

RF-29–34 siguen siendo administración **por espacio**, con JWT habitual y roles locales; no conceden autoridad global. El QA manual local aprobado es antecedente del usuario, no una prueba global ejecutada aquí. No se crean RF ni super-admin omnipotente, escrituras de negocio, exportación global, suplantación, métricas globales de tareas o acceso al contenido privado.

Ruta web real elegida: **`/operacion`**, independiente de `/espacios` y de la demo sintética `/demo/plataforma`. API: `/api/v1/operacion`. Exactamente cinco lecturas y cuatro rutas técnicas:

| GET de negocio | Capacidad backend explícita |
|---|---|
| `/resumen` | `plataforma:resumen:leer` |
| `/usuarios` | `plataforma:usuarios:leer-mascarado` |
| `/espacios` | `plataforma:espacios:leer-estructura` |
| `/proyectos` | `plataforma:proyectos:leer-estructura` |
| `/sistema/estado` | `plataforma:salud:leer` |

Técnicas: GET `/sesion`, POST `/auth/iniciar`, POST `/auth/verificar-mfa`, POST `/auth/salir`. Se conservan cuerpos G0, bootstrap401 con cookie preauth/header CSRF, inicio202 con desafío, MFA200 con cookie, sesión200 y logout204; errores `{statusCode,message,error}`, 400/401/403/404/429/503/500 sanitizados. No endpoint público de provisioning, recuperación ni auditoría.

## Reemplazo auth/crypto completo

- Operador independiente de Usuario/membresías; contraseña bcrypt **cost12**, alta/cambio ≥15 puntos de código y ≤72 bytes UTF-8, login no vacío ≤72 bytes, sin truncar/normalizar. Capacidades persistidas deny-by-default, sin wildcard/herencia de ADMIN local.
- TOTP obligatorio RFC6238/HMAC-SHA-1, secreto CSPRNG160bits, seis dígitos, paso30s, ventana±1. Marca monotónica persistente **por versión del factor**: aceptar solo paso mayor; confirmar enrolamiento consume también el paso. Ante coincidencias elegir el mayor admisible. Nunca rebajar marca por reloj ni restaurar factor revocado.
- Secreto TOTP en sobre nuevo `mvp1`: **AES-256-GCM**, nonce CSPRNG96bits nuevo por cifrado, tag128bits, `keyId`, versión y ciphertext. AAD canónica por tupla `["mvp1","TOTP",keyId,operadorId,factorId,versionFactor]`, reconstruida desde servidor; no concatenación ambigua ni negociación cliente. Fallo RNG/tag/clave: cerrado.
- Clave TOTP servidor independiente, 256bits, fuera de BD/repositorio/raíz web, custodia con permisos ordinarios mínimos y respaldo separado protegido. Rotación con nuevo material/keyId, sin reutilizar nonces deliberadamente ni prometer unicidad perfecta. **Sin reservas de nonce/usos ni sellado T1/T2/T3.** No aceptar/importar ciphertext, claims, cookies, factores ni autoridad del laboratorio: reenrolamiento y sesiones nuevas mediante acto futuro autorizado.
- Sesión opaca random256bits (base64url canónico43), persistir **solo SHA-256 del identificador**, índice único; nunca JWT global. Referencia técnica de sesión distinta del token/hash. Vence al mínimo(creación+1h, última actividad válida+15min). GET/polling, errores y revalidaciones no renuevan inactividad; sin evidencia servidor distinguible de acción explícita, ningún GET la renueva. No refresh nuevo.
- Contexto preauth/desafío también random256bits con hashSHA256; sin autoridad intermedia. Preauth5min absoluto, desafío5min propio/un uso, máximo5 **fallos**; cuarta fallida seguida de quinta válida puede completar si quedan presupuestos. Consumir/rotar contexto y sesión anterior tras MFA. Reset/revocación/logout invalidan material inmediatamente.
- CSRF sincronizador random256bits, comparación constante ligada a fila/etapa; token recuperable estable, no rotación en GET ni extensión TTL. Guardar hash verificador y sobre AES-GCM bajo **clave CSRF distinta de TOTP**; AAD incluye propósito PREAUTH/DESAFIO/SESION, fila, versión y vencimiento absoluto. Reutilizar preauth vigente devuelve mismo token/TTL; padre consumido no vuelve a emitirlo ni pierde vínculo con desafío vivo. No token en URL/storage/logs.
- Cursores15min y referencias reversibles opacas conservan contrato, con AES-GCM y **claves diferenciadas por propósito** cursor/referencia-USUARIO/ESPACIO/PROYECTO, mediante HKDF-SHA256 desde raíz de consultas independiente de auth. Cursor ligado a sesión/operador/capacidad/ruta/filtros/límite/corte; cada página reautoriza. Pseudónimos de auditoría/limitación: HMAC-SHA256 con clave dedicada, no clave TOTP/CSRF/cursor ni hash simple de IP/identificador. `keyId` solo selecciona claves servidor conocidas. No heredar sobres laboratorio.

## Persistencia mínima nueva y transacciones convencionales

Modelos propuestos separados de tablas de negocio; nombres finales/DDL quedan para implementación autorizada. No requieren tablas de gate, claim, epoch, intención ni reserva criptográfica.

| Tabla | Datos e invariantes mínimos |
|---|---|
| OperadorGlobalMvp | id, identificador único exacto, passwordHash, activo, versión de credencial/autorización y timestamps; nunca FK que herede rol Usuario |
| CapacidadOperadorMvp | operadorId + capacidad allowlist únicos, concedida/revocadaEn, referencias de autorización; conservar metadatos revocados |
| FactorTotpMvp | id, operadorId, versión única por operador, sobre/keyId, estado pendiente/activo/revocado, mayorPasoAceptado; una versión activa |
| SesionOperacionMvp | tokenHash único, referencia técnica, operador/factor/versiones, creación/última actividad/expiración/revocación, CSRF hash/sobre |
| ContextoDesafioMvp | tokenHash único, tipo PREAUTH/DESAFIO/ENROLAMIENTO_CLI, padre/browser hash, operador/versiones cuando proceda, CSRF hash/sobre, fallos, creación/expiración/consumo; enrolamiento CLI10min/un uso |
| AuditoriaOperacionMvp | evento append-only por aplicación, actor/referencia pseudónima, operación/capacidad/categoría, UTC, resultado/requestId servidor; sin payloads, IP cruda, emails, secretos ni tokens/hashes de credenciales |
| LimiteIntentosMvp | clave técnica pseudónima + política únicos, ocurrencias acotadas de ventana y noAntes; actualización atómica/índices y purga por vencimiento; no fila por texto arbitrario |

Usar Prisma/PostgreSQL con transacciones estándar, reloj UTC de BD, locks sobre operador y CAS por versión/marca/estado. Revocación CLI, emisión MFA y autorización final toman la misma ancla del operador, en orden fijo; cambios de capacidades incrementan versión y revocan sesiones/desafíos afectados. La validación en memoria no sustituye relectura persistente.

En MFA, una transacción revalida operador/capacidades/factor/versiones/tiempo/presupuestos, hace CAS de marca (`anterior` esperada y `nuevo>anterior`), consume desafío/contexto, revoca sesión previa, crea sesión y anexa auditoría. Conflicto/rollback no emite cookie; concurrencia con mismo paso solo permite una aceptación confirmada. Fallos admitidos persisten contador y evento conjuntamente; no se revierten porque luego se devuelva401/429.

Lecturas: proyección mínima en snapshot RepeatableRead; antes de liberar respuesta revalidar autoridad/tiempos bajo ancla compartida con revocación y confirmar evento de lectura. Se puede reutilizar snapshot de consultas y transacción final corta de autorización/auditoría; no se promete snapshot universal entre páginas ni atomicidad BD/red. Si falla persistencia de diario/autoridad, **503 sin parciales, ceros ni fixtures**. Commit incierto: no entregar ni reintentar automáticamente MFA/login; comprobar estado mediante nueva interacción, sin reemitir credenciales de un resultado desconocido. Reinicio normal no exige gate/epoch permanente; la confianza se limita al host y BD convencionales.

Límites persistentes conservados: 5fallos/15min compartidos password+MFA por operador (desconocidos en bucket común) y por IP confiable; atraso1/2/4/8/16s hasta30s como `noAntes`/429, sin sleep ni bloqueo permanente, éxito no limpia ventana. Lecturas50/min/operador agregado. Emisiones preauth10/IP/5min, 5/contexto verificado/5min y60/global/min; solicitudes técnicas30/IP/min y120/global/min; contextos/desafíos vivos300global/10IP, padre+hijo como una unidad. Aplicarlos mediante transacciones/contadores ordinarios, no protocolo de reserva durable. Rechazo barato no gasta fallos del operador.

**Simplificación explícita frente a B0:** no pool especializado300IP/32operadores, presupuesto combinado100000filas/256MiB, contador q65536, intervalos de cobertura/rollover certificado ni framework de saturación. No son retenciones ni límites de producto. Mantener tamaño auth8192bytes, DTO/headers acotados y claves de rate limit finitas/expirables; rechazos pre-core bajo flood pueden agregarse de mejor esfuerzo, sin afirmar auditoría exacta por paquete. Intentos admitidos, cambios técnicos/CLI y cada lectura sí requieren evento persistido before-release; fallo de escritura impide éxito/datos. Cuota conocida agotada devuelve429/Retry-After, no cierre terminal.

## Custodia, auditoría y restore: garantías limitadas

Se **posponen** NTFS especializado, barrera externa, gate/epoch permanente, T1/T2/T3, reservas nonce/claim/sellado y certificación avanzada de durabilidad/antirrollback. No se eliminan del código legado para hacerlo pasar; el nuevo módulo reemplaza la composición completa. Permisos ordinarios del host/BD y protección de archivos de claves siguen siendo necesarios.

Auditoría básica restringida al servicio para inserción; lectura/purga solo por procedimiento autorizado, sin sexta vista. No promete resistencia a administrador del host/DB, pérdida de WAL, rollback malicioso, failover ni certificación física de commit. El host, reloj, administrador BD, backups y custodios forman parte de la base de confianza; ACK de transacción PostgreSQL es la garantía convencional asumida.

**Retenciones intactas:** diario90d desde evento; metadatos de capacidades/grants revocados90d desde revocación; material utilizable invalidado inmediatamente y residuos sesión/contexto7d desde revocación/expiración; backups máximo90d; revisión grants30d. Marcas de factor revocado no rehabilitan autoridad. Los intervalos/claims especializados no se generan en MVP; sus registros legados no se purgan ni migran aquí.

Restore futuro: mantener superficie global cerrada, restaurar bajo autorización, **revocar todas las sesiones y contextos/desafíos restaurados**, contrastar capacidades/operadores/factores con registro administrativo de revocaciones posterior al backup y reaplicar bajas antes de abrir. Si no puede acreditarse vigencia, deshabilitar capacidades/factores afectados y exigir nueva autorización/reenrolamiento, nunca asumir snapshot=autoridad actual. Rotar claves comprometidas/no confiables y verificar diario/retenciones; no restaurar secretos revocados para recuperar acceso. Procedimiento manual confiable, no garantía antirrollback especializada.

CLI offline futura: identidad y autorización independientes verificadas, entrada sin eco/secretos en argumentos/logs, auditoría; enrolamiento10min/un uso confirmado por TOTP, sin concesión automática. Recuperación exclusivamente **revocación y reenrolamiento TOTP** con verificación administrativa independiente, sin bypass MFA, códigos de recuperación, email ni HTTP de alta/reset.

## Reuso comprobado en fuentes, no evidencia de ejecución

Rutas siguientes relativas al workspace; lectura focal de archivos actuales, sin inspección de procesos/BD ni reutilizar informes antiguos como prueba:

- `Backend-SamProject/src/dominio/operacion-global/` y `dominio/puertos/consultas-operacion-global.port.ts`: capacidades/tipos stock y contratos de tres consultas; el puerto actual solo contempla resumen/usuarios/espacios. Reutilizar dominio/allowlists, adaptar versiones/puertos auth al modelo nuevo; no arrastrar UOW de laboratorio.
- `src/aplicacion/operacion-global/consultas-operacion-global.ts`: `obtenerResumen`, `listarUsuarios`, `listarEspacios`, validación/paginación, allowlist final; autorización es dependencia obligatoria. **No cinco consultas completas.**
- `src/infraestructura/operacion-global/prisma-consultas-operacion-global.ts`: snapshot RepeatableRead, count/groupBy stock, select mínimo usuarios/espacios y conteos sin N+1. Reusar queries/proyecciones, adaptar cliente Prisma aislado `.artifacts/operacion-global-prisma` y reloj al esquema MVP autorizado, sin ejecutar el adaptador hoy.
- `src/interfaces/http/operacion-global/operacion-global.controller.ts` y `dtos-http-global.ts`: cuatro rutas técnicas y **solo GET resumen** preparados; DTO auth estrictos reutilizables. Usuarios/espacios requieren aún transporte; proyectos y salud requieren casos de uso, puertos/DTO/select y adaptadores además de transporte. Salud categórica API/PERSISTENCIA/AUDITORIA, sin exponer topología ni activar servicios/IA.
- `src/infraestructura/operacion-global/proteccion-consultas-global.ts`: patrón AEAD/keyId/HKDF para cursor/referencias y máscara total `***@***`; adaptar dominio PROYECTO y claves nuevas, no reutilizar material. `compatibilidad-auth-b1.ts` contiene bloqueo503 incondicional; `operacion-global.module.ts` es esqueleto vacío. Se conservan sin cambios.
- `AdminWeb-SamProject/src/operacion/{client.ts,contract.ts,controller.ts,OperacionPage.tsx,StockSummary.tsx}`: cliente same-origin sin JWT/storage, máquina de estados y resumen/presentación separados; **solo auth/sesión/resumen** preparados, faltan cuatro clientes/vistas de directorios/salud. `src/App.tsx` separa `/operacion`, `/espacios` y demos.
- `AdminWeb-SamProject/src/demo/plataforma/{DemoLayout.tsx,demo.css,components/}`: diseño aprobado reutilizable visualmente; **DemoLayout importa fixtures**, no importarlo directamente en ruta real. Extraer futuro shell/layout presentacional compartido sin datos/fixtures; demo lo alimenta sintéticamente y `/operacion` solo con API. Hoy OperacionPage reutiliza CSS, no fixtures. No transformar demo ni importar sus páginas/presentation/helpers de datos.

## Solo tres bloques funcionales futuros

| Bloque implementable, sujeto a autorización | Entrega y aceptación básica futura |
|---|---|
| **1. Acceso operador convencional** | Nuevo módulo/puertos/modelos y adaptadores auth/crypto/auditoría/limitación + CLI offline, cuatro rutas técnicas sin exposición inicial. Jest focal: password sin truncar, TOTP/replay concurrente, desafío un uso/quinta válida, expiración1h/15min, CSRF/origen, revocación y fallo de diario; credenciales global/local no intercambiables. Revisión del DDL aditivo independiente y compatibilidad Prisma antes de permiso de aplicación. |
| **2. Cinco lecturas minimizadas** | Reusar tres consultas; completar proyectos/salud y transporte de directorios. Verificar capacidades por ruta/página, filtros/cursor manipulado o vencido, selects sin PII/secretos, stock sin duplicar Bandeja, salud categórica y503 sin datos si falla autoridad/diario. Pruebas focales primero con dobles; integración PG real solo autorizada posteriormente. |
| **3. Rama real y aceptación privada** | Shell reusable sin fixtures + cliente/vistas `/operacion` protegido por sesión/capacidades backend; conservar demo/workspace. Con permisos específicos posteriores: persistencia real/CLI/TLS confiable y QA manual navegador login+TOTP/cinco GET/logout/revocación/CSRF/expiración/fallo de auditoría; errores limpian datos y jamás muestran fixtures. Validar restore básico cerrado antes de reapertura. No declarar producción ni RF completos. |

## Antes de habilitar

Topología futura: módulo Nest **privado** del monolito, sin duplicar schedulers/workers del AppModule ni publicar superficie por listener LAN. Origen mismo aprobado **`https://localhost:8443`** con TLS confiable; no se presupone TLS actualmente listo ni se elige/arranca puerto Nest nuevo aquí. Proxy confiable acotado, no X-Forwarded-* arbitrarios. Cookies `__Host-samproject-operacion` / `__Host-samproject-preauth`, Secure/HttpOnly/SameSite=Strict/Path=/ sin Domain; HTTPS/origen/CSRF nunca se relajan para demo.

Conservar política GET G0: sin Origin solo fetch same-origin con TLS/Host exactos y Fetch Metadata coherente completa; si Origin existe debe coincidir exactamente. POST exige Origin presente exacto + CSRF/contexto y Metadata; no navegación API, comodines/reflejo CORS ni fallback HTML. No-store éxito/error y logs sanitizados.

Permisos pendientes, no veinte gates nuevos: autorizar implementación/pruebas de los bloques; después DDL **independiente y aditivo** en PG existente autorizado (no nueva BD obligatoria ni `migrate deploy` global sobre prefijo11, sin activar17C/B3); designar custodios/operador y autorizar provisioning; autorizar configuración TLS/servicios y aceptación real antes de habilitación expresa. No usar pruebas con dobles como acreditación de PG/TLS. La retirada503 necesita decisión posterior y composición nueva validada, **no borrar su guard legado**.

Esta entrega solo crea este plan y antepone notas de precedencia a G0/G1. No código/schema/migrations, CONTRATO_API, documentos raíz, clientes, SQL/conexiones, secretos, instalaciones, pruebas, Git ni intervención/inspección de PG<PID_LOCAL>/Nest3007/Metro8081/Vite5173. El orquestador registra ESTADO/DECISIONES y la coexistencia normativa.
