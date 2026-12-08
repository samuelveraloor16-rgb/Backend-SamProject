> **Precedencia MVP académico — 2026-12-06:** [PLAN_ADMIN_GLOBAL_MVP.md](PLAN_ADMIN_GLOBAL_MVP.md) sustituye la secuencia G0–B1 incompatible por tres bloques futuros de reemplazo convencional. NTFS especializado, gate/epoch permanente, T1/T2/T3 y reserva nonce/claim/sellado quedan pospuestos; no se desactivan dentro del legado. Aprobación solo de dirección/documentación: NO implementación, DDL, operadores, TLS/servicios ni retiro503. El plan inferior conserva su historia y no añade permisos ni requisitos especializados al nuevo MVP.

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

# Plan G1 — preparación técnica de operación global

2026-12-02. **G0 ratificado; B0 LAB PASS de diseño documental (actualización2026-12-05, §G1.5); B1 operativo pendiente. Sin implementación autorizada por este plan.** Los pendientes históricos resueltos por G0 §11 se leen con esa precedencia, no se reabren.

Fuente: `CONTRATO_OPERACION_GLOBAL_G0.md`, ratificación explícita P-G-01…09 y matriz histórica actualizada. No reabrir decisiones ya aprobadas ni rehacer estudio/auditoría general. No cambiar parámetros sin aprobación. Primer bloque técnico de preparación, no «G1 completado» ni licencia para código.

## Secuencia pequeña y gates

| Paso | Entrega posterior acotada | Permiso / criterio de salida |
|---|---|---|
| **G1.1 · Diseño documental y requisitos operativos** | Fijar origen HTTPS/certificado confiable/proxy mismo origen y custodia; designación segura de primer destinatario, autorizador, ejecutor CLI y custodios; identificar dependencias MFA/cifrado disponibles mediante lectura focal solo cuando se autorice. | Hoy ninguno designado ni herramientas auditadas/instaladas. Próximo permiso debe especificar lecturas focales de dependencias/configuración, sin secretos ni instalaciones; producir decisiones de topología/custodia para aprobación. G0 permanece ratificado aunque esto falte. |
| **G1.2 · Especificación de primitivas seguras** | Threat model acotado, estados/errores exactos, CSRF preauth sin nuevo endpoint inferido, formatos criptográficos, carreras de revocación/auditoría, matriz negativa; diseño de contratos/puertos y criterios simulados. | Solo diseño tras autorización del bloque. Si se solicita código de primitivas con dobles, requiere **otra autorización explícita** y se contabiliza como G2, nunca permiso implícito por este plan. |
| **G2 · Código con dobles y revisión SQL** | Implementación aislada autorizada, Jest focales y manifiesto de persistencia global independiente; sin composición pública/DB real. | Código/pruebas y dependencias con permisos propios; revisión SQL no autoriza aplicarlo. No nuevas rutas activas o identidades. |
| **G3 · Persistencia y primer operador** | SQL real solo destino aislado expresamente autorizado; validar aislamiento/revocación/auditoría/TLS; luego CLI offline/MFA/grant. | Permisos distintos para SQL/pruebas reales, provisioning y servicios/red. Sin primer operador antes de pruebas críticas satisfactorias. |
| **G4 · Cliente real** | Rama protegida no demo, login real y cinco GET; conservar layout aprobado, demo y workspace separados; errores sin fixtures. | Delegación frontend posterior propia. No trabajo visual/móvil ahora, ni declaración de producción/Fase5 terminada. |

## G1.1 — decisiones concretas aún necesarias

- Origen exacto HTTPS, hostname/puerto, terminación/proxy mismo origen, certificado confiable/emisor/custodio/renovación. No HTTP privilegiado de Vite/LAN ni excepciones portables presumidas; no Secure/MFA desactivados. No instalar herramientas/certificados por inferencia.
- Responsable de autorización y ejecutor CLI, primer operador y custodios clave TOTP/recuperación/auditoría/backups. Identidad y canal administrativo seguros, no passwords/códigos/claves en chat. No crear cuenta ni entregar credenciales hoy.
- Disponibilidad real de librerías TOTP/cifrado/CSRF/cookies/ratelimit: **desconocida, no verificada en esta tarea**. Solo lectura focal cuando se autorice; propuesta de dependencia/versiones y permiso de instalación separado si falta algo. TOTP obligatorio/bcrypt12 ya ratificados, no alternativa pendiente de volver a votar.

## G1.2 — diseño y pruebas de aceptación futuras

### G1.2-B — ratificación documental acotada del CSRF previo al login

**Aprobación explícita del usuario: diseño RATIFICADO; implementación NO autorizada y NO realizada.** Historial: la propuesta bootstrap G1.2-A del punto4 estaba pendiente; G1.2-B actualiza exclusivamente ese estado a ratificado. Las menciones a «pendiente ratificación», «solo si ratificado», ampliación propuesta o inicio bloqueado por falta de esa ratificación en el punto4 se conservan como antecedente histórico y quedan sustituidas, solo para esta propuesta, por esta aprobación.

Condiciones ratificadas: token CSRF ligado a contexto temporal preautenticado **SIN permisos administrativos**; envío obligatorio de `X-CSRF-Token` para iniciar sesión; ninguna sesión operadora ni privilegio antes de completar autenticación y MFA. Bootstrap únicamente mediante GET `/api/v1/operacion/sesion` existente: conserva401/envelope y prevé header `X-CSRF-Token` y cookie `__Host-samproject-preauth` con los atributos, vínculo servidor y expiración5min ya propuestos. POST iniciar conserva202/JSON y entrega por header el sincronizador ligado al desafío; transición a sesión solo tras autenticación/MFA y grant válidos conforme al flujo G1.2-A del contrato actualizado. Contexto sin autoridad; preauth nunca sustituye sesión ni autoriza logout/datos globales.

Se mantienen exactamente las cuatro rutas técnicas existentes, sin endpoints adicionales, sin cambios de cuerpos/estados ni ampliación de rutas fuera de lo ya propuesto y ratificado. Los demás controles y detalles compatibles del diseño G1.2-A se conservan. Esta aprobación no ratifica umbrales específicos pendientes, decisiones criptográficas, topología, infraestructura INF01…05, custodias ni ninguna otra decisión pendiente. No autoriza código, endpoints implementados, BD, pruebas, instalaciones, servicios, Git ni cambios de clientes; no declara G1 completado ni seguridad validada. Detalle contractual: sección G1.2-A con actualización G1.2-B en `CONTRATO_OPERACION_GLOBAL_G0.md`.

1. **Fronteras y amenazas:** cuenta común→operador, escalada horizontal/vertical, sesión cruzada, perfil/claims, fijación/robo, XSS/CSRF, enumeración, DoS por bloqueo, logs/cursor/health, recuperación y restauración. Guards de clase/sesión/capacidad independientes sin debilitar JwtStrategy existente; no JWT móvil como operador ni cookie global como identidad workspace.
2. **Criptografía/estado:** algoritmo de hash de identificador opaco/entropía, cifrado autenticado TOTP y clave fuera de BD/repositorio, versión/rotación/custodia; TOTP6dígitos/30s/±1 con antirreplay persistente. **Historia G0 SUSTITUIDA por decisión expresa G1.3-C:** recuperación mediante códigos offline de un uso almacenados como hash; ya no vigente. Rige verificación administrativa independiente y reenrolamiento TOTP por CLI controlada, sin códigos de recuperación ni bypass MFA, con autorización independiente, trazabilidad y revocación de sesiones previas. CLI con enrolamiento10min, auditoría y grant solo tras MFA. Formatos/longitudes exactos por cerrar, no nueva dependencia elegida hoy.
3. **Sesión y reloj — G1.2-A diseño definido, sin implementación (2026-12-02):** identificador opaco criptográfico256bits independiente del JWT móvil, persistir solo hash; cookie `__Host-samproject-operacion` Secure/HttpOnly/SameSite=Strict/Path=/ sin Domain, host-only, no restringida al namespace por path. Vence en ahora >= mínimo(creación+3600s, última actividad válida+900s); actividad nunca prolonga absoluta. Solo solicitud explícita del operador, controles completos y resultado correcto puede contar como actividad válida: polling/autorefresco GET (también /sesion), errores CSRF/sesión y rechazos no renuevan; sin distinción verificable servidor, GET no renueva. Revalidar identidad/concesión/MFA/sesión/capacidad/revocación en cada petición. Rotar sesión previa y CSRF tras MFA/step-up; logout revoca persistentemente ambos y borra cookie con mismos atributos,204. JWT móvil/cookie global no intercambiables; identificador nunca URL/storage/JS/logs. Desafío5min/5intentos y retenciones diario90d/residuo7d intactos. Algoritmo de hash y carreras/locks entre validación/consulta/auditoría/entrega siguen por concretar, sin atomicidad universal ni retiro de respuestas enviadas acreditados.
4. **CSRF/origen — G1.2-A diseño definido, sin implementación:** sincronizador aleatorio ligado en servidor a contexto navegador/desafío y después sesión; no igualdad con cookie ni unsigned double-submit. Tres POST exigen HTTPS, Origin exacto aprobado (ausente/null/no autorizado403 antes de efectos), Fetch Metadata same-origin y `X-CSRF-Token` de longitud acotada/comparación constante; JSON allowlist iniciar/MFA, salir sin body/query. CORS sin reflejo ni wildcard con credenciales; SameSite no sustituye token y token no resuelve XSS. **[HISTÓRICO — SUPERSEDIDO 2026-12-05: este párrafo se redactó cuando el bootstrap G1.2-A estaba pendiente; fue RATIFICADO en G1.2-B y la frase «no aprobación contractual» ya no describe el estado.]** Lectura histórica del resto del párrafo: GET /sesion sin sesión conserva401/envelope; añadir header (el «solo si ratificado» es redacción histórica: la ratificación G1.2-B ya se produjo) X-CSRF-Token y cookie __Host-samproject-preauth aleatoria HttpOnly/Secure/Strict/Path=/ sin Domain,5min, hash persistido y vínculo servidor al navegador/sincronizador, sin sesión operadora/grant. Emisión bajo la política GET vigente (corrección ratificada 2026-12-05: en GET puede faltar Origin solo con TLS/Host exactos y Metadata fetch completa; POST mantiene Origin presente) y límites por contexto/IP de coste acotado; umbrales pendientes de ratificación. Con sesión válida conservar200/csrfToken existente, no emitir preauth. POST iniciar valida contexto/origen/header antes del password;202 conserva JSON y propone token nuevo por header ligado al desafío. POST verificar-mfa exige mismo contexto+desafío+CSRF; solo MFA/grant válidos consumen/rotan contexto y sesión previa; nuevo CSRF de sesión por GET /sesion200 existente. POST salir exige sesión/origen/CSRF de sesión; invalidación persistente y clearingcookie204, sin logout ni actividad por token incorrecto. Preauth nunca sirve para sesión/logout ni concede datos globales; tokens no URL/storage/logs, no exponer identificador HttpOnly a JS. Flujo completo detallado en sección G1.2-A del contrato: exactamente cuatro rutas técnicas y cinco GET de negocio, cuerpos/estados G0 intactos. **[HISTÓRICO — SUPERSEDIDO 2026-12-05] La ampliación de cabeceras401/202 y cookie preauth ya NO requiere ratificación extra: fue ratificada en G1.2-B, con sus condiciones, y esa aprobación sigue vigente.** El «inicio protegido bloqueado» por falta de ratificación ya no aplica; el bloqueo actual proviene de composición, persistencia/durabilidad y parámetros pendientes, no de esta aprobación. No quinto endpoint inferido. No seguridad runtime probada ni nuevos privilegios.
5. **Minimización/errores:** algoritmo máscara, referencias/cursor autenticado15min y vínculo completo, formatos query/limite20–100, orden/corte, representación exacta poblacion/metadata. RequestId/header definido sin alterar envelopes ajenos. Evaluar señales202/401 sin garantizar cero enumeración; estado persistente de5fallos/15min principal+IP, atraso≤30s y50lecturas/min agregado. Proxy/IP confiables, sin cuotas17C.
6. **Persistencia y diario:** conceptos Operador/Concesion/Sesion/Mfa/Auditoria, privilegios DB futuros append-only/restringidos, diario antes de datos y503 si falla; sin payloads/PII/secretos. Retenciones90d/7d, purga, restore sin resucitar grants/sesiones, custodios. Diseñar rollback por revocación/deshabilitar superficie preservando workspace/auditoría, no drop ciego.
7. **Compatibilidad de migración:** base antecedente prefijo11 frente a15 en repositorio; manifiesto futuro global independiente aditivo con hashes/destino/alcance/ledger veraz, sin aplicar12–15/17C/B3. Probar cliente Prisma/schema completo contra base real autorizada y nuevos modelos sin exigir tablas excluidas. Sin prisma migrate deploy general, reset, seeds o historia falsa. No DDL/comandos de ejecución en este plan.

