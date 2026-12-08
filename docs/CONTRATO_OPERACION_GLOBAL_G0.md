> **Precedencia MVP académico — 2026-12-06:** [PLAN_ADMIN_GLOBAL_MVP.md](PLAN_ADMIN_GLOBAL_MVP.md) define el reemplazo convencional NestJS/Prisma/PostgreSQL de G0–B1. Prevalece ante incompatibilidades de arquitectura/secuencia especializada; conserva alcance, contratos y controles compatibles. Aprobación solo de dirección/documentación: NO implementación, DDL, operadores, TLS/servicios ni retiro503. El laboratorio y sus gates quedan intactos, apartados de la futura composición. El texto inferior se preserva como historia, no evidencia de habilitación.

# G0-OPERACIÓN — Contrato preliminar de operación global

2026-12-02 · Owner: backend. **RATIFICADO ARQUITECTURA / CONTRATO PRELIMINAR, NO HABILITADO. B0 LAB: PASS exclusivamente de diseño documental (§11, 2026-12-05); B1 operativo pendiente.** Las declaraciones de pendientes inferiores son historia cuando §11 las resuelve; código privado preparado no equivale a control verificado.

**Nota posterior 2026-12-05 — transporte PREPARADO, NO OPERATIVO:** adaptadores aislados para las cuatro rutas técnicas y GET `/resumen`, sin importación en AppModule/main ni listener. Contrato de transporte consumible y error genérico existente consolidados en [CONTRATO_API.md](../../docs/orquestacion/CONTRATO_API.md), apartado «Vertical preparada». [HTTP_GLOBAL_PREPARADO.md](HTTP_GLOBAL_PREPARADO.md) identifica dependencias obligatorias/bloqueos. Barrera NTFS **BLOQUEADA**, sin relajar ni simular PASS. No nuevo MFA, provisioning, SQL, consultas reales reejecutadas ni rutas de directorios. Las notas históricas de ausencia de HTTP inferiores se conservan como historia; ninguna equivale a habilitación actual. **Corrección GET ratificada por el usuario en esta entrega:** la exigencia de Origin presente del bootstrap G1.2-B queda sustituida exclusivamente en GET conforme al apartado siguiente; no sustituye controles POST ni otros gates.

### Corrección ratificada — GET browser same-origin sin Origin (2026-12-05)

Alcance mínimo: bootstrap GET `/sesion` y lecturas GET preparadas; no rutas nuevas,
escrituras de negocio ni autoridad basada en ausencia de Origin. Solo se aprueba
**https://localhost:8443** como origen de esta preparación. Allowlist explícita
servidor de origen HTTPS canónico (`URL(origen).origin === origen`), comparación
EXACTA, puerto8443 obligatorio, Host/authority **localhost:8443** sin aliases,
case-folding, punto final o puertos alternativos (protección de hostname/rebinding).
TLS y origen externo deben acreditarse por adaptador de conexión/proxy aprobado;
resultado obligatorio `origenHttpsVerificado` igual al origen de política, más
Host exacto. No inferir confianza de Host/forwarded, IP declarada o XFP ciego.

**GET admisible:** TLS/autoridad anteriores y `Sec-Fetch-Site: same-origin`,
`Sec-Fetch-Mode: cors` o `same-origin`, `Sec-Fetch-Dest: empty` (literal `empty`,
NO header vacío) y
`Sec-Fetch-User` ausente. Sin Origin solo con ese conjunto; si Origin existe,
debe ser exactamente el aprobado incluso cuando Site sea same-origin. Origin
vacío/literal `null`/foráneo, headers duplicados/listas/arrays/ambigüedad,
Metadata ausente/bogus/case distinto, cross-site, same-site de otro origen,
none/navigate/document/iframe/no-cors/prefetch se rechazan403. **No se admite
ninguna navegación**, incluida same-origin o none desde barra de direcciones;
bootstrap solo necesita fetch. Nonbrowser sin Metadata falla cerrado, sin bypass
ni intento de imponer Origin desde JavaScript. Metadata fabricable fuera del
navegador no acredita identidad: no autentica sesión, grants ni capacidad.

Bootstrap conserva401/envelope y solo emite preauth5min/cookie segura + header
`X-CSRF-Token` bajo límites/auditoría verificables; contexto SIN autoridad.200 de
sesión válida conserva csrfToken y referencias mínimas, sin cookie/preauth ni
renovación de inactividad. Las lecturas requieren sesión/MFA/capacidad específica,
revalidación y diario; GET jamás escribe negocio. Evidencia interna del adaptador
`origenGetVerificado` solo habilita prepararPreauth sin Origin, nunca un POST.

**POST iniciar/MFA/salir:** Origin exacto PRESENTE obligatorio, mismas señales
coherentes de fetch anteriores, contexto/sesión + CSRF header bound en servidor
según etapa; JSON allowlist/cotas para iniciar/MFA y sin body/query para salir.
Rechazo previo a password/efectos; JWT móvil no aporta autoridad. Conserva
login202, MFA200, sesión200, logout204, payloads/envelopes y cookies __Host
Secure/HttpOnly/SameSite=Strict/Path=/ sin Domain; borrado mismos atributos.
Sin secretos/tokens/claims nuevos ni tokens en URLs/logs/storage. No-store en
éxitos/rechazos y Vary Origin, Sec-Fetch-Site, Sec-Fetch-Mode, Sec-Fetch-Dest,
Sec-Fetch-User, Cookie; sin wildcard/reflejo CORS, credentials ni lectura JS
cross-origin del bootstrap. HEAD/OPTIONS403 sin contexto/negocio.

Esta corrección sustituye solo las frases históricas contradictorias inferiores
de G1.2-B («sin bootstrap con Origin ausente») y del GET autenticado permisivo;
la historia permanece identificada. Frontend no necesita tipos/interfaz nuevos,
solo posible corrección documental/texto de bloqueo a decidir por orquestador.
[HTTPS_MISMO_ORIGEN_PREPARADO.md](HTTPS_MISMO_ORIGEN_PREPARADO.md) incluye ejemplo
NO ACTIVO, `/api` y `/api/*`404 antes de UI5173, sin proxy API. Backend futuro
solo127.0.0.1 en puerto3001 PROPUESTO no autorizado/reservado. Ninguna aprobación
NTFS/custodia/políticas/provisioning/persistencia/runtime identity/TLSproxy o
exposición/E2E se deriva de esta corrección. Transporte operativo NO ACREDITADO.

**Nota de estado posterior — consultas aisladas (2026-12-04):** implementados casos de uso internos de resumen/usuarios/espacios, adaptador Prisma estructural de solo lectura y protección AEAD/referencias mediante clave obligatoria inyectada, exclusivamente probados con fixtures/dobles. NO se implementan ni habilitan rutas HTTP **[lectura histórica 2026-12-04: desde 2026-12-05 existe frontera HTTP privada preparada y NO registrada, no verificada; ver nota superior y §10]**; la tabla de endpoints operativos sigue no disponible. Autorización por sesión/MFA/capacidad y auditoría durable son un puerto obligatorio SIN implementación conectada/default. Siguen pendientes custodia/provisionamiento de claves, aprobación de política exacta de máscara (adaptador aislado solo redacta totalmente), reloj BD y composición real. Detalle y límites: `CONSULTAS_GLOBALES_CAPA_1.md`. No sustituye ratificaciones, parámetros ni gates SQL/operador/despliegue.

## G0-OPERACIÓN · 1. Autoridad, alcance y coexistencia

El nuevo mensaje del usuario ratifica expresamente P-G-01…09 de `MATRIZ_RATIFICACION_ADMINWEB_GLOBAL.md`, con sus condiciones, exclusivamente para formalización documental G0. Esta es la especificación preliminar backend de ese alcance; no acredita controles ejecutables ni crea roles, cuentas, grants o rutas. La matriz y la propuesta original conservan su historia con nota de actualización. No inventar RF35–43 ni renumerar el contrato general.

Cinco GET de negocio de solo lectura global minimizada, más cuatro rutas técnicas de autenticación/sesión. «Solo cinco lecturas» no prohíbe las escrituras técnicas de sesiones, concesiones offline y auditoría necesarias para protegerlas; no permite ninguna escritura destructiva o de negocio. Código, pruebas, dependencias, SQL/migraciones, primer operador y arranque/exposición requieren autorizaciones independientes posteriores.

**Conflicto normativo identificado, no ocultado:** RF29/adicendum1.2 §3–4/AGENTS describen cuenta habitual, JWT y rol ADMIN por espacio como alcance de AdminWeb. No pueden reutilizarse como justificación de acceso global ni como login de operador independiente. G0 añade otra superficie finita de seguridad; no repurposa RF29. RF30–34 mantienen sus casos de uso, permisos y contratos de workspace; no se convierten en capacidades del operador. La prohibición de super-admin omnipotente permanece: ADMIN workspace nunca recibe autoridad global ni operador recibe membresías. El orquestador registra la coexistencia/precedencia en adicendum dedicado recomendado v1.3, preservando1.2 y decisiones históricas; este anexo no modifica AGENTS/DOCX por sí mismo. G0 está ratificado, no pendiente de nueve nuevos SÍ. Orden Fase5 después de Fase4 intacto; ninguna aceptación funcional de fase/IA se infiere.

## G0-OPERACIÓN · 2. Principal, concesión y permisos

Identidad operadora en almacén independiente de Usuario/membresías, password independiente bcrypt cost12 y concesión persistente deny-by-default. La misma persona puede tener otra cuenta común; no comparte ni hereda credenciales, recuperación o autoridad. No tercer RolEspacio, bandera de perfil, primer registrado, dominio de email, wildcard `*`, rol «ADMIN todo», claim de cliente o autoasignación del servidor. Registro, perfil y login común jamás conceden esta superficie.

Allowlist ratificada, cada GET exige exactamente su capacidad y sesión/MFA vigentes:

- `plataforma:resumen:leer`
- `plataforma:usuarios:leer-mascarado`
- `plataforma:espacios:leer-estructura`
- `plataforma:proyectos:leer-estructura`
- `plataforma:salud:leer`

El primer grant podrá contener explícitamente estas cinco, nunca permisos implícitos. No incluyen lectura de tareas, comentarios, roster, archivos privados, suplantación, exportación masiva, modificación/eliminación de cuentas/roles/espacios/proyectos, ni configuración/activación IA. `plataforma:auditoria:leer` y `plataforma:metricas-proyecto:leer` quedan excluidas del MVP y sus rutas no se habilitan por este contrato. Auditoría de seguridad sí es obligatoria; acceso custodio offline controlado, no sexta vista de negocio.

Provisionamiento/recuperación/revocación exclusivamente por futura CLI offline auditada del administrador de servidor autorizado, sin HTTP de alta/grants, seeds o credenciales predeterminadas. Verificar destinatario, autorizador y ejecutor; entrada terminal segura sin eco/logs/argumentos con secretos; enrolamiento local/offline de un uso10min, nunca URL/HTTP. Activar grant solo tras MFA verificado. **Antecedente G0 SUSTITUIDO por decisión expresa G1.3-C:** se preveían códigos de recuperación de un uso entregados offline y persistidos como hash; esa regla se conserva como historia, no está vigente. Rige recuperación mediante verificación administrativa independiente y reenrolamiento TOTP por CLI controlada, SIN códigos de recuperación ni bypass MFA. Identidad y autoridad verificadas independientemente, autorización independiente sin autoconcesión ni recuperación unilateral, trazabilidad obligatoria y revocación de sesiones previas; nuevo enrolamiento TOTP confirmado sin privilegios automáticos. Reset password/MFA conserva estas exigencias. No recuperación privilegiada por email/perfil.

