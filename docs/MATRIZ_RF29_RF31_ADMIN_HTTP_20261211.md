# RF29 / RF31 — frontera HTTP administrativa por espacio

> **RETIRADO DEL ALCANCE VIGENTE (2026-12-11):** el propietario aprobó retirar
> la consola individual por espacio y conservar únicamente AdminWeb global.
> RF29–RF34 originales quedan **RETIRADOS**, no aprobados ni renumerados.
> Las cuatro rutas descritas abajo ya no se registran en el root de la API.
> Este documento queda exclusivamente como historia recuperable en el padre
> público `b65c9cd`; véase `RETIRO_ADMIN_WORKSPACE_20261211.md`.
> `/operacion` conserva su contrato independiente, sin heredar permisos JWT móviles.

## Estado y coordinación

La regla de edición del tablero impide modificar documentos de orquestación.
El orquestador debe trasladar este contrato a `docs/orquestacion/CONTRATO_API.md`
y registrar la decisión/estado; no se elude el permiso. El agente AdminWeb debe
adoptar estas cuatro rutas: su guard visual anterior no sustituye esta frontera.

## Contrato aditivo exacto para AdminWeb

Base `/api/v1`. Autorización `Authorization: Bearer <JWT habitual>`.
Sin header de tipo de cliente, credencial global, superadmin o MFA nuevos.
Todas las respuestas200 llevan `Cache-Control: private, no-store`.
Sin rutas de escritura nuevas; sin lógica de métricas en el controller/cliente.

| Método/ruta | Query admitida | Respuesta200 |
|---|---|---|
| `GET /admin/espacios` | `page`, `pageSize` | `{datos:Espacio[],meta}`; **solo administrados actuales**, filtrados antes de paginar. Ninguno administrado →403. |
| `GET /admin/espacios/:espacioId` | ninguna | `Espacio` bare, mismo DTO de `GET /espacios/:id`. |
| `GET /admin/espacios/:espacioId/proyectos` | `page`, `pageSize`, `q`, `archivados` | `{datos:Proyecto[],meta}`, mismo caso de uso de listado móvil. |
| `GET /admin/espacios/:espacioId/proyectos/:proyectoId/metricas` | ninguna; tampoco body con campos | DTO bare de `MetricasService.obtener`, idéntico a `GET /proyectos/:id/metricas`. |

Paginación: `page` entero>=1 defecto1; `pageSize` entero1..100 defecto20.
`meta={pagina,tamanoPagina,total,totalPaginas}`. Lista de espacios: personales
primero, luego creadoEn ascendente. Página fuera de rango, habiendo espacios
administrados, entrega200 lista vacía y total real; no403 por página vacía.
Proyectos: `q` busca nombre case-insensitive; `archivados=false` por defecto
excluye archivados; `true` incluye ambos; Bandeja excluida; creadoEn ascendente.
No suma de métricas entre páginas ni agregado de espacio nuevo.

`Espacio={id,nombre,esPersonal,asistenteActivo,miRol,totalMiembros,creadoEn}`;
`miRol` en lista/detalle exitosos es `ADMINISTRADOR`.
`Proyecto={id,nombre,descripcion,fechaInicio,fechaFin,archivado,
esBandejaDeEntrada,espacioId,miembros,progreso,creadoEn,actualizadoEn}`;
`miembros=[{id,nombre,email}]`; fechas ISO, opcionales nullable según DTO vigente.

Ejemplo de métricas (fixture padre + tres hijos;4 filas físicas,3 contables):

```json
{"proyectoId":"<idQA>","calculadoEn":"2026-12-11T15:00:00.000Z","total":3,"hechas":1,"pendientes":1,"enCurso":1,"vencidas":2,"progreso":33.3,"trabajoPendiente":2,"ritmo":{"disponible":false,"motivo":"COBERTURA_NO_ACREDITADA"}}
```

El valor del reloj anterior es **solo ejemplo QA**. En ejecución normal el corte
proviene de PostgreSQL, no de una query del cliente. No hay filtro/período público
de métricas: mismo proyecto sin filtros en ambos clientes; ventana interna de
cuatro semanas cerradas más semana actual. No agregar `desde`, `hasta`,
`periodo`, `estado` ni `calculadoEn`:400 en ambas rutas de métricas.

### Autorización y errores

-401 sin JWT, inválido/caducado/revocado o usuario no válido, antes de acceder a datos.
-403 usuario autenticado **miembro del espacio objetivo pero no ADMIN actual**;
  ejemplo `{statusCode:403,message:"Se requiere el rol de administrador del espacio",error:"Forbidden"}`.
-404 sin membresía en objetivo o espacio inexistente, mismo error
  `{statusCode:404,message:"Espacio no encontrado",error:"Not Found"}`.
-Tras autorización del espacio,404 proyecto inexistente/eliminado/inaccesible o
  perteneciente a otro espacio: `{statusCode:404,message:"Proyecto no encontrado",error:"Not Found"}`.
  Ser ADMIN en otro espacio no concede acceso. Tampoco sirve que un proyecto
  ajeno al path sea visible como miembro de otro espacio.
-400 validación DTO/query desconocida/body de métricas con campos, formato
  estándar `{statusCode:400,message:[...],error:"Bad Request"}`.
-429 conserva límite global de la API en AppModule; QA focal no monta throttler.

Cada request obtiene membresía/rol actuales del repositorio. Claims de rol y
`X-Client: admin` no se usan. La degradación con JWT aún válido bloquea el
siguiente GET administrativo; quitar membresía cambia a404. No se reclama
atomicidad frente a una degradación concurrente a mitad de una petición ya
autorizada: la garantía requerida y probada es revalidación por request.
Los endpoints legítimos móviles siguen admitiendo miembros200.

## Arquitectura y límites de ritmo

`AdminEspaciosController` es thin; `AdminEspaciosService` compone autorización,
los repositorios actuales y los casos de uso `EspaciosService.obtener`,
`ProyectosService.listar`, `MetricasService.obtener`. La lista administrativa
reutiliza puerto de membresías, proyección pública y helper de paginación.
Las métricas no se recalculan, renombradas ni reconstruidas en este módulo.

Ritmo DERCAS: promedio de completadas por semana en últimas4 semanas; menos de
2 semanas históricas o0 completadas impiden estimar. La implementación pública
continúa **COBERTURA_NO_ACREDITADA**, sin emisor durable de evidencia continua.
Abundancia de eventos, edad o frontera no bastan para habilitar disponible:true.
No se publica histograma nuevo, promedio ficticio ni estimación inventada.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