#### Nota de corrección 2026-12-05 — estado del punto4

El punto4 conserva su redacción histórica, marcada arriba. Dos enunciados ya no son vigentes: (a) el bootstrap de GET `/sesion` **está ratificado en G1.2-B** desde su aprobación, por lo que «PENDIENTE RATIFICACIÓN / no aprobación contractual» no describe el estado actual; (b) la ampliación de cabeceras 401/202 y la cookie preauth **no requiere una ratificación adicional**: ya fue ratificada en G1.2-B con sus condiciones. Además, el bootstrap se rige por la corrección GET ratificada el 2026-12-05 del contrato G0: en GET puede faltar Origin solo con TLS/Host exactos y Metadata fetch completa, mientras los POST mantienen Origin presente. Nada de esto autoriza implementación: el bloqueo vigente proviene de composición, persistencia/durabilidad, parámetros pendientes y gates, no de una ratificación ausente.

### Matriz crítica de aceptación, no ejecutada

Primero simulación/dobles en futuro bloque de código autorizado; después aceptación SQL/TLS real aislada con permiso aparte:

| Caso futuro | Resultado exigido |
|---|---|
| Usuario común, MIEMBRO y ADMIN local contra cada GET | Sin datos globales; credencial común no establece sesión operadora. |
| Claims/rol/capabilities extras, firma/clase incorrecta, cookie cruzada, JWT móvil | Rechazo; tampoco sesión operadora aceptada en workspace/móvil. |
| MFA incompleta/reutilizada, desafío vencido/consumido, sesión vencida, grant ausente/revocado, reset/logout | Sin acceso; invalidación persistente por petición/página y rotación sin reutilizar identificador. |
| Origen/CSRF incorrectos incluso iniciar/verificar/salir | Rechazo sin efecto privilegiado; Secure/HTTPS no degradados. |
| Cursor/ID/filtros manipulados, paginación tras revocación | Sin ampliación de scope, límites efectivos, select mínimo sin PII/tokenVersion/credenciales. |
| Lecturas/auditoría/autoridad no verificables |503 sanitizado sin datos parciales, ceros o fixtures; diario sin payloads/secretos. |
| Rate limit/antirreplay/concurrencia y desfases de reloj | Límites ratificados y rechazo coherente sin bloqueo permanente ni revocación obsoleta. |
| Stock y restauración | Particiones sin doble conteo Bandeja/membresías, reloj BD/RepeatableRead; restore no reactiva sesiones/grants revocados. |

Antes de cualquier dato real: TLS confiable, MFA, aislamiento bidireccional, guards/revocación, auditoría durable y controles críticos probados efectivamente; no basta Jest con dobles. Producción añade revisión de seguridad/privacidad, pruebas de penetración y volumen, monitoreo/alertas y backups/restore/HA según despliegue.

**No realizado aquí:** auditoría general, consulta de herramientas/dependencias instaladas, diseño final criptográfico/topología, código, schema/SQL/migración, grant/operador, servicios, instalaciones, Git o pruebas. IA/herramientas/RF28/17C/B3/adjuntos intactos. La próxima solicitud debe autorizar el bloque acotado de diseño/lectura, no entender «primer bloque de implementación G1» como código ya permitido.

---

## Apéndice G1.1 — propuesta de infraestructura y revisión estática mínima

2026-12-02. **Propuesta documental elaborada; infraestructura NO configurada, NO probada y NO aprobada por esta lectura.** G0 P-G-01…09 sigue ratificado y no se reabre. Esta actualización autoriza únicamente revisar archivos focales y añadir este apéndice. Los límites del cuerpo anterior son su historial: ahora sí se leyeron las configuraciones enumeradas abajo, no herramientas instaladas ni estado de servicios. No se modifica el contrato G0 para convertir candidatos de topología en requisitos ratificados. El registro formal de adicendum corresponde al orquestador; no se reintenta aquí escritura normativa raíz.

### A. Evidencia actual, sin sondeo de procesos ni secretos

Referencias relativas a la raíz del workspace; líneas leídas en esta revisión, no evidencia de ejecución:

| Archivo:líneas | Evidencia y límite |
|---|---|
| `AdminWeb-SamProject/vite.config.ts:1–7` | Solo plugin React: sin server.https, proxy ni HMR WSS configurados aquí. No acredita TLS externo ni su ausencia en toda la máquina. |
| `AdminWeb-SamProject/package.json:6–11,13–32` | Scripts vite/build/preview y dependencias web declaradas; no comando TLS/proxy dedicado. Rangos declarados no prueban versiones instaladas, procesos o puertos. |
| `AdminWeb-SamProject/src/api/config.ts:12–15` | Default HTTP localhost3000; variable podría sobrescribirlo, **no leída**. No es origen privilegiado aprobado. |
| `AdminWeb-SamProject/src/api/client.ts:38–43` | request todavía lanza error; no cliente global funcional escondido que baste encender. |
| `AdminWeb-SamProject/src/App.tsx:26–51` | Ramas workspace y demo separadas; no rama funcional de operador/sesión en esta composición. No se revisa/rediseña presentación. |
| `Backend-SamProject/src/main.ts:8–14,17–30` | NestFactory.create sin opciones HTTPS; Helmet, CORS con default origin=true, prefix/validación/filtro y escucha HTTP con host seleccionado/puerto default3000. No registro explícito de cookie/session/CSRF/trust-proxy en este bootstrap. Default CORS no sirve como política de operador. |
| `Backend-SamProject/src/bootstrap/http-host.ts:9–22,25–28` | Default127.0.0.1, admite ::1 o IPv4 LAN privada explícita. No se leyó HOST efectivo: **puede existir API LAN usada por Expo Go**, no afirmar bind actual. |
| `Backend-SamProject/src/app.module.ts:56–74,75–98` | Composición con JWT/Passport, módulos existentes y scheduling push; no módulo/controlador/sesión/cookie/TOTP de operador registrados en esta composición. Levantar otra instancia de AppModule completo no es neutro: puede duplicar workers/schedulers. |
| `Backend-SamProject/package.json:8–23,25–49` | Scripts Nest/Prisma y dependencias declaradas; no dependencia TOTP/cookie-session dedicada ni proxy TLS declarados aquí. Eso **no demuestra** que herramientas globales o paquetes transitivos no estén instalados. Scripts no ejecutados. |

Búsqueda de nombres de configuración **solo en la raíz de ambos repositorios**, patrones Caddyfile*, nginx.conf, *proxy*.config.* y server.js/cjs/mjs/ts: sin coincidencias. Junto a vite.config y bootstrap leídos, no hay proxy TLS configurado en los archivos focales encontrados; no es inventario de sistema, revisión recursiva ni prueba de ausencia de proxy externo. Disponibilidad/versiones de Caddy, PKI, certificados, puertos y herramientas: **DESCONOCIDAS, NO VERIFICADAS**. No se abrieron .env ni archivos de credenciales, no comandos de disponibilidad, red o servicios.

Conclusión acotada: la configuración fuente revisada es HTTP y sin operación global funcional registrada; no existe evidencia aquí de sesión operadora/TOTP/cookie/proxy TLS efectivos. No afirmar «herramienta faltante» o «servicio HTTP actual activo» a partir de estos archivos.

### B. Topología mínima recomendada — candidatos NO funcionales hoy

Recomendar **Caddy como único reverse proxy TLS**, pendiente de elección/autorización y verificación de disponibilidad/versión. No microservicio nuevo de negocio: Nest continúa monolito modular. No comparativa ni selección implícita de proveedor/servicio de pago.

**Desarrollo privado candidato: `https://localhost:8443`**, un único origen canónico. Listener del proxy **solo127.0.0.1:8443**, IPv4; puerto candidato no comprobado/reservado. Certificado con SAN DNS localhost; **no** ofrecer alternar a https://127.0.0.1 ni añadir ese SAN/origen sin decisión explícita. IPv6 fuera de esta primera propuesta: si se requiere, aprobar listener ::1/resolución/certificado correspondiente y probarlos; no abrir comodines. No .local/mDNS, cambios hosts, túneles públicos o puertos abiertos ahora.

```text
Navegador operador (futuro)
  -> https://localhost:8443 [Caddy, bind127.0.0.1, TLS confiable]
      -> assets/SPA y HMR WSS del MISMO origen
           -> http://127.0.0.1:5173 [Vite interno, futuro]
      -> SOLO rutas/métodos /api/v1/operacion aprobados
           -> http://127.0.0.1:3001 [Nest interno candidato, futuro]
                -> PostgreSQL loopback/privado [sin cambio actual]

API móvil LAN existente, si está en uso: NO se toca ni reinicia.
```

5173/3001/8443 son propuestas, no disponibilidad comprobada. Elegir3001 para no rebind/reiniciar por inferencia el3000 posiblemente usado por Expo. **La instancia3001 aún no está autorizada ni existe como resultado de esta tarea.** Requiere composición del mismo monolito que excluya jobs/workers/scheduling duplicados y registre superficie operadora solo en listener privado; no arrancar AppModule completo una segunda vez a ciegas, ni habilitar módulos suspendidos. Esto es límite de despliegue/composición a diseñar, no servidor/microservicio nuevo implementado. DB/destino exacto sin seleccionar aquí: no abrir conexiones ni aplicar modelos; exclusiones17C/prefijo11 permanecen. No dar por auditado un nombre/estado de BD local.