**No designados todavía:** primer operador, cuenta/email operativo, autorizador concreto de la concesión, ejecutor CLI, custodio de clave MFA/recuperación/auditoría/backups. Designar por canal administrativo seguro antes de provisionar; no solicitar secretos en chat. Pueden coincidir propietario/administrador en primer entorno privado con constancia explícita; segregación/doble control preferidos para producción. Revisión de grants cada30d. G0 arquitectónico no crea el primer operador.

## G0-OPERACIÓN · 3. Sesión, MFA y frontera HTTP

Sesión opaca independiente del JWT móvil, identificador aleatorio criptográfico de256bits y persistencia únicamente de su hash, vinculada a operador/grant, clase/audiencia servidor exclusiva `samproject-operacion`, MFA, versión revocable y tiempos. Cookie exclusiva `__Host-samproject-operacion`: Secure, HttpOnly, SameSite=Strict, Path=/ y sin Domain (host-only). El prefijo __Host exige Path=/; la cookie no queda restringida por path al namespace: la separación corresponde a los controles servidor. No JWT operador, accessToken JSON, identificador de sesión en URL/localStorage/sessionStorage/JavaScript del navegador/logs ni API keys cliente. Algoritmo concreto del hash, cifrado autenticado del secreto TOTP y librerías siguen pendientes de selección/verificación; no se instalan ahora. Esta precisión G1.2-A es diseño documental, no control implementado.

Parámetros iniciales ratificados de la matriz (no rendimiento ni seguridad medidos):

| Control | Valor |
|---|---|
| Password operador | Hash bcrypt cost12, independiente de cuenta común |
| MFA MVP | TOTP obligatorio, código6dígitos, paso30s, ventana±1paso, prevención persistente de reutilización |
| Expiración sesión | vence cuando ahora >= mínimo de creación+3600s y última actividad válida+900s; actividad nunca prolonga la hora absoluta |
| Desafío autenticación |5min, un uso, máximo5intentos |
| Enrolamiento offline |10min, un uso, fuera de HTTP |
| Fallos password/MFA |5/15min por identificador técnico y también por IP; estado persistente, atraso progresivo hasta30s, sin bloqueo permanente |
| Lecturas negocio |50/min/operador agregado entre las cinco rutas |
| Directorios |20/default, máximo100, cursor autenticado15min |

WebAuthn sigue mejora preferida de producción resistente a phishing, no reemplazo aprobado de TOTP ni dependencia instalada. TOTP es menos resistente a phishing; no atribuirle esa propiedad. Cambiar estos parámetros ratificados requiere aprobación expresa, no «ajuste» silencioso en G1.

Rotar identificador al completar MFA y nuevo step-up, invalidando anterior; desafío consumido no se reutiliza. Logout invalida sesión actual; revocar grant, reset password/MFA y cerrar todas por CLI invalidan todas las sesiones correspondientes inmediatamente en servidor. Anular material utilizable al revocar/expirar. Cada petición/página revalida estado persistente de identidad/grant/sesión/MFA/capacidad/tiempos, sin caché permisiva de grants ni confianza en claims obsoletos. Revalidar antes de liberar información sensible; G1 debe precisar fronteras transaccionales y carreras, sin prometer atomicidad universal o retiro de datos ya entregados.

JWT móvil **no** autentica operación; cookie operadora **no** autentica móvil/workspace. La JwtStrategy actual sin comprobación de audiencia no acredita esa separación. Se necesitan guards exclusivos y pruebas bidireccionales sin debilitar JWT actual. Sin fallback a endpoints workspace, miembro ficticio, membresía fabricada o bypass del servicio autorizado existente. Módulo NestJS del monolito modular: dominio independiente y puertos de autorización/sesión/lecturas/auditoría/reloj; adaptadores persistentes futuros.

HTTPS mismo origen exacto obligatorio incluso para primera presentación privada real; `Cache-Control: no-store` en éxito/error. En los tres POST técnicos exigir Origin exacto aprobado (ausente/null/no autorizado:403 antes de efectos), Fetch Metadata same-origin del navegador, header `X-CSRF-Token` de longitud acotada y comparación en tiempo constante contra sincronizador aleatorio ligado en servidor al contexto/desafío o sesión. No mera igualdad con cookie ni unsigned double-submit. JSON con allowlist estricta en iniciar/MFA; salir conserva ausencia de body/query. CORS sin reflejar origen ni wildcard con credenciales. SameSite no sustituye CSRF; este token no resuelve XSS ni es credencial operadora. Password/código solo en body bajo TLS del flujo aprobado, nunca GET/URL/logs.

### G1.2-A — sesión y flujo CSRF documental (2026-12-02)

**Diseño ratificado en G1.2-B por aprobación explícita del usuario, SIN IMPLEMENTACIÓN autorizada ni realizada.** Historial: el bootstrap G1.2-A estaba pendiente de ratificación; ahora queda ratificado exclusivamente con token CSRF ligado a contexto temporal preautenticado SIN permisos administrativos, envío obligatorio de `X-CSRF-Token` para iniciar sesión y ninguna sesión operadora ni privilegio antes de completar autenticación y MFA. Se conservan exactamente las cuatro rutas técnicas existentes, sus cuerpos/estados y los cinco GET de negocio; no se añaden endpoints. La ratificación comprende únicamente las cabeceras/cookie preauth y el flujo ya propuestos aquí, no otras decisiones pendientes ni permiso de implementación.

1. Bootstrap ratificado documentalmente en G1.2-B (**historia: exigencia de Origin presente SUSTITUIDA por corrección GET ratificada2026-12-05 superior**): GET `/api/v1/operacion/sesion` sin credencial válida **conserva401 y envelope actual**. El diseño prevé añadir `X-CSRF-Token` y Set-Cookie `__Host-samproject-preauth` aleatoria criptográfica, HttpOnly/Secure/SameSite=Strict/Path=/ sin Domain, con expiración absoluta5min; implementación aún no autorizada ni realizada en aquel bloque documental. Contexto servidor vinculado al navegador mediante ese identificador (solo hash persistido) y al sincronizador, sin operador/MFA/grant ni datos globales. No es autenticación ni integridad acreditada por una cookie. La regla histórica pedía Origin exacto y Fetch Metadata same-origin, sin bootstrap con Origin ausente/null/no autorizado; rige ahora la política GET superior, manteniendo límites persistentes por contexto/IP y coste acotado, umbrales específicos pendientes de ratificación. Este GET solo crea estado técnico acotado, sin autoridad ni permisos administrativos. Con sesión válida no emitir preauth: conservar200 existente con csrfToken de sesión.
2. POST `/api/v1/operacion/auth/iniciar`: envío obligatorio de `X-CSRF-Token`; comprobar origen, contexto browser y header sincronizador **antes de verificar password**. En202 conservar JSON G0 y ligar nuevo sincronizador al desafío/contexto; su entrega por `X-CSRF-Token` forma parte del diseño ratificado G1.2-B, no un campo JSON añadido. Conservar desafío5min/un uso/5intentos y límites G0. Un contexto preauth, incluso válido, no concede sesión operadora, privilegios ni acceso global; rechazo preliminar403 genérico sin detalles de usuario/grants, sin cambiar el401 genérico aprobado para fallo de credenciales. La transición a sesión operadora solo procede tras completar autenticación y MFA conforme al paso3.
3. POST `/api/v1/operacion/auth/verificar-mfa`: exigir mismo contexto navegador, desafío vigente y su sincronizador. Solo MFA y grant válidos permiten consumir/rotar contexto, invalidar sincronizadores preauth/desafío y emitir sesión; conservar200/JSON G0. Rotar cualquier sesión previa al completar MFA o renovación/step-up, revocándola persistentemente junto a su CSRF. Obtener sincronizador nuevo de sesión mediante GET `/sesion`200 ya aprobado; preauth nunca vale para sesión o logout. Ningún dato global antes de MFA.
4. POST `/api/v1/operacion/auth/salir`: exigir origen, sesión válida y sincronizador ligado a ella; invalidar persistentemente sesión/CSRF y devolver204 con borrado de cookie usando mismo nombre, Secure/HttpOnly/SameSite=Strict/Path=/ y sin Domain, expiración inmediata. Token ausente/incorrecto no cierra sesión ni refresca actividad. Revocación/expiración cancela también controles CSRF anteriores; mantener diario90d y purga residual7d de G0.

Identidad, concesión, MFA, sesión, capacidad y revocación se revalidan en servidor por petición/página. Actividad válida es una solicitud explícita iniciada por el operador que superó todos los controles aplicables y terminó correctamente; los GET automáticos de polling/autorefresco, incluido `/sesion`, no actualizan última actividad. No confiar en un header cliente para convertir polling en actividad; sin evidencia servidor distinguible, un GET no renueva inactividad. Errores de CSRF, sesiones inválidas y rechazos nunca renuevan tiempos. Ninguna actividad mueve creación+3600s. Estos controles no añaden privilegios, no permiten intercambiar JWT móvil/cookie global y no acreditan seguridad real ni atomicidad ya probada.

| Mínimo de rechazo G1.2-A | Resultado sin efectos ni secretos |
|---|---|
| Origin incorrecto/null/ausente en POST |403 antes de efectos o verificación de password.|
| Sesión ausente/vencida/revocada en ruta que la exige |401; sin datos ni refresh; la excepción preauth es el diseño de cabeceras en401 ratificado G1.2-B, no implementado.|
| CSRF ausente/incorrecto con contexto o sesión válidos |403; sin mutaciones login/logout ni actividad.|
| Sesión válida, capacidad insuficiente |403; sin datos globales.|
| Bootstrap/contexto no operador |Nunca acceso global; rechazo preliminar403 genérico, sin detalles de grants/usuario.|
| Auditoría o autoridad no verificable |503 fail-closed; sin parciales ni secretos.|

La precedencia es origen antes de efectos, después contexto/sesión y CSRF/capacidad según ruta; no convertir una sesión inválida en autenticada por presentar token CSRF. Tokens sincronizadores solo por canal HTTPS aprobado (header ratificado G1.2-B o csrfToken del200 existente), nunca URL/storage/logs; JavaScript recibe el sincronizador para el header, nunca el identificador HttpOnly de sesión/preauth.

Topología concreta HTTPS/certificado confiable, hostname/puerto, proxy mismo origen y custodio de claves siguen por designar/aprobar. No usar Vite HTTP/LAN real ni excepciones loopback no portables; no desactivar Secure/MFA para demo. Configuración confiable de proxy/IP por definir, sin confiar en X-Forwarded-For arbitrario. Guardas/TLS/MFA/revocación/auditoría efectivamente probadas son requisito previo a primer grant y a exposición de datos; no se acreditan con G0.

### G1.3-A — contraseña y TOTP obligatorio: diseño documental

2026-12-02. **Diseño documental, NO IMPLEMENTADO / NO HABILITADO.** Los valores G0 y el flujo CSRF ratificado G1.2-B permanecen vigentes salvo la previsión de códigos de recuperación, sustituida expresamente en G1.3-C. La propuesta de recuperación administrativa independiente queda ratificada únicamente en los términos de G1.3-C; las demás precisiones nuevas identificadas abajo siguen pendientes de ratificación, sin autorización de ejecución. No hay nuevas rutas: se conservan las cuatro técnicas y los cinco GET de negocio, sus cuerpos, estados y permisos. Sesión opaca separada del JWT móvil; expiración absoluta1h/inactividad15min sin modificación.

