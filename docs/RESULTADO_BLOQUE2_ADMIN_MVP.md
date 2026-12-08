# Bloque 2 administrativo MVP — resultado verificado

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

2026-12-07, verificación final <HORA_OPERATIVA_OMITIDA>–<HORA_OPERATIVA_OMITIDA> UTC. **Cinco lecturas habilitadas y verificadas contra PostgreSQL real por HTTPS.** Sin bloque 3, frontend, Git, instalaciones ni migraciones. Laboratorio y bloqueo503 legado no habilitados ni retirados.

## Entrega

- Nuevos: `src/operacion-mvp/aplicacion/consultas-mvp.service.ts`, `interfaces/consultas-mvp.controller.ts`, `infraestructura/claves-consultas.ts`, `consultas.spec.ts`.
- Adaptados: `aplicacion/operacion-mvp.service.ts` (autorización final/cuota/diario), `dominio/persistencia-operacion.port.ts`, `operacion.module.ts`, `infraestructura/prisma-operacion.service.ts` (comentario), `funcional.spec.ts` (expectativas401 y URL QA configurable tras cambio de red).
- `prisma/operacion-mvp.prisma`: proyecciones mínimas de cuatro tablas existentes; cliente **aislado** generado y dist administrativo recompilado. **Sin DDL ni regenerar cliente móvil.**
- Reutilizados `ConsultasGlobales` y `PrismaConsultasOperacionGlobal` para resumen/usuarios/espacios. Extensión aditiva de tipos en `src/dominio/puertos/consultas-operacion-global.port.ts` y del propósito PROYECTO en `src/infraestructura/operacion-global/proteccion-consultas-global.ts`; sin componer auth/gates del laboratorio.
- Scripts de mantenimiento: `scripts/operacion-mvp-{servicio.ps1,conteos.cjs,tls.cjs,revisar-operadores.cjs}`. Contrato actualizado únicamente mediante nota MVP acotada en `../docs/orquestacion/CONTRATO_API.md`.

Capacidad específica revalidada por lectura/página, autoridad persistente con lock de operador compartido con CLI, sesión/MFA/versiones/tiempos y cuota **50/min/operador agregada entre rutas**. Proyecciones de negocio en RepeatableRead separado; revalidación y auditoría confirmadas en transacción administrativa antes de devolver el resultado. GET no renueva actividad. No se promete atomicidad BD/red ni snapshot universal entre páginas. Negocio: exclusivamente SELECT; escrituras solo técnicas.

Raíz nueva `consultas.key` fuera del repositorio en `~/.samproject-operacion-mvp/claves`, independiente de auth y laboratorio; AES256GCM/HKDF por cursor y categoría de referencia. Sin gates, epoch, reservas nonce ni protocolo T1/T2/T3.

## API disponible para el futuro bloque 3

Base **`https://localhost:8443/api/v1/operacion`**, TLS directo Nest loopback. Cookies operadoras opacas/MFA, **no JWT** ni ADMIN de espacio. Mismos Host/Origin/Fetch Metadata exactos del bloque1 y no-store. GET sin Origin solo con Metadata completa same-origin. No CORS hacia Vite5173: el futuro cliente real requiere mismo origen; hoy8443 sirve API, no interfaz.

| GET | Capacidad | Respuesta200 |
|---|---|---|
| `/resumen` | `plataforma:resumen:leer` | `{asOf,definicionVersion:"global-stock-v1",poblacion,ventana:null,totales}`. Totales: `usuariosRegistrados`, `espaciosExistentes`, `espaciosPersonales`, `espaciosEquipo`, `proyectosActivos`, `proyectosArchivados`, `bandejasExistentes`, `bandejasActivas`, `bandejasArchivadas`. Ordinarios no eliminados separados de Bandeja; no tareas/métricasRF22. |
| `/usuarios` | `plataforma:usuarios:leer-mascarado` | Página de `{referencia,emailMascarado:"***@***",totalEspacios}`. Sin nombre, email original, password/tokenVersion/contactos. El adaptador compatible lee email únicamente para aplicar la máscara total; no lo devuelve ni registra. |
| `/espacios` | `plataforma:espacios:leer-estructura` | Página de `{referencia,esPersonal,totalMiembros,totalProyectosOrdinarios,totalBandejas}`. Sin nombres/contenidos. |
| `/proyectos` | `plataforma:proyectos:leer-estructura` | Página de `{referencia,espacioReferencia,archivado,esBandejaDeEntrada}`. No eliminados; incluye archivados y Bandejas identificadas. Sin nombres, descripciones, miembros, tareas ni métricas. |
| `/sistema/estado` | `plataforma:salud:leer` | `{asOf,componentes:[{componente:"API",estado:"DISPONIBLE"},{componente:"PERSISTENCIA",estado:"DISPONIBLE"},{componente:"AUDITORIA",estado:"DISPONIBLE"}]}`. Acredita esta petición/commit; no es monitor histórico ni prueba SMTP/S3/IA. Sin topología/versiones/rutas/env. |