Alternativa más simple **cuando pueda aprobarse compatibilidad móvil**: una sola instancia monolítica HTTP privada127.0.0.1:3000 detrás de proxy, y acceso móvil futuro mediante gateway HTTPS controlado propio. Implicaría transición de acceso LAN y aprobación específica: **no se adopta ni modifica hoy**. Si se conserva listener LAN en la misma instancia/composición, no registrar operación global allí sin impedir acceso directo verificablemente: el proxy no protege por sí solo un endpoint también accesible por LAN. Un header X-Forwarded-Proto enviado por atacante no prueba TLS. Esta alternativa queda bloqueada hasta diseño de binding/composición/guardas y aceptación; no basta CORS o esconder rutas.

Desarrollo: Vite upstream solo loopback; HMR exclusivamente WSS por origen8443, path exacto a fijar en futura configuración aprobada, sin conexiones ws directas a5173 ni exposición LAN. Esas modificaciones Vite/cliente **no se hacen ahora**. Si HMR no puede quedar acotado, usar bundle estático después de build explícitamente autorizado en vez de relajar origen/TLS. Producción usa bundle estático, nunca Vite/HMR público.

**Producción candidata:** origen `https://admin.<dominio-controlado>` en443. Ilustración no funcional `https://admin.samproject.example`: .example reservado, no se afirma propiedad, DNS, emisión posible o URL disponible. Requiere dominio real controlado/designado y autorización de infraestructura. Caddy serviría bundle SPA y proxy solo de operación hacia Nest privado en el mismo host; PostgreSQL loopback/privado, sin exposición Internet. Ni hosting, IP, costes ni HA están seleccionados/aprobados.

Proxy de producción con allowlist explícita de **cinco GET de negocio y cuatro rutas técnicas G0** dentro de /api/v1/operacion, sin reenviar todo /api/v1 ni comodines arbitrarios. Rechazar otras rutas/métodos; paths API no reconocidos devuelven error sanitizado, **nunca index.html/fallback SPA**. Fallback solo rutas de navegación web aprobadas. Si después comparte gateway móvil, virtualhost/rutas independientes autorizados con reglas explícitas, no apertura mayorista de API. Sin cambios globales de CORS existentes por inferencia.

### C. Certificados, cabeceras y confianza — diseño propuesto, no comandos

- **Dev:** Caddy con CA interna local dedicada, pendiente de aprobación de herramienta/versión y del acto de confianza. Confiar únicamente certificado **público** raíz mediante acción manual aprobada del titular de la máquina/almacén del sistema/navegador aplicable; nunca distribuir clave privada raíz al navegador ni compartirla entre equipos. No click-through de certificado inválido para datos privilegiados. Clave CA/leaf protegidas fuera de repo/logs/docs, ACL mínimas y custodio designado. Plazo objetivo propuesto del leaf: **máximo90d**, renovación antes de vencer y alertas de fallo; validar soporte/configuración exacta de versión elegida sin asumir defaults Caddy ni modificarla hoy. Caducidad/renovación fallida bloquea acceso, no fallback HTTP.
- **Producción:** CA pública vía ACME solo tras control DNS/dominio, custodio y autorización de validación/emisión. DNS challenge o validación80/443 según diseño aprobado: no abrir router/firewall/puertos hoy, ni suponer acceso80 requerido en toda alternativa. Proteger claves leaf/cuenta ACME con mínimo privilegio fuera del repositorio y respaldos protegidos; jamás reutilizar raíz privada dev. Vigilar renovación/caducidad; HSTS solo después de HTTPS válido/impacto revisado, sin preload automático. Infraestructura PKI corporativa existente puede reemplazar el candidato si el usuario la elige; no está verificada aquí.
- **Upstream:** HTTP aceptable únicamente dentro del mismo host por loopback privado bajo esta propuesta; si proxy/Nest se separan en hosts, exigir TLS verificado upstream y nueva aprobación, no insecureSkipVerify. DB siempre loopback/red privada con controles correspondientes, nunca Internet por conveniencia.
- **Confianza de proxy:** borrar Forwarded/X-Forwarded-* aportados por cliente y fijar esquema/host/IP desde conexión TLS real y origen canónico aprobado. Nest confiará solo en fuente/interfaz/hop privado explícitos, no trust proxy=true general ni conteo arbitrario vulnerable a otra ruta. Guard de operación exige contexto TLS confiable incluso al intentar acceso directo; XFP aislado no autentica proxy. Loopback reduce superficie, no autentica cualquier proceso local: host/cuentas de infraestructura deben estar protegidos; si el modelo incluye procesos locales no confiables, diseñar canal autenticado/mTLS o socket con ACL posteriormente, sin presentarlo ya resuelto.
- **Sesión/origen:** cookie G0 __Host-samproject-operacion Secure/HttpOnly/SameSite=Strict/Path=/ sin Domain; Origin exacto candidato https://localhost:8443 y luego solo origen productivo real aprobado. No comodines/reflejo CORS, sin aceptar alias127.0.0.1. No-store en auth/API/errores y ninguna caché de respuesta privada en proxy. Sin rebajar TLS/Secure/MFA. CSRF preauth sigue diseño G1.2; topología same-origin no lo sustituye ni añade quinto endpoint técnico.
- **Logs:** proxy/upstream sin cuerpos, Authorization/Cookie/Set-Cookie/códigos/passwords/secrets ni query sensible; whitelist de metadatos sanitizados y errores sin stacks. No guardar respuestas privadas ni usar logs de proxy como sustituto del diario90d G0. Cursor no porta secretos/PII; acceso proxy no debe registrar indiscriminadamente query. Reglas exactas de redacción por diseñar antes de uso real.

### D. Responsables todavía sin designar

| Función | Estado / acción administrativa futura |
|---|---|
| Propietario autorizador | PENDIENTE identidad y aprobación concreta de infraestructura/concesión; no deducir de rol workspace. |
| Administrador de infraestructura / ejecutor CLI | PENDIENTE, autorización de servidor y custodia de acceso verificadas fuera de web. |
| Primer operador | **NINGUNO DESIGNADO**; cuenta operadora independiente, sin autorregistro ni credencial común heredada. |
| Titular máquina dev / custodio CA y confianza local | PENDIENTE; acto de confianza del certificado público debe autorizarlo expresamente el titular. |
| Responsable DNS/dominio productivo y custodio ACME/leaf | PENDIENTE; dominio real no designado ni propiedad acreditada. |
| Custodio cifrado MFA y recuperación administrativa CLI | PENDIENTE; claves fuera de BD/repo, sin secretos por chat. G1.3-C sustituye los códigos de recuperación por verificación administrativa independiente y reenrolamiento TOTP; no designa custodio. |
| Custodio auditoría/DB/backups/revocación | PENDIENTE; conserva retenciones G0 diario/grant90d y residuo sesión7d, sin cambio por esta propuesta. |

En primer entorno privado una persona puede asumir varias responsabilidades con constancia explícita, manteniendo cuentas/credenciales operadoras separadas. Producción evalúa segregación/doble control; no inventar número legal mínimo de personas. No designar nombres/emails ni recoger secretos en este documento por suposición.

### E. Decisiones G1.1 propuestas — todas PENDIENTES, G0 intacto

| ID | Decisión concreta recomendada para aprobación posterior |
|---|---|
| **G1.1-INF01 · Origen y listeners** | Dev https://localhost:8443 IPv4 solo127.0.0.1; Vite5173 privado y Nest3001 privado candidato para no alterar API LAN actual; composición sin workers duplicados. Producción dominio controlado real en443 pendiente de designación. |
| **G1.1-INF02 · Proxy y routing** | Caddy candidato único; HMR WSS dev mismo origen/path acotado; bundle estático prod; allowlist exacta de rutas/métodos G0, sin fallback SPA para API ni exposición del resto de API. Herramienta/disponibilidad no ratificadas. |
| **G1.1-INF03 · PKI y claves** | CA interna dev dedicada y confianza manual autorizada de raíz pública; leaf objetivo≤90d/renovación/alertas; prod ACME con dominio controlado. Sin generar/instalar certificados ahora, posible alternativa PKI corporativa elegida expresamente. |
| **G1.1-INF04 · Confianza y protección** | Loopback privado/trust proxy acotado, strip/set de forwarded headers y prueba futura de rechazo directo/spoof; mantener cookie/origen/no-store G0, redacción logs y CSRF pendiente G1.2. No global CORS relax ni XFP como evidencia única. |
| **G1.1-INF05 · Custodia y operación** | Designar funciones de tablaD por canal administrativo seguro, autorizaciones separadas de confianza CA, configuración, emisión, SQL, provisioning y servicios; ninguna identidad/grant ahora. |

Estas decisiones nuevas son de infraestructura **por aprobar**, no vuelven P-G-01…09 a estado pendiente ni permiten repetir una votación G0. Aceptarlas documentalmente tampoco habilita implementación.

### F. Siguiente autorización mínima recomendada

**G1.1-R: revisión focal SOLO LECTURA** de disponibilidad/versiones de proxy y herramientas de certificados elegidas (sin claves ni contenido secreto, sin arranque/instalación/emisión), acompañada de designación de responsables y aprobación/ajuste de origen/candidatos INF01…05. No sondear puertos/procesos o inventariar todo el equipo por inferencia. Tras elegir origen, autorizar diseño G1.2 de CSRF/criptografía/guardas, sin código; si se trabaja en paralelo, usar origen como parámetro pendiente y cerrar su elección antes de configurar.

Configuración/build/código/test, confianza o emisión de certificados, SQL/BD, primera CLI/grant, arranque/exposición y cambios de cliente se solicitan después por separado. Ninguno realizado aquí. Única escritura de esta revisión: este apéndice al plan. Sin auditoría general, tests, servicios o Git; sin cambios en contrato G0/contrato general/adicendum/otros documentos, frontend/móvil/IA/adjuntos/RF28/17C/B3. **Propuesta de infraestructura documentada no equivale a G1.1 operativo completado ni seguridad validada.**

## Resultado G1.1-R — disponibilidad focal, solo lectura

**Corte puntual: 2026-12-02, 21:12:14–21:12:32, UTC−05:00 (2026-12-03 02:12 UTC).** Nueva autorización limitada a búsqueda Caddy y listeners TCP8443/5173/3001. No cambia G0 ni ratifica INF01…05. Ninguna reserva de puerto o prueba de bind/conexión.

### R1. Caddy