#### Autenticación sin autoridad intermedia

1. GET `/api/v1/operacion/sesion` y POST `/auth/iniciar` siguen exactamente el bootstrap/contexto preauth y el `X-CSRF-Token` obligatorio de G1.2-B. Origen, navegador y sincronizador se verifican antes de contraseña. La cookie preauth y el desafío son referencias temporales sin autoridad, nunca sesión operadora. Contraseña independiente bcrypt12; error401 genérico sin identificar existencia, estado de cuenta, concesión o factor. No revelar referencias operadoras, capacidades, secreto ni diferencias diagnósticas; tratamiento de tiempos/señales aún debe verificarse, sin prometer eliminación de enumeración202/401.
2. Solo contraseña válida y elegibilidad verificable producen202 con el JSON existente. **Precisión propuesta:** desafío persistente vinculado al operador interno, versión de credencial/factor/concesión y al mismo contexto navegador/sincronizador servidor; nunca aceptar un operador o privilegios indicados por el cliente. Su vencimiento absoluto es emisión+5min, un uso y máximo5intentos G0. No se emite cookie de sesión ni se conceden privilegios. El contexto de origen debe estar vigente al iniciar; la transición ratificada liga el sincronizador al desafío por su plazo propio, sin renovar éste ni extender un contexto preauth reutilizable. Un error, reenvío o consulta no mueve ningún vencimiento.
3. POST `/auth/verificar-mfa` exige contexto navegador, CSRF y desafío vinculados vigentes; `respuestaMfa` sigue string de6dígitos. Verificar TOTP y antirreplay; inmediatamente antes de emitir sesión revalidar operador activo, contraseña/versiones no revocadas, concesión explícita vigente y factor confirmado/activo de la misma versión. Desafío, prueba y contexto no sustituyen esas comprobaciones. Fallo401 genérico de autenticación,403 preliminar CSRF/origen conforme G1.2-B,429 por límite y503 fail-closed si autoridad, reloj, contadores, antirreplay o auditoría no son verificables; no secretos ni identificación de cuentas.
4. **Frontera conceptual propuesta, no atomicidad implementada:** serializar por factor la aceptación del paso, consumir desafío y contexto, revalidar versiones/revocación y registrar auditoría durable antes de habilitar la nueva sesión. Una carrera con revocación no debe permitir emisión con versión obsoleta; el diseño transaccional/locks concreto queda pendiente. Solo después de ambos factores y comprobaciones emitir200/cookie operadora existente, rotando/revocando sesión previa y CSRF según G1.2-B. Si falla emisión/auditoría, ninguna sesión utilizable; no deshacer el consumo para permitir replay. CSRF nuevo de sesión por GET `/sesion`200; preauth/desafío consumidos no autentican logout ni negocio.

#### Contadores persistentes y agotamiento

Se preservan **5intentos por desafío**, **5fallos/15min por identificador técnico y también por IP**, atraso progresivo hasta30s y ausencia de bloqueo permanente. **Propuesta concreta de semántica pendiente de ratificación:** ventana móvil15min del reloj servidor, presupuesto agregado compartido entre fallos de contraseña y MFA; identificador técnico opaco/no reversible ligado al operador cuando sea conocido y estable para entradas desconocidas, sin exponer su correspondencia. Origen de red = IP obtenida únicamente de conexión/proxy confiable aprobado, no Origin HTTP ni X-Forwarded-For arbitrario. Cada uno de ambos presupuestos es independiente y cualquiera agotado rechaza con429/Retry-After hasta liberación de ventana; no suspensión permanente de identidad. Abrir otro contexto/desafío, cambiar navegador o acertar contraseña no limpia contadores; tampoco los limpia un éxito dentro de la ventana propuesta. Propuesta de atraso para fallos1…5:1,2,4,8,16s, tope30s, sin alterar los límites G0 ni extender desafíos. **Actualización 2026-12-05:** §10.2 D-3 cierra documentalmente el presupuesto compartido password/MFA y la secuencia de atrasos aquí propuestos; los demás extremos de esta propuesta conservan su estado pendiente y este párrafo no se borra.

Propuesta: cada verificación MFA admitida tras controles preliminares consume un intento del desafío; el fallo cuenta además en los agregados. El quinto fallo inutiliza el desafío definitivamente; otro requiere contraseña y presupuestos disponibles, nunca reinicia éstos. Peticiones rechazadas por origen/CSRF no consumen intentos del operador ni activan bloqueo dirigido; sí están sujetas a límites técnicos por contexto/IP del bootstrap, cuyos umbrales siguen pendientes, sin cambios en G1.2-B. Concurrencia requiere actualización persistente indivisible de contadores; pérdida de ese estado falla cerrada. Ningún rechazo renueva desafío, preauth o sesión.

#### Enrolamiento inicial CLI y custodia

Solo procedimiento CLI offline controlado y auditado ya previsto, no rutas nuevas. Verificar independientemente identidad del destinatario y autoridad del autorizador/ejecutor de servidor antes del acto; las personas/custodios concretos y el canal seguro siguen sin designarse. Terminal segura sin eco, argumentos secretos ni logs. Enrolamiento local/offline **10min/un uso** G0, factor inicialmente pendiente y sin autoridad. **Propuesta:** generar secreto aleatorio criptográfico de160bits, Base32 para interoperabilidad; RFC6238 con HMAC-SHA-1,6dígitos, paso30s y T0=Unix epoch. HMAC-SHA-1 es propuesta interoperable TOTP, no algoritmo para contraseñas ni librería seleccionada. Confirmar un código válido dentro del acto antes de activar factor; consumir ese paso también para antirreplay. Enrolar/confirmar no concede rol, concesión ni sesión; la activación de grant sigue siendo un acto separado autorizado, solo tras MFA verificado.

El secreto debe ser recuperable únicamente por verificador servidor: cifrado autenticado en reposo, no hash irreversible; clave/versionado/custodia solo servidor fuera de BD/repositorio/raíz web y con acceso mínimo. Algoritmo/librería, rotación y almacenamiento de clave siguen pendientes; no valores reales aquí. QR/URI de aprovisionamiento exclusivamente durante el acto autorizado por canal controlado al destinatario verificado, nunca HTTP público, logs, APM, reportes, chat, repositorio o historial de terminal. Cerrar visualización y anular material temporal al concluir/expirar; no canal de relectura de secretos. Propuesta: máximo5confirmaciones por acto10min, sin prolongación; fallos se agregan al mismo5/15min por operador y origen técnico de ejecución, con atraso G0. Registrar referencia técnica de origen CLI aprobada sin inventar IP HTTP; abrir otro acto o cambiar ejecutor no reinicia presupuesto del operador. Procedimiento y atribución confiable de origen CLI quedan por aprobar.

Reloj servidor UTC autoritativo: aceptar solo paso actual±1 (G0), sin ampliar ventana automáticamente ni confiar en hora cliente. **Propuesta antirreplay:** persistir por versión de factor el mayor paso aceptado y rechazar cualquier paso menor o igual; consumo conceptual atómico compartido entre enrolamiento, todos los desafíos y sesiones, incluso dos solicitudes concurrentes con el mismo código. Si varios pasos coinciden en6dígitos, elegir determinísticamente el mayor paso coincidente admisible y consumirlo; nunca volver a aceptar otro paso de esa misma presentación. Un paso futuro aceptado impide retroceder; esperar al siguiente admisible, sin bypass. Reloj/persistencia no fiables: fail-closed. Sin seguridad o tolerancia efectiva probadas.

#### Revocación y recuperación sin bypass

Solo CLI offline controlada/auditada con verificación independiente de identidad y autoridad conforme G0, no prueba suficiente por posesión de móvil, JWT, membresía, email o contraseña aislada. Pérdida/compromiso exige revocar inmediatamente sesiones, desafíos, contextos CSRF vinculados y versión de factor afectados; invalidar secreto viejo y sus pasos usados, conservando marca/versionado de revocación para que borrarlos no rehabilite el factor anterior. No restaurar material viejo desde backup. Requerir nuevo acto de enrolamiento10min, secreto nuevo y confirmación TOTP; sin sesión, concesión nueva, reactivación de grant revocado ni privilegio automáticos. El acceso posterior siempre recorre contraseña+MFA y concesión vigente explícita. Reset de contraseña conserva estas exigencias y la revocación G0.

**G1.3-C — decisión documental RATIFICADA por aprobación expresa del usuario de la opción A.** Historia preservada: G0 §2 y el plan histórico preveían códigos de recuperación offline de un uso almacenados como hash; G1.3-A propuso sustituirlos y dejó la discrepancia pendiente. G1.3-C SUSTITUYE expresamente aquella regla y resuelve ese pendiente: recuperación exclusivamente mediante verificación administrativa independiente y reenrolamiento TOTP por CLI controlada, SIN códigos de recuperación ni bypass MFA. Exige identidad y autoridad verificadas independientemente, autorización independiente sin autoconcesión ni recuperación unilateral, trazabilidad obligatoria y revocación de sesiones anteriores al recuperar acceso. Requiere nuevo enrolamiento TOTP confirmado; no concede sesión ni privilegios automáticos y el acceso posterior exige contraseña+MFA y concesión vigente. No recovery HTTP, email/SMS, reset público, autoservicio ni recuperación mediante workspace/móvil/JWT. Las coincidencias de responsabilidades previstas en §2 no permiten eludir la autorización independiente en recuperación. Custodios, canal, procedimiento y parametrizaciones aún no aprobados siguen pendientes sin reabrir esta ratificación; no se designan aquí. Decisión solo documental: recuperación NO implementada ni habilitada, sin permiso de ejecución.

Propuesta de rate limit de recuperación: máximo5fallos de verificación/15min por operador y por origen técnico CLI autorizado, persistentes, atraso progresivo hasta30s; comparte presupuesto de fallos del operador con autenticación/enrolamiento para impedir reinicios entre procedimientos. Agotamiento cancela el acto temporal y exige esperar ventana/autorización verificable, sin bloqueo permanente ni renovación de actos por errores. CLI no elude límites borrando contadores; accesos no autorizados se rechazan/auditan sin confirmar cuentas. Parámetros/atribución CLI pendientes de ratificación. Auditoría registra acto, autorizaciones por referencias mínimas, resultado y UTC, nunca secretos/QR/URI/códigos. Mantener diario90d, metadatos de grants revocados90d, invalidación inmediata y purga residual de sesión7d, backups máximo90d y restauración sin resucitar autoridad conforme §7; falla cerrada si custodia, autoridad o auditoría no acreditables.

## G0-OPERACIÓN · 4. Cuatro rutas técnicas preliminares

Todas completas bajo `/api/v1/operacion`, ninguna registrada/habilitada por esta entrega. Inicio/verificación son preauth controlados, no rutas de datos exentas de seguridad. Rechazar entradas extra, en particular rol/grant/capabilities. Esquemas de longitudes/formatos no fijados y bootstrap CSRF se completan en G1 sin ampliar alcance.