Página: `{datos:[...],meta:{limite,siguienteCursor:string|null,asOf,definicionVersion:"global-stock-v1"}}`. Directorios aceptan solo `limite` (20 por defecto;1–100), `cursor` y `referencia` exacta opaca de su categoría; espacios admite además `esPersonal=true|false`. Resumen/salud sin filtros. Sin búsquedas por PII, rutas de detalle ni nuevas escrituras. Referencias aleatorizadas, no IDs internos ni promesa de estabilidad. Filtro sin coincidencias devuelve página vacía200.

Cursor cifrado15min ligado a operador, referencia técnica de sesión, capacidad, ruta, filtros, límite, corte y posición; repetir esos parámetros al paginar. Cada página reautoriza. No modificar/decodificar desde cliente. Filtros desconocidos/duplicados ambiguos, límite inválido, referencia/cursor inválidos, cursor manipulado/cruzado/vencido:400.

Errores `{statusCode,message,error}` sanitizados:401 sin sesión válida;403 sesión válida sin capacidad o transporte rechazado;429 cuota con Retry-After;503 si consulta/autoridad/diario no verificables, **sin datos parciales ni ceros/fixtures**. Autenticación técnica del bloque1 conservada: bootstrap401, iniciar202, MFA200 y salir204.

## Pruebas ejecutadas al retomar

1. `OPERACION_MVP_INTEGRATION=1` + Jest `src/operacion-mvp/consultas.spec.ts`: **6/6 PASS**. HTTPS real con CA explícita, hostnamelocalhost y `rejectUnauthorized:true`; login202/MFA200 reales. CincoGET200/proyecciones mínimas, stock contrastado con PG sin duplicar Bandeja, cinco401 y cinco403 con sesiones válidas sin la capacidad correspondiente; páginas, filtro por referencia, límites/campos inválidos, cursor manipulado/cruzado entre rutas/vencido400; revocación real401; diario de cinco lecturas confirmado; 50 lecturas repartidas entre rutas200 y siguiente429. Diez operadores QA, todos revocados al terminar; sesiones QA sin revocar0.
2. Jest `funcional.spec.ts -t 'origen/CSRF/Metadata/Host/JWT'`, `OPERACION_MVP_QA_API=http://<IP_LAN_LOCAL>:3007/api/v1`: **1 PASS,7 omitidas deliberadamente**. JWT reales QA válidos en API móvil, ADMINISTRADOR de espacio acreditado, rechazados401 por las cinco consultas globales. CSRF/Origin/Metadata/Host inválidos rechazados. Un operador QA adicional revocado en cierre.
3. Fallo de **auditoría final inyectado con Jest**, usando servicio/UoW y PG reales:503 sin liberar respuesta. **No se provocó fallo físico de disco/PG ni se cambiaron roles/permisos.**
4. Compilación aislada administrativa, `tsc --noEmit --incremental false` y ESLint focal: PASS. No suite exhaustiva ni segunda migración.

Evidencia sanitizada local: `.expo-go-sandbox-b679e217/operacion-mvp-bloque2-{antes,despues,evidencia,tls,operadores}.json`; prueba JWT en `operacion-mvp-http-evidencia.json`. La última inspección de operadores sustituye ese archivo de estado, no el diario.

## Conteos y operadores

