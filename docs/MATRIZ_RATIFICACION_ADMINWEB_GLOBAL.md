# Matriz de ratificación — primer AdminWeb global privado real

## Actualización G0 — ratificación expresa posterior (2026-12-02)

**Estado actual: P-G-01…09 RATIFICADAS EN ARQUITECTURA / CONTRATO PRELIMINAR; NO IMPLEMENTADO / NO HABILITADO. G1 pendiente.** El nuevo mensaje del usuario ratifica explícitamente las recomendaciones de esta matriz con sus condiciones y limita esta etapa a documentación G0. No se vuelven a pedir los nueve SÍ/NO ya resueltos. Las filas y expresiones PENDIENTE/por aprobar del cuerpo inferior se conservan como **historial anterior a esta ratificación**, no como estado arquitectónico actual.

Quedan adoptados el operador independiente finito, las cinco lecturas, CLI offline, TOTP obligatorio, sesión opaca1h/15min, minimización, retenciones90d/7d, guards/revocación y stock global separado de RF22. Ningún super-admin omnipotente ni privilegio heredado de workspace. Primer operador/ejecutor/custodios, origen HTTPS/certificado, criptografía concreta y bootstrap CSRF siguen sin designar/diseñar: son requisitos operativos G1 y posteriores, **no invalidan ni reabren G0**. No hay autorización para código, dependencias, SQL/migraciones, cuentas/grants, servicios, clientes o pruebas.

Contrato preliminar backend: [CONTRATO_OPERACION_GLOBAL_G0.md](CONTRATO_OPERACION_GLOBAL_G0.md). Secuencia siguiente, solo plan: [PLAN_G1_OPERACION_GLOBAL.md](PLAN_G1_OPERACION_GLOBAL.md). El orquestador registra la precedencia normativa en un adicendum dedicado; RF29–34 se conservan para workspace. AGENTS, DOCX y adicendum1.2 no se reescriben aquí. Fase5 no se declara completada ni se altera el orden después de Fase4.

---

## Historial — matriz presentada antes de G0

Fecha: 2026-12-02. **PROPUESTA DOCUMENTAL; SEGURIDAD ENTERAMENTE PENDIENTE DE RATIFICACIÓN.**

## 1. Alcance y precedencia

La base visual y la intención de una consola principal global están aprobadas como dirección del usuario; no se proponen rediseños. Eso **no aprueba** actores, permisos, autenticación, persistencia ni ejecución. Los administradores de espacio permanecen exclusivamente locales a sus espacios. El primer incremento funcional propuesto usa datos reales minimizados, no fixtures, pero hoy no existe autorización para conectarlos.

Esta matriz concreta, sin sustituirla ni rehacer su estudio, `docs/PROPUESTA_ADMINWEB_GLOBAL.md` (§3–9, P-G-01…09 y G0…G4). Sus IDs conservan exactamente su tema original. Base leída: AGENTS raíz; DERCAS DOCX (§2.1, RF22, §5–7, incluidas tablas); adicendum1.2; DECISIONES/ESTADO actuales; CONTRATO_API (auth, roles, RF15/RF22 y límites de activación); memorias13/15/354 completas. La descripción del scaffold anterior en la propuesta es antecedente, no diagnóstico actual de la demo visual.

**Sigue vigente la prohibición de super-admin.** RF29–34, contrato y decisiones aprobados de administración por espacio se preservan hasta un nuevo adicendum expresamente ratificado y registrado por el orquestador. G0 requiere ese cambio explícito de requisitos y precedencia; no basta renombrar un super-admin como operador. Esta propuesta recomienda un principal de seguridad distinto y acotado, no un rol omnipotente. Ninguna fila está aprobada por inferencia de la aceptación visual. No declara Fase5 terminada ni altera el orden vigente de fases.

## 2. Nueve decisiones para responder SÍ / NO

En cada fila: **estado de seguridad PENDIENTE**. Un SÍ ratifica la recomendación documental indicada; no autoriza código, instalaciones, SQL, provisioning o arranque. Un NO debe indicar la alternativa deseada antes de continuar.