| Método y ruta | Entrada allowlist | Respuesta y control |
|---|---|---|
| POST `/api/v1/operacion/auth/iniciar` | JSON `{identificador,contrasena}` y CSRF preauth |202 `{desafioId,expiraEn,metodoMfa:"TOTP",opcionesMfa:{}}` en flujo válido; no sesión/grant. Fallo401 genérico. |
| POST `/api/v1/operacion/auth/verificar-mfa` | JSON `{desafioId,respuestaMfa}`; respuestaMfa string de6dígitos, no JSON arbitrario |200 `{operador:{referencia,capacidades},expiraEn}` + Set-Cookie exclusiva; consumir desafío/revalidar grant antes de emitir. |
| GET `/api/v1/operacion/sesion` | Sin body/query; cookie exclusiva válida |200 `{operador:{referencia,capacidades},expiraEn,mfaVerificada:true,csrfToken}`; sin PII/credencial en JSON. |
| POST `/api/v1/operacion/auth/salir` | Sin body/query; sesión vigente y CSRF |204, invalidación persistente y borrado cookie; no cierre móvil por inferencia. |

Mensajes de fallo genéricos sin distinguir cuenta/grant. Diferencia202/401 no demuestra ausencia total de enumeración; G1 debe diseñar tiempos/señales, límites y protección sin afirmar garantía inexistente. Retry-After en429, contadores persistentes sanitizados y límite de desafío5intentos además del agregado. No publicar identidad operadora antes de autorización.

## G0-OPERACIÓN · 5. Cinco GET de negocio

**Estado de cada fila: contrato preliminar ratificado en G0 / NO IMPLEMENTADO / NO HABILITADO.** Autenticar, autorizar capacidad y auditar antes de liberar cada lectura/página. Sin body en GET. Booleanos/filtros/entradas extra deben validarse estrictamente; coerción exacta/formato de referencia se cerrarán en G1, sin ampliar allowlist.

| Método/ruta completa | Capacidad exacta | Query allowlist | Respuesta200 |
|---|---|---|---|
| GET `/api/v1/operacion/resumen` |`plataforma:resumen:leer`| Ninguna |`{asOf,definicionVersion,poblacion,ventana:null,totales:{usuariosRegistrados,espaciosExistentes,espaciosPersonales,espaciosEquipo,proyectosActivos,proyectosArchivados,bandejasExistentes,bandejasActivas,bandejasArchivadas}}`|
| GET `/api/v1/operacion/usuarios` |`plataforma:usuarios:leer-mascarado`|limite,cursor,referencia exacta|Lista de `{referencia,emailMascarado,totalEspacios}`; omitir creadoEn, nombre/foto/email completo.|
| GET `/api/v1/operacion/espacios` |`plataforma:espacios:leer-estructura`|limite,cursor,referencia exacta,esPersonal|Lista de `{referencia,esPersonal,totalMiembros,totalProyectosOrdinarios,totalBandejas}`; conteos de proyectos no eliminados, archivados incluidos, Bandeja separada.|
| GET `/api/v1/operacion/proyectos` |`plataforma:proyectos:leer-estructura`|limite,cursor,espacioReferencia exacta,archivado,esBandejaDeEntrada|Lista de `{referencia,espacioReferencia,archivado,esBandejaDeEntrada}`; no eliminados, ambos valores de flags si no se filtran.|
| GET `/api/v1/operacion/sistema/estado` |`plataforma:salud:leer`|Ninguna|`{asOf,estado,componentes:[{categoria,estado}]}`; categorías cerradas API/PERSISTENCIA/AUDITORIA; estados OPERATIVO/DEGRADADO/NO_DISPONIBLE/NO_EVALUADO.|

Listas: `{datos:[...],meta:{limite,siguienteCursor,asOf,definicionVersion}}`, sin total obligatorio. limite entero1–100/default20; cursor opaco autenticado15min ligado a operador/sesión/capacidad/ruta/filtros/límite/corte. Orden fijo creadoEn/id ascendente; campos de orden no se exponen por ello. Reautorizar cada página, no continuación tras revocación. Corte excluye altas posteriores, no snapshot inmutable entre páginas ni supervivencia de borrados. Sin q, email, nombre, regex, columnas u orden arbitrario. Formato/criptografía exactos del cursor son diseño G1; no secreto en URL ni cursor que revele PII. Referencias opacas no reemplazan permisos.

Proyecciones explícitas en servidor, nunca fila completa y ocultamiento UI. Email enmascarado en backend: algoritmo exacto pendiente G1, sin inventar máscara como anonimización; IDs/máscaras/conteos siguen correlacionables. Ningún passwordHash, tokenVersion, resetTokenHash, token/cookie, secreto MFA/S3/SMTP/IA, URL privada, nombre/descripción real o contenido de tarea. Salud categórica protegida sin host, puerto, versión, topología, DSN, stack, endpoint interno o claves; no sondas/activación IA inferidas.

## G0-OPERACIÓN · 6. Stock backend, no RF22 global

`definicionVersion:"global-stock-v1"`, `ventana:null`, `asOf` ISO UTC del reloj BD. Resumen con varias consultas en una transacción RepeatableRead; G1 concreta representación exacta de `poblacion` y límites de coste, sin ampliar datos. No snapshot compartido con páginas posteriores ni timestamp de commit garantizado.

- usuariosRegistrados: Usuario existente al corte, id una vez; no «activo».
- espaciosExistentes: EspacioDeTrabajo existente sin multiplicar membresías; partición personales/equipo, sin estado activo/archivado inventado.
- proyectosActivos/Archivados: ordinarios, eliminadoEn=null, archivado false/true; no actividad reciente.
- bandejasExistentes: esBandejaDeEntrada=true, eliminadoEn=null; bandejasActivas/Archivadas particionan por archivado; fuera de totales ordinarios, sin inferir una por espacio.

Todo agregado/conteo proviene de backend; cliente no reconstruye cifras. Sin tareas, estados, vencidas, progreso, actividad, ritmo o estimaciones globales. RF22/RF15 intactos (vencida con inicio de día local servidor, semanas de ritmo UTC); no cambia cobertura/RF28 ni habilita estimaciones. Futuras métricas por proyecto requieren autorización específica y mismo cálculo/objeto RF22 con ámbito servidor independiente, no falsa membresía. Coherencia móvil/asistente/AdminWeb no probada por este anexo; IA sigue sin activar.

## G0-OPERACIÓN · 7. Auditoría y fallos controlados

Diario de seguridad separado de RF34, durable append-only/restringido; registrar intentos relevantes, inicio/MFA/logout, provisión/revocación y lecturas. Metadatos: actor autorizado o referencia técnica no reversible preauth, operación/capacidad, UTC servidor, ámbito mínimo por categoría/referencia opaca, resultado/código, requestId generado/validado por servidor. Sin payload de consulta/respuesta, emails, passwords, códigos MFA, cookies/tokens/claves ni texto de negocio en logs/APM. No se usa auditoría como evidencia de cobertura/ritmo.

Retención ratificada: diario90d desde evento UTC y metadatos mínimos de grants revocados90d desde revocación; invalidar inmediatamente todo material utilizable de sesión y purgar fila residual a7d de revocación/expiración. MFA retirada al retirar identidad por procedimiento controlado, jamás en diario. Backups ciclo máximo90d con borrado lógico aplicado antes de reabrir restauración, sin resucitar grants/sesiones revocados; prueba/procedimiento pendientes. No es plazo legal acreditado ni copia de RF34/17C. Revisión privacidad/responsables/backup/purga antes de producción.

Ante autorización/grant/sesión/auditoría no verificable, fail-closed. Auditoría durable antes de liberar lectura sensible; fallo503 sin PII ni parciales, alerta sanitizada. Integridad efectiva/privilegios DB, reloj, concurrencia de revocación, persistencia de contadores y fronteras auditoría/entrega deben diseñarse y probarse; no prometer atomicidad universal. No datos ficticios ni ceros al fallar, ni fallback workspace. UI posterior muestra error/no disponible.

## G0-OPERACIÓN · 8. Errores y metadatos preliminares

Envelope existente `{statusCode,message,error}` sin modificar otras rutas: message string o array de validación, error HTTP estándar. RequestId sanitizado en respuesta/registro; header concreto pendiente G1, no campo añadido por inferencia al envelope general. Nuevas respuestas/errores no-store.

| Código | Semántica del namespace nuevo |
|---|---|
|400|Shape/extras/filtros/cursor inválidos; sin reflejar secretos.|
|401|Identidad/sesión/clase/MFA ausente, inválida, expirada o revocada; preauth genérico.|
|403|Operador con sesión válida sin capacidad permitida; ADMIN workspace no es operador válido.|
|404|Referencia inexistente/no visible indistinguible después de autenticación/autorización; nunca bypass ni enumeración previa.|
|429|Límite, con Retry-After; no cuota IA17C.|
|503|No se puede acreditar autorización/auditoría/lectura; sin datos parciales ni sustitutos.|
|500|Fallo genérico sanitizado, sin secretos o stack.|

## G0-OPERACIÓN · 9. Pendientes y gates de ejecución

G0 arquitectura ratificada; G1 diseño de seguridad pendiente, no código autorizado. Plan: `PLAN_G1_OPERACION_GLOBAL.md`. G2 exige permiso de código/pruebas con dobles y revisión de persistencia; SQL tiene autorización distinta. Antecedente prefijo11 frente a15 migraciones: manifestar artefacto global aditivo aislado, sin arrastrar12–15/17C/B3, hashes/destino/autorización/ledger veraz, compatibilidad cliente Prisma/schema completo contra BD base. Sin deploy general, reset, drop, seeds o historial ficticio.

G3 exige autorización SQL real aislada/pruebas y, después, autorización independiente de primer operador con MFA/custodia; servicios/exposición por separado. G4 integra rama real protegida manteniendo diseño aprobado, demo sintética aislada y workspace; sin fallback fixtures. Retirada futura revoca operadores/sesiones y deshabilita solo superficie global preservando núcleo/diario, sin borrado ciego. Producción añade revisión seguridad/penetración, privacidad, límites/volumen, monitoreo y recuperación/HA según despliegue; TLS/MFA/guards/revocación/auditoría ya son obligatorios en primer privado.

**Esta entrega: solo documentos.** No endpoints disponibles nuevos, ejecución de tests, SQL, cuentas, secretos, roles/grants, schema, instalaciones, servicios, Git o cambios de clientes. B3, herramientas IA, RF28,17C y adjuntos intactos. Seguridad operativa no validada.

---

## G0-OPERACIÓN · 10. Cierre documental de seguridad global (2026-12-05)

**Cierre documental posterior; no implementación, no habilitación y no autorización de código, SQL, servicios ni exposición.** No crea RF, rutas, estados ni cifras nuevas. Las decisiones de §10.2 son cierres de diseño condicionados a lo que cada una declara; **ninguna está implementada**. Todo lo no listado en §10.2 conserva su estado previo.

### 10.1 Estado real, sin adornos (2026-12-05)

- **Rutas globales fuera de AppModule.** Existe código privado preparado — cuatro rutas técnicas y GET resumen, DTO, guards, cookies `__Host`, filtro de errores, frontera de conexión y factory de módulo — sin importación en AppModule/main, sin listener y sin registro operativo. **Código existente ≠ funcionalidad verificada.**
- **Sin operador real:** ningún operador, concesión, factor TOTP ni custodio designado; CLI de provisioning no operativa.
- **Sin aplicación acreditada del esquema de autenticación/barrera PG-local:** los borradores de esa superficie no tienen aplicación real acreditada; cliente Prisma aislado no demuestra aplicación. No significa «SQL nunca aplicado»: se conserva la evidencia histórica PASS de consultas PG reales, con su destino/alcance propios, sin extrapolarla a auth/MFA/auditoría.
- **Barrera NTFS BLOQUEADA:** sin PASS de durabilidad/ACL; sin implementación operativa ni sustituto autorizado. La barrera local de un solo uso preparada no acredita durabilidad.
- **Perfil PG local PROPUESTO y NO ejecutado:** sin BD creada, sin conexión, sin ensayo.
- **Sin E2E real:** las suites son Jest con dobles, transporte en memoria y fixtures; no acreditan TLS, navegador, PostgreSQL, procesos ni aislamiento móvil/global.
- **Evidencia histórica de consultas PG reales separada:** las lecturas reales registradas en su momento se conservan como antecedente de consultas y **no se extrapolan** a autenticación, MFA, diario, commit incierto ni entrega HTTP.

