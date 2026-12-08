# Jerarquía global bajo demanda — backend, 2026-12-07

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

## Cambio mínimo publicado

Se añade **solo** `usuarioReferencia` a `GET /api/v1/operacion/espacios?version=2`. Referencia cifrada USUARIO≤1024; relación BD real `membresias.some.usuarioId`, combinada con AND con `referencia`, `nombre`, `tipo` y paginación existentes. No se infiere propiedad ni se busca por correo. Capacidad exacta existente: `plataforma:espacios:leer-directorio-v2`; no concede usuarios/PII, proyectos ni capacidades por espacio. Este filtro estructural está autorizado por la petición; no añade campos ni contenido privado a la proyección lectora vigente. No hubo nuevos endpoints, capacidades, grants, DDL o datos de producto.

Contrato actualizado: `../../docs/orquestacion/CONTRATO_API.md`, sección «Navegación jerárquica bajo demanda». Sin cambios en v1 ni en los envelopes v2. Todas las referencias se validan por categoría. Válida sin relación/coincidencia:200 `{datos:[],meta:...}`; ilegible/categoría ajena/entrada incorrecta/filtro fuera de ruta/cursor cambiado:400. Sin sesión401, sin capacidad403, cuota429, fallo cerrado503, envelopes históricos intactos. El nuevo filtro queda ligado criptográficamente al cursor existente junto con sesión/ruta/capacidad/resto de filtros/límite/corte.

## Guía inmediata frontend (no implementado aquí)

Base `/api/v1/operacion`, siempre GET, `version=2` y cookie/MFA vigentes. Menú Inicio/Usuarios/Sistema; no precargar directorios desde Inicio:

1. Inicio: `/resumen?version=2`, capacidad `plataforma:resumen:leer-indicadores-v2`.
2. Usuarios: `/usuarios?version=2&limite=20`; búsqueda `nombre`/`correo`, capacidad `plataforma:usuarios:leer-directorio-v2`.
3. Detalle: `/usuarios?version=2&referencia=<USUARIO>`; usar cero/uno de `datos`, no nuevo shape.
4. Sus espacios al abrir: `/espacios?version=2&usuarioReferencia=<USUARIO>&limite=20`; búsqueda opcional `nombre`/`tipo=PERSONAL|EQUIPO`, capacidad espacios v2 indicada arriba.
5. Detalle contextual espacio: `/espacios?version=2&referencia=<ESPACIO>&usuarioReferencia=<USUARIO>`.
6. Proyectos al abrir espacio: `/proyectos?version=2&espacioReferencia=<ESPACIO>&limite=20`; búsqueda opcional `nombre`/`estado=ACTIVO|ARCHIVADO`, capacidad `plataforma:proyectos:leer-metricas-v2`.
7. Detalle contextual proyecto: `/proyectos?version=2&referencia=<PROYECTO>&espacioReferencia=<ESPACIO>`.
8. Sistema: `/sistema/estado?version=2`, capacidad `plataforma:salud:leer-v2`.

Usar URLSearchParams para referencias/cursor; conservar filtros/límite al paginar. Query keys incluyen padre/referencia/filtros/límite; al cambiar padre/búsqueda/límite reiniciar cursor. Consultas hijas habilitadas únicamente con selección y capacidad. Breadcrumbs/retorno guardan contexto y estado de página; no reconstruir relaciones desde todos los registros, ni por email. No autoagregar permisos ni usar rutas móviles como fallback. La UI debe distinguir403 de200 vacío.

## Límites de detalle

Detalle significa **misma proyección autorizada**, filtrada por referencia. Usuario ya publica nombre/correo/fechaRegistro/cantidadEspacios exclusivamente con capacidad usuarios v2; no se añade otra PII. Espacio mantiene nombre/tipo/fechaCreacion/conteos; proyecto mantiene nombre/espacio/estado/bandeja/conteo/progreso/desglose agregado. No roles/listas de miembros, descripciones, fechas de proyecto, tareas privadas, comentarios, adjuntos, credenciales ni secretos. No ritmo/estimación nuevos. Si diseño requiere esos campos adicionales, requiere autorización/contrato separado, no ampliar silenciosamente estas capacidades. «Sus espacios» significa membresía actual, no propietario; «proyectos del espacio» no implica que el usuario sea miembro directo de cada proyecto. Autoridad global independiente de RF29–34. Inicio no calcula métricas en cliente.

## Evidencia ejecutada

- `node scripts/apply-capacidades-v2.cjs --check`: solo comprobación, identidad confirmada `127.0.0.1:55432`, `samproject_expo`, OID<OID_LOCAL>, system_identifier<IDENTIDAD_CLUSTER_LOCAL>, DATA sandbox existente. Sin apply/migraciones.
- Build aislado y typecheck `tsconfig.operacion-mvp.json`: PASS. ESLint focal de los tres TS modificados: PASS.
- `OPERACION_MVP_INTEGRATION=1`, Jest `consultas.spec.ts` + `consultas-v2.spec.ts`: **2 suites /27 pruebas PASS,0 omitidas** (9 pruebas HTTPS/PG reales,18 focales con dominio/dobles/entrada). La primera ejecución detectó errores TypeScript en pruebas; corregidos antes de la ejecución final verde.
- Caso nuevo HTTPS consulta usuario existente por referencia; compara todas sus páginas de espacios límite1 con membresías BD, detalle espacio AND usuario, proyectos del espacio y detalle proyecto/proyección, referencia inexistente200 vacía, categoría incorrecta400, cambio/eliminación del filtro con cursor400 cuando existe segunda página, v1 rechaza nuevo filtro400, ausencia capacidad403 y anónimo401. Sin semillas ni datos ficticios de negocio. Unidad adicional prueba AND, query `some`, take límite+1 y vinculación del cursor sin depender de cantidad de membresías reales.
- Reutilizado arnés técnico existente: operadores aislados, credenciales efímeras no impresas, HTTPS CA explícita con validación activa, revocación al cierre y verificaciones cero operadores/sesiones/factores activos. Huella de cuenta/capacidades/factores de `operador-custodio-fixture` intacta. No se tocó contraseña/TOTP/grants del usuario.
- Reinicio **solo8443** necesario para publicar código: dueño anterior10576 verificado node/ruta/loopback y launcher `scripts/operacion-mvp-servicio.ps1` existente. Nuevo PID<PID_LOCAL> activo. TLS localhost válido hasta8dic02:<HORA_OPERATIVA_OMITIDA>, sin renovación/instalaciónCA.
- Listeners finales intactos: PG<PID_LOCAL>/PID<PID_LOCAL>, móvil3007/PID<PID_LOCAL>, Metro8081/PID<PID_LOCAL>, Vite5173/PID<PID_LOCAL>; HTTPS8443/PID<PID_LOCAL> activo.

No se editaron frontend/diseño ni se hicieron commits/push/instalaciones. Falta la implementación frontend y su QA de navegación; estas pruebas no acreditan interacción visual ni coherencia manual simultánea de tres clientes.
