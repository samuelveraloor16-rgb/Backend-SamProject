# Propuesta de operación global de SamProject — B

> **Actualización posterior G0 (2026-12-02):** el usuario ratificó expresamente P-G-01…09 según las recomendaciones concretas de `MATRIZ_RATIFICACION_ADMINWEB_GLOBAL.md`. Estado actual: **arquitectura ratificada / contrato preliminar, NO IMPLEMENTADO / NO HABILITADO; G1 pendiente**. El cuerpo de este estudio se preserva como antecedente histórico: sus pendientes de ratificación no describen el estado actual de esas nueve decisiones. Rigen el subconjunto de cinco lecturas (sin lector de auditoría ni métricas de proyecto MVP), identidad independiente/TOTP y parámetros de la matriz, recogidos en `CONTRATO_OPERACION_GLOBAL_G0.md`; plan posterior en `PLAN_G1_OPERACION_GLOBAL.md`. No autoriza ejecución, cuentas, grants, código, SQL, dependencias o servicios. RF29–34 continúan para workspace; no hay super-admin omnipotente ni Fase5 completada. Registro normativo de precedencia a cargo del orquestador.

**Fecha:** 2026-12-02 · **Estado: ESTUDIO / BORRADOR NO RATIFICADO.**

Único entregable de este bloque: este documento. No es el contrato vigente, no modifica requisitos aprobados y no autoriza implementar, provisionar operadores ni activar rutas. La nueva intención del usuario es estudiar un AdminWeb principal de **plataforma global para operadores autorizados**, coexistiendo con los administradores de espacio. No se interpreta como aprobación de un super-admin ni como autorización de ejecución.

**Dictamen C: SÍ, condicionalmente viable una demostración pública exclusivamente ficticia y aislada. NO está disponible una consola global real.** Condiciones y gates de C en §8. Ningún resultado de B acredita seguridad ejecutable o coherencia entre clientes.

## 1. Base vigente y trazabilidad

Las referencias `archivo:líneas` corresponden a la lectura de esta fecha; el DOCX no tiene líneas: se cita sección y párrafos XML `w:p`, contando también párrafos vacíos. No se modificó ninguno de los documentos fuente.

| Fuente leída | Evidencia y consecuencia vigente |
|---|---|
| `agents.md:18–20,41–80` | Leer DERCAS y adicendum; orden obligatorio; Fase 5 posterior a Fase 4; mismo JWT y administración **por espacio**, sin super-admin. |
| `agents.md:86–107,124–127` | Backend único calculador, cinco tools de lectura, secretos solo servidor; no inventar requisitos. |
| `DERCAS_SamProject_Movil.docx`, §2.1, §4.2, §7 (párrafos 25–37,81–96,220–228) | Administrador es un rol dentro de un espacio; el asistente solo accede a espacios de su usuario. No define operador de plataforma. |
| Mismo DOCX, §4.7–5, §6.3–6.4 (párrafos 152–200,209–219) | RF22/23, cinco tools, RF28, seguridad y minimización; no autorización global implícita. |
| `ADICENDUM_DERCAS_v1.2.md:4–5,19–28,34–50,69–71` | Aprobado y con precedencia. Define íntegramente el alcance RF29–34, no acredita su implementación; administración por espacio, sin super-admin global; cifras producidas por backend. |
| `docs/orquestacion/DECISIONES.md:664–672,719–726` | D-03 fuente única y monolito modular; D-04 mismo JWT/rol de espacio, no super-admin; D-15 autoriza scaffold temprano, no funcionalidades globales. |
| `docs/orquestacion/ESTADO.md:3–15` | B documental; C espera B; sin BD/roles globales/servicios/Git; IA y pendientes no se activan. |
| `docs/orquestacion/CONTRATO_API.md:101–108,153–185,191–230,256–298` | Bearer `{sub,tokenVersion}`, expiración por defecto12h y revocación; permisos por membresía; registro y perfil no conceden autoridad de plataforma. |
| Mismo contrato `:300–369,398–401,1029–1050,1136–1178,1232–1256` | APIs de espacios propios, métricas/reportes por proyecto e historial solo lectura. No enumeración global. |
| Memorias Engram **#13** y **#15**, leídas completas (`samproject/contexto-general`, `samproject/adminweb-scope`) | Alcance aprobado sigue siendo RF01–34; #15 documenta expresamente NO super-admin y todo el alcance de Fase5. Esta propuesta no las sustituye ni las actualiza. |

### RF29–34, sin reinterpretación

| RF | Qué exige hoy | Qué NO concede |
|---|---|---|
| RF29 | Cuenta habitual/JWT; consola solo de espacios donde es ADMINISTRADOR; miembro sin administración recibe403 y no ve el módulo. | Ver todos los usuarios/espacios ni ser operador por registrar cuenta. |
| RF30 | Invitar, quitar y cambiar roles del propio espacio mediante casos de uso existentes. | Gestionar cuentas de plataforma o asignar permisos globales. |
| RF31 | Supervisar proyectos del espacio con cifras idénticas RF22/RF25. | Directorio global ni promedios de progreso en navegador. |
| RF32 | Configurar activo/inactivo y límites del asistente **por espacio**. | Habilitar el endpoint IA privado, proveedor real o cuota17C. |
| RF33 | Descargar PDF/CSV del mismo servicio RF23, generado en servidor. | Exportación masiva global o PII sin minimizar. |
| RF34 | Historial de proyectos/tareas solo lectura. | Un diario de seguridad global ya completo o modificable. |