### 10.2 Decisiones cerradas documentalmente hoy

#### D-1 · Reutilización de preauth sin extender el TTL absoluto — CERRADA CON CONDICIÓN SUSPENSIVA

**Historia: mecanismo y condición de diseño resueltos por el mandato B0 LAB en §11.2.** El párrafo siguiente describe el cierre anterior; su «PENDIENTE» no es el estado B0 actual. El cambio de código sigue sin autorización.

Un GET repetido puede reutilizar el contexto preauth existente en lugar de crear otro. Límites no negociables: la expiración sigue siendo creación+5 min y **no se renueva**; el GET repetido no crea contexto nuevo, no concede autoridad, no habilita ningún POST, no cuenta como actividad y no extiende plazo alguno; el consumo al iniciar sesión sigue siendo único y rotatorio. **Condición suspensiva:** la recuperación segura del sincronizador CSRF preauth debe estar resuelta y ratificada **antes de implementar** la reutilización. Ese mecanismo queda **PENDIENTE**: aquí no se elige opción ni se introduce cifrado, contrato o endpoint nuevos. Estado del código: `prepararPreauth` crea un contexto nuevo en cada llamada y solo persiste un resumen HMAC del sincronizador, por lo que la reutilización **no está soportada hoy** y no se declara implementada.

#### D-2 · CSRF estable durante toda la sesión — CERRADA

El sincronizador CSRF de sesión es estable: **no rota por GET ordinario**, incluido el polling de `/sesion`; se invalida al terminar la sesión (logout, revocación o expiración). Se conserva la rotación ya ratificada al completar MFA y en cualquier step-up futuro. Esto **no** crea renovación de sesión: 1 h absoluta y 15 min de inactividad siguen intactas y el polling sigue sin renovar inactividad; «renovación» en textos previos no se interpreta como rotación por GET. Código preparado: el chequeo de sesión devuelve el sincronizador almacenado sin rotarlo; es código existente, no funcionalidad verificada.

#### D-3 · Presupuesto compartido de fallos password/MFA — CERRADA

Presupuesto **COMPARTIDO** entre contraseña y MFA, sobre la ventana de 15 min y el umbral 5 ya ratificados: los fallos de ambas fases consumen el mismo presupuesto por identificador técnico y por origen de red, con dos presupuestos independientes (uno por cada clave) y umbral 5/15 min en cada uno. Atraso progresivo 1/2/4/8/16 s, tope 30 s, aplicado como **rechazo hasta el plazo** (429 con Retry-After), **sin dormir el proceso** y sin bloqueo permanente. Ventana y umbral no se reabren. Los demás detalles del párrafo propuesto en G1.3-A (clave del identificador técnico, atribución de IP por proxy confiable, no limpieza por éxito) **no reciben nueva ratificación** en este cierre y conservan su estado previo. Sin implementación ni medición de tiempos reales.

#### D-4 · Perfil TOTP — PROPUESTO, NO RATIFICADO

**Historia sustituida solo para LAB por U-LAB §11.1:** perfil expresamente autorizado en el nuevo mandato; no política de producción ni permiso de ejecución.

Perfil **propuesto**: RFC 6238, HMAC-SHA-1, secreto aleatorio de 160 bits, 6 dígitos, paso 30 s, ventana ±1, T0 epoch. Sigue **pendiente de ratificación explícita**; no se selecciona librería, no se presume SHA-1 —el puerto obliga a elección explícita— y no se infiere implementación. La propuesta no altera los valores ya ratificados de 6 dígitos/30 s/±1.

#### D-5 · Antirreplay por marca de agua monotónica — CERRADA COMO OBJETIVO, NO IMPLEMENTADA

**Actualización B0:** §11.3 especifica mecanismo/CAS; sigue sin implementarse y requiere delta privado B1.

Objetivo documentado: **marca de agua monotónica persistente por versión del factor**; se rechaza todo paso ≤ marca; **sin retención redundante de pasos** como autoridad. Estado real: el adaptador actual usa lista `pasosConsumidos` con CAS «no contiene el paso»; adoptar la marca exige un **cambio evaluado** en registro, puerto, repositorio, CAS y schema, con pruebas de concurrencia. **No está implementado y no se declara implementado.** La marca debe respetar el versionado/revocación del factor (no revivir material revocado) y cualquier mecanismo debe seguir rechazando replay.

#### D-6 · Garantía semántica MFA: verificaciones admitidas frente a fallos — CERRADA

**Actualización B0:** §11.3 elige `SOLO_FALLO`, precisa quinta válida/fallo y precedencia de presupuestos; no declara cumplimiento runtime.

La **quinta verificación admitida** dentro de un desafío vigente, si el código es válido y el desafío sigue vigente, **DEBE poder completarse**; el desafío se invalida al agotarse los **intentos fallidos**. «Verificaciones admitidas» y «fallos» son contadores conceptualmente distintos y no deben confundirse. Se preservan desafío 5 min/un uso/5 intentos. **No se afirma que el código actual cumpla la garantía:** hoy existe una política inyectable `intentoDesafio` (`TODA_VERIFICACION`/`SOLO_FALLO`) con un único contador `intentos`; la opción no se elige aquí y cualquier ajuste requiere evaluación y pruebas antes de declararla cumplida.

#### D-7 · Auditoría durable con protección frente a saturación — PRINCIPIO CERRADO, PARÁMETROS PENDIENTES

**Historia: los parámetros de diseño LAB se concretan en §11.1/11.4.** La agregación no rebaja eventos individuales de operaciones admitidas; ningún mecanismo ya operativo se infiere.

Principio fijado: **agregación acotada de rechazos**; la agregación **no sustituye** el diario de 90 d ni rebaja eventos obligatorios; si la auditoría —individual o agregada— no es verificable, la operación **falla cerrada** (503 sin datos ni parciales). Quedan pendientes, **sin valores**: clave de agregación, retención de agregados y topes. Se conservan la retención 90 d del diario y la purga residual 7 d.

#### D-8 · Step-up adicional — POSPUESTO

No se activa hasta necesidad funcional justificada con autorización específica. Su rotación de sesión y su CSRF quedan definidos **solo como previsión**; no hay ruta, parámetro ni implementación asociados.

### 10.3 Pendientes con parámetros no fijados

**Lista histórica:** §11 cierra exclusivamente parámetros B0 LAB. RequestId público, referencias/cursor/máscara de directorios e infraestructura mantienen gates propios; step-up sigue pospuesto, no requisito de B0.

Siguen sin justificación ni valor aprobado, y no se fijan aquí:

- Cuotas globales de emisión preauth y topes de contextos vivos.
- Cardinalidad de límites (número de claves/registros por clase y tratamiento al crecer).
- Recuperación del sincronizador CSRF preauth (condición de D-1).
- Cotas de entrada por campo y tamaño de body. **Nota:** bcrypt coste 12 tiene límite efectivo de 72 bytes, lo que condiciona cualquier cota de contraseña; **no se fija valor**. Los rangos 32–16384 del validador privado son restricciones de implementación, no política aprobada.
- Parámetros de agregación, retención y topes de auditoría (D-7).
- requestId público (existencia, header y formato).
- Referencias opacas y cursor (formato/criptografía/vínculo).
- Formato de la máscara de email.
- Topología, CA, confianza de navegador, proxy confiable y custodios.
- Ratificación del perfil TOTP (D-4) y activación del step-up (D-8).

### 10.4 Los fixtures no son política aprobada

`harness/pg-local/config.example.json` y los valores de Jest son **configuración sintética de prueba**, no política ratificada ni evidencia runtime. En particular `csrfMax: 4096`, `inputMax: 4096`, `bootstrapOrigin: 10`, `bootstrapContext: 10`, `bootstrapPeriodMs: 60000`, `failureAggregation: "COMPARTIDA"`, `challengeAttempt: "TODA_VERIFICACION"`, `collision: "MAYOR_NO_CONSUMIDO_SIN_MONOTONIA"`, `delaysMs: [1000,2000,4000,8000,16000]` y `totp.algoritmo: "sha1"` **no ratifican** cuotas, agregación, selección de paso, atrasos ni perfil TOTP. Que D-3 coincida con `failureAggregation`/`delaysMs` **no** convierte al fixture en fuente normativa. Cualquier valor de política se aprueba y se registra en este contrato, nunca en el fixture.

### 10.5 Correcciones de lectura histórica (historial preservado)

- **Bootstrap con Origin obligatorio:** verificado el 2026-12-05 que las menciones restantes de bootstrap GET están marcadas como históricas y superadas por la corrección GET del 2026-12-05; §G1.2-A.1 ya lo indica. No se borró redacción y no se leen como vigentes. Los POST conservan Origin exacto presente.
- **Ratificación de G1.2-B frente al plan:** el punto 4 del plan se corrigió con marca histórica y nota de corrección en el propio documento.
- **«No existe HTTP/guards»:** las notas del 2026-12-04 son históricas y anteriores a la frontera privada del 2026-12-05. Existen componentes privados preparados y **no registrados**; se distingue siempre «código existente» de «funcionalidad verificada». «Se necesitan guards exclusivos» sigue siendo un requisito sobre guardas verificadas, no una afirmación de ausencia de código.
- **Cifras divergentes:** tratadas en §10.4; ninguna cifra de fixture o de test se promueve a parámetro ratificado.

### 10.6 Secuencia y límites de este cierre

La secuencia incremental de bloques —objetivo, componentes reutilizados, exclusiones, permiso requerido y criterio PASS/FAIL— está en `PLAN_G1_OPERACION_GLOBAL.md` §G1.4. **Este cierre no autoriza ningún bloque.** No modifica código, SQL, migraciones, schema, fixtures, servicios, red, clientes ni secretos; no crea operadores; no ejecuta pruebas. Ninguna decisión de §10.2 se declara implementada.

## G0-OPERACIÓN · 11. B0 LAB — especificación cerrada para primer entorno aislado (2026-12-05)

**PASS B0 = diseño especificado sin contradicción, NO tests ni seguridad runtime.** Mandato nuevo del usuario: completar B0 proporcional al primer AdminWeb aislado. Los valores marcados **U-LAB** son expresamente autorizados por el usuario para laboratorio, NO producción. **B-LAB** identifica la especificación nueva elegida por Backend al resolver los restantes detalles dentro de esta delegación de diseño: no se atribuye ratificación humana adicional ni permiso de implementación. Compatibilidad estática: **C** reutilizable/inyección; **R** cambio privado requerido en B1; **I** implementación actual incompatible con ese requisito, con reemplazo especificado aquí. Un R/I no deja el diseño indecidido ni autoriza modificar código/schema.

