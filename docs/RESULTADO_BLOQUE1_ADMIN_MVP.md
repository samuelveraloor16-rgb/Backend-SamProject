# Bloque 1 administrativo MVP — resultado

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

2026-12-06, cierre verificado <HORA_OPERATIVA_OMITIDA> UTC. **Acceso técnico activo, privado y probado; sin cuenta definitiva.** No se implementaron lecturas de negocio ni frontend. Laboratorio/guard legado intactos.

## Entrega y archivos

- Corregidos: `prisma/operacion-mvp.prisma`; `scripts/apply-operacion-mvp-migration.cjs`; `src/operacion-mvp/aplicacion/operacion-mvp.service.ts`; infraestructura `configuracion.ts`, `claves.ts`, `prisma-operacion.service.ts`; interfaces `guard-operacion.ts`, `filtro-errores.ts`.
- Nuevos bajo `src/operacion-mvp/`: `dominio/persistencia-operacion.port.ts`, `aplicacion/administracion-operacion.ts`, `interfaces/politica-http.ts`, `operacion.module.ts`, `main.ts`, `cli.ts`, `seguridad.spec.ts`, `funcional.spec.ts`.
- Nuevos: `tsconfig.operacion-mvp.json`, `scripts/Caddyfile.operacion-renovar`. Actualizado este informe. Regenerados cliente **aislado** `prisma/generated/operacion-mvp/` y compilación `.artifacts/operacion-mvp-dist/`.
- SQL específico revisado y restituido a su contenido ya aplicado, **sin cambio neto ni segundo DDL**. DTO/controlador/cookies/crypto compatibles reutilizados; no se borraron controles del laboratorio. Sin instalaciones, Git, cambios de roles existentes, clientes ni documentación raíz.

Operador independiente de Usuario; bcrypt12 sin truncado; capacidades allowlist persistidas, sin herencia de ADMIN local. TOTP obligatorio, enrolamiento10min/un uso, consumo del paso de confirmación, CAS monotónico y desafíos5min/cinco fallos. Sesiones opacas256bits con sólo SHA256 persistido, límites1h/15min, GET sin renovación, revocación/logout inmediatos. AES256GCM estándar con nonce96bits aleatorio, tag128bits, keyId y AAD por propósito/fila/versión; tres claves nuevas independientes fuera de BD/repositorio, en `~/.samproject-operacion-mvp/claves/`. No se importó material del laboratorio.

UoW convencional PostgreSQL: primera ancla de cuota global y luego lock de operador compartido por HTTP/CLI; reloj epoch de BD, UTC en el pool propio; relectura/CAS/auditoría antes del commit/respuesta. Fallos admitidos y contadores se confirman antes del401/429; fallo de persistencia/diario impide emisión. Cuotas técnicas/preauth/contextos y fallos compartidos IP/operador; desconocidos en bucket común, atraso progresivo, filas expirables. Los segmentos técnicos usan namespaces HMAC dentro del formato de contadores ya aplicado (máximo64 entradas/fila, dos segmentos para120), sin ampliar DDL. Las cinco lecturas no liberan datos: permanecen503; su cuota de lectura no se consume en este bloque.

## Diagnóstico SQL y migración

Causa inicial concreta: app conectaba correctamente, pero `current_setting('data_directory')` devolvía **SQLSTATE42501**. Se usó el bootstrap sandbox existente, cuyo formato anidado difiere del archivo app, sin imprimir credenciales ni alterar permisos. Otro fallo corregido: fechas raw Prisma se interpretaban con desfase−5h; el pool administrativo usa UTC y el reloj se obtiene como epoch PostgreSQL.

Destino acreditado: **127.0.0.1:55432 / samproject_expo / OID<OID_LOCAL> / system_identifier<IDENTIDAD_CLUSTER_LOCAL> / DATA `.expo-go-sandbox-b679e217/postgres-data`**. Identidad y conteos consultados antes de cualquier posible apply.

Única migración: `prisma/migrations/20261206120000_operacion_global_mvp/migration.sql`.

- SHA256 SQL: `c875836fb836428a84a0e37a574219af75cde3070f0910d7d400e6d76878dd62`.
- Tablas: `operadores_global_mvp`, `capacidades_operador_mvp`, `factores_totp_mvp`, `sesiones_operacion_mvp`, `contextos_desafio_mvp`, `auditoria_operacion_mvp`, `limites_intentos_mvp`.
- Ya existían las siete tablas vacías y evidencia de aplicación previa a las17:<HORA_OPERATIVA_OMITIDA>.645Z. Se cotejaron columnas/restricciones y huella de catálogo (columnas/defaults, restricciones, índices, trigger y función): `579c0ea0e2aa643bc8027690fbef08f1ee8ff77b168e8a137ee46827a9fc8682`.
- Resultado **NO_OP_VERIFICADO**: no se reaplicó DDL ni se ejecutaron pendientes17C/B3, migrador global, reset/drop o cambios de tablas móviles. El aplicador fija SHA revisado, valida DATA/identidad y rehúsa no-op sin evidencia de equivalencia.

Conteos de **todas** las tablas de negocio antes/después iguales. Principales: usuarios5, espacios9, proyectos14, tareas13, membresías9, eventos finalización31, historial128. Sin mutaciones de negocio. Al cierre: operadores activos0, sesiones sin revocar0, factores no revocados0; diario preservado,815 eventos incluyendo ejecuciones de prueba previas.

Evidencia sanitizada en `.expo-go-sandbox-b679e217/`: `operacion-mvp-migration.json`, `operacion-mvp-preflight.json`, `operacion-mvp-http-evidencia.json`, `operacion-mvp-verificacion-final.json`.

## Contrato y pruebas ejecutadas