**Precedencia:** hasta ratificación expresa del usuario y registro documental del orquestador, permanecen la prohibición vigente de super-admin y los permisos actuales. P-G-* identifica propuestas de este documento, **no RF35 u otros RF aprobados**. La ejecución global no puede declararse Fase5 terminada ni adelantar funcionalmente Fase5 a Fase4. La preparación visual aislada no es ejecución de esa fase.

## 2. AdminWeb real encontrado: scaffold, no autenticación pendiente de encender

Revisión focal de fuente y metadatos locales, sin ejecutar la aplicación ni hacer peticiones.

| Aspecto | Estado encontrado / evidencia |
|---|---|
| Repositorio | `AdminWeb-SamProject/` existe con `src`, `.git`, `package-lock.json` y `node_modules`; sin usar Git. |
| Stack/dependencias presentes | `package.json:13–31`; lectura de `node_modules/*/package.json`: React/DOM19.3.1, Vite8.3.8, TypeScript5.9.3, Router7.18.5, TanStack Query5.108.0. No se instalaron ni probaron. Vite declarado `^8.3.6`; no confundir rango con versión instalada. |
| Entry/providers | `src/main.tsx:1–10`, `src/App.tsx:1–31`: StrictMode, QueryClientProvider (retry1/staleTime30s), BrowserRouter. No AuthProvider ni middleware de sesión. |
| Rutas | Solo `/` y `/login`, ambas públicas bajo MainLayout (`App.tsx:22–26`). No rutas de negocio ni guards de perfil/roles. |
| Home | `src/pages/HomePage.tsx:1–14`: texto «En construcción», sin dashboard ni KPI. |
| Login | `src/pages/LoginPage.tsx:1–19`: texto explícito «Todavía no hay formulario ni llamadas reales». No es un login funcional deshabilitado. |
| API | `src/api/client.ts:1–48`: `request()` lanza un Error; no fetch, headers auth ni consumo de endpoints. `config.ts:12–15` solo resuelve VITE_API_URL/default localhost. |
| Sesión/storage/perfil | En todo `src` no hay localStorage/sessionStorage, almacenamiento de JWT, profile query, auth guard ni useQuery de negocio. No hay sesión existente que migrar ni validación RF29 en la UI. |
| Fixtures/componentes | No hay fixtures de negocio, tablas, formularios de acceso ni componentes de métricas. Solo MainLayout, Home/Login y Logo. |
| Estilos | `src/index.css:1–102`, `src/theme/colors.ts:1–13`: paleta institucional y layout centrado simple; no sistema de tablas/panel/sidebar. |
| Middleware/config web | `vite.config.ts:1–7` solo plugin React, sin proxy/middleware auth. No aporta autorización de backend. |

El footer existente declara consola **de espacio** y «sin super-admin» (`MainLayout.tsx:20–23`); debe conservarse para esas rutas. `README.md:3–17,64–87,103–110` confirma el scaffold. Reutilizables: marca, paleta, herramientas, tipografía y estructura visual; **no existe formulario de autenticación para reutilizar hoy**. En el futuro puede compartir primitivas de formulario, nunca asumir que login común concede acceso global.

No afirmar que «RF29–34 ya existen pero están apagados»: sus **pantallas/cliente web no están implementados**. Sí existen servicios backend útiles por espacio; el asistente tiene piezas internas que permanecen desconectadas/OFF. Son situaciones diferentes.

### 2.1 Autorización backend actual que se preserva

En esta subsección y las referencias técnicas posteriores, `src/` y `prisma/` sin otro prefijo son relativos a `Backend-SamProject/`.

- `Backend-SamProject/src/interfaces/http/jwt.strategy.ts:22–38` verifica Bearer, firma/expiración y usuario/tokenVersion actuales; devuelve id/email/nombre. **No** es un guard de operador, no comprueba audiencia global ni un grant global.
- `src/aplicacion/auth/auth.service.ts:68–101,155–162`: registro crea espacio personal y ADMIN de ese espacio; token solo sub/tokenVersion. No hay herencia global. `src/aplicacion/perfil/perfil.service.ts:47–56` copia exclusivamente nombre/fotoUrl.
- DTOs `src/aplicacion/dtos/registro-usuario.dto.ts:3–20` y `actualizar-perfil.dto.ts:3–18` no admiten rol/global/capabilities; `src/main.ts:19–24` aplica whitelist y forbidNonWhitelisted. La propuesta exige conservar ese rechazo también en entradas nuevas.
- `src/aplicacion/comun/acceso-espacio.ts:4–28`: no miembro→404; miembro sin administración→403. `src/interfaces/http/espacios.controller.ts:26–35,58–105` delega comprobaciones por espacio al servicio.
- `src/aplicacion/espacios/espacios.service.ts:120–131` llama listarDeUsuario; `src/infraestructura/repositorios/prisma-espacio.repository.ts:53–68` filtra **where usuarioId**. `/espacios` no es directorio global y puede incluir espacios donde el usuario es MIEMBRO: no satisface por sí solo la selección admin-only RF29. Un filtro visual por miRol tampoco reemplaza autorización servidor.
- `src/app.module.ts:56–97` registra el núcleo/metricas/historial, no un módulo de operación global. `src/main.ts:13–14` permite origin configurable con default true: **no acredita** allowlist/CSRF/cookies apropiados para operadores. No se modifica aquí.
- `prisma/schema.prisma:12–15,81–112,127–157` contiene roles por membresía; no grant ni sesiones de operador. No se añade campo a Usuario, enum ni migración en B.