Se preservan G0/G1.2/G1.3-C, cinco GET + cuatro rutas, contratos JSON/estados/envelope, sesión opaca/JWT separados, GET/origen de la corrección superior, Origin presente+CSRF en POST, 5 fallos/15 min, sesión 1 h/15 min sin actividad por polling y step-up pospuesto. Sin recuperación HTTP/códigos/bypass. §11 resuelve D-1/D-4/D-5/D-6/D-7 y los pendientes de B0 en §10; máscara, referencias/cursor de directorios, requestId público e infraestructura no pasan a aprobados por arrastre.

### 11.1 Parámetros y límites finitos

| Estado | Control | Valor / unidad y comportamiento | Compatibilidad estática |
|---|---|---|---|
| U-LAB | TOTP | RFC6238/HMAC-SHA-1; secreto CSPRNG 160 bits; Base32 solo enrolamiento; 6 dígitos ASCII, 30 s, T0=0, ±1 paso | C: `TotpSeguridadGlobal` recibe `sha1` explícito; sin librería nueva necesaria por diseño |
| U-LAB | Nueva contraseña operadora | ≥15 puntos de código Unicode y ≤72 bytes UTF-8; bcrypt12; nunca truncar | R: validar antes de hash/compare; hasher actual no impide truncamiento |
| U-LAB | CSRF | Emisión 32 bytes CSPRNG → base64url canónico sin padding, 43 caracteres. Entrada header ≤128 bytes ASCII | R: cota por bytes/formato, no `string.length` genérico |
| U-LAB | Body auth | Máximo 8192 bytes de cuerpo recibido; sin compresión | C para `maxBodyBytes:8192`/`inflate:false`; R parser/campos estrictos (§11.5) |
| U-LAB | Emisiones PREAUTH | Ventanas deslizantes: 10/IP/300000 ms; 5/contexto **verificado**/300000 ms; 60/global/60000 ms | R: política actual solo dos cuotas/un periodo y bucket desde cookie arbitraria |
| U-LAB | Contextos vivos | 300 global / 10 IP; TTL PREAUTH absoluto 300000 ms desde creación, sin refresh | R: admisión/CAS persistente con contador de plazas |
| B-LAB | Solicitudes técnicas | Una cuota compartida para bootstrap, los tres POST y rechazos de frontera del namespace: 30/IP/60000 ms y 120/global/60000 ms, deslizantes | R: gate de admisión anterior a core/diario por petición; no cuota por identificador cliente |
| B-LAB | Cardinalidad IP | 300 plazas globales compartidas por solicitud/emisión/fallos/contextos; reservar plaza antes de crear claves IP | R: pool finito persistente; capacidad agotada ⇒503 cerrado, no evicción |
| B-LAB | Otras claves de límites | 300 contextos verificados; fixture/admisión de claves para hasta32 operadores LAB; 1 bucket DESCONOCIDO compartido; claves globales constantes | R: sin claves durables por identificador no verificado ni cookies arbitrarias;32 NO es RF, licencia, rol o límite de producto |
| B-LAB | Auditoría/estado técnico | Presupuesto conjunto de 100000 filas y 256 MiB de contenido serializado canónico retenido, incluidos intervalos/agregados y hasta32 contadores de uso AEAD; reservar16filas/65536bytes para cierre. Evento individual/registro agregado ≤2048bytes | R: contabilidad acotada en repositorios privados existentes; no acredita límite físico WAL/índices/disco |

**Solicitudes ≠ emisiones.** Reusar cookie/token exactos consume solicitud pero cero emisiones. Emitir un contexto nuevo consume indivisiblemente global+IP+contexto y una plaza. La cuota 5/contexto es techo defensivo, no derecho a cinco tokens: el ciclo descrito permite una sola emisión de bootstrap por contexto; nunca gastar otra por reenviar el mismo par. Nuevo sincronizador de desafío es transición técnica, no otra emisión PREAUTH ni permiso para reiniciar cuota. Cada solicitud se cuenta una vez en admisión aunque GET `/sesion` intente validar sesión y luego bootstrap. Las cinco lecturas conservan adicionalmente 50/min/operador; no se cambia su cuota a 30/min. El gate global de protección del namespace también cubre rechazos de rutas/métodos desconocidos y lecturas, para no ofrecer un bypass de saturación; su cuota IP de 30/min se aplica solo a superficie técnica/rechazos, no sustituye las 50 lecturas.

Orden: límites físicos de transporte → inspección barata TLS/authority/Origin/Metadata → admisión técnica global/IP → contexto y CSRF → shape exacto → lookup acotado y presupuestos → bcrypt/TOTP. Fallos baratos nunca llegan a password ni crean claves basadas en su input. El guard de rechazo también pasa por el gate acotado de §11.4, no escribe diario ilimitado por cada paquete. Una IP no atribuible de forma confiable falla503, no se usa un header arbitrario como clave. Cupo/reloj/diario no verificable ⇒503; cuota temporal conocida ⇒429/Retry-After con segundos enteros hacia arriba, mínimo1. No sleep ni cola ilimitada ni retry automático.

IP estable: bytes de dirección obtenida del peer o proxy explícitamente autorizado, IPv4-mapped IPv6 convertido a IPv4 y representación IPv6 canónica sin zone-id. Un mismo origen de red usa una plaza/HMAC servidor en todas las fases. No confiar en `Forwarded`/`X-Forwarded-For`/XFP aportados por cliente. El aislamiento loopback puede compartir presupuesto entre todos los navegadores; es coste aceptado LAB, no política productiva.

Ventanas `(ahora-periodo, ahora]` con UTC autoritativo, sin eventos futuros; conservar además atrasos aún pendientes. Solo purgar/liberar claves IP cuando no tengan ocurrencias en **ninguna** ventana (máxima900000 ms), atraso, contexto/desafío vivo ni operación en vuelo. Purga no toma prestadas plazas borrando ventanas vigentes; si no hay plaza ⇒503 **temporal para nuevas admisiones que la necesiten**, no blackout terminal de instancia. Contextos y sus cuotas no se purgan mientras vinculen desafío. Las32 identidades son capacidad finita del fixture/tabla de claves LAB, no nueva regla del producto. La rotación de claves HMAC no crea presupuesto fresco (mantener vínculo/versiones durante todas las ventanas). Arrays de tiempos acotados por cuota; solicitudes rechazadas no añaden ocurrencias ni desplazan el desbloqueo. Slots/globales/cupos se reservan bajo lock/CAS persistente; conflicto ⇒503 sin reintento ni aceptación parcial. No caches permisivas multiproceso; el claim único del perfil PG-local, si se aprueba, excluye un segundo actor.

### 11.2 Recuperación CSRF preauth — D-1 resuelta, cambio privado necesario

**Evidencia estática:** `CriptografiaSeguridadGlobal` ya implementa `protegerSincronizador(valor:string):Promise<SecretoServidorCifrado>` y `recuperarSincronizador(sobre):Promise<string>`. El sobre servidor contiene `sobreCifrado` (`nonce.cifrado.tag`, base64url), `formatoVersion`, `claveReferencia`, `claveVersion`; AES-256-GCM, nonce aleatorio96 bits y tag128 bits. HKDF-SHA256 actual usa salt `samproject/operacion/seguridad/sg1`, info `referencia:version/uso`. `sobre-totp` es clave distinta de `sobre-csrf`; AAD actual es `sg1/referencia:version/uso/contexto`. TOTP aplica contexto `operador/versionFactor`; CSRF usa **literal fijo `sincronizador`**, sin clase ni binding de fila. Los resúmenes son HMAC-SHA256 por propósito/versionado; las cookies no se almacenan claras. PREAUTH solo tiene HMAC CSRF hoy; sesión sí tiene sobre. **Primitivas compatibles, API/binding PREAUTH-SESIÓN actual I; no basta renombrar una etiqueta.**

**Formato mínimo B-LAB:** conservar los cuatro campos de `SecretoServidorCifrado`; nuevo `formatoVersion: sg2-a256gcm-csrf`. Extender las dos APIs privadas con argumento obligatorio `vinculo={clase,referenciaInterna,versionEstado,creadoMs,expiraMs}` suministrado por la fila servidor, nunca DTO. `clase` enum cerrado PREAUTH/DESAFIO_MFA/SESION. HKDF-SHA256: misma raíz de seguridad dedicada (distinta de consultas), salt `samproject/operacion/seguridad/sg2`, info = UTF8 de `JSON.stringify(["csrf",claveReferencia,claveVersion,clase])`; 32 bytes. AAD = UTF8 de `JSON.stringify(["sg2-a256gcm-csrf","samproject-operacion",claveReferencia,claveVersion,clase,referenciaInterna,versionEstado,creadoMs,expiraMs])`, en ese orden, números enteros seguros UTC ms, strings de gramática servidor; no objetos/JSON libre ni concatenación ambigua. El verificador reconstruye AAD de la fila esperada y exige formato/claves/clase/versiones/tiempos exactos antes de abrir; copiar sobre entre filas o PREAUTH/SESIÓN falla. TOTP conserva `sobre-totp`/sg1 con operador+factor y no acepta sobres CSRF.

`versionEstado` es versión del sincronizador/vínculo, **no** contador de actividad; para sesión `expiraMs` es expiración absoluta original, no idle móvil. Chequear también expiración efectiva, grant/revocación y HMAC del texto recuperado antes de entregarlo. No guardar CSRF claro: HMAC para verificación + AEAD para recuperación; sobre y HMAC nunca al cliente/URLs/logs. Material descifrado solo para header HTTPS o `csrfToken` del200 existente; no identificador HttpOnly en JavaScript.

**Corrección de proporcionalidad — sustituye el ledger por nonce propuesto en la primera versión de §11.2.** Mantener el mecanismo real AES-256-GCM/nonce96 CSPRNG fresco en cada sellado/tag128, con HKDF/AAD anterior, **sin tabla de nonces ni promesa de unicidad perfecta**. Reenviar/abrir un sobre existente no genera nonce ni otro sellado. Prohibidos nonces fijos, derivados del reloj/token o contadores usados como nonce. No copiar nonce para cifrar material distinto. Un fallo de CSPRNG falla503; su independencia/entropía se asume como propiedad de la primitiva, no se acredita con tests documentales.

**Cota B-LAB:** máximo `q=65536` invocaciones de sellado por **clave AEAD derivada exacta**, incluyendo intentos abortados, fallidos y sellados de enrolamiento. Cuatro dominios máximos por versión raíz: CSRF PREAUTH/DESAFIO_MFA/SESION y `sobre-totp`; máximo8 versiones raíz distintas por fixture/ensayo LAB ⇒hasta32 contadores escalares, no un registro por sobre. Reserva durable de usos **antes de invocar** el cifrado, bajo el gate existente: en la vía PG-local integrarla en T1 confirmada, no en T2 reversible. Reservar el máximo de sellados que esa operación puede necesitar y quemar sobrantes; consumir/rechazar la reserva nunca reduce el contador. En una futura vía externa, la reserva también debe confirmarse durablemente antes de cifrar bajo su gate; no basta RAM ni commit posterior al cifrado. Reinicio, rollback o cambio de proceso no reinician uso; incertidumbre de reserva mantiene el gate cerrado sin reintentar. El entero no genera el nonce, solo limita invocaciones. Este pequeño delta privado de contador/puerto reemplaza, no añade, el ledger de nonces. Contadores y reservas de T1 se incluyen en100000filas/256MiB; se reutiliza la intención T1, sin fila adicional por nonce.