| ID y semántica de la propuesta existente | Recomendación concreta para el primer funcional privado | Elección/confirmación exigida al usuario | Estado |
|---|---|---|---|
| **P-G-01 · Actor y capacidades mínimas** | Principal operador independiente, deny-by-default y grants persistentes. Primer operador con exactamente las **cinco capacidades** de §3, sin `*`. Auditoría lectora y métricas por proyecto quedan fuera del MVP, como capacidades adicionales separadas; no se elimina la obligación de registrar auditoría. | ¿SÍ a las cinco lecturas, sin escritura de negocio ni acceso al contenido privado? | PENDIENTE |
| **P-G-02 · Provisionamiento y revocación fuera del navegador** | Identidad operadora en almacén independiente, creada solo por CLI offline del administrador de servidor expresamente autorizado. Primera concesión explícita de las cinco capacidades tras enrolamiento MFA verificado; sin cuentas por defecto, seeds ni autorregistro. Revocación de grant invalida todas sus sesiones inmediatamente en servidor. Custodia y primer destinatario en §4. | ¿SÍ a CLI y custodia propuesta? Identificar quién autoriza, quién ejecuta, quién será el primer operador y quién custodia recuperación, por canal administrativo seguro; hoy todos PENDIENTES. | PENDIENTE |
| **P-G-03 · Sesión/audiencia de operador separadas** | Cuenta independiente con hash bcrypt cost12; sesión opaca persistida solo como hash, cookie exclusiva `__Host-samproject-operacion`, Secure/HttpOnly/SameSite=Strict/Path=/, sin Domain. Clase/audiencia servidor `samproject-operacion`; MFA **TOTP obligatorio en MVP**, WebAuthn como mejora de producción resistente a phishing. Absoluta1h, inactividad15min, desafío5min y token de enrolamiento offline10min, todos de un uso cuando corresponda. HTTPS mismo origen obligatorio. Detalles §5. | ¿SÍ a TOTP obligatorio y estos TTL, o elegir WebAuthn obligatorio desde el inicio aceptando bloqueo hasta verificar viabilidad? Aprobar por separado topología HTTPS/certificado antes de datos reales. | PENDIENTE |
| **P-G-04 · Frontera y arquitectura propuestas** | Módulo NestJS del monolito con dominio/grants separado de membresías, puertos de autorización/sesión/lecturas/auditoría/reloj, guards de sesión y capacidad en cada petición. Releer grant/MFA/sesión por petición, sin caché permisiva de grants. Aislamiento bidireccional sin debilitar JWT antiguo; fail-closed. | ¿SÍ a separación servidor y plan de compatibilidad/migración aislada de §8? No habilita todavía schema ni SQL. | PENDIENTE |
| **P-G-05 · Vistas mínimas** | Usuarios: referencia opaca, email enmascarado servidor, totalEspacios; **omitir creadoEn** en MVP. Espacios/proyectos: solo referencias, flags y conteos de §6; nada de nombres reales, emails completos, fotos, roster o texto de tareas. Salud protegida y categórica. Cursor20/default,100/máximo,15min; filtros allowlist. | ¿SÍ a estos campos mínimos y sin búsquedas libres ni fechas de usuario? Reconocer que máscaras/IDs siguen siendo datos correlacionables; revisión de privacidad previa a producción. | PENDIENTE |
| **P-G-06 · Auditar también lecturas** | Auditoría durable append-only/restringida de accesos, sesiones, CLI y lecturas; sin payloads ni secretos. Retener diario90d y metadatos mínimos de grants revocados90d; sesiones sin vigencia: anular secreto/hash inmediatamente y purgar fila residual a7d. MFA eliminada al retirar identidad según procedimiento controlado, nunca en diario. Fallo de auditoría sensible→503 sin datos. §7. | ¿SÍ a90d/7d y custodia de §4? Son plazos propuestos, no exigencia legal; validar privacidad, backups y borrado antes de producción. | PENDIENTE |
| **P-G-07 · Definiciones candidatas, no cifras verificadas** | Resumen solo stock: usuarios registrados, espacios personales/equipo, proyectos ordinarios activos/archivados y Bandejas separadas. **Omitir tareas, estados, vencidas, actividad, progreso y estimaciones globales en MVP.** Corte reloj BD, RepeatableRead si hay varias consultas; no conteos frontend. §7. | ¿SÍ a este subconjunto explícito del borrador, sin reinterpretar RF22/RF15 ni inferir actividad? | PENDIENTE |
| **P-G-08 · Misma fuente para un mismo proyecto** | Mantener RF22 intacto y coherencia como obligación futura, no prueba realizada. No incluir endpoint/capacidad global de métricas por proyecto en primer incremento. Si se aprueba después, reutilizar cálculo/servicio con ámbito servidor autorizado independiente, nunca miembro ficticio ni bypass HTTP. | ¿SÍ a excluirlo del MVP y mantener bloqueada la extensión hasta autorización específica? | PENDIENTE |
| **P-G-09 · Borrador de endpoints protegidos de operación** | Cinco GET de negocio de §6 y cuatro rutas de sesión de §5, bajo `/api/v1/operacion`. Sin alta/grants HTTP ni exportación. Lecturas50/min/operador, paginación acotada; autenticación5 fallos/15min por principal y por IP, atraso progresivo sin bloqueo permanente; §5–6. | ¿SÍ a rutas, entradas, respuestas y límites propuestos? Código, pruebas, dependencias, SQL, provisioning y servicios precisan autorizaciones posteriores separadas. | PENDIENTE |