## 3. Propuesta de autorización independiente — NO aplicada

### P-G-01 · Actor y capacidades mínimas

Introducir conceptualmente **OperadorPlataforma** como concesión de seguridad separada, no como tercer RolEspacio ni bandera de perfil. Denegación por defecto. Cualquier cuenta común, MIEMBRO o ADMINISTRADOR de uno/muchos/todos sus espacios sigue **sin acceso global**. Recíprocamente, ser operador no otorga membresía, escritura ni suplantación en un espacio.

MVP solo lectura con allowlist explícita: `plataforma:resumen:leer`, `plataforma:usuarios:leer-mascarado`, `plataforma:espacios:leer-estructura`, `plataforma:proyectos:leer-estructura`, `plataforma:salud:leer`, `plataforma:auditoria:leer`. Lectura de métricas por proyecto es capacidad adicional separada `plataforma:metricas-proyecto:leer`, sujeta a aprobar el ámbito sensible y la reutilización del servicio, no un permiso implícito de listar proyectos.

No se incluyen modificar cuentas, suspender, eliminar, cambiar roles, editar espacios/proyectos, exportaciones masivas, leer tareas/comentarios/adjuntos, impersonar usuarios ni configurar/activar IA. No existen comodín `*`, «soy admin» del cliente o bypass para demo.

### P-G-02 · Provisionamiento y revocación fuera del navegador

Alta de operadores exclusivamente mediante procedimiento administrativo de servidor, por ejemplo **CLI controlada y auditada**, ejecutada por personal explícitamente autorizado. Provisionamiento sin HTTP público, sin autorregistro, sin primer usuario convertido automáticamente ni elección por dominio de email. Comprobar identidad objetivo, aprobación y capacidades mínimas; registrar quién autorizó/ejecutó, qué alcance y cuándo, sin secretos. No entregar comandos ejecutables de provisioning en B.

Revocación persistente del grant y sesiones; una copia en memoria/env o claims antiguos no bastan. CLI y administración de infraestructura no equivalen al rol ADMINISTRADOR del producto. Recuperación/MFA/break-glass requieren procedimiento offline protegido, justificado y auditado; no recuperación privilegiada mediante formulario de perfil, URL secreta o checkbox. Antes de producción: custodia, segregación de funciones y revisión de concesiones aprobadas. No se decide hoy qué estructura física los almacena.

### P-G-03 · Sesión/audiencia de operador separadas

Recomendación para web: **sesión opaca de operador mantenida en servidor**, con cookie host-only `Secure`, `HttpOnly`, `SameSite=Strict` cuando la topología lo permita; si requiere otra política, ratificarla junto con CSRF. Ningún token/refresh secreto en localStorage, sessionStorage, URL o JavaScript. Preferir mismo origen controlado; orígenes CORS enumerados, nunca reflejo/wildcard con credenciales. HTTPS, Cache-Control no-store, protección CSRF y validación Origin/Fetch Metadata en operaciones de sesión; SameSite no sustituye ese diseño.

El registro de sesión debe estar ligado a **audiencia/tipo exclusivo `samproject-operacion`**, actor y grant vigentes, versión de revocación, autenticación MFA y expiraciones absoluta/inactividad verificadas por servidor. TTL numéricos, mecanismo MFA y rotación deben ratificarse; se recomienda sesión corta sin renovación indefinida. WebAuthn resistente a phishing es candidato preferido, no dependencia elegida/instalada ni aceptación técnica acreditada.

Si posteriormente se elige JWT para este canal, exigir emisor/audiencia/tipo/algoritmo/clave exclusivos y validados, además de estado/revocación persistentes: **nunca reutilizar el JWT móvil como credencial operadora**. Igualmente un token operador no podrá ser aceptado por rutas móviles/de espacio: deberá verificarse el aislamiento en ambos sentidos antes de emitir la primera credencial. La estrategia actual no comprueba audiencias, por lo que no se supone que esa separación exista ni se resuelve cambiando solo el frontend.

Misma persona puede tener cuenta móvil y concesión operadora, pero debe establecer otra sesión con MFA. `/auth/login`, `/perfil` o manipular un claim no producen esa sesión. Tras login/MFA se rota identificador; logout/revocación elimina validez en servidor, no solo borra cookie. No se heredan las12h del JWT móvil como TTL operador.

### P-G-04 · Frontera y arquitectura propuestas

Nuevo módulo NestJS dentro del **monolito modular**, no nuevo servidor/microservicio en este bloque:

1. Dominio: concesión/sesión/capacidades de operación separadas de Membresia.
2. Aplicación: casos de lectura global minimizada y autorización por capacidad; puertos `AutorizacionOperador`, `SesionOperador`, `LecturasPlataforma`, `AuditoriaSeguridad`, reloj confiable.
3. Interfaz: namespace `/api/v1/operacion/*`, guard específico de sesión/audiencia vigente y guard de capacidad en **cada** lectura/página; solo inicio/MFA son entradas preautenticación con controles propios. Cerrar sesión exige sesión válida/CSRF. Ninguna ruta de datos exenta.
4. Infraestructura posterior: adaptadores persistentes, consultas parametrizadas/select allowlist, MFA, cookies/CSRF y auditoría durable. Decisión de schema y migraciones solo después de aprobación específica.

