# Lectura global ampliada — contrato v3

## Estado y compatibilidad

Implementado en fuente y validado con fixtures exclusivamente sintéticos. **No desplegado** por esta entrega; no se ejecutaron grants, cambios de credenciales/MFA/cookies/CSRF/TLS ni migraciones de producción. El catálogo añade tres capacidades, no las concede. El CHECK SQL correspondiente está preparado, sin aplicar. Un operador sin la capacidad exacta recibe403: UI «Acceso no disponible», sin fallback a JWT móvil, roles de espacio, otro endpoint o demo.

Base `/api/v1/operacion`. Todas las lecturas siguientes son **GET sin body**. `version=3` es opt-in; omitir versión conserva stock-v1 y `version=2` conserva exactamente sus campos y permisos. No se resucitan rutas administrativas workspace retiradas ni se implementan escrituras globales. La consola mantiene Inicio / Usuarios / Sistema; espacios, integrantes, proyectos y tareas son navegación hija bajo demanda.

## Rutas y capacidades exactas

| GET con `version=3` | Capacidad | Filtros |
|---|---|---|
| `/resumen` | `plataforma:resumen:leer-indicadores-v2` | Ninguno |
| `/usuarios` | `plataforma:usuarios:leer-directorio-v2` | `referencia`, `nombre`, `correo` |
| `/espacios` | `plataforma:espacios:leer-directorio-v2` | `referencia`, `nombre`, `tipo=PERSONAL\|EQUIPO`, `usuarioReferencia` |
| `/proyectos` | `plataforma:proyectos:leer-metricas-v2` | `referencia`, `nombre`, `estado=ACTIVO\|ARCHIVADO`, `espacioReferencia` |
| `/sistema/estado` | `plataforma:salud:leer-v2` | Ninguno |
| `/integrantes` **nueva** | `plataforma:espacios:leer-integrantes-v3` **nueva** | `espacioReferencia` obligatorio, `referencia` de usuario opcional |
| `/tareas` **nueva** | `plataforma:proyectos:leer-tareas-v3` **nueva** | `proyectoReferencia` obligatorio; `referencia` de tarea, `tareaPadreReferencia`, `nivel=RAIZ\|SUBTAREA`, `estado=PENDIENTE\|EN_CURSO\|HECHA` opcionales |
| `/sistema/consumo-ia` **nueva** | `plataforma:ia:leer-consumo-agregado-v3` **nueva** | Ninguno |

Las capacidades v2 existentes se reutilizan para los mismos recursos; v3 añade estado explícitamente desconocido, fechas de proyecto y cantidades físicas autorizadas. **No** habilitan integrantes/PII ajena, contenido de tareas ni ledger IA: cada uno exige su capacidad nueva independiente. No hay grants implícitos por seleccionar usuario/espacio/proyecto. La sesión v2 existente descubre el catálogo vigente; no se cambia autenticación ni renovación explícita de inactividad. El frontend debe reconocer el catálogo nuevo antes de otorgar capacidades operativas.