- `Get-Command caddy,caddy.exe -ErrorAction SilentlyContinue`: sin resultados. `where.exe caddy`: sin coincidencias, exit1.
- `Test-Path` devolvió false para las cinco rutas acotadas: `C:\Program Files\Caddy\caddy.exe`, `C:\Caddy\caddy.exe`, `%LOCALAPPDATA%\Programs\Caddy\caddy.exe`, `%USERPROFILE%\scoop\shims\caddy.exe`, `C:\ProgramData\chocolatey\bin\caddy.exe`.
- **No localizado en PATH ni en esas rutas; versión DESCONOCIDA.** No ejecutar `caddy version` porque no se localizó ejecutable. Esto no demuestra ausencia en toda la máquina. Sin escaneo global, herramientas alternativas, registro de paquetes, descargas o comandos Caddy de operación/confianza.
- Un primer comando compuesto fue rechazado por el analizador de estructura del shell antes de ejecutarse; las consultas simples autorizadas posteriores produjeron los resultados anteriores. No hubo denegación de permisos, elevación ni bypass de controles.

### R2. Listeners TCP de los tres puertos autorizados

Consulta `Get-NetTCPConnection -State Listen -LocalPort 8443,5173,3001`, incluyendo direcciones IPv4/IPv6 y wildcard si hubiera coincidencia:

| Puerto TCP | Resultado puntual | Identidad acotada |
|---|---|---|
|8443|Sin listener observado en la consulta.|No PID asociado; no equivale a puerto reservado ni bind futuro garantizado.|
|5173|**Ocupado**, listener127.0.0.1.|PID<PID_LOCAL>, `node.exe`, ejecutable `C:\Program Files\nodejs\node.exe`. Proyecto/servicio concreto **no confirmado**.|
|3001|Sin listener observado en la consulta.|No PID asociado; no equivale a disponibilidad garantizada.|

Solo se consultó Win32_Process filtrado por PID<PID_LOCAL>. No se volcó CommandLine ni argumentos; una comprobación booleana acotada de la ruta esperada AdminWeb-SamProject/node_modules/vite/bin/vite.js no confirmó el proyecto. Por tanto **no atribuir5173 a AdminWeb/Vite por el puerto o por ser Node**. No detener, reiniciar ni duplicar ese proceso; confirmar propietario en bloque autorizado si se decide reutilizarlo. No se listaron otros procesos ni se consultaron3000/5432. Revisión solo TCP: UDP8443/HTTP3 no evaluado, no necesario para esta comprobación HTTPS TCP; no inferir disponibilidad UDP o habilitar HTTP3.

### R3. Compatibilidad estructural versus servicio utilizable

Relectura focal actual: `AdminWeb-SamProject/vite.config.ts:1–7` sigue solo plugin React, sin HTTPS/proxy/HMR WSS; `Backend-SamProject/src/main.ts:8–14,28–30` crea HTTP y acepta PORT; `Backend-SamProject/src/bootstrap/http-host.ts:14–22,25–28` acepta127.0.0.1 y lo usa por defecto. **SÍ admiten estructuralmente upstream HTTP loopback detrás de reverse proxy**, y Nest podría configurarse para127.0.0.1:3001 mediante HOST/PORT en una futura intervención autorizada. Esto no se configuró ni lanzó aquí.

**NO hay acceso global operativo acreditado:** faltan proxy/TLS/certificado y controles globales implementados según el alcance conocido; no se repite auditoría de módulos. Vite detrás del proxy requerirá forwarding WS/HMR WSS mismo origen y ajustes aprobados; el cliente global no se vuelve funcional por el proxy. La segunda instancia del AppModule completo conserva el riesgo documentado de duplicar scheduling/workers; requiere composición aislada futura, sin activar push/otros trabajos ni registrar global en listener LAN móvil. No alterar ni relanzar3000 o proceso5173 ahora. Los cambios mínimos de binding, routing allowlist, confianza de proxy/origen y HMR necesitan permiso específico de configuración/código, no nueva votación G0.

### R4. HTTPS localhost:8443 y bloqueo real

**Viabilidad técnica: SÍ**, independientemente de si Caddy está instalado: certificado SAN DNS localhost emitido por CA local y confianza manual aprobada de su raíz pública en OS/navegador aplicable pueden soportar HTTPS y cookie Secure same-origin. **Certificado/CA/confianza NO verificados**, sin inspección de almacenes o claves. No se afirma que existan ni que el puerto sin listener pruebe TLS listo. localhost puede resolver primero a ::1 mientras la propuesta escucha solo127.0.0.1: requiere validación futura de resolución/fallback del navegador, o aprobación explícita de listener IPv6 y configuración correspondiente; no modificar hosts ni ampliar bind por inferencia.

Bloqueo práctico comprobado: Caddy **no localizado en el alcance revisado**, versión desconocida; no hay sustituto HTTPS confiable acreditado por esta tarea sin nuevas dependencias/configuración. Permanecen sin verificar certificado/confianza y pendientes custodios; operación global sigue no implementada. INF01…05 permanecen pendientes de aprobación, no infraestructura ratificada por esta consulta.

Alternativa mínima recomendada: mantener únicamente demo HTTP sintética sin privilegios mientras se decide autorizar **obtención del binario oficial Caddy con verificación de integridad**. Portable/extracción también cuenta como dependencia/descarga y exige permiso: no es una excepción a «no instalar». Configurar proxy, generar/emitir certificados, confiar raíz pública y arrancar servicios requieren permisos separados posteriores. Otra opción es evaluar un proxy/PKI corporativo existente solo con lectura focal expresamente autorizada; ninguno se inventaría como instalado. No recomendar proxy TLS artesanal con Node https como atajo: requiere código nuevo, forwarding WS/cabeceras y certificados, y no resuelve confianza por sí solo.

**Siguiente permiso mínimo:** elegir/aprobar candidato y alcance de adquisición/verificación si se mantiene Caddy; designar custodios/origen. No descargar automáticamente. Después solicitar por separado configuración y emisión/confianza CA; G1.2 de seguridad puede continuar documentalmente autorizado con origen parametrizado, sin código ni secretos. Esta entrega solo añade resultadoR a este plan; sin tests/suites, instalación, conexiones de aplicación/BD, certificados, cambios de configuración, Git, acciones de servicio o modificaciones de otros documentos/clientes.

## Apéndice G1.1-C — distribución y preparación documental con fuentes oficiales

Lectura web oficial en esta continuación del2026-12-02 (sesión local; UTC ya2026-12-03). **SOLO DOCUMENTACIÓN.** Sin nueva comprobación PATH/puertos, sin adquisición o ejecución de binarios, configuración real, certificados/confianza, instalaciones, servicios, Git o tests. G0 permanece ratificado; INF01…05 y ejecución siguen pendientes. No sustituye los resultados puntualesR ni los presenta como actuales otra vez.

### C1. Distribución oficial concreta, sin plugins

API oficial GitHub `https://api.github.com/repos/caddyserver/caddy/releases/latest` devolvió HTTP200, tag **v2.11.9**, prerelease=false, publicada2026-11-05T01:30:24Z. Es la estable que devolvió latest **al leer**, no garantía de ser la última al descargar en otro momento. Fijar versión, no enlace móvil latest para la autorización futura:

- Release: https://github.com/caddyserver/caddy/releases/tag/v2.11.9
- ZIP estándar Windows x64: https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_windows_amd64.zip
- Manifest SHA256: https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_checksums.txt
- Firma/certificado público del manifest: mismas URL con sufijos `.sig` y `.pem`, assets confirmados en metadatos de esta release.
- Alternativa **solo si el OS es ARM64**: https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_windows_arm64.zip

La arquitectura del sistema operativo no se volvió a consultar: amd64 se propone **condicionado a confirmar Windows x64 antes de adquirir**, no deducido de win32 o de tener Node instalado. Distribución estándar, sin xcaddy, plugins o builds personalizados. `docs/install` identifica los binarios de GitHub como oficiales; distingue Chocolatey/Scoop comunitarios, que no se seleccionan aquí. Solo se leyeron HTML/documentación y JSON de metadatos; no se descargó ZIP/EXE, checksum ni archivos de firma a disco.

### C2. Integridad y versión — procedimiento futuro, NO ejecutado

1. Con autorización de adquisición, confirmar OS/arquitectura y obtener **ese ZIP y manifest de esa misma versión** desde assets oficiales HTTPS. Conservar URL, versión, fecha y nombre exacto en inventario local. No mirrors, scripts de instalación remotos, auto-upgrade ni cambio de versión silencioso.
2. Calcular SHA256 del **archivo ZIP** con `Get-FileHash -Algorithm SHA256` y comparar íntegramente con la entrada cuyo basename sea exactamente `caddy_2.11.9_windows_amd64.zip` (o ARM64 elegido). Ante ausencia/ambigüedad/discrepancia, detener, no extraer/ejecutar ni desactivar AV/políticas.
3. Para referencia documental, el campo digest de metadatos oficiales del asset amd64 leído fue `sha256:ad93112d335ee687100c4c9f11bced16ca590377976b7fe7883882b9e797e472`. **No es un hash calculado aquí ni comparación realizada**; volver a confrontar manifest/identidad al adquirir. No confundir digest del ZIP con el de caddy.exe extraído. Un eventual hash del EXE sirve para inventario del EXE, no para compararlo con la entrada del ZIP.
4. Un checksum obtenido por el mismo canal detecta diferencias, pero no autentica independientemente un canal/release comprometido. La guía oficial `signature-verification` describe firma Sigstore del manifest y comprobación con cosign/certificado y transparencia Rekor. Para acreditar procedencia, planificar verificación del manifest firmado, identidad del workflow del repositorio **caddyserver/caddy** y ref/tag **v2.11.9**, emisor GitHub Actions y transparencia; no aceptar solo una firma de identidad arbitraria. La guía muestra ejemplos de2.6.0/Linux: no copiarlos como comandos Windows2.11.9 ya validados. Herramientas/versiones de verificación y sintaxis actual requieren revisión y permiso propios, sin instalarlas ahora. Si no se puede verificar procedencia, reportarlo y no declarar autenticidad acreditada. No se promete firma Authenticode Windows del EXE.
5. Después de verificación y permiso de extracción, extraer en carpeta aislada propuestaC3, revisar inventario. Solo con autorización expresa de ejecución usar **ruta completa** al EXE y subcomando `version`, que la referencia oficial describe como imprimir versión y salir. Contrastar salida2.11.9 con el release fijado; nunca invocación sin subcomando, run/start/reload/trust/upgrade como comprobación de versión. **Ninguno ejecutado hoy.** No escalar permisos o saltarse bloqueos de seguridad.

### C3. Ubicación aislada propuesta — ninguna carpeta creada

Binario/ZIP/manifest e inventario: `Backend-SamProject/.expo-go-sandbox-b679e217/tools/caddy/v2.11.9/`. Ruta solo candidata dentro de sandbox backend, no inspeccionada/creada, sin mezclar con datos PG existentes. Mantener fuera de Git, public/assets de Vite y cualquier raíz web; comprobar exclusión/permisos en bloque autorizado antes de guardar. No PATH, copia a Windows/ProgramFiles, servicio Windows, registro, tareas programadas o inicio automático.