Ante identidad/grant/sesión/auditoría no verificables: no liberar datos. Revalidar antes de entregar material sensible y en cada página; no afirmar revocación retroactiva de datos ya entregados ni atomicidad universal entre comprobaciones.

Pruebas negativas exigidas posteriormente: registro/perfil con `rol`, `operador`, `capabilities` o extras rechazados; JWT común válido de ADMIN de su espacio denegado en todas las rutas nuevas; claims alterados/firma falsa denegados; token firmado con aud/iss/tipo incorrectos denegado; grant ausente/revocado aunque claim diga operador denegado; sesión expirada, MFA incompleto o versión revocada denegados; credencial operadora denegada en rutas comunes; cursor/ID manipulado no amplía scope; sin resultado parcial cuando falla auditoría. Ninguna de estas pruebas se ejecutó en B.

## 4. Datos, privacidad y auditoría propuestas

### P-G-05 · Vistas mínimas

- Usuarios: referencia opaca, email **enmascarado por servidor**, fecha de creación si se ratifica y contadores estructurales necesarios. Sin nombre/foto/email completo por defecto. Ejemplo ficticio de máscara: `u***@e***.invalid`; incluso máscaras/IDs/fechas siguen siendo datos potencialmente correlacionables, no anonimización.
- Espacios/proyectos: referencia opaca, relación opaca, flags estructurales y conteos. Sin nombres reales/descripciones, roster, títulos de tareas, comentarios, archivos ni contenido de usuarios. Labels visuales genéricos, no derivados de texto real. No usar proyecciones existentes que contienen nombres/emails sin minimizarlas.
- Nunca devolver passwordHash, tokenVersion interno, resetTokenHash, JWT, cookies, secretos MFA, claves S3/SMTP/IA, URLs privadas o credenciales. Select explícito, no serializar filas completas y luego ocultar por CSS.
- Listas limitadas por servidor; propuesta de paginación cursor con limite20/default y100/máximo, sin lectura ilimitada. Búsqueda allowlist: solo referencia opaca exacta; estado/flags estructurales según ruta. Nada de búsqueda libre por email/nombre, regex, SQL, columna u orden arbitrario. No totalizar directorios sin autorización de capacidad.
- Salud operativa: categorías generales `OPERATIVO`, `DEGRADADO`, `NO_DISPONIBLE`, `NO_EVALUADO`, corte e indicadores generales permitidos. Nada de hosts, puertos, rutas, versiones detalladas, stacks, topología, DSN, claves o endpoints internos. Se propone protegida; si se decide un health público, solo respuesta mínima de disponibilidad, nunca este detalle ni infraestructura. No ejecutar sondas externas por esta propuesta.

### P-G-06 · Auditar también lecturas

Diario de seguridad separado conceptualmente del historial RF34 y del historial RF22; no asumir que RegistroDeCambios aporta garantías de seguridad ya acreditadas. Registrar intentos de acceso, inicio/MFA/logout, provisión/revocación y lecturas globales: actor autorizado (o identificador técnico no reversible en rechazos preauth), tiempo UTC de servidor, capacidad/operación, ámbito autorizado, resultado/código y requestId generado/validado por servidor. Auditoría de lectura es metadato técnico; «solo lectura» no implica cero escrituras de sesión/auditoría.

No registrar payload de respuesta/consulta, búsquedas libres, emails, cuerpos, passwords, cookies/tokens, respuestas MFA ni secretos en logs/APM. Scope usa categoría y referencias opacas mínimas, no contenido del recurso. Ante fallo de persistencia de auditoría de una lectura sensible, propuesta fail-closed503 sin entregar PII; prever respuesta operativa y alerta sanitizada para no transformar el control en fuga o DoS silencioso.

Definir posterior integridad/append-only efectivo, acceso separado, almacenamiento/backup y purga verificables. **Retención de este nuevo diario global, sesiones y grants revocados: PENDIENTE de ratificación**, incluida justificación de privacidad y responsables; no se inventa plazo legal ni se copia automáticamente180d del historial RF34 (`CONTRATO_API.md:1250`) o2d de17C.

## 5. Métricas: separar inventario global de RF22

### P-G-07 · Definiciones candidatas, no cifras verificadas

Todos los agregados futuros deben producirse en backend con población/corte/versiones explícitos. **No hay métricas globales implementadas ni números reales medidos en B.**

| Indicador candidato | Definición a ratificar |
|---|---|
| usuariosRegistrados | Filas Usuario existentes al corte, contando cada id una vez. No llamarlo usuarios «activos»: hoy no hay criterio de actividad/sesiones históricas acreditado. |
| espaciosExistentes | Filas EspacioDeTrabajo existentes al corte, separando personales/equipo; membresías no multiplican el espacio. El schema no tiene estado archivado/activo de espacio. |
| proyectos activos/archivados | Proyecto existente con eliminadoEn=null, separado por archivado false/true; **Bandeja excluida** de ambos indicadores principales y contabilizada aparte, con partición explícita por archivado si corresponde. «Activo» aquí es no archivado, no uso reciente. |
| bandejasExistentes | Proyectos esBandejaDeEntrada=true y eliminadoEn=null, sin sumarlos dos veces a proyectos ordinarios. No inferir cantidad ideal desde número de espacios. |
| tareasContables | Solo población RF11 sobre proyectos incluidos: tareas sin subtareas + subtareas; padre con subtareas excluido. Propuesta de alcance global: proyectos no eliminados, con archivados y Bandeja incluidos y desglosados; indicar ese alcance en respuesta. |
| estados / vencidas | Pendiente, en curso y hecha particionan tareasContables; trabajoPendiente=pendientes+enCurso; vencidas es subconjunto, nunca estado/sumando adicional. No usar número de filas Tarea como trabajo total. |
| actividad por ventana | **Fuera del MVP** hasta disponer de evidencia y definición de evento/ventana. No contar actualizadoEn ni ausencia de eventos como actividad0; no estimar uso/ritmo global desde snapshots. |