## 3. Allowlist exacta y denegaciones

El primer grant puede contener las cinco capacidades explícitas:

1. `plataforma:resumen:leer`
2. `plataforma:usuarios:leer-mascarado`
3. `plataforma:espacios:leer-estructura`
4. `plataforma:proyectos:leer-estructura`
5. `plataforma:salud:leer`

`plataforma:auditoria:leer` es otra concesión de seguridad, **no** la sexta vista de negocio MVP; su endpoint no se habilita en este incremento. `plataforma:metricas-proyecto:leer` también queda excluida. No existe capacidad «ADMIN todo», comodín, suplantación, lectura de tareas/comentarios/archivos privados, descarga masiva, modificación/eliminación de cuentas, proyectos, espacios o roles, ni activación/configuración de IA. Solo lectura de negocio admite las escrituras técnicas necesarias de sesiones, grants offline y auditoría, no mutaciones del producto.

La misma persona puede recibir una cuenta operadora distinta y tener cuenta móvil común; no comparte credenciales ni hereda privilegios de ninguna de ellas. No se elige para MVP la alternativa de verificar Usuario común más grant de la propuesta: se recomienda almacén separado para reducir ambigüedad y recuperación cruzada. Ni ADMIN de todos sus espacios, primer registrado, dominio de correo, perfil, claim enviado por HTTP ni login común conceden operación global. El servidor tampoco puede autoasignarla por esos hechos.

## 4. Primer operador, custodia y recuperación

| Responsabilidad/dato | Valor actual y condición antes del primer alta |
|---|---|
| Autorizador del cambio y de la primera concesión | PENDIENTE: propietario responsable debe identificarse y aprobar alcance; no inferirlo de una cuenta ADMIN. |
| Administrador de servidor autorizado para ejecutar CLI | PENDIENTE: identidad y autorización de infraestructura verificadas fuera del navegador. Puede coincidir con propietario en primer entorno privado, con constancia explícita. |
| Primer operador destinatario | **NINGUNO DESIGNADO**. Nombre de cuenta/email operativo PENDIENTES por canal administrativo seguro; no solicitar contraseñas, códigos ni secretos en chat. |
| Custodio de clave de cifrado MFA y recuperación | PENDIENTE: responsable designado; almacén seguro de servidor y copia protegida offline, separado de BD y repositorio. |
| Custodia de auditoría/backups y revocación de emergencia | PENDIENTE: administrador autorizado; revisión de grants cada30d propuesta. Producción: preferir doble control/segregación, no requisito de dos personas inventado para primera demo privada. |

CLI futura: comprobar autorización y destinatario, crear identidad independiente y credencial mediante entrada terminal segura sin eco/logs, emitir enrolamiento de un uso10min **solo por canal local/offline protegido, no URL ni HTTP**, verificar TOTP antes de activar grant, registrar autorizador/ejecutor/alcance/UTC. Sin password por defecto o impresa, token en argumentos/historial, secretos en logs, seed ni grant a usuario común. Si el enrolamiento no se completa, no hay acceso de datos.