Datos privados de runtime/CA: subdirectorio separado candidato `Backend-SamProject/.expo-go-sandbox-b679e217/private/caddy/v2.11.9/`, con ACL/custodio por aprobar, nunca raíz servida. La opción oficial `storage file_system <ruta>` permite separar almacenamiento, pero ruta absoluta concreta y persistencia/configuración/ACL deben quedar aprobadas **antes de primer provisioning/run**; no confiar en que invocar EXE por ruta completa aísla sus datos por sí solo. No leer ni reutilizar claves/BD que pudiera contener sandbox.

### C4. Configuración mínima prevista solo en Markdown — NO Caddyfile real

Este ejemplo conceptual cubre únicamente **frontal de desarrollo sintético**: https://localhost:8443 → Vite HTTP127.0.0.1:5173. No configura Nest/API global, no establece sesión operadora ni convierte fixtures en datos reales. Conserva guardas pendientes y no permite acceso privilegiado. La identidad del proceso5173 no se vuelve a inferir; comprobar propietario/autorización antes de conexión futura.

```caddyfile
{
    admin off
    persist_config off
    auto_https disable_redirects
    skip_install_trust
    servers {
        protocols h1 h2
    }
}

https://localhost:8443 {
    bind 127.0.0.1
    tls internal

    @api path /api /api/*
    respond @api 404

    reverse_proxy 127.0.0.1:5173
}
```

Solo propuesta textual sin validar/ejecutar. Antes de usar: añadir ubicación absoluta aprobada de storage privado con opción oficial y revisar permisos; este fragmento no es configuración lista para arrancar con almacenamiento implícito. `admin off` evita listener administrativo default2019; `persist_config off` evita autosalvado de configuración, **no** escrituras de CA/storage. `disable_redirects` deshabilita únicamente redirección HTTP automática, no emisión TLS; evita añadir listener80 por redirecciones. `protocols h1 h2` omite HTTP3/QUIC, por lo que no propone UDP8443. `bind` solo afecta interfaz, puerto proviene de site8443. `tls internal` usa CA local, no ACME público para localhost.

`skip_install_trust` es esencial: según opciones/CLI oficiales, Caddy normalmente intenta instalar raíz local al generarla; esta opción omite intentos en sistema/Java/Firefox. **No evita generar claves/certificados**: ejecutar run/provisioning sigue requiriendo permiso explícito de emisión/almacenamiento, aunque no confíe la raíz. No ejecutar validate/adapt--validate como supuesto «solo lectura»: documentación indica provisioning real de módulos; no autorizados hoy.

La documentación reverse_proxy declara soporte automático de WebSocket/Upgrade y upstream HTTP por defecto. Eso permite el transporte previsto, **no prueba HMR de Vite WSS correcto**: publicidad de host/puerto/path del cliente requerirá aceptación posterior y ajustes Vite solo si se autorizan. No usar host127.0.0.1 como segundo origen, comodines de bind o cambio hosts; posible resolución localhost→::1/fallback sigue validación futura. API explícitamente404, sin proxy backend o fallback HTML de API; la allowlist global futura requerirá otro bloque autorizado, no ampliar este ejemplo para consumir datos reales.

### C5. CA, confianza y permisos siguientes

SAN DNS localhost, custodio de raíz/intermedia/leaf y storage privado por aprobar. La directiva interna documenta leaf default12h e intermedia7d: no imponer90d al leaf por confundir el máximo objetivo previo con duración exacta;12h es inferior al máximo propuesto y la guía desaconseja alterarlo innecesariamente. No prometer que raíz/intermedia caduquen90d (son distintas). No certificados generados ni almacenes inspeccionados.

Permisos separados futuros: (a) adquisición/verificación/extracción aislada y, si se aprueba, ejecución **solo version**; (b) escribir configuración definitiva/storage y emitir CA/leaf; (c) titular autoriza **confianza manual de certificado público raíz** en OS/navegador concretos, sin compartir claves privadas; (d) arranque/conexiones de validación. No concederlos por aceptar este apéndice. Nada de click-through inseguro, caddy trust automático, PATH/servicios, o claves en repo/logs/chat. Hasta TLS confiable y controles globales efectivamente verificados, solo demo sintética sin privilegios.

### C6. Fuentes oficiales leídas y resultado

- https://api.github.com/repos/caddyserver/caddy/releases/latest — metadatos estables/assets exactos (no bytes del ZIP).
- https://github.com/caddyserver/caddy/releases/tag/v2.11.9 — release identificada por API; enlaces fijadosC1.
- https://caddyserver.com/docs/install — distribución estática oficial/estándar.
- https://caddyserver.com/docs/signature-verification — manifest firmado/Sigstore/Rekor y límites de autenticidad.
- https://caddyserver.com/docs/command-line — version, trust, provisioning de validate y efectos de comandos.
- https://caddyserver.com/docs/caddyfile/options — admin/persist_config/auto_https/skip_install_trust/storage/protocols.
- https://caddyserver.com/docs/caddyfile/directives/bind — interfaz loopback y puerto del site.
- https://caddyserver.com/docs/caddyfile/directives/tls — tls internal, confianza automática y lifetime default.
- https://caddyserver.com/docs/caddyfile/directives/reverse_proxy — upstream HTTP y WebSocket.

Resultado: distribución oficial compatible **condicional a x64**, versión fijada y procedimiento documentados; ubicación/configuración son propuestas no aplicadas. No adquisición ni prueba de integridad/versión/HTTPS realizadas. Única escritura deC: este apéndice al plan; sin cambios a contratos/otros documentos, binarios, certificados, configuración real, servicios, frontend/móvil/IA/BD, Git o tests. INF permanece pendiente, G0 intacto. Siguiente solicitud mínima: autorizar o no adquisición/verificación aislada del artefacto fijado, con arquitectura y método de procedencia definidos; emisión/confianza/configuración/arranque continúan separados.

## Resultado G1.1-D — adquisición autorizada, STOP en verificación

**Estado actual: nueva autorización expresa SHA512 aplicada, comparación íntegra PASS y caddy.exe version v2.11.9 exit0.** Los STOP por SHA256 previos se conservan como historial; resultado final debajo. No proxy/CA/configuración habilitados.

2026-12-02, desde21:41:47 UTC−05:00. OSArchitecture **X64**, sistema operativo64bits=True. Carpeta autorizada no existía y se creó sin sobrescrituras: `.expo-go-sandbox-b679e217/tools/caddy/v2.11.9/` dentro de backend. Get-Command cosign sin resultado; no herramientas nuevas ni materiales de firma adicionales descargados.

Adquisición única HTTPS desde URLs oficiales fijadasC1: ZIP `caddy_2.11.9_windows_amd64.zip` HTTP200/18384117bytes, manifest `caddy_2.11.9_checksums.txt` HTTP200/6769bytes. ZIP application/octet-stream y cabecera PK0304 correcta; no equivale a hash verificado. Se preservan ambos archivos.

**STOP real antes de extracción:** parser SHA256/basename detectó línea que contenía el objetivo pero no coincidía con formato esperado y lanzó `STOP: malformed manifest entry for target` (script exit1). No reintento, corrección de parser, nueva descarga o interpretación posterior. No concluir corrupción/procedencia maliciosa: causa no investigada tras STOP. Entrada única y SHA esperado no acreditados; SHA real no calculado porque fallo ocurrió antes de Get-FileHash. **Integridad NO VERIFICADA, procedencia firmada NO ACREDITADA** (sin cosign/materiales autorizados). No se usa digest del apéndiceC como sustituto del manifest adquirido.

ZIP no inspeccionado completamente ni extraído; EXE/hash/versión/exitcode Caddy no disponibles. **No ejecución de caddy.exe version**, ningún otro comando Caddy. Informe completo en `.expo-go-sandbox-b679e217/tools/caddy/v2.11.9/G1_1_D_RESULTADO.md`. Inventario conocido producido: dos descargas y ese informe, sin extracción/configuración/certificados. Sin PATH/servicios/instalaciones/BD/Vite/Nest/firewall/Git/tests o cambios ajenos. G0/INF conservan su estado.

Siguiente paso, solo si se autoriza: lectura del manifest local y revisión del parser para explicar formato y reanudar verificación contra los archivos existentes sin sobrescritura/descarga nueva; esta tarea termina aquí, no continúa con certificados/configuración u otra fase.

### D — revisión local autorizada posterior, causa exacta (21:48:17 UTC−05:00)

Manifest local UTF8 válido,6769bytes, sin BOM,0CR/42LF. Única ocurrencia del basename objetivo en línea40: **digest128hex + dos espacios ASCII + caddy_2.11.9_windows_amd64.zip**. Digest íntegro: `98753d5d42650383d00619ac70917a217141f9e92314185bf6c1b8b439cfcfdf8393da0ebb4675c8cb3b23d29a19aabe99dc5aca64fa1bfc3a1ba22509b06871`. Sin sufijos u otra ocurrencia objetivo, ni caracteres ocultos en línea. Evidencia de bytes y registro JSON en informe sandbox.

Parser anterior era inline PowerShell (no archivo) y exigía64hex; **no falló por quoting/BOM/CRLF/ambigüedad: rechazó128hex**. Longitud compatible con SHA512, algoritmo no declarado en ese archivo. Entradas basename exacto1, entradas exactas64hex **0**: falta la única entrada SHA256 exigida por esta autorización. No truncar/normalizar digest128 a64, cambiar algoritmo, descargar alternativa o sustituir esperado por metadata previa. **STOP sin extracción/ejecución**; no hay corrección instrumental legítima que haga aparecer una entrada64hex ausente.

SHA256 esperado/real no disponibles como comparación, sin PASS; EXE/hash/versión/exitcode Caddy no disponibles. Procedencia firmada sigue no acreditada. No script temporal escrito, red/nuevas descargas, toolchecks/OS/puertos repetidos, modificaciones de ZIP/manifest, proxy/CA/PATH/servicios/config/Git ni otra fase. Solo PLAN e informe actualizados preservando intento previo. Se reporta este bloqueo concreto, no se reanuda por inferencia con otro algoritmo.

### D — nueva autorización explícita SHA512, resultado21:55 UTC−05:00

El usuario autorizó ahora SHA512 completo. Sin red/descargas o repetición de OS/puertos/toolchecks. Se obtuvo del manifest local **una única entrada exacta128hex** para el ZIP y se calculó SHA512 con Get-FileHash. Esperado **igual** a calculado:

`98753d5d42650383d00619ac70917a217141f9e92314185bf6c1b8b439cfcfdf8393da0ebb4675c8cb3b23d29a19aabe99dc5aca64fa1bfc3a1ba22509b06871`

**SHA512 PASS**, sin truncado ni sustitución por metadatos externos. Manifest sin declaración de algoritmo: adopción por autorización del usuario y cálculo coincidente acreditan acuerdo de contenido, **no firma/procedencia independiente**, que continúa NO VERIFICADA.