Para nonces uniformes independientes de96bits, la cota de colisión por clave es `q(q−1)/(2·2^96) < 2^-65`; la unión conservadora para32claves es `<2^-60`. Es **riesgo residual probabilístico**, no garantía global GCM ni prueba de implementación: AAD no evita la colisión y la cota no cubre CSPRNG roto, rollback de almacenamiento o uso de la misma clave fuera del contador. LAB admite un solo almacén/claim para esa raíz; no compartirla con otra BD/instancia no coordinada. Agotar q ⇒no nuevos sellados con esa clave,503; no revoca por sí solo descifrado/sesiones vigentes ni bloquea otras operaciones sin sellado. Rotar solo mediante acto de custodia aprobado a material raíz genuinamente nuevo, no reset/relabel para eludir presupuesto. Contadores/tombstones de las hasta8versiones se conservan durante toda la vida del fixture, dentro del mismo presupuesto; no borrar para admitir una novena ni reintroducir una raíz retirada/restaurada. Rotación/custodia y aprobación de otro ensayo son B1 operativos, no generación de claves ahora.

La reserva identifica la **clave derivada exacta y dominio**, fija versión para esa operación y solo se usa una vez por invocación; no permite cambiar de clave entre T1 y cifrado ni invocar una ruta de sellado sin reserva. La exclusión por claim/gate ya existente impide que dos procesos dupliquen el permiso; no confiar solo en un contador RAM. Comprobar esas rutas y la contabilización tras fallo es aceptación offline posterior B1-a, no garantía implementada. No se crea un registro adicional de permiso por cada sobre: se ancla a la intención T1 ya retenida, con cardinalidad y bytes dentro del presupuesto común.

Estados verificables:

1. Cookie ausente: reservar cuotas/plaza, generar par una vez y persistir PREAUTH+HMAC+AEAD antes de401 con **mismo envelope**, `X-CSRF-Token` y cookie ya aprobados. Sin campo JSON ni endpoint nuevo. Sin sesión válida no se acepta CSRF enviado por cliente en GET como mecanismo de recuperación.
2. Cookie canónica que resuelve PREAUTH vigente/no consumido: recuperar sobre ligado a esa fila, comparar HMAC, devolver **mismo** header y cookie (si se reemite, misma expiración original). Sin crear otro contexto ni mover TTL. Lock/CAS por contexto hace que dos GET sobre él recuperen una única emisión, sin rotación. Dos primeras peticiones **sin cookie** no pueden identificarse como un mismo navegador: cada emisión independiente queda sujeta a todos los cupos; no se inventa fingerprint ni ID JS para prometer unicidad imposible.
3. Cookie malformada/desconocida/expirada: sin bucket por valor, sin resurrección. GET conserva401 genérico sin token/bootstrap en esa respuesta y borra cookie inválida cuando no hay vínculo vivo; una petición posterior sin cookie puede iniciar un contexto **nuevo** bajo cuotas. POST falla403. No fallback a emisión inmediata con cookie basura. Con sesión válida,200/CSRF estable de sesión y nunca preauth.
4. Password correcto: CAS consume PREAUTH una vez, anula su CSRF/sobre recuperable y crea único desafío con sincronizador nuevo ligado a él, cinco minutos **propios** desde transición. Mantener hash navegador y fila padre consumida; cookie se conserva hasta vencimiento del desafío, como ya prevé controller202. No prolonga vigencia reutilizable PREAUTH. GET con padre consumido/desafío pendiente devuelve401 sin token nuevo ni otro contexto; no devuelve CSRF de desafío ni modifica su cookie. Vencer el TTL PREAUTH **no borra** el vínculo ni rompe un MFA legítimo pendiente.
5. Límite 300/10 se aplica a **unidades de admisión**: PREAUTH reutilizable **o** padre consumido con desafío aún vivo cuentan una plaza hasta terminar/expirar el hijo (máximo creación padre+10min). Cap adicional explícito desafíos vivos300/global y10/IP, contabilizado en la misma transición; no hay acumulación extra eludiendo cupo al consumir padres. Las60 emisiones/min durante5min son coherentes con300 PREAUTH; extensión del hijo no permite600 unidades. No borrar padre para revivir login. Completar/expirar/revocar hijo anula materiales inmediatamente y libera plaza bajo CAS; residuos no utilizables se purgan a7d, sin tocar diario90d ni gate incierto.

Compatibilidad **R**: registro/puerto/contexto Prisma necesitan sobre CSRF, vínculo versionado, atribución IP/plazas, unicidad de emisión por contexto y contador acotado de usos AEAD previo al sellado; **no ledger de nonces**. Casos de uso y repos deben recuperar en lugar de crear siempre. Sesiones adoptan binding sg2 sin alterar payload. No soporte silencioso de sobre sg1 sin binding en nueva sesión LAB: no hay sesiones reales acreditadas que migrar; si aparecieran, invalidarlas por procedimiento aprobado, nunca rebajar validación.

Durante rotación, conservar las versiones conocidas necesarias para sobres/resúmenes aún vigentes; búsqueda por cookie usa exclusivamente las versiones servidor del anillo finito existente (máximo8), nunca versión elegida por cliente. Resolver una sola fila o fallar cerrado por ambigüedad, y mantener presupuesto/plaza del sujeto original; cambiar clave activa no convierte un contexto viejo en desconocido ni habilita cuotas nuevas. Una clave requerida no disponible es503, no bootstrap de sustitución.

### 11.3 Fallos compartidos, quinta MFA y marca monotónica

Lookup de identificador exacto y acotado solo tras admisión/CSRF; si existe, la clave de fallos es la **referencia inmutable servidor** del operador (misma en password, MFA y CLI autorizado), no texto presentado ni email normalizado. Si no existe, enrutar al **único bucket DESCONOCIDO compartido**, además del presupuesto IP independiente. Ambos mantienen5/900000 ms; el desconocido compartido puede ser más restrictivo, nunca permite más de5 por cada entrada desconocida. Sin fila/key HMAC nueva por string no verificado, sin revelar qué bucket se usó. Como mitigación de señales usar comparación bcrypt12 contra hash dummy servidor para desconocido, bajo presupuesto; no prometer tiempos idénticos ni ocultar diferencia202/401. Éxito/password correcto/nuevo contexto no limpian fallos. Los atrasos1/2/4/8/16s y cap30s de D-3 permanecen; cualquier presupuesto o atraso agotado devuelve429, incluidos códigos TOTP correctos.

Elegir `intentoDesafio: SOLO_FALLO`; `intentos` representa fallos MFA admitidos, no toda verificación. Cuatro fallos y quinta verificación válida **completa** si pasó todos los gates y sigue vigente; quinto fallo incrementa a5 e inutiliza desafío definitivamente. Las verificaciones admitidas pueden medirse en diario, sin segundo contador redundante de autoridad. CSRF/origen403 y shape400 previos no consumen fallos de operador/desafío; sí solicitud técnica. Formato MFA seis dígitos correcto pero código erróneo/replay ⇒ fallo401 y presupuestos; rechazo por revocación/expiry nunca permite sesión. Fallos password previos pueden agotar legítimamente el presupuesto agregado y bloquear aquella quinta verificación con429; la garantía no salta cuota, expiración, revocación o replay.

Sustituir `pasosConsumidos[]` por **una marca de agua persistente por versión de factor**, inicialmente sin paso, actualizada también al confirmar enrolamiento. Elegir mayor paso coincidente admisible estrictamente mayor que marca, dentro de±1 en validación y antes de commit. No guardar array paralelo como segunda autoridad. Un valor futuro aceptado impide retroceder; rollback de reloj no reduce marca ni amplía ventana (reloj incierto ⇒503). Rotar factor crea versión nueva y secreto nuevo, dejando versión vieja revocada y su marca/tombstone; no reiniciar o restaurar la versión anterior.

Una TX operativa Serializable, ancla de identidad compartida con revocación y locks/CAS, revalida credencial/factor/grant/versiones/tiempos/presupuestos y cambia indivisiblemente marca (`marcaAnterior` esperada y nueva>anterior), desafío, contexto, sesión previa/nueva y evento de auditoría. Conflicto ⇒503/rollback, no replay ni callback retry. **Antes** de esa TX debe existir gate durable T1 confirmado; solo después de ACK conocido de commit y sello final se entrega200/cookie. Rollback puede deshacer marca/sesión/diario de T2: no fingir quema persistida; T1/PREPARADA y claim bloquean nuevos intentos hasta reconciliación independiente. Commit incierto ⇒sin entrega ni reintento/reemisión; ninguna expiración de gate, takeover o borrar registros para continuar. No atomicidad con red ni retiro de datos ya entregados.

Compatibilidad: inyección `SOLO_FALLO`/COMPARTIDA/atrasos **C**, referencia canónica/dummy **R**, watermark **I** con registro/puerto/repositorio/CAS/schema a cambiar en B1; actual lista «no contiene paso» no cumple monotonía.

### 11.4 Diario y saturación anónima — D-7 concretada sin promesa imposible

**No elegir RAM con flush como sustituto de diario.** Todos los intentos admitidos al core (incluidos password/MFA fallidos), emisiones/reutilizaciones, sesión/logout, lecturas por página y cambios técnicos/actos CLI relevantes conservan evento individual durable90d **antes de entrega**. Rechazos de transporte admitidos a la vía de registro también se registran durables; no se generan actor/requestId/claves desde input. No payload, IP raw, cookies, secretos, hashes o flags arbitrarios. RequestId interno ya generado por servidor sigue interno; no se fija header público.

**Corrección de proporcionalidad — sustituye el cierre terminal por cuota de la primera versión de §11.4.** Una31ª petición técnica/IP o121ª global dentro de60000ms **no cierra terminalmente la instancia**. Cuota conocida agotada ⇒429/Retry-After hasta el primer vencimiento que libere presupuesto; rechazo no añade ocurrencia ni mueve el plazo. La cuota IP solo limita esa IP; global agotada impide temporalmente nuevas admisiones al core, no futuras ventanas. Cupos de contexto/desafío/IP llenos ⇒503 temporal en solicitudes que requieren nueva plaza, sin expulsar claves/ventanas vivas; reuso/operaciones que no necesitan plaza pueden continuar bajo sus controles. El pool se recupera al expirar/liberarse legítimamente sus ocupantes. Ninguno de estos estados crea un gate T1 incierto ni exige revisión humana para salir. Un atacante aún puede consumir disponibilidad **durante** el flood/cuota compartida, especialmente loopback; no puede convertir por diseño un429 normal en blackout indefinido después del flood.

**Agregación mínima B-LAB dentro de D-7:** reutilizar el repositorio de diario y la UOW privados, sin servicio/pipeline/módulo nuevo. Antes de admitir trabajo de una ventana UTC de60000ms, confirmar un registro append-only de **cobertura de rechazo pre-core**, con inicio/fin de ventana fijados y política/referencia servidor. Ese registro no dice que se rechazó todo el tráfico ni inventa cuántos paquetes llegaron: acredita la regla de que los rechazos no admitidos de ese intervalo no alcanzan password/TOTP/efectos. Los intentos admitidos siguen siempre el diario individual anterior. El primer tráfico puede abrir la ventana bajo control de admisión de una sola ejecución, sin una TX por cada solicitud concurrente; hasta ACK conocido, ninguno entra al core. No abrir ventanas vacías por polling de fondo. Las cuotas continúan **deslizantes**: el límite de ventana UTC de agregación no reinicia sus timestamps ni presupuestos.