Recuperación: códigos aleatorios de un uso entregados offline y almacenados como hash; reset MFA/revocación solo procedimiento offline auditado con identidad y autorización verificadas, revocando sesiones y reenrolando MFA. No soporte mediante email/perfil o acceso remoto oculto. No se genera ni entrega ningún secreto ahora.

## 5. Autenticación propuesta, todavía inexistente

**Elección recomendada para aprobar:** TOTP obligatorio en primer funcional, junto a password independiente bcrypt12. TOTP es menos resistente a phishing que WebAuthn pero evita presentar como factible una dependencia/topología WebAuthn no comprobada. WebAuthn sigue preferencia para producción; elegirlo obligatorio ahora puede bloquear el primer funcional hasta verificar disponibilidad. Ninguna biblioteca MFA/certificados está elegida como instalada ni se instala hoy. Secretos TOTP cifrados autenticadamente con clave solo servidor provisionada por custodio, nunca hardcodeada, navegador ni diario; recuperación por hashes. G1 deberá fijar librería/formato exacto tras autorización de comprobación de dependencias.

Cookie `__Host-samproject-operacion` transporta identificador aleatorio de alta entropía, jamás JWT. BD conserva hash y vínculo a operador/grant/clase `samproject-operacion`, verificación MFA, versión revocable y tiempos. Vencimiento: mínimo entre creación+1h y última actividad válida+15min; actividad no extiende la hora absoluta. Desafío preauth5min, de un uso; rotar identificador al completar MFA y cualquier nuevo step-up, invalidando anterior. Logout, revocar grant, reset password/MFA o «cerrar todas» por CLI anulan inmediatamente las sesiones correspondientes. Backend comprueba todo por petición/página, sin depender de claims/caché obsoletos. No se promete retirar datos ya entregados.

JWT móvil no autentica estas rutas; cookie operadora no autentica rutas móviles/workspace. La JwtStrategy actual no valida audiencias: **no está acreditado el aislamiento** y no basta cambiar frontend o añadir un claim. Nueva credencial opaca/guards separados y pruebas bidireccionales, manteniendo el contrato JWT antiguo sin debilitarlo, son gate antes del primer grant.

Mismo origen HTTPS exacto, cookie segura host-only y no-store en éxito/error. Validar Origin exacto configurado y Fetch Metadata; CSRF mediante token ligado a desafío/sesión y header en iniciar/verificar/salir, también protegidos antes del login. GET de sesión puede entregar token CSRF no credencial para sesión vigente; bootstrap preauth requiere mecanismo de desafío/CSRF definido en G1, sin aceptar un POST sin protección por comodidad. Sin CORS wildcard/reflejado ni orígenes configurados desde entrada cliente. Sin API keys web, secretos en URL, localStorage/sessionStorage o accessToken JSON.

**Bloqueo TLS explícito:** un Vite HTTP o HTTP en LAN no es acceso privilegiado admisible. Proponer para primer funcional autorizado un origen localhost HTTPS con certificado confiable y proxy mismo origen; hostname/puerto, emisor/custodio del certificado y configuración concreta **PENDIENTES de elección/autorización separada**. No se inspeccionan herramientas ni instalan certificados hoy. No confiar en excepciones de navegador para loopback como garantía portable; no rebajar Secure, SameSite o MFA para mostrar una demo con datos reales. TLS/MFA/revocación/guards/auditoría son obligatorios también en presentación académica real.

Rutas candidatas, prefijo `/api/v1/operacion`, **ninguna implementada por este bloque**:

| Método/ruta | Entrada allowlist | Salida propuesta / control |
|---|---|---|
| POST `/auth/iniciar` | `{identificador,contrasena}` y CSRF preauth | 202 `{desafioId,expiraEn,metodoMfa:"TOTP",opcionesMfa:{}}` en flujo válido; no sesión ni grant por el body. 401 genérico en fallo. |
| POST `/auth/verificar-mfa` | `{desafioId,respuestaMfa}` donde respuestaMfa es código TOTP de6dígitos; no política JSON | 200 `{operador:{referencia,capacidades},expiraEn}` y Set-Cookie exclusiva; revalidar grant y consumir desafío. |
| GET `/sesion` | Sin body/query; cookie | 200 `{operador:{referencia,capacidades},expiraEn,mfaVerificada:true,csrfToken}`; token CSRF no es credencial de sesión. |
| POST `/auth/salir` | Sin body/query; cookie y CSRF | 204; invalida sesión persistente y borra cookie. No cierra móvil por inferencia. |