Después se inspeccionaron entradas LICENSE/README.md/caddy.exe, rutas canonicalizadas y metadata sin escape/ADS/symlink/reparse; único EXE raíz. Solo se extrajo **caddy.exe**, sin sobrescribir (se comprobó ausente). Ruta `.expo-go-sandbox-b679e217/tools/caddy/v2.11.9/caddy.exe`, tamaño52010496bytes; SHA256 de inventarioEXE `2622e239c79df700b0eb92cbd950d1edee365e155a7859f358f0e55f002df591`, no hashZIP oficial.

Una ejecución por ruta completa y cwd autorizado, único subcomando version, salida exacta `v2.11.9 h1:bhZtcRKQOq0fuLvEgCdPYvUxXyGn9kzjG4lh2332DTE=`, **exit0** (21:55:29). Informe sandbox actualizado conservando fallos previos. ZIP/manifest intactos. Sin otros comandos Caddy, proxy/CA/trust, PATH/servicios/instalaciones/configuración, código de aplicación, PG/Nest/Vite/clientes/BD, Git o tests. G0/INF sin cambios; esta operación termina en version, sin siguiente G1 automática.

## Resultado G1.1-E — Caddyfile sandbox y adaptación sin provisioning

2026-12-02 22:02 UTC−05:00. Nueva autorización específica: configuración instrumental mínima y **solo adapt sin --validate**. Creado `.expo-go-sandbox-b679e217/tools/caddy/v2.11.9/Caddyfile`, sin archivo previo/sobrescritura. Storage filesystem con root privado absoluto bajo `.expo-go-sandbox-b679e217/private/caddy/v2.11.9/data`; ese root no existía antes ni después y no se creó/provisionó CA.