Base privada `https://localhost:8443/api/v1/operacion`:

| Ruta | Resultado |
|---|---|
| GET `/sesion` | Bootstrap401 + cookie preauth + `X-CSRF-Token`; autenticado200 con operador/capacidades, expiraEn, mfaVerificada, csrfToken |
| POST `/auth/iniciar` | `{identificador,contrasena}` + preauth/CSRF →202 `{desafioId,expiraEn,metodoMfa,opcionesMfa}` + CSRF de desafío |
| POST `/auth/verificar-mfa` | `{desafioId,respuestaMfa}` + preauth/CSRF →200 sesión, cookie opaca y CSRF; consume desafío |
| POST `/auth/salir` | Cookie sesión/CSRF →204, revocación persistida y borrado cookie |

Cookies `__Host-samproject-operacion` / `__Host-samproject-preauth`, Secure/HttpOnly/Strict/Path=/, sin Domain; no-store en éxito/error, sin JWT global ni CORS abierto. TLS directo, Host/Origin exactos y Fetch Metadata completa; POST exige Origin+CSRF. Errores sanitizados `{statusCode,message,error}`,429 con Retry-After. Cuerpos8192bytes; headers/listener acotados. GET `/resumen`, `/usuarios`, `/espacios`, `/proyectos`, `/sistema/estado` →503 sin datos.

**Última ejecución: 2 suites focales,14 pruebas PASS.** Incluye HTTPS real con CA explícita y `rejectUnauthorized:true`; password/MFA correctos e incorrectos; replay concurrente/un uso; quinta MFA válida tras cuatro fallos; cookie/TTL1h/15min; expiración mediante timestamps únicamente de filas técnicas; GET sin renovar; logout/cookie revocada; CSRF/origen/Host/Metadata; cuerpo excesivo; cuotas429; capacidades; recuperación/reenrolamiento y revocación CLI. JWT **reales** de cuentas QA existentes, válidos en el backend móvil y con ADMINISTRADOR de espacio acreditado, fueron rechazados por la administración independiente.

Auditoría de éxito persistida en PG real. Fallo de diario probado mediante inyección Jest en el servicio/UoW real:503 y rollback sin contexto emitido; **no** se simularon permisos mediante cambios de roles. Se corrigió una interferencia entre ejecuciones de prueba por reutilización de IP: ahora hay loopbacks aislados y espera natural de ventana global, sin borrar/rebajar presupuestos. Los operadores técnicos se revocan en `afterAll`, incluso tras fallos. CLI sin TTY rechazada, exit1; no se automatizó entrada TTY ni se creó cuenta final.

También PASS: `node node_modules/typescript/bin/tsc --noEmit --incremental false`, ESLint focal y compilación administrativa aislada. Regresión real: login y espacios móviles200 con QA; espacios sin JWT401; Vite y Metro200.

## Procesos, TLS y límites

| Servicio | Listener / PID final |
|---|---|
| PG existente | `127.0.0.1:55432` /2148 |
| Backend móvil existente | `<IP_LAN_LOCAL>:3007` /1608 |
| Metro existente | `*:8081` /2584 |
| Vite existente | `127.0.0.1:5173` /9404 |
| Administración, proceso propio sin jobs | `127.0.0.1:8443`, URL `https://localhost:8443` /16456 |

Se eligió entrada Nest privada separada del mismo código modular, con cliente propio, para no reiniciar el backend móvil ni duplicar schedulers/workers. No proxy confiable ni listener LAN administrativo. Caddy existente renovó exclusivamente el certificado localhost vencido usando su CA local, con `skip_install_trust`; proceso temporal11876 detenido. Nest sirve TLS directamente con ese material existente. Certificado actual válido hasta **2026-12-07 <HORA_OPERATIVA_OMITIDA> UTC**; renovación/carga posterior requiere mantenimiento controlado, no hay renovación automática en Nest.

No se instaló confianza Windows/navegador ni se tocó firewall. **Chrome no acreditado**; confianza manual en la CA sigue pendiente si se desea navegador. No hay interfaz `/operacion` nueva ni producción/RF completos. Custodia/respaldo protegido de claves y retenciones90d/7d requieren operación administrativa confiable; no se promete antirrollback, durabilidad especializada ni resistencia al administrador del host/BD.

## CLI segura para configurar la cuenta definitiva

Desde `Backend-SamProject/`, con autorización administrativa independiente verificada por el custodio:

```powershell
node node_modules/prisma/build/index.js generate --schema prisma/operacion-mvp.prisma
node node_modules/typescript/bin/tsc -p tsconfig.operacion-mvp.json
node .artifacts/operacion-mvp-dist/operacion-mvp/cli.js aprovisionar
node .artifacts/operacion-mvp-dist/operacion-mvp/cli.js revocar
node .artifacts/operacion-mvp-dist/operacion-mvp/cli.js recuperar
```

Ejecutar sólo la acción necesaria. Entrada interactiva local **sin eco**, referencia de autorización y capacidades explícitas; ninguna contraseña/OTP/clave/token en argv o salida. El URI de enrolamiento se entrega únicamente mediante archivo privado temporal fuera del repositorio, eliminado al finalizar; revisar residuos privados tras una interrupción abrupta. Recuperar revoca sesiones/contextos/factor anterior y exige confirmar **factor nuevo**, sin bypass ni códigos de recuperación. No rehabilita operadores revocados.

Para repetir pruebas, con el listener propio ya activo: `$env:OPERACION_MVP_INTEGRATION='1'; node node_modules/jest/bin/jest.js --runInBand src/operacion-mvp/seguridad.spec.ts src/operacion-mvp/funcional.spec.ts`. No iniciar una segunda instancia en8443. No ejecutar migradores globales.