Límites recomendados:5 fallos de password o MFA/15min por identificador técnico y también por IP, estado persistente con atraso progresivo acotado hasta30s y Retry-After; sin bloqueo permanente explotable para DoS. Challenge máximo5 intentos y un uso; aceptar TOTP ventana±1paso30s con prevención persistente de reutilización. Contadores/identificadores preauth sanitizados, no emails en logs; cuotas IP requieren configuración confiable de proxy, no confiar en X-Forwarded-For arbitrario. Respuestas genéricas sin distinguir cuenta/grant; el distinto flujo202/401 no acredita ausencia total de enumeración: evaluar tiempos y señales en G1/pruebas futuras. No se afirma un control implementado.

## 6. Cinco GET de negocio reales propuestos

Prefijo completo `/api/v1/operacion`. **Estado de todas las rutas: PROPUESTAS / NO HABILITADAS**. Autorización servidor antes de consultar directorios y antes de cada página; auditoría durable de cada lectura. Lecturas50/min/operador agregadas entre las cinco, no por pestaña; exceder→429. No usa cuotas de IA17C.

| GET | Capacidad | Query permitida | Respuesta200 mínima |
|---|---|---|---|
| `/resumen` | `plataforma:resumen:leer` | Ninguna | `{asOf,definicionVersion,poblacion,ventana:null,totales:{usuariosRegistrados,espaciosExistentes,espaciosPersonales,espaciosEquipo,proyectosActivos,proyectosArchivados,bandejasExistentes,bandejasActivas,bandejasArchivadas}}` |
| `/usuarios` | `plataforma:usuarios:leer-mascarado` | limite,cursor,referencia exacta | Lista de `{referencia,emailMascarado,totalEspacios}`. Máscara servidor como `u***@e***.invalid` solo ejemplo ficticio; nunca correo completo. |
| `/espacios` | `plataforma:espacios:leer-estructura` | limite,cursor,referencia exacta,esPersonal booleano | Lista de `{referencia,esPersonal,totalMiembros,totalProyectosOrdinarios,totalBandejas}`; proyectos contados no eliminados, archivados incluidos y Bandeja separada. |
| `/proyectos` | `plataforma:proyectos:leer-estructura` | limite,cursor,espacioReferencia exacta,archivado booleano,esBandejaDeEntrada booleano | Lista de `{referencia,espacioReferencia,archivado,esBandejaDeEntrada}`; no eliminados, ambos valores de flags si no se filtra. |
| `/sistema/estado` | `plataforma:salud:leer` | Ninguna | `{asOf,estado,componentes:[{categoria,estado}]}`; categorías cerradas `API`,`PERSISTENCIA`,`AUDITORIA`; estados `OPERATIVO`,`DEGRADADO`,`NO_DISPONIBLE`,`NO_EVALUADO`. No activar/sondear IA ni servicios por inferencia. |

Listas: `{datos:[...],meta:{limite,siguienteCursor,asOf,definicionVersion}}`, sin total obligatorio; limite entero1–100/default20, cursor opaco autenticado15min ligado a operador/sesión/capacidad/ruta/filtros/límite/corte. Orden fijo creadoEn/id ascendente, sin exponer fecha si no está autorizada. Cursor no es autorización; revalidar cada página, no continuidad tras revocación. Corte excluye altas posteriores, no garantiza snapshot inmutable entre páginas ni filas supervivientes. Sin q, email, nombre, regex, columnas u orden arbitrarios; extras rechazados400. Sin endpoints de detalle privado por IDs adivinables; referencias opacas no sustituyen guards.