Directorios admiten también `limite` decimal1–100/default20 y `cursor`. Rutas nuevas requieren exclusivamente `version=3`; omitida/v2→400, no equivalencia implícita. Filtros AND. Para nombre/correo se mantienen normalización NFC/trim/minúsculas, búsquedas case-insensitive con `%`, `_`, `\` literales, cotas120/320 y rechazo de controles. Referencias≤1024, cursor≤4096. Parámetros extra/repetidos/arrays/tipos incorrectos y enums inválidos→400. Referencias opacas de categoría incorrecta o ilegibles→400; válidas sin relación/coincidencia→200 vacío, nunca escaneo alternativo.

## Respuestas exactas

Los directorios devuelven `{datos:Fila[],meta:{limite,siguienteCursor,asOf,definicionVersion:'global-lectura-v3',total}}`. `total` es COUNT del conjunto filtrado antes del cursor, no longitud de página. Cero resultados→`datos:[]`, `total:0`. Detalles por referencia conservan este envelope, no objeto singular. Fechas ISO UTC; opcionales sin valor→null.

- **Usuario:** campos v2 `referencia,nombre,correo,fechaRegistro,cantidadEspacios` más `estadoCuenta:{disponibilidad:'NO_DISPONIBLE',motivo:'SIN_CAMPO_PERSISTIDO'}`. No existe columna de estado de usuario: no inferir «activo» porque existe, tiene membresías o ha iniciado sesión. Cantidad disponible de espacios cuenta membresías reales únicas del usuario. No se expone información de credenciales ni factores.
- **Integrante:** exactamente la misma fila Usuario v3, seleccionado por membresía real del espacio obligatorio. No añade roles, estado inferido o pertenencia directa a proyecto. Tener capacidad de usuarios no concede esta consulta.
- **Espacio:** campos v2 `referencia,nombre,tipo,fechaCreacion,miembros,proyectos,bandejas` más `propiedad:{disponibilidad:'NO_DISPONIBLE',motivo:'SIN_CREADOR_PERSISTIDO'}` y `proyectosPorEstado:{activos,archivados}`. Los proyectos ordinarios excluyen Bandejas y eliminados. Archivados incluidos, separados explícitamente. `tipo:PERSONAL` es clasificación persistida, no prueba de creador/exclusividad; puede tener varios miembros. «Sus espacios» significa **participación real**, no propiedad.
- **Proyecto:** campos v2 `referencia,nombre,espacio:{referencia,nombre},estado,esBandejaDeEntrada,cantidadTareas,progreso,tareas:{pendientes,enCurso,hechas,vencidas}` más `fechaInicio,fechaFin,filasTareas:{raices,subtareas,totalFisicas}`. Estado es archivado/activo persistido; no inferir finalización por progreso100. No descripción, miembros de proyecto, comentarios o archivos.
- **Tarea:** `{referencia,titulo,estado,fechaLimite,tareaPadreReferencia:string|null,cantidadSubtareas:number}`. No IDs internos, descripciones, responsables/PII, comentarios, prompts ni archivos. `tareaPadreReferencia` usa categoría TAREA. Selección por proyecto no eliminado obligatoria, incluidos archivados/Bandejas; no hereda autoridad móvil. Padre ajeno combinado con proyecto→vacío. Detalle/subtareas se obtienen en este mismo directorio, no precargar todas las tareas.

**Resumen:** mismo objeto v2, con `definicionVersion:'global-lectura-v3'` y un único campo adicional `filasTareas:{raices,subtareas,totalFisicas}`. Mantiene `asOf`, `totales:{usuarios,espacios,proyectos,bandejas,tareasContables}` y `distribuciones:{espacios:{personales,equipo},proyectos:{activos,archivados},tareas:{pendientes,enCurso,hechas,vencidas}}`.

Población: usuarios COUNT tabla, espacios por fila única sin multiplicar por membresías, proyectos no eliminados contados una vez en su espacio. Ordinarios activos/archivados separados de Bandejas. Tareas de proyectos no eliminados incluyen archivados/Bandejas: `raices` tiene padre null, `subtareas` padre no null, `totalFisicas` suma ambas particiones. **No sumar** `tareasContables` a filas físicas. Métricas RF11/RF22 usan hojas: tareas sin subtareas + subtareas hoja; el padre no se cuenta doble. `cantidadTareas` y progreso siguen `leerTareasContables` / `resumenContableGlobal` / `calcularProgreso`, igual que panel/asistente. Vencidas se solapa con estados, no cuarto estado sumable. No nueva fórmula de ritmo/estimación ni conteos cliente.

**Salud:** igual v2 con versión `global-lectura-v3`: `{asOf,definicionVersion,componentes:[{componente:'API'|'PERSISTENCIA'|'AUDITORIA',disponibilidad:'DISPONIBLE',ultimaComprobacion}]}`. Acredita petición actual PostgreSQL/auditoría final, no uptime histórico ni SMTP/S3/push/proveedor IA. Sin probes externos o invocación IA.

**Consumo IA:** `{asOf,definicionVersion:'global-consumo-ledger-v1',fuente:'asistente_reservas_local',periodo:'HISTORIAL_PERSISTIDO_HASTA_CORTE',registros,finalizadas,sinConfirmar,finalizadasSinUso,tokensConfirmados:{entrada,salida},costo:{disponibilidad:'NO_DISPONIBLE',motivo:'SIN_LEDGER_MONETARIO'}}`.

Los cuatro conteos y ambos tokens son **strings decimales** exactos, no number flotante. `registros` cuenta todas las reservas persistidas hasta corte, incluidas canceladas si existen; `finalizadas` solo FINALIZADA; `sinConfirmar` RESERVADA/INCIERTA; `finalizadasSinUso` finalizadas con algún usage ausente. Tokens SUM solo finalizadas con input/output ambos registrados. No equiparar reservas con llamadas de proveedor, personas, facturas o consultas exitosas. No sumar contadores entre sí como partición exhaustiva. No leer/contar tablas de tokens por usuario y global juntas (duplicaría uso). Ledger vacío real puede devolver0; ledger ausente/ilegible→503, **no ceros sintéticos**. Cobertura es únicamente historial persistido, no estimación desde instalación. Usa misma fuente que analytics de consumo local existente, sin importar sus servicios de admisión/cuotas/proveedor. No costos calculados de tokens, no tarifas ficticias, no consultas proveedor ni cambios IA.

## Protección, corte y errores

Cookies operadoras/MFA/transporte same-origin existentes, sin JWT móvil. Cada ruta llama a `conLectura`: capacidad exacta antes de negocio y de nuevo al final, cuota compartida50/min/operador y auditoría confirmada antes de liberar. GET no renueva sesión. Sin permisos operativos nuevos sobre cuentas existentes.

Snapshot RepeatableRead por petición; reloj PostgreSQL. Cursores AEAD existentes `gq2`, vinculación explícita `version:3`, ruta/capacidad/actor/sesión/filtros normalizados/límite/corte/posición; no intercambiables con v1/v2. TTL15min. Mantener filtros/padre/límite entre páginas; cambio/manipulación/vencimiento→400. `asOf` conserva corte inicial de directorio, no congela modificaciones/borrados entre peticiones; `total` corresponde al snapshot actual de esa página. No prometer totales históricos inmutables ni progreso de la hora de la primera página. Todas las estadísticas de cada respuesta comparten transacción/reloj; salud usa la muestra actual.

Errores históricos sanitizados `{statusCode,message,error}` sin ecos:400 entrada/cursor,401 sesión/MFA no vigente,403 capacidad/transporte,429 cuota con Retry-After,503 dependencia/autoridad/auditoría no verificable. No parciales ni fixtures de fallback. Cualquier fila privada o dato no allowlisted queda fuera de serialización. No contenidos de archivos/conversaciones/prompts/keys/password/hash/token.

## Fuentes y QA

Evidencia final y límites: [QA_LECTURA_GLOBAL_V3.md](QA_LECTURA_GLOBAL_V3.md),178 pruebas focales PASS (4 PostgreSQL aislado,174 offline), build/typecheck/lint focal PASS. No acreditan despliegue o login del operador real.

- Existía: `src/operacion-mvp/aplicacion/consultas-v2.ts`, `consultas-mvp.service.ts`, `interfaces/consultas-mvp.controller.ts`, navegación por referencias/filtros de membresía, cinco GET v1/v2, sesión/MFA, métricas canónicas y salud real.
- Nuevo: rama opt-in v3 en esos puertos/consultas, `aplicacion/lecturas-ampliadas.ts`, tres GET de solo lectura, catálogo15, selección mínima `prisma/operacion-mvp.prisma` y CHECK preparado `prisma/migrations/20261211230000_capacidades_lectura_global_v3/migration.sql`. Proyección Prisma no es DDL de negocio: **no aplicar migrate/db push con ese esquema**.
- Pruebas: `lecturas-ampliadas.spec.ts`, `lectura-v3-pg.spec.ts`; además regresiones v2/cursor/seguridad/CLI/progreso. Fixture PG opt-in crea/elimina solo esquema sintético propio, con guard de host/puerto/identidad configurado; nunca copia datos reales ni crea operadores reales. La prueba PG directa acredita consultas, no login legítimo del usuario ni aceptación de UI autenticada.
- No desplegar hasta verificar configuración/TLS vigente, generación de cliente aislado y autorización separada de CHECK/grants. No se modifican servicios móviles activos ni cliente/AdminWeb en esta entrega.