Categorías **seis**, enum cerrado y primera causa: `TRANSPORTE_ORIGEN`, `ENTRADA`, `CONTEXTO_CSRF`, `CUOTA`, `CAPACIDAD_ADMISION`, `DEPENDENCIA_NO_VERIFICABLE`. Clave lógica = `(referenciaInstanciaServidor,inicioVentanaUtc,categoria)`, sin IP/raw/hash, identificador, requestId cliente, rutas/flags libres o subclaves. Empaquetar seis contadores uint64 saturantes en **un registro agregado ≤2048bytes** por ventana terminada, no seis filas por petición. Máximo una ventana activa y una pendiente:12escalares RAM fijos. Saturación del entero significa «al menos este valor», nunca wrap ni más claves. No es autoridad de autenticación ni cambia presupuestos de fallos. El intervalo durable permite representar la negativa pre-core durante flood; RAM solo aproxima su cantidad, no sustituye eventos obligatorios del core.

**Flush sin deadline imposible:** al terminar una ventana con tráfico, sellar su acumulado RAM y comenzar **una** TX de rollover que anexe el agregado anterior y, si hace falta servir tráfico nuevo, cobertura de la siguiente ventana actual. La frontera de minuto no exige tener un ACK antes de que pueda iniciarse ese flush. Durante rollover todavía en vuelo, mantener peticiones nuevas fuera del core con503 temporal, sin cola/retry de transacción ni abrir tercera ventana RAM. Las negativas durante esa espera se suman a la categoría fija CAPACIDAD_ADMISION de la ventana activa, si existe, o al contador fijo de espera incluido en el siguiente agregado; nunca se afirma que estén ya contadas durablemente. El registro previo fija el fin de su ventana; la espera adicional se representa por el intervalo de rollover iniciado en esa misma frontera y su fin conocido al ACK. Inicio/fin/estado del rollover se ligan a la intención durable de la UOW existente; si no se confirma fin, permanece abierto/desconocido, no se inventa duración. No se admite tráfico con cobertura expirada o sin fin/verificación de rollover. Con ACK conocido, reloj/diario/cuotas y gate **conocidos** se retoma admisión automáticamente para solicitudes nuevas: esto no reejecuta una petición ni reconcilia un COMMIT incierto.

Operación sostenida: como máximo un rollover de agregación por ventana con tráfico y apertura inicial; una TX puede contener ambos registros, no se promete una sola escritura SQL. Al cierre limpio se permite un flush final adicional. No escribir por cada rechazo que exceda cuota ni al primer429 de cada IP. Al terminar flood se recupera disponibilidad por timestamps y rollover confirmado, no revisión manual. Si no hay nueva actividad, un único flush de la ventana concluida basta; no heartbeat durable cada minuto inactivo. No abrir un framework de acumuladores persistentes por sujeto: solo registros de diario existentes extendidos con el tipo interno finito y la contabilidad acotada de retención.

**Exactitud y caída honestas:** las categorías/conteos de negativas pre-core son agregados de mejor esfuerzo, con hasta una ventana pendiente y una activa sin confirmar; no hay cota de cantidad perdida ante flood/crash. Cobertura y eventos individuales confirmados sí son durables. Crash puede dejar conteos desconocidos e intervalo de rollover sin fin; no publicar cero ni total exacto ni afirmar cada paquete individualmente auditado. D-7 permite agregación acotada: este cierre elige intervalos durables+conteos no exactos **solo para negativas anteriores al core**, no muestrea intentos admitidos, verificaciones, cambios o lecturas. La cobertura no acredita que un parser/proxy ya funcione; B1/B2 deberán verificar que no hay camino alternativo al core. Una exigencia distinta de exactitud durable por cada negativa de transporte sería cambio material, no propiedad que este diseño atribuya a G0.

**Separación de estados:** (a) cuota/plaza conocida o rollover aún en vuelo ⇒rechazo **temporal**, recuperable al liberarse cuota/plaza o recibir ACK conocido; (b) error de persistencia, reloj/autoridad no verificable, timeout/ACK o COMMIT incierto ⇒503 y cierre conservador por el gate existente, sin TTL/takeover/retry/reconciliación automática; (c) presupuesto retenido100000filas/256MiB sin margen ⇒detener admisión antes de efectos, con reserva de cierre, hasta purga **autorizada de datos ya vencidos** o decisión administrativa de capacidad. No borrar<90d para servir más ni trasladar(c) a un bloqueo permanente de cuenta. Si diario cae no intentar otra escritura por cada503: como máximo la operación en vuelo, después cierre; ninguna negativa sin cobertura verificable se vende como auditada. Una petición rechazada por cuota nunca inicia T1 solo para producir otro error, mientras una TX iniciada realmente incierta conserva íntegramente su gate.

Registros puntuales/coberturas/agregados se retienen90d desde evento o fin de intervalo conocido. Un intervalo de incertidumbre sin fin no se purga por edad de inicio hasta reconciliación independiente, excepción mínima sin PII/payload dentro del presupuesto retenido; no justifica intervalos normales eternamente abiertos. Ninguna purga elimina claim/gate para reabrir. **Coste honesto:** CAS, UPDATE neutro, ledger, reserva de uso AEAD y T1/T2/T3 son escrituras reales/WAL; «un rollover/min» no es «≤1write/min» global. Los eventos individuales y slots de uso retenidos comparten100000filas/256MiB. La falta de espacio puede reducir disponibilidad de un laboratorio prolongado; es distinta de la31ª petición y no da permiso de truncar diario. Compatibilidad **R/I**: adaptar `rechazar`/manejo503 y contrato interno de diario para los dos registros finitos, conservando UOW/repos preparados; no implementación ni control runtime acreditados.

### 11.5 Cotas exactas y parser privado

| Campo/frontera | Especificación B-LAB (salvo U-LAB ya indicado) | Rechazo / compatibilidad |
|---|---|---|
| `identificador` | String Unicode escalar válido, 1–128 puntos de código y ≤256 bytes UTF-8; sin C0/C1 (U+0000–001F/007F–009F). No exigir email/regex de RF |400; R DTO. Canonización servidor = identidad exacta; no trim/case-fold/NFC oculto. CLI/lookup/reset usan la misma regla; referencia servidor fija presupuesto conocido |
| `contrasena` alta/cambio | ≥15 puntos de código (`Array.from` solo tras excluir surrogates aislados), ≤72 bytes UTF-8; sin normalizar/trim ni reglas de composición inventadas |Rechazar antes de bcrypt, nunca truncar; R. JS UTF16 `.length` no cuenta caracteres humanos/codepoints correctamente |
| `contrasena` login | String escalar no vacío, ≤72 bytes UTF-8, sin imponer retrospectivamente mínimo15 a cuentas anteriores |400 por forma/tamaño;401 credencial incorrecta. No invalidar cuentas antiguas por presumirlas existentes; >72 nunca se compara/trunca. No cambia login JWT común |
| `desafioId`, cookies técnicas | Exactamente43 caracteres base64url canónico que decodifican/re-encodean32 bytes; sin padding, `%`, whitespace, listas o duplicados |Desafío400 shape; cookie preauth403 en POST/401 bootstrap sin emisión; sesión401. R actual admite32..max |
| `respuestaMfa` | String ASCII `[0-9]{6}` exacto; no número JSON, espacios ni dígitos Unicode |400 forma;401 código incorrecto tras admisión. C regex; R presupuesto/orden |
| `X-CSRF-Token` | Un único header, ≤128 bytes ASCII, después exigir formato canónico43 (32bytes). 44–128 no pasa por estar bajo cap; ausencia, noASCII, duplicado, array/lista o formato erróneo ⇒403 genérico |Sin comparación ni diagnóstico reflejado; R (no hash público). Emisión43 no se confunde con cap de entrada128 |
| Headers HTTP privados | Total cabecera de petición ≤16384 bytes on-wire, ≤64 campos, request-target ≤2048 bytes; Cookie agregado ≤4096 bytes ASCII, valor técnico43; Origin ≤256 bytes y exacto aprobado; Host exacto `localhost:8443` |R configuración privada Node/proxy y rawHeaders; exceso/ambigüedad rechazado antes de parser/core (400 genérico si HTTP permite respuesta, si no cerrar conexión). No cambiar listener móvil |
| JSON iniciar/MFA | Solo `{identificador,contrasena}` / `{desafioId,respuestaMfa}`, strings presentes una vez; sin extras, duplicación de claves, arrays, objetos anidados, BOM, UTF-8 inválido o surrogates aislados |400 sin reflejar input. `application/json` opcional solo `charset=utf-8`; rechazar otros parámetros/duplicados; sin Content-Encoding/compresión. R: `express.json` descarta duplicados, requiere validación léxica acotada del body previo al parse; no regex sobre JSON para simularla |
| Body framing |8192 bytes recibidos máximo, comprobar stream además de Content-Length; CL/TE ambiguos/duplicados o longitud inválida fallan cerrado; body parser privado antes de cualquier parser global |400 sanitizado; sin JSON error con payload; límite físico puede cerrar conexión. C cota/`inflate:false`, R duplicados/UTF8/orden |
| GET `/sesion`, GET `/resumen`, logout |Sin query (incluso `?`), sin body; salir no acepta `{}`. Resto GET conserva exclusivamente allowlists §5 en su bloque propio |400. C para rutas privadas actuales; no trasladar prohibición de query a directorios autorizados |

No `Authorization`/JWT/claims ni input extra conceden autoridad operadora. Headers no se reflejan. Los límites de request-target/headers son defensa de transporte LAB, no política de requestId público, hash/header nuevo ni cambio de contrato móvil. Passwords jamás se registran y no se modifican silenciosamente. Identificadores antiguos fuera de la nueva cota requerirían revisión administrativa explícita, no aliases automáticos ni un bucket por cada variante.

### 11.6 Dictamen B0 y frontera de permisos

**B0 PASS documental LAB tras revisión de proporcionalidad.** Cuotas/plazas conocidas se recuperan temporalmente, sin blackout terminal por uso normal; gate de COMMIT incierto permanece independiente y cerrado. Se sustituye ledger por nonce por nonce96CSPRNG con riesgo residual calculado y q65536/clave derivada, hasta32contadores durables incluidos en el presupuesto. Diario individual de operaciones admitidas intacto; negativas pre-core representadas por cobertura durable y agregados no exactos, sin una escritura por paquete. Perfil, recuperación AEAD contextual/TTL, entradas/bcrypt, quinta MFA y watermark conservan los cierres previos. No queda pregunta humana material imprescindible de B0 bajo esa semántica de D-7; no se atribuye ratificación productiva ni permiso técnico. Las dos propuestas anteriores (cierre terminal por cuota y ledger por nonce) quedan sustituidas, no implementadas. Claves/operador/SQL/servicios y deltas privados siguen B1 operativo. Ninguna prueba ejecutada en esta revisión.

**B1 bloqueado operativamente**, no autorizado: código/offline tests de los deltas privados; manifiesto/schema/DDL literal actualizado (los hashes/catálogos antiguos no cubren deltas B0); BD **nueva**/OID/roles privados/custodia/fixture; ratificación **independiente** del perfil PG-local con exclusiones o barrera externa durable efectiva. NTFS sigue BLOQUEADA. PG-local excluye PITR/rewind/restore/pérdida de WAL/historia/corrupción/failover y no equivale a barrera externa; no probado real ni ratificado por este B0. Después, pruebas reales de auth/sesión/MFA/diario/locks/faults/dos procesos; TLS+navegador/exposición por permiso distinto; luego cinco GET con sus gates pendientes, sin sexta ruta ni reimplementar consultas. No arranque AppModule completo/servicios/LAN por inferencia. La secuencia mínima exacta está en el plan §G1.5.