Errores con envelope `{statusCode,message,error}` y requestId sanitizado:400 shape/filtro/cursor inválido;401 identidad/sesión/clase/MFA expirada, ausente o revocada;403 operador válido sin capacidad;404 referencia no visible/inexistente indistinguible tras autorización;429 límite con Retry-After;503 autorización/auditoría/datos no verificables;500 genérico sin stack. No devolver datos parciales o ceros de reemplazo. Cliente muestra error/no disponible, **nunca fixtures como fallback**. Salud no expone hosts, puertos, versiones, DSN, endpoints internos, secretos ni trazas. No exportar ni serializar filas completas para ocultarlas después en UI.

## 7. Datos, stock y diario: definiciones para ratificar

`definicionVersion:"global-stock-v1"`, `ventana:null`, `asOf` UTC del reloj BD. Resumen con consultas en una transacción RepeatableRead si son múltiples; no prometer snapshot común con páginas posteriores. `poblacion` declara stock existente, espacios personales/equipo, proyectos no eliminados y Bandeja separada. Usuarios=filas Usuario existentes, id único, **no usuarios activos**; espacios=filas EspacioDeTrabajo, sin multiplicar membresías ni inventar activo/archivado. ProyectosActivos/Archivados=ordinarios eliminadoEn=null separados por archivado false/true; Bandejas=esBandejaDeEntrada=true/eliminadoEn=null, partición activa/archivada aparte, nunca doble conteo ni inferir una por espacio. Fallo no significa0.

Sin totales globales de tareas/progreso/ritmo/estimación en MVP. No se toca RF15 (inicio de día local servidor) por serializar asOf UTC, ni semanas UTC, RF22, cobertura o RF28. Si posteriormente se autorizan métricas por proyecto, mismo objeto/cálculo RF22 backend para misma instantánea y nuevo ámbito autorizado; no promedio frontend, suplantación ni remover membresía del HTTP actual. Coherencia móvil/asistente/AdminWeb **NO PROBADA** por esta matriz; IA sigue inactiva.

Diario separado de RF34: actor/referencia técnica no reversible en preauth, capacidad/operación, UTC servidor, categoría/referencia opaca mínima de ámbito, resultado/código y requestId. Registrar intentos relevantes, login/MFA/logout, CLI/grants/revocaciones y lecturas. Sin payloads de consulta/respuesta, email, password, cookies/tokens, códigos/respuestas MFA, claves ni texto de negocio en logs/APM. Escritura durable antes de liberar lectura sensible; si falla→503 sin PII, alerta sanitizada, nunca fallback sintético. Diseño futuro de permisos DB restringidos/append-only y acceso de custodio; no afirmar integridad ya existente.

Propuesta de retención: diario90d desde evento UTC; metadatos mínimos de grant revocado90d desde revocación; invalidar material de sesión al revocar/expirar y purgar residuo de fila7d después. Nada de guardar hashes de sesión aún utilizables por esos7d. Backups: ciclo máximo90d y borrado lógico aplicado al restaurar antes de reabrir acceso; restauración debe impedir resucitar grants/sesiones revocados, exige procedimiento y prueba posterior. No copiar180d RF34 o2d17C. Plazos no son dictamen legal; revisión privacidad/retención/responsables previa a producción, sin extenderlos silenciosamente. Acceso al diario por custodio offline controlado en MVP; endpoint lector opcional requiere grant y autorización posteriores.

## 8. Gates y compatibilidad: ninguno completado por esta matriz