Metadatos propuestos: `asOf` ISO UTC del reloj BD, `definicionVersion: "global-propuesta-v1"`, población/flags efectivos, `ventana: null` para stock instantáneo; futuros flujos deben devolver `[desdeUTC,hastaUTC)` y cobertura verificable. Un asOf **no es** versión de filas, timestamp de commit o snapshot compartido entre páginas. Elegir/validar consistencia transaccional y límites de volumen antes de prometer un resumen global atómico; fallo no equivale a cero.

**Advertencia horaria esencial:** serializar asOf en UTC NO autoriza cambiar RF15. Hoy vencida se calcula antes del inicio del día **local del servidor**, no antes de asOf ni de medianoche UTC (`CONTRATO_API.md:1044`; `src/dominio/metricas/progreso.ts:18–31`). Ventanas semanales de ritmo sí son UTC. Cualquier modificación requiere ratificación distinta; el diseño global debe declarar ambas semánticas y reutilizar las funciones existentes.

No calcular un «progreso global» promediando porcentajes de proyectos, y menos en cliente. Se recomienda omitirlo en MVP; si se aprueba más adelante, definir población y cociente ponderado de contables en backend, distinto de progreso de un proyecto.

### P-G-08 · Misma fuente para un mismo proyecto

RF22 ya comparte `MetricasService` y `calcularProgreso` con resumen asistente (`src/aplicacion/metricas/metricas.service.ts:10–38`). Repositorio usa corte BD, selección contable y RepeatableRead (`src/infraestructura/repositorios/prisma-metricas.repository.ts:12–56`). Ritmo sigue **COBERTURA_NO_ACREDITADA**; P6 puro no habilita estimaciones.

Cuando una pantalla futura solicite métricas de proyecto, móvil, asistente y administración de espacio deben mostrar **exactamente el objeto RF22 producido por el mismo servicio para esa instantánea**, sin reconstruir cifras. Distintas solicitudes pueden observar cambios; no prometer sincronía temporal universal. Para operador global hará falta un **nuevo ámbito autorizado de servidor** aprobado y probado que reutilice ese servicio/cálculo, con proyección minimizada; hoy el servicio exige membresía. No pasar un usuario miembro ficticio, fabricar membresía, suplantar ni quitar sus comprobaciones para reutilizarlo.

En C cada KPI será estático **SINTÉTICO**. No compararlo con BD/API en ejecución ni mostrar «sincronizado», «tiempo real», «validado RF22» o equivalencia de la demo con móvil/IA. **Coherencia integral móvil/asistente/AdminWeb: NO PROBADA. Asistente real: INACTIVO.** B no cambia B3, cinco herramientas/contratos, RF28/P6,17C o módulo15/adjuntos.

## 6. APIs existentes frente a necesidades nuevas

Prefijo actual `/api/v1`. Estado «existente» significa fuente/backend registrado y contrato, no aceptación web/Android/SQL acreditada en esta sesión.