| Negocio | Antes02:<HORA_OPERATIVA_OMITIDA> | Después02:<HORA_OPERATIVA_OMITIDA> |
|---|---:|---:|
| Usuarios |5|5|
| Espacios |9|9|
| Proyectos |14|14|
| Tareas |13|13|
| Membresías |9|9|
| Registro de cambios |128|128|

Identidad PG validada por cliente:127.0.0.1:55432/samproject_expo/OID<OID_LOCAL>/systemid<IDENTIDAD_CLUSTER_LOCAL>. **Cero mutaciones de negocio.**

Revisión previa encontró **una cuenta QA residual** sin revocar: ID técnico `8db21d59-7283-471f-b73b-2eb0349c76e0`, sin sesiones no revocadas. Se acreditó por prefijo QA+UUID, referencias de autorización exactas de prueba y evento `OPERADOR_PREPARADO` con actor pseudónimo verificado; revocada mediante `AdministracionOperacion.revocar`, sin borrar diario ni tocar cuentas finales. Al cierre de las pruebas nuevas: operadores sin revocar0; candidatos QA pendientes0. No revocación indiscriminada.

## TLS y mantenimiento

Certificado localhost renovado **2026-12-07 <HORA_OPERATIVA_OMITIDA> → 2026-12-07 <HORA_OPERATIVA_OMITIDA>**, SAN `DNS:localhost`. Caddy renovó normalmente por antigüedad; **no fue necesario forzar ni mover leaf**. SHA256 del archivo CA raíz antes/después idéntico: `4B712BD57482D9B24311FF91D900C87ADB1A206DC573B942C637C913F516C7B8`. Cadena/hostname acreditados por las conexiones HTTPS de las pruebas; Caddy temporal detenido,0 instancias renovadoras al cierre.

Desde `Backend-SamProject/`, mantenimiento autorizado:

```powershell
node node_modules/typescript/bin/tsc -p tsconfig.operacion-mvp.json # solo si cambió código
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/operacion-mvp-servicio.ps1 -Renovar
node scripts/operacion-mvp-tls.cjs
```

El launcher verifica identidad del listener8443 antes de detener exclusivamente la instancia administrativa, ejecuta el binario privado existente con `scripts/Caddyfile.operacion-renovar` y `skip_install_trust`, detiene ese Caddy temporal, valida vigencia/SAN y arranca Nest con el certificado cargado. No toca PG/backend/Metro/Vite. **No hay renovación automática de Nest**: ejecutar mantenimiento y recarga antes de14:<HORA_OPERATIVA_OMITIDA>; si no corresponde renovar todavía, Caddy puede conservar el leaf y el script informa sus fechas, no promete renovación. Parada administrativa Windows mediante mecanismo del launcher, sin afirmar garantía de hooks graceful. Claves/CA privadas no se imprimen ni instalan en Windows/Chrome.

## Servicios dejados activos y límites

| Servicio | Listener real | PID final |
|---|---|---:|
| PostgreSQL sandbox |127.0.0.1:55432|11976|
| Backend móvil existente |<IP_LAN_LOCAL>:3007|7384|
| Metro existente |*:8081|2140|
| Vite existente |127.0.0.1:5173|13348|
| Administración MVP |127.0.0.1:8443, URLhttps://localhost:8443|14908|

Sin reiniciar los cuatro servicios existentes. No regresión real: espacios móviles sin JWT401; login QA y espacios con JWT200 en prueba focal; Metro/status200; Vite/login200. Módulo de configuración servido por Vite200 confirma API compartida `http://<IP_LAN_LOCAL>:3007/api/v1`. No se modificó código cliente ni se afirma QA manual de navegador.

**Ninguna de las cinco rutas permanece503 incondicional** en la composición MVP; conservan503 cerrado ante fallo real. Laboratorio/503 legado intactos. Chrome/confianza CA y cliente real same-origin quedan pendientes del bloque3; sin UI8443 ni nueva cuenta definitiva, no hay login administrativo final que entregar. Sin aceptación productiva/RF globales adicionales, métricasRF22 globales ni certificación especializada de durabilidad/restore. El orquestador mantiene ESTADO/DECISIONES.