| Gate original | Entrega/condición siguiente propuesta | Autorizaciones que NO se infieren |
|---|---|---|
| **G0 · Ratificar arquitectura y alcance** | SÍ/NO explícito P-G-01…09, elección MFA/TLS y responsables. Orquestador registra nuevo adicendum/precedencia y coexistencia sin borrar RF29–34. | Aprobación visual o intención global no aprueban seguridad; esta matriz tampoco. |
| **G1 · Threat model / seguridad** | Diseño acotado de amenazas, campos, recuperación, CSRF preauth, TLS/origen exacto, aislamiento y pruebas negativas; verificar disponibilidad de dependencias solo cuando se autorice, sin instalar por defecto. | Ninguna credencial real, instalación o dato real antes de cerrar TLS/MFA/guards/auditoría. |
| **G2 · Contrato/backend/persistencia** | Tras aprobación documental, contrato nuevo separado y código con mocks/Jest focales autorizados; diseño aditivo de entidades conceptuales Operador,Concesion,Sesion,Mfa,Auditoria. Revisar SQL aislado con manifiesto/hashes y prueba de compatibilidad Prisma/BD real. | Código no autoriza aplicar SQL; revisión SQL no autoriza ejecución; instalar requiere permiso propio. Nada de DDL ni comandos ejecutables en este documento. |
| **G3 · API global protegida solo lectura** | Aplicación SQL solo con autorización específica y destino aislado; verificación real autorizada de persistencia y pruebas positivas/negativas; después autorización independiente para primera CLI/MFA/grant/custodia. | Ni usar JWT workspace ni emitir primer operador antes de verificar aislamiento y revocación. Servicios/red requieren permiso aparte. |
| **G4 · Integración AdminWeb real** | Conservar base visual aprobada, nueva rama protegida **no demo**, login/sesión reales y cinco GET aprobados; manejar expiración/revocación/error sin fixture fallback. Demo sintética y rutas workspace continúan separadas. | No declarar producción, seguridad validada o Fase5 completa por conectar una tabla. |

**Riesgo específico de migraciones, no nueva auditoría:** antecedente de entorno base prefijo11 frente a repositorio/schema completo de15 migraciones y exclusiones17C. No asumir que «añadir16 + prisma migrate deploy» aplica solo global: podría ejecutar12–15 excluidas. Diseñar luego artefacto aditivo global **independiente y sin dependencias17C/B3**, revisado contra base prefijo11, con manifiesto exacto de SQL nuevo/hashes/destino/autorizador y registro real de aplicación. Debe demostrar que el cliente Prisma generado desde schema completo no fuerza modelos/tablas ausentes al arrancar/consultar global. Sin copiar/aplicar migraciones excluidas, historial Prisma ficticio, reset/drop, reinitializar cluster, seeds o grants automáticos. Ledger debe reflejar lo realmente aplicado; mecanismo exacto por aprobar antes de ejecución.

Primero pruebas unitarias con dobles; posteriormente SQL real solo en entorno aislado autorizado. Casos de aceptación futuros: usuario común/MIEMBRO/ADMIN local denegados en las cinco rutas; extras rol/capabilities rechazados; MFA incompleta, sesión expirada, grant revocado, audiencia/clase errónea y credencial cruzada denegados; cursor/ID manipulado no amplía acceso; límites, máscara/ausencia de PII, revocación por petición y auditoría caída503 sin parciales. No ejecutar ahora ni atribuir seguridad a esos nombres de pruebas.

Retirada controlada futura: revocar operadores/sesiones y detener exclusivamente superficie global autorizada, preservando núcleo workspace y diario; sin borrar datos/tablas a ciegas ni falsificar historial de migración. Plan de recuperación/reconciliación de grant revocado tras restore debe aprobarse antes de primer alta. Producción añade revisión seguridad/penetración, privacidad y retención, monitoreo/alertas, volumen/throttling, backups/restauración y disponibilidad/HA según despliegue; no convierte TLS/MFA/auditoría del primer privado en opcionales.

## 9. Respuesta solicitada y límites de esta entrega

Respuesta sugerida: «SÍ/NO a cada P-G-01…09; MFA TOTP recomendado [SÍ/NO, alternativa WebAuthn]; responsables/custodia [designación por canal seguro]; topología HTTPS [a definir y aprobar separadamente]». No pedir secretos en chat. Si todas las recomendaciones reciben SÍ, aún se requiere registro de requisitos G0 y autorizaciones **separadas** para código/pruebas, dependencias, SQL, primer operador y servicios/exposición. No proceder automáticamente.

Única escritura de esta tarea: este archivo nuevo. Propuesta original, contrato aprobado, adicendum, coordinación y diseño intactos. No código/roles/grants/schema/migraciones/SQL, instalaciones, Git, servicios ni llamadas API/IA. Sin auditoría general o repetición de estudio. **Pruebas: NO EJECUTADAS**, tarea documental; ninguna validación real de seguridad acreditada. B3, cinco herramientas IA, RF28,17C y adjuntos quedan fuera de alcance.