Una ejecución por rutas absolutas: `caddy.exe adapt --config <Caddyfile-absoluto> --adapter caddyfile --pretty`; **exit0, sin warnings**, stderr0bytes. Stdout conservado en `caddy-adapted.json` (UTF16LE por redirección PowerShell), parseado localmente sin repetir Caddy. **11/11 aserciones estructurales PASS**: adminoff/persistfalse, storageprivado exacto, único listen127.0.0.1:8443, redirectsoff, h1/h2 sin h3, hostlocalhost, install_trustfalse, issuerinternal único, /api y /api/*404 antes del proxy, único upstream127.0.0.1:5173. SHA256 Caddyfile inventario `4BF491ED855B2FAA30BFAC819CC7A583C645080A3D27E8AD1FF82B5681D10A08`.

Informe `.expo-go-sandbox-b679e217/tools/caddy/v2.11.9/G1_1_E_RESULTADO.md`. **PASS exclusivamente sintaxis/adaptación/estructura; no TLS, CA, HTTP, HMR, puertos o seguridad runtime acreditados.** No validate/adapt--validate (provisionarían módulos), run/start/trust/fmt/reload; sin servicios/certificados/confianza, instalación/PATH/firewall, red/descargas, Git/tests o cambios de aplicación/contratos/clientes/PG/Nest/Vite. Firma independiente sigue pendiente; no se repitieron SHA512/version/OS/tools/puertos.

Siguiente permiso distinto eventualG1.1-F: custodio/ACL/storage, revisión focal upstream/puerto y arranque foreground loopback con generación CA/leaf explícitamente autorizados; confianza manual de raíz pública requiere permiso separado, skip_install_trust permanece. No prometer generación interna separada de listen/run. Solo demo sintética, no datos globales; INF de producción/G0 intactos y ninguna ejecuciónF automática.

## Resultado G1.1-F — HTTPS local con CA explícita y parada propia

Nueva autorización focal ejecutada2026-12-03T03:13:22.466Z–03:13:26.691Z (local2026-12-02 22:13). **PASS de runtime TLS/API404/parada, no AdminWeb global ni confianza OS.** Caddyfile leído intacto; sin repetir hash/version/adapt. Preflight8443 sin listener. ACL private protegida, única regla usuario samueFullControl heredable; data nuevo heredó esa restricción, sin cambiosACL. Raíz sandbox más amplia no se usa como frontera de claves.

Helper instrumental sandbox `tools/caddy/v2.11.9/g1-1-f-supervisor.cjs` arrancó una vez ruta absoluta Caddy run/config existente/adaptercaddyfile con supervisión y finally; PID**<PID_LOCAL>**. Durante ejecución único listenerTCP8443=**127.0.0.1:8443 propio**. No bindLAN/wildcard observado, no prueba remota/LAN. Logs privados bajo `private/caddy/v2.11.9/`, evidencia `tools/caddy/v2.11.9/g1-1-f-runtime.json` e informe `G1_1_F_RESULTADO.md`.

CA/intermedia/leaf generados y preservados en `private/caddy/v2.11.9/data`. Solo root.crt público cargado en RAM para Nodehttps: ca explícita, rejectUnauthorized=true, hostname/SNIlocalhost, family4, comprobación default de cadena/validez/hostname **activa**. Dos GET `/api` y `/api/prueba`: ambos**404**, authorized=true, authorizationError=null, peer127.0.0.1/SANDNS:localhost. Leaf válido2026-12-03T03:13:24Z–15:13:24Z. Fingerprint público root `D9:33:38:DC:30:46:C0:18:22:9D:91:6B:77:57:55:5C:06:75:8E:3C:5F:6A:18:89:93:24:15:8C:CD:73:FF:24`. Sin insecure, cambio globalTLS, OS trust, impresión/lectura de claves privadas o llamadas upstreamVite/Nest/API real.

Finally terminó solo handle del child16364: NodekillSIGTERM en Windows **terminación dirigida forzada, NO graceful**, closeexitCode=null/signalSIGTERM. PID sin proceso después, listeners8443vacíos; no proxy persistente. No prometer limpieza graceful de locks. CA/claves permanecen privadas, no se eliminan ni distribuyen; raíz pública requiere autorización futura de confianza manual separada. Windows/Chrome trust y frontend/HMR **NO probados**. Firma independiente binario pendiente. Sin configchanges/firewall/PATH/servicios Windows/PG/Nest/Vite/BD/clientes/contratos/Git/dependencias/suites generales o siguienteG1 automática. G0/INF producción intactos.

## G1.3-A — diseño documental de autenticación y ciclo MFA

2026-12-02. **Diseño documental realizado; implementación NO autorizada / NO realizada.** Únicamente este bloque nuevo y la sección G1.3-A de `CONTRATO_OPERACION_GLOBAL_G0.md`; bloques históricos anteriores preservados. No ejecución de pruebas, código, BD, endpoints, instalaciones, servicios, Git ni cambios de clientes. No declara G1 terminado ni seguridad validada; no repite ni reabre ratificaciones G0/G1.2-B.

Flujo documentado: contexto CSRF preauth/navegador sin autoridad → contraseña independiente → desafío temporal ligado a operador/versiones/contexto → TOTP y antirreplay → revalidación de operador activo/concesión/factor/versiones y auditoría → consumo/rotación → emisión de sesión opaca. Ninguna sesión operadora ni privilegio antes de ambos factores. Se conservan cuatro rutas técnicas, cinco GET de negocio, payloads/estados, CSRF obligatorio `X-CSRF-Token`, sesión distinta de JWT móvil,1h absoluta/15min inactividad, desafío5min/un uso/5intentos, enrolamiento offline10min/un uso y5fallos/15min por identificador técnico e IP con atraso≤30s sin bloqueo permanente. Abrir desafíos nuevos no reinicia presupuestos; errores no prolongan tiempos.

Enrolamiento descrito solo mediante CLI controlada/auditada, verificación independiente de identidad/autoridad, entrega controlada de QR/URI solo durante el acto, secreto cifrado recuperable solo por servidor y confirmación TOTP antes de activar factor. No concede grant/rol/sesión. Revocación/recuperación exclusivamente CLI: invalidar secreto/versiones/sesiones/desafíos/contextos afectados y exigir nuevo enrolamiento confirmado, sin bypass ni privilegios automáticos. Sin recuperación HTTP/email/SMS/reset público/móvil/workspace/JWT. Retenciones/auditoría/fail-closed G0 intactos.

### Pendientes puntuales nuevos de G1.3-A

| Tema | Estado / bloqueo concreto |
|---|---|
| Perfil TOTP interoperable | Propuesta RFC6238/HMAC-SHA-1/T0 epoch/secreto aleatorio160bits Base32;6dígitos/30s/±1 ya son G0. Solo parámetros nuevos pendientes de ratificación y selección/verificación posterior de librería; no implementación inferida. |
| Consumo y reloj | Propuesta mayor paso persistido por versión de factor, rechazo de pasos≤aceptado entre enrolamiento/desafíos/sesiones, selección del mayor coincidente y consumo conceptual atómico; diseñar locks/transacción y carrera revocación/emisión/auditoría. Reloj servidor autoritativo, fail-closed; no prueba de concurrencia o reloj realizada. |
| Contadores y atribución | Propuesta ventana móvil15min, presupuesto de fallos compartido, atraso1/2/4/8/16s con tope30s **[histórico: el presupuesto compartido y la secuencia de atrasos quedaron cerrados documentalmente el 2026-12-05 en G0 §10.2 D-3; el resto de esta celda conserva su estado]**,5confirmaciones por enrolamiento10min y5fallos/15min de recuperación por operador/origen CLI. Persistencia y origen técnico CLI confiable por aprobar; no reinicios por nuevos actos ni bloqueo permanente. Umbrales bootstrap preauth por contexto/IP siguen pendientes previos, no ratificados aquí. |
| Recuperación: discrepancia histórica RESUELTA en G1.3-C | Usuario aprueba expresamente opción A: la regla G0 de códigos offline de un uso almacenados como hash queda SUSTITUIDA, conservada solo como historia. Propuesta G1.3-A ratificada: verificación administrativa independiente y reenrolamiento TOTP mediante CLI controlada, SIN códigos de recuperación ni bypass MFA; identidad y autoridad verificadas independientemente, autorización independiente sin autoconcesión ni recuperación unilateral, trazabilidad obligatoria, revocación de sesiones anteriores y nuevo enrolamiento TOTP confirmado sin sesión ni privilegios automáticos. No implementación ni habilitación autorizadas. |
| Custodia y operación | Siguen sin designarse destinatario/autorizador/ejecutor/custodios/canal seguro. Cifrado autenticado, clave fuera de BD/repositorio, rotación, versiones y procedimiento independiente de identidad/autoridad requieren definición/aprobación; ningún secreto real generado o leído. |

Los detalles se encuentran en G1.3-A del contrato, actualizado por G1.3-C: decisión de recuperación ratificada y discrepancia histórica resuelta, sin ratificar las demás propuestas. Custodios, canal, procedimiento de verificación/autorización independiente y parametrizaciones no aprobadas siguen pendientes de definición/aprobación sin reabrir esa ratificación. Las coincidencias de responsabilidades históricamente previstas no permiten recuperación unilateral ni autoconcesión. Próximo paso solo por autorización acotada para los pendientes restantes; código/pruebas G2, persistencia/provisionamiento G3 y exposición mantienen permisos separados, sin continuación automática. G1.3-C es exclusivamente documental: sin implementación, nuevas rutas ni privilegios automáticos.

## G1.4 — Cierre documental de seguridad global y secuencia incremental (2026-12-05)

**Documento, no ejecución.** Recoge el cierre de decisiones de `CONTRATO_OPERACION_GLOBAL_G0.md` §10 y ordena bloques reutilizando lo ya preparado. No crea RF, rutas ni funcionalidades; **ningún bloque se declara ejecutado** y ningún permiso se entiende concedido. Cada bloque declara objetivo, reutilización, exclusiones, permiso y criterio PASS/FAIL.

### Estado de partida (sin adornos)

Rutas globales fuera de AppModule; sin operador real; sin aplicación acreditada del esquema auth/barrera PG-local; barrera NTFS BLOQUEADA; perfil PG local propuesto y NO ejecutado; sin E2E real. **No significa «SQL nunca aplicado»:** evidencia histórica PASS de consultas PG reales conserva su ámbito, separado de auth/MFA/diario/commit incierto. Las suites de la superficie de seguridad son Jest con dobles y transporte en memoria.

### Regla de reutilización

Cada bloque reutiliza, sin duplicar reglas ni crear rutas nuevas: `SeguridadOperacionGlobal` y sus puertos (`src/dominio/puertos/seguridad-operacion-global.port.ts`), repositorios Prisma privados (`prisma-operador-global`, `prisma-sesion-operacion-global`, `prisma-auditoria-operacion-global`), UOW y transacción privadas (`prisma-unidad-seguridad-global.ts`, `transaccion-seguridad-global.ts`), primitivas y TOTP (`criptografia-seguridad-global.ts`), reloj BD preparado (`reloj-bd-global.ts`), frontera HTTP privada (`frontera-http-global.ts`, `guards-http-global.ts`, `cookie-http-global.ts`, `errores-http-global.ts`, `operacion-global.controller.ts`, factory `operacion-global-http-preparado.module.ts`), consultas/cursor/minimización preparados y, si se autoriza el canal, el binario Caddy v2.11.9 ya fijado (hash SHA512 coincidente y `version` exit0; procedencia firmada NO acreditada). La existencia de un archivo no acredita su funcionamiento.

### Secuencia de bloques

#### B0 · Cierre de parámetros imprescindibles (documental) — PASS LAB en §G1.5

- **Objetivo:** fijar los valores y mecanismos sin los que B1 no puede implementarse sin inventar.
- **Alcance mínimo:** perfil TOTP (D-4); cuotas preauth/contextos vivos y cardinalidad de límites; recuperación del CSRF preauth (D-1); cotas de entrada/body con la nota de bcrypt 72 bytes; parámetros de agregación/retención/topes de auditoría (D-7).
- **Reutiliza:** G0 §10 y este plan; ningún componente de código.
- **NO incluye:** código, pruebas, SQL, servicios, secretos, operadores ni exposición.
- **Permiso requerido:** decisión documental del usuario. Ningún permiso técnico. **Actualización:** mandato de completar diseño y parámetros U-LAB recibido; especificaciones restantes B-LAB concretadas en G0 §11. No son autorización de ejecución ni ratificación productiva.
- **PASS:** cada punto anterior con valor o mecanismo explícito, sin contradecir invariantes ratificadas.
- **FAIL:** cualquier punto sin resolver → B1 no comienza.

#### B1 · Autenticación global real con persistencia y auditoría (aislada)

- **Objetivo:** primera ejecución real de preauth → contraseña → MFA → sesión → logout/revocación contra PostgreSQL aislado, con auditoría durable y fail-closed, sin exponer la superficie al móvil ni a LAN.
- **Reutiliza:** casos de uso de seguridad, repositorios/UOW/transacción, primitivas/TOTP, reloj BD, diario privado y la frontera HTTP privada para construir el contexto de transporte (sin listener público).
- **Requisito de durabilidad:** exige resolver **una** de las dos vías, con autorización propia y sin mezclarlas sobre la misma BD: (i) implementar la barrera externa durable real (NTFS, hoy BLOQUEADA), o (ii) ratificar el perfil PG-local propuesto (hoy solo propuesto y NO ejecutado).
- **NO incluye:** TLS/proxy/navegador real, cinco GET de negocio, operador de producción, registro en AppModule, LAN/Internet, backups/restore, HA ni métricas RF22/IA.
- **Permiso requerido (separado, hoy no concedido):** (1) implementación/composición privada de autenticación sin registro público; (2) elección explícita y autorización del mecanismo durable de la lista anterior; (3) si se elige PG-local, autorización de DDL literal prefijo11 + global v2 + delta sobre BD sintética **nueva** nombrada, con verificación de OID y COMMIT conocido; (4) autorización de ejecutar pruebas reales contra esa BD con credenciales/secretos efímeros en RAM; (5) designación de autorizador, ejecutor y custodio.
- **PASS:** escenario real completo con evidencia de servidor: bootstrap401 sin autoridad y con cookie/CSRF preauth; POST exige Origin/CSRF y rechaza antes de verificar contraseña; 202/200/204 correctos; replay rechazado; la quinta verificación admitida con código válido completa; límites y atrasos efectivos con 429/Retry-After sin dormir proceso; sesión 1 h/15 min sin renovación por polling; logout/revocación invalidan y anulan material; diario append-only con eventos exigidos; fallo de diario/reloj ⇒ 503 sin datos; ninguna sesión entregada antes de commit/auditoría.
- **FAIL:** cualquier resultado obtenido solo con dobles/fixtures; cualquier entrega sin commit o sin auditoría; barrera no acreditada; bypass de preauth/CSRF/MFA; o uso de datos sintéticos presentados como reales.

#### B2 · E2E reales acotadas del canal HTTP/TLS

- **Objetivo:** verificar el canal real (TLS, Host/origen, Metadata, cookies `__Host`, CSRF, no-store/Vary) sobre loopback, con operador sintético de la BD aislada de B1.
- **Reutiliza:** frontera/guards/cookies/errores/controller/factory privados, ejemplo HTTPS no activo y Caddy v2.11.9 ya fijado, con CA local.
- **NO incluye:** dominio productivo, HSTS, LAN/Internet, backups, las cinco GET de negocio (salvo resumen si se autoriza expresamente), operador real ni AppModule completo.
- **Permiso requerido (separado):** (1) escribir Caddyfile definitivo/storage privado y emitir CA/leaf; (2) confianza manual de la raíz pública por el titular en OS/navegador; (3) arranque foreground del listener loopback 8443 y del upstream privado autorizado; (4) ejecución del ensayo con navegador o cliente fiel; (5) conservación de evidencia sanitizada.
- **PASS:** bootstrap401 + preauth/CSRF con GET sin Origin y Metadata completa; Origin presente debe ser exacto; POST con Origin ausente/incorrecto/navegación ⇒ 403 antes de efectos; cookies `__Host` Secure/HttpOnly/Strict/Path=/ sin Domain; no-store y Vary; CSRF incorrecto no muta ni renueva; polling no renueva inactividad; logout204 con borrado; alias/puerto/rebinding/forwarded falsificado rechazados; sin secretos en evidencia.
- **FAIL:** aceptación de Host/origen alternativo, cookie sin prefijo/atributos, renovación por GET, datos sin MFA o CSRF, o cualquier atajo TLS.

#### B3 · Cinco consultas autorizadas

- **Objetivo:** habilitar las cinco GET de negocio con capacidad exacta, minimización, cursor vinculado y auditoría por página.
- **Reutiliza:** `autorizarLectura`, consultas/cursor/minimización preparados, guard de capacidad, diario y el patrón ya usado por GET resumen.
- **NO incluye:** métricas RF22, IA, exportaciones, auditoría como sexta vista, nuevos RF ni cambios al panel móvil/asistente/AdminWeb.
- **Permiso requerido (separado):** (1) cerrar máscara y formato de referencias/cursor; no introducir requestId público como requisito de B0/B1 ni nuevo header por inferencia (cualquier decisión de publicarlo es independiente); (2) autorización de código y pruebas de las cuatro rutas restantes reutilizando consultas preparadas; (3) verificación de lectura sobre la BD aislada autorizada; (4) autorización independiente de exposición. Las cinco consultas ya están autorizadas como alcance, no se pide otra votación G0.
- **PASS:** matriz de capacidades (cada ruta exige exactamente la suya; ADMIN workspace y JWT móvil rechazados); proyección mínima sin PII ni tokens; paginación sin ampliar scope; orden/corte estables; auditoría por página; 503 fail-closed sin parciales; sin cifras inventadas.
- **FAIL:** fila completa, campos extra, capacidad implícita, datos sin diario o reautorización, o discrepancia entre lo servido y la definición `global-stock-v1`.

### Siguiente bloque recomendado

**Histórico sustituido por §G1.5:** se recomendaba completar B0 de inmediato y después pedir B1 conjunto. Ahora B0 está cerrado como diseño LAB y el siguiente permiso mínimo es únicamente **B1-a, código privado + tests offline**, no el paquete SQL/operación/TLS. Ningún permiso operativo está concedido ni bloque real ejecutado por este cierre. Sin nuevas funcionalidades, rutas ni RF.

## G1.5 — B0 LAB cerrado y B1 mínimo por permisos separados (2026-12-05)

**Resultado: B0 PASS exclusivamente documental**, por mandato de completar los parámetros de laboratorio y resolver los mecanismos restantes. Fuente exacta: `CONTRATO_OPERACION_GLOBAL_G0.md` §11. No es resultado de tests ni seguridad real/E2E, no autoriza código, SQL, conexiones, claves, provisión, servicios o exposición. U-LAB = valor expresamente autorizado por usuario; B-LAB = especificación nueva Backend seleccionada dentro del permiso de diseño, sin atribuir ratificación humana adicional. Producción no hereda estas cuotas; umbrales productivos/HA/revisión adicional no bloquean el primer ajuste privado offline.

**Revisión de proporcionalidad de la misma delegación:** sustituye las propuestas anteriores de blackout terminal por cuota y ledger individual de nonces. Quedan cuotas temporales recuperables, agregación mínima de negativas pre-core y nonce96CSPRNG con presupuesto finito de uso por clave. No cambia U-LAB, cierres previos, watermark/quintaMFA/TTL ni separación JWT. El PASS se refiere al diseño revisado, no a las dos propuestas retiradas ni a controles ejecutados.

### A. Matriz de cierre B0 y compatibilidad

| Tema | Valor/mecanismo cerrado | Estado / compatibilidad estática con lo preparado |
|---|---|---|
| TOTP | RFC6238, SHA1,160bits CSPRNG,6d/30s/T0=0/±1 | U-LAB; compatible mediante perfil explícito, no instalar/reimplementar verificador |
| Password/body/CSRF | Nuevos operadores≥15 **codepoints**,≤72bytesUTF8 sin truncar; login antiguo no recibe mínimo retrospectivo; body8192bytes; CSRF generado43base64url, entrada≤128ASCII y luego formato43 exacto | U-LAB; R DTO/parser/validación privada, hasher bcrypt12 se reutiliza |
| Reutilización preauth | Mismo token/cookie, TTL5min inamovible; HMAC+AEAD bound a clase/fila/versión/expiración; HKDF/AAD canónico sg2; nonce96CSPRNG fresco, no unicidad perfecta | B-LAB; primitivas compatibles; API actual sin vínculo y PREAUTH sin sobre requieren delta B1 |
| Uso de clave AEAD | q≤65536sellados por clave derivada, incluidos abortados; reserva durable previa en T1;≤32contadores para4dominios×8versiones raíz por fixture | B-LAB; sin ledger por nonce ni contador usado como nonce; pcolisión<2^-65/clave, unión32<2^-60 bajo CSPRNG independiente; contador no reversible ni reseteable |
| Emisiones/contextos |10/IP/300000ms,5/contexto **verificado**/300000ms,60global/60000ms;300global/10IP unidades vivas; desafío tiene5min propios y ocupa plaza del padre | U-LAB+detalle B-LAB; requiere CAS/cupos/schema, no borrar vínculo al vencer padre ni convertirlo en bootstrap |
| Solicitudes/cardinalidad |30/IP/min técnicas+rechazos,120global/min namespace, deslizantes; reuse cuenta solicitud/no emisión;300IPslots/300contextos/fixture hasta32operadores/1DESCONOCIDO | B-LAB;429 temporal con Retry-After, no terminal por31ª/121ª. Plazas llenas503 temporal sin evicción vigente;32 es capacidad del fixture/claves LAB, NO límite producto/RF/licencia/rol |
| Fallos/MFA |5/15min identificador servidor+IP compartidos password/MFA; desconocidos a bucket compartido;1/2/4/8/16s sin sleep; `SOLO_FALLO`, cuatro fallos+quinto válido completa si gates permiten | Invariantes previas+B-LAB. Política inyectable reutilizable; mapping/campos requieren ajuste, no bypass429/expiry/replay |
| Antirreplay | Mayor paso admisible>marca única por versión; ancla/CAS factor+contexto+desafío+sesión+diario en T2, gate T1 previo; ningún retry | B-LAB; array actual incompatible, cambio registro/puerto/repos/CAS/schema en B1 |
| Diario/flood | Admitidos individuales90d; cobertura durable y agregado de6categorías fijas por ventana60000ms;12escalaresRAM máximo; rollover al terminar ventana, admisión pausada solo hasta ACK conocido | B-LAB compatible con D-7; extender diario/UOW existentes sin nuevo pipeline. No conteo durable exacto por paquete; cuota vuelve al vencer ventana, no desbloquea COMMIT incierto |
| Presupuesto retenido |100000filas/256MiB lógicos incluidos intervalos/agregados y≤32contadoresAEAD;16filas/65536bytes reserva cierre; registro≤2048bytes | B-LAB; agotar espacio sin purga autorizada impide admisión, distinto de rate-limit; no purgar<90d ni equiparar con WAL/disco |
| HTTP/entradas | Cotas por campo G0 §11.5; headers16384bytes/64campos, Cookie4096ASCII, target2048; JSON allowlist sin duplicados ni coerción; GET/query y logout según ruta | B-LAB; parser actual `express.json` pierde duplicados, R léxico acotado previo; ajustes privados no alteran móvil |