| API/recurso existente | Reutilización válida | Límite / estado web |
|---|---|---|
| POST /auth/login; GET /perfil; POST /auth/logout | Identidad común, futura consola RF29 con cuenta habitual. | Implementados backend; login/perfil/session UI web **no implementados**. No sesión operadora. |
| GET /espacios; GET /espacios/:id | Espacios del usuario y miRol. | Membresías propias, no directorio global ni lista admin-only automática. |
| POST /espacios/:id/invitaciones; PATCH/DELETE /espacios/:id/miembros/:usuarioId | RF30 de ADMIN actual del espacio. | No conceden grants globales. UI web ausente; no endpoints de gestión global. |
| GET /espacios/:espacioId/proyectos; GET /proyectos/:id | Supervisión dentro de espacios autorizados. | Listado excluye Bandeja por defecto y filtra archivados; detalle/lista pueden contener PII. No proxy global. |
| GET /proyectos/:id/metricas | RF31 desde RF22, misma población y cifras. | Registrado por MetricasModule; requiere membresía. Sin UI web. No sumar porcentajes. |
| PATCH /espacios/:id (asistenteActivo) | Parte activo/inactivo RF08/RF32, ADMIN espacio. | Configuración de límites por espacio no implementada en este DTO/flujo. Default true no activa endpoint IA privado. |
| GET /proyectos/:id/reportes/resumen.csv y .pdf | RF33 desde servicio RF23. | Backend registrado, membresía actual; no descarga global masiva ni pantalla web implementada. |
| GET /proyectos/:id/historial; GET /tareas/:id/historial | Base RF34 de lectura autorizada. | Backend registrado; no diario global de seguridad ni UI web. |
| POST /proyectos/:id/asistente/consultas | Contrato ratificado, frontera interna preparada. | **No registrada/habilitada** en composición productiva. No reutilizar para global ni activar en B/C. |
| /operacion/* | Ninguna hoy. | Requiere nuevo modelo/contrato/backend tras ratificación; no existe controlador, sesión ni grant global real. |

## 7. Borrador de endpoints protegidos de operación — ninguno implementado

**P-G-09**. Namespace candidato `/api/v1/operacion`; nombres/payloads/versiones también pendientes de ratificación. Se documenta aquí, **no se añade a CONTRATO_API.md ni cambia sus estados**. Se elige para estudiar separación de superficies, no seguridad por esconder la URL.

| Método/ruta propuesta | Propósito / permiso | Entrada permitida | Respuesta candidata / minimización |
|---|---|---|---|
| POST /operacion/auth/iniciar | Iniciar autenticación separada, no concede sesión ni grant; preauth rate limit y controles de origen. | `{identificador,contrasena}` únicamente. Nunca rol/capabilities. | 202 `{desafioId,expiraEn,metodoMfa,opcionesMfa}` para flujo válido; challenge corto de un uso y opciones públicas del método, sin credencial operadora. Esquema de opciones dependiente del MFA por ratificar. Respuesta de fallo401 genérica sin revelar grant/cuenta. |
| POST /operacion/auth/verificar-mfa | Completar desafío, grant vigente y MFA exigida. Sin capacidad global derivada del body. | `{desafioId,respuestaMfa}`; esquema exacto/longitudes de respuesta pendiente de método aprobado, no JSON arbitrario de política. | 200 `{operador:{referencia,capacidades},expiraEn}` y Set-Cookie segura de sesión opaca; **no accessToken en JSON**. Revalidar grant antes de emitir. |
| GET /operacion/sesion | Estado de la sesión operadora vigente. | Sin body/query; cookie exclusiva. | 200 `{operador:{referencia,capacidades},expiraEn,mfaVerificada:true}`; sin secretos/PII. |
| POST /operacion/auth/salir | Revocar la sesión actual; sesión/CSRF. No modifica datos del producto. | Sin body/query. | 204 + invalidación persistente y borrado de cookie. No cerrar la sesión móvil por inferencia. |
| GET /operacion/resumen | `plataforma:resumen:leer`. Stock de plataforma según §5. | Sin body/query/reloj de cliente. | 200 `{asOf,definicionVersion,poblacion,ventana:null,totales:{usuariosRegistrados,espaciosExistentes,proyectosActivos,proyectosArchivados,bandejasExistentes,tareasContables,pendientes,enCurso,hechas,trabajoPendiente,vencidas}}`; sin progreso global ni actividad inferida. |
| GET /operacion/usuarios | `plataforma:usuarios:leer-mascarado`. | limite,cursor,referencia exacta opcional; sin q/email/nombre. | 200 lista de `{referencia,emailMascarado,creadoEn,totalEspacios}`; conteos servidor y campos mínimos propuestos, pendientes de ratificar. Sin nombre/passwordHash/tokens. |
| GET /operacion/espacios | `plataforma:espacios:leer-estructura`. | limite,cursor,referencia exacta,esPersonal opcionales. | 200 lista de `{referencia,esPersonal,totalMiembros,totalProyectosOrdinarios,totalBandejas}`. Sin nombre/roster/correos ni activo inventado. |
| GET /operacion/proyectos | `plataforma:proyectos:leer-estructura`. | limite,cursor,espacioReferencia exacta,archivado,esBandejaDeEntrada opcionales. | 200 lista de `{referencia,espacioReferencia,archivado,esBandejaDeEntrada}`; sin texto real/miembros/tareas. Flags y población explícitos. |
| GET /operacion/proyectos/:id/metricas | Capacidad adicional `plataforma:metricas-proyecto:leer`, opcional y bloqueada hasta aprobar ámbito/servicio §5. | Solo id opaco; sin body/query. | 200 objeto RF22 **sin alteraciones** desde mismo servicio, o error sin parciales. No nombre/roster, sin predicciones nuevas. No reutiliza permisos HTTP de /proyectos/:id/metricas. |
| GET /operacion/sistema/estado | `plataforma:salud:leer`. | Sin body/query. | 200 `{asOf,estado,componentes:[{categoria,estado}]}` con enums/categorías aprobados; sin infra/hosts/keys/stacks ni diagnóstico libre. |
| GET /operacion/auditoria | `plataforma:auditoria:leer`, independiente del permiso de directorio. La lectura se audita también. | limite,cursor; filtros allowlist operacion/resultado/desdeUTC/hastaUTC con ventana máxima pendiente. | 200 lista de `{referencia,actorReferencia,ocurridoEn,operacion,scopeMinimo,resultado,requestId}`. Sin payloads, identidades personales ni secretos. |

Listas candidatas: `{datos:[...],meta:{limite,siguienteCursor,asOf,definicionVersion}}`, sin total obligatorio. limite entero1–100, default20; cursor opaco autenticado y ligado a operador/sesión, capacidad, ruta, filtros, límite y corte; reautorizar cada página. Orden fijo documentado por ruta (directorios: creadoEn/id; auditoría: ocurridoEn/id, descendente); campos usados para ordenar no se exponen necesariamente. Corte excluye altas posteriores, **no garantiza snapshot inmutable** entre páginas ni supervivencia de filas borradas. Límite de cursor y ventana de auditoría necesitan cifra ratificada; no implementar hasta cerrar esos detalles.

Errores candidatos con envelope habitual `{statusCode,message,error}` sin contenidos sensibles: 400 extras/shape/filtros/cursor inválidos;401 identidad/sesión/audiencia/MFA inválida, expirada o revocada;403 sesión operadora válida sin capacidad/grant permitido;404 recurso no visible/inexistente indistinguible tras autorización;429 rate limit;503 no se puede acreditar autorización/auditoría/lectura;500 genérico. Ninguna consulta de directorio antes de autenticar/autorización. No revelar diferencias grant/cuenta en preauth. Límites de intentos/MFA/consultas numéricos y política antienumeración requieren diseño/tests, no heredar sin evaluar100/min o5/min actuales. Respuestas y errores de sesión/datos no-store; nunca tokens/secretos en URL/logs.

**Auditar cada lectura y cada intento relevante** conforme §4, incluido requestId en respuesta/registro sin payload. No se propone endpoint público de alta de operador, edición de capacidades, suspensión, delete, exportación masiva, suplantación ni mutación de espacios/cuentas. La autenticación y su diario son controles técnicos, no acciones de administración sobre datos de usuarios.

## 8. C: preparación visual que puede autorizarse sin privilegios

**SAFE SOLO SI se cumplen todos estos puntos.** La factibilidad es estática, no un PASS de implementación futura:

1. Rama de rutas independiente `/demo/plataforma/*` con composición/layout propios, **fuera del árbol de providers auth/query de espacio**. Hoy App envuelve todas las rutas con QueryClientProvider; el frontend deberá garantizar que demo queda fuera de ese provider y de cualquier auth provider futuro, sin cambiar los guards/semántica de las rutas de espacio. Puede compartir Router y primitivas visuales puras; no importar el cliente API/config ni hooks/contextos de sesión.
2. Entrada **«Abrir demostración»**, pública y sin credenciales. No formulario de password falso, usuario operador hardcodeado, cookie simulada ni «iniciar sesión» que aparente provisionamiento o protección real. La demo no necesita autenticación porque no contiene nada privado.
3. Solo fixtures locales **ficticios/sintéticos**, con identificadores demo y dominios `.invalid`; no copias, capturas, nombres ni correos de BD/usuarios reales. Datos estáticos sin fetch/XHR/WebSocket/EventSource/beacon, servicios externos, API real, auth tokens, cookies de sesión, localStorage o sessionStorage. No importar valores de .env como origen de datos. Cargar assets locales de marca no es consumir la API.
4. Marca permanente **«DEMOSTRACIÓN · DATOS SINTÉTICOS · SIN CONEXIÓN A LA API»** en cada página/header y junto a KPI/tablas/estados. No indicar «operador autenticado», «sistema protegido», «datos reales» o «tiempo real». Si hay login de producción presentado, debe permanecer explícitamente **no disponible**, nunca ser la puerta a la demo.
5. Páginas candidatas: layout/navegación, dashboard, usuarios ficticios, espacios ficticios, proyectos ficticios, estado **simulado** y «Seguridad e integración pendientes». Rutas `/demo/plataforma`, `/usuarios`, `/espacios`, `/proyectos`, `/estado`, `/pendientes` bajo ese prefijo. No enlaces funcionales a datos/acciones protegidos. Estados vacíos/error/búsqueda/paginación locales etiquetados demo, sin cálculos de métricas cliente; KPI copiados de fixture, no derivados de porcentajes.
6. Conservar `/` y `/login` actuales y la naturaleza de administración por espacio; no sustituir su significado con global. No existe guard web actual que «apagar»: cualquier guard presente al integrar C deberá permanecer intacto. Un toggle de demo no convierte ADMIN de espacio en operador ni cambia autorización backend.
7. Ruta global funcional distinta de `/demo` **NO disponible** hasta ratificación/endpoints/seguridad. Mostrar límites y enlace documental, no fake access-denied validado con una contraseña ficticia ni «modo operador» reutilizado después.
8. Aceptación de C posterior: revisión de imports/rutas/providers y pruebas locales que acrediten0 llamadas de API,0 lecturas/escrituras de sesión/storage, ausencia de secretos/datos reales y etiquetas en todas las vistas; verificar que las rutas de espacio no cambian y que no hay autorización por fixture/toggle. No invocar backend ni repetir suites móviles. Desarrollo/tests necesitan su delegación autorizada; no se ejecutaron aquí.

**Presentación académica:** explicar verbalmente y en pantalla que es un prototipo navegable con datos sintéticos, no evidencia de seguridad, backend global, MFA, auditoría durable ni coherencia RF22. Un mock de sistema «operativo» sin etiqueta sería engañoso aunque se vea correcto. C no permite nuevas conexiones, exposición de red, despliegue ni reinicios de servicios por inferencia.

## 9. Plan posterior y ratificaciones necesarias

| Gate | Resultado requerido antes de avanzar | No autorizado por B |
|---|---|---|
| G0 · Ratificar arquitectura y alcance | Usuario aprueba explícitamente las decisiones P-G listadas abajo; orquestador registra nuevo alcance coexistente y precedencia sin borrar historia RF29–34. | Activar roles/claims/rutas por una recomendación o por C. |
| G1 · Threat model / seguridad | Modelar escalada horizontal/vertical, audiencia cruzada, XSS/CSRF, robo/fijación de sesión, revocación, MFA/recuperación, CLI/provisionamiento, fuga por logs/cursor/health; diseño de auditoría y matriz de pruebas negativas. | Alta de operador real ni cambios de sesiones actuales. |
| G2 · Contrato/backend/persistencia | Backend consolida contrato nuevo **solo tras aprobación**, con DTOs/errores/capacidades/TTL/paginación completos; diseño de DB si necesario y migraciones offline revisadas. Aplicarlas requiere otra autorización y entorno aislado. | Modificar schema/DB/SQL o CONTRATO_API vigente ahora. |
| G3 · API global protegida solo lectura | Sesión/audiencia/MFA/grants/revocación y auditoría durables; consultas mínimas, cifras backend, limits; pruebas Jest negativas/positivas y aceptación autorizada de persistencia real. | Exponer red o reutilizar token workspace como shortcut. |
| G4 · Integración AdminWeb real | Cliente exclusivamente del contrato aprobado, cookie/CSRF/orígenes, manejo de errores/tardíos/revocación, sin secretos JS; comprobar que rutas demo y workspace permanecen separadas. | Declarar funcional el global usando fixtures. |
| Gate producción | MFA operativa, custodia/provisionamiento offline, revisión PII/retención/logs, auditoría íntegra y fail-closed verificada, límites/monitoreo/recuperación, pruebas de aislamiento bidireccional y autorización expresa de despliegue/exposición. | Desplegar antes de cerrar gates o declarar completada Fase5 con Fase4 abierta. |

Decisiones que requieren respuesta expresa, no un «continuar» genérico:

- **P-G-01:** aceptar o rechazar el nuevo actor independiente y sus capacidades de lectura; si incluye métricas por proyecto, aprobar el ámbito minimizado adicional; ningún comodín/escritura/impersonación.
- **P-G-02:** quién puede aprobar/provisionar/revocar, procedimiento CLI protegido, custodia, recuperación, segregación y revisión de grants.
- **P-G-03:** modelo de identidad/sesión opaca recomendado o alternativa JWT exclusiva; audiencia y aislamiento en ambos sentidos; TTL absoluta/inactividad/rotación y topología cookies/CSRF/orígenes; método y obligatoriedad MFA, enrolamiento/recuperación offline.
- **P-G-04:** módulo/guards/puertos y estrategia de revocación/revalidación; cómo preservar compatibilidad de autenticación móvil sin aceptar credenciales globales accidentalmente.
- **P-G-05:** campos por vista, máscaras y búsquedas permitidas; tratamiento de referencias/fechas correlacionables, responsables/aviso de privacidad y necesidad real de cada dato.
- **P-G-06:** diario de lecturas/inicios/provisión, integridad/custodia/acceso, fail-closed/alertas y retención/purga/backup de auditoría/sesiones/grants. No atribuir plazos a leyes no analizadas.
- **P-G-07/08:** poblaciones/flags, versiones, corte/ventanas/consistencia, inclusión separada de Bandeja/archivados y definición exacta de cada total; no tocar RF22/RF15/ritmo/estimación existentes.
- **P-G-09:** namespace, endpoints/DTOs/errores definitivos, límites/cursores/rate limit/preauth y alcance opcional de métricas; autorización separada para código, pruebas y eventual DB.
- **C separada:** aprobar únicamente la demo aislada con criterios §8, sin convertirla en aprobación G0–G4. Toda exposición de red o ejecución de servicios requiere autorización adicional.

Riesgos principales: confundir intención con ratificación; autoconcederse global desde registro/perfil; aceptar JWT de otra audiencia; revocación solo visual; copiar nombres/contenidos a proyecciones globales; fuga por logs/health/búsquedas; promediar porcentajes/falsear actividad o cobertura; romper scopes actuales para reutilizar RF22; presentar fixtures como producto seguro. Cada riesgo tiene gate explícito arriba; **no está resuelto por este documento**.

## 10. Evidencia y límites de B

- Lectura focal de AGENTS, DERCAS DOCX, adicendum, decisiones/estado/contrato, memorias13/15 completas y búsqueda del tema global actual; inspección estática de todo `AdminWeb/src` y autorización/backend relacionada. No auditoría general repetida.
- Metadatos de versiones instaladas leídos con Node local, sin cargar la aplicación/servidor ni instalar. Extracción DOCX solo en memoria; un primer sondeo de tipo .NET falló por assembly no cargado, luego se cargó `System.IO.Compression.FileSystem` y se leyó el ZIP; ningún DOCX alterado ni permiso eludido.
- **Jest/typecheck/lint/build: NO EJECUTADOS**, por ser estudio documental sin código. No se reclaman pruebas de seguridad, runtime o métricas globales.
- Cero llamadas a API real/IA, conexiones SQL, provisiones/grants, nuevas sesiones/claims, cambios de schema/migraciones, instalaciones, Git, arranques/reinicios/paradas de PostgreSQL/backend/Metro. No se consultaron credenciales, .env privado ni datos de usuarios.
- Única escritura autorizada: `Backend-SamProject/docs/PROPUESTA_ADMINWEB_GLOBAL.md`. Contrato, adicendum y alcance aprobado intactos; documentos de coordinación a cargo del orquestador. Ningún código frontend/AdminWeb/backend modificado.