La lectura autorizada se limitó a AGENTS, DERCAS DOCX (XML en memoria), adicendum1.2, ambos documentos y componentes de seguridad necesarios: primitivas/puertos/registros/casos de uso, HTTP/controller/cookie/DTO/parser, bcrypt, repositorios/contadores/UOW/schema y documentos PG-local/runner. No inventario general ni lectura de secretos. El contenido DOCX sí se obtuvo; un acceso anticipado al tipo ZIP antes de `Add-Type` produjo diagnóstico, sin impedir la posterior lectura en memoria. No artefacto extra creado.

### B. Deltas privados, no segunda implementación

Reusar `SeguridadOperacionGlobal`, bcrypt, `CriptografiaSeguridadGlobal`/TOTP, puertos/repositorios Prisma/UOW/transacción/ancla/reloj y controller/guards/filtro/cookies/factory existentes. Completar **solo**:

- APIs CSRF con vínculo obligatorio/AAD+HKDF sg2; sobre PREAUTH, nonce96CSPRNG fresco y reserva de usos q≤65536 por clave **antes** del sellado (T1 durable, no T2 reversible), recuperación estable y CAS de estados/cupos. Hasta32contadores finitos incluidos en presupuesto, sin ledger de nonces ni módulo criptográfico nuevo; conservar primitivas reales. Controller ya conserva cookie en202 hasta fin del desafío; mantenerlo, no crear endpoint/JSON/CSRF cliente en GET.
- Cuotas solicitudes/emisiones separadas, plazas finitas, clave operador servidor/bucket desconocido, parser y bytes Unicode; inyección COMPARTIDA/SOLO_FALLO/perfil U-LAB. No «configurar maxEntrada4096» como sustituto de cotas distintas por campo.
- Watermark en lugar de array; CAS/ancla compartida y consumo/auditoría indivisibles; rotación/revocación conserva versiones. No fingir quema de paso tras rollback: gate durable bloquea.
- Extensión mínima del diario/UOW con cobertura de ventana y agregado fijo de6categorías; sin framework/pipeline nuevo. No diario por paquete no admitido ni segunda escritura de error por cada503. Admitidos conservan evento individual durable; negativas pre-core tienen representación por intervalo, conteos no exactos. Rollover se inicia al terminar ventana y pausa admisión mientras espera ACK; ACK conocido permite continuar, error/timeout incierto conserva gate cerrado. No deadline que exija flush confirmado en el mismo instante en que puede iniciarse ni cierre terminal por agotar cuota.
- Actualizar runner **ya existente** `global-pg-local-runner`/launcher y `harness/pg-local` para política y deltas. No reconstruir runner, consultas o repos de negocio. Catálogo/hashes/build antiguos quedan obsoletos ante cambios: generar/revisar manifiesto nuevo solo en bloque autorizado, nunca inventar PASS de los literales anteriores.

Las cinco GET se difieren de B1-auth, no se eliminan: resumen/usuarios/espacios preparados se reutilizan después y las otras adaptaciones de transporte siguen su bloque propio. No requestId público/header nuevo, recovery HTTP, step-up, production hardening ajeno, AppModule o workers duplicados para arrancar una demo.

### C. Permisos mínimos en orden, ninguno concedido aquí

| Paso | Autorización posterior exacta / reutilización | Salida exigida; lo que NO permite |
|---|---|---|
| **B1-a · Código privado/offline** | Autorizar implementar los deltas de B, sus contratos/modelos privados y borradores documentales de schema/DDL/manifiesto necesarios; tests Jest focales con dobles/vectores y typecheck/generación/build **aislados explícitamente aprobados**, sin `pretest`/`ensure-pg` | Diff acotado y evidencia offline de reuse/TTL, AEAD contextual/reservaq sin ledgernonce, parser/bytes, cuotas recuperables sin eviction,5ªMFA/watermark/CAS, agregados/rollover y separación del gate incierto. Ninguna conexión, BD, SQL aplicado, secreto operativo, paquete/instalación, servicio ni claim E2E |
| **B1-b · Destino/persistencia** | Ratificar aparte perfil PG-local y exclusiones **o** barrera externa durable real; elegir BD sintética **NUEVA**, identidad/puerto/DATA/system_identifier/OID, roles privados creator/owner/app/verifier y custodia. Aprobar literalmente schema/deltas/hash/orden actualizados y fixture/procedencia una vez | Readiness/ausencia→creación/OID→aplicación literal con COMMIT conocido/catálogo/permisos. No usar BD móvil previa/restaurada, no deploy general/reset/12–15/17C ni sustituir falta de permisos por owner |
| **B1-c · Ensayo real privado** | Autorizar runner/fixture/credenciales efímeras RAM y cadena auth real contra **ese** destino; escenarios finitos de sesión/MFA/diario/locks/revocación/dos procesos/faults | Verificación independiente del servidor; límites/quinta/replay/rollback/diario+gate. Cada rama terminal en BD/nonce nuevos aprobados; sin retry/cleanup/resembrado. ACK suprimido poscommit no se llama corte físico ni pérdida real de WAL. No TLS/browser/exposición |
| **B2 · TLS+navegador** | Permiso separado de composición/listener privado, CA/custodia/confianza y proxy mismo origen, pruebas browser y exposición loopback aprobada | GET sin Origin solo con política ratificada, POST Origin/CSRF, no-store/Vary/cookies/borrado; sin LAN/Internet, sin registrar global en API móvil ni declarar E2E antes de observarlo |
| **B3 · Cinco GET** | Alcance cinco lecturas ya ratificado; cerrar sus formatos/máscara/cursor, código/pruebas de adaptadores faltantes, diario/capacidad por página y permiso propio de exposición | Stock/backend único/minimización/paginación/revocación efectivos. Sin nueva métrica RF22, datos de tareas, sexta lectura o lógica cliente; no reabrir autorización de cinco GET |

**Bloqueos operativos B1-b/c:** destinatario/autorizador/ejecutor/custodios y canal seguro sin designar; claves/custodia/provisionamiento no resueltos hoy; aprobación de target/OID/roles/SQL literal y políticas de ensayo faltante; NTFS sigue **BLOQUEADA**. El perfil PG-local sigue **PROPUESTO**, ratificación independiente pendiente, con claim no retomable y exclusiones PITR/rewind/restore/historia/WAL/corrupción/failover, sin equivalencia a barrera externa y sin ensayo real. Las consultas PG históricas PASS no cambian eso. No trasladar barrera NTFS al perfil PG como requisito ficticio ni declararlo probado.

### D. Próxima solicitud exacta y stop

Solicitar **solo B1-a**: «Autorizar los ajustes privados AUTH enumerados en G1.5-B para cumplir G0 §11, sus pruebas offline focales y revisión del delta de persistencia, reutilizando componentes y runner existentes; sin conexiones/SQL aplicado/servicios/operadores/claves operativas/exposición ni cambios de clientes. Generación privada/typecheck/build solo si se autorizan explícitamente; no instalaciones». La elección PG-local y permisos B1-b/c/B2/B3 no vienen incluidos. Secretos se administran fuera del chat.

**Entrega presente y revisión terminadas:** únicamente este plan y contrato G0 actualizados. B0 PASS del diseño LAB revisado: cuota/plaza conocida es temporal; COMMIT/ACK incierto o persistencia no verificable mantienen cierre conservador; presupuesto retenido exige margen/purga autorizada. Sin pregunta humana material B0 restante bajo D-7 (agregación pre-core, no exactitud por paquete). **B1/B2/B3 no ejecutados**, ninguna prueba nueva ni endpoint operativo acreditado. No ESTADO/DECISIONES ni contrato general/clientes/código/schema/SQL modificados. Detenerse en esta frontera.
