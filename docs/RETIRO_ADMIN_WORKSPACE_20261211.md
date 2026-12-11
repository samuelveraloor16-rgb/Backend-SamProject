# Retirada de la consola individual por espacio

## Autorización y precedencia

El propietario aprobó expresamente conservar solo AdminWeb global y retirar la
consola individual por espacio. Esta decisión sustituye ese alcance del adicendum
v1.2; no reescribe el DERCAS original, no reutiliza IDs y no equivale a aprobar los
requisitos retirados. No se introduce un superadministrador ni se amplían permisos
globales por tener un rol de administrador de espacio.

| Requisito original | Estado vigente | Capacidad compartida conservada |
|---|---|---|
| RF29 acceso web por JWT/rol de espacio | RETIRADO del alcance, no aprobado | JWT y roles móviles; autenticación global independiente |
| RF30 gestión web de miembros | RETIRADO del alcance, no aprobado | Invitaciones y administración móvil RF06/RF07 |
| RF31 supervisión web por espacio | RETIRADO del alcance, no aprobado | MetricasService, proyectos y RF22; proyecciones globales independientes |
| RF32 configuración web del asistente | RETIRADO del alcance, no aprobado | Casos de uso móviles existentes, sin cambios IA |
| RF33 exportación desde consola individual | RETIRADO del alcance, no aprobado | Reportes móviles RF23 PDF/CSV |
| RF34 historial desde consola individual | RETIRADO del alcance, no aprobado | Consulta móvil de historial existente |

Los demás RF mantienen su estado previo; esta tarea no los declara aprobados.
El contrato global previamente ratificado permanece intacto y separado: cambios
futuros de capacidades globales requieren autorización formal independiente.

## Delta exclusivo de Backend

Se elimina del registro de `AppModule` el controlador y servicio exclusivos
`AdminEspaciosController` y `AdminEspaciosService`. También se retiran sus fuentes,
dos suites específicas y el harness PostgreSQL/wrappers de esa consola, para no
mantener código muerto o una prueba que vuelva a montar la frontera retirada.

Estas rutas dejan de existir y responden404 en la composición probada, con o sin
JWT; no redirigen ni ofrecen un alias hacia la API móvil:

- `GET /api/v1/admin/espacios`
- `GET /api/v1/admin/espacios/:espacioId`
- `GET /api/v1/admin/espacios/:espacioId/proyectos`
- `GET /api/v1/admin/espacios/:espacioId/proyectos/:proyectoId/metricas`

No se retiran repositorios, puertos ni helpers compartidos. `EspaciosService`,
`ProyectosService`, `MetricasService`, `asegurarAdministrador`, paginación y
proyecciones móviles conservan sus usos legítimos. No cambian perfil, miembros,
invitaciones, reportes, historial, fórmulas, conteos, roles, DTOs globales o IA.

`operacion-mvp`, la frontera global preparada y sus entradas estáticas conservan
íntegros autenticación independiente, MFA/TOTP, capacidades, cookies, auditoría,
consultas y barreras de transporte. No se importan en el root móvil para sustituir
la consola retirada. JWT móvil no confiere sesión global.

Recuperación técnica: el padre público `b65c9cdeb0a8dd859c0b0c920834f7758aa3e0cf`
conserva todas las fuentes anteriores. Consultarlo no autoriza reactivarlas. No
se requieren ramas privadas, nuevas migraciones ni restauración de datos.

## Validación acotada y límites

- Cuatro suites móviles focales: **39 pruebas aprobadas**. Nueva prueba Nest en
  memoria usa metadatos del root real sin construir su infraestructura: cuatro
  rutas retiradas404 con/sin JWT; cuatro lecturas móviles401/200 con JWT real;
  DTO de métricas canónico intacto. Servicios de espacios/proyectos y persistencia
  son dobles; esto no acredita PostgreSQL, concurrencia ni aceptación física.
- Nueva regresión global: **6 pruebas aprobadas** con controladores, cookies y
  guard de operación reales; servicios dobles, sin operadores ni credenciales.
  Cinco consultas globales sin cookie siguen401 incluso alegando JWT móvil;
  bootstrap anónimo no obtiene sesión. No se acredita login/MFA operativo real.
- Typecheck y compilación focales desde `src/main.ts` aprobados; ESLint de los
  archivos TypeScript modificados/nuevos aprobado. La compilación va a artefactos
  ignorados de QA, nunca a `dist` operativo.
- Typecheck integral bloqueado por clientes Prisma globales generados ausentes
  del worktree aislado y los errores de inferencia derivados. No se generan ni
  copian clientes como efecto lateral de este retiro.
- Selección de seis casos de una suite global histórica: primero bloqueada por
  esos tipos ausentes; ejecución transpile-only falla en configuración de la
  frontera preparada con `Seguridad no verificable`, antes de las aserciones.
  **No se presenta como regresión global aprobada** ni se corrige ese subsistema
  ajeno al alcance. Fuentes globales idénticas al padre y nueva prueba401 acotada
  son la evidencia disponible.
- La primera carga de la nueva suite root encontró incompatibilidad ESM de
  fontkit/pdfmake. Se aisló únicamente el renderer PDF mediante doble para leer
  metadatos, sin modificar ni probar el renderer productivo.

No hay despliegue ni reinicio. La evidencia histórica identifica esta frontera
como nunca desplegada; la comprobación HTTP anónima de las cuatro rutas contra
el destino local previamente documentado no consiguió conexión. Por tanto no
se afirma un404 observado en la API viva ni un inventario operativo actualizado.
No se inspeccionan secretos, se ejecuta SQL ni se alteran datos, servicios, gates
de egreso IA o contenido de `dist` global. Web global no se inicia por esta tarea.

## Coordinación

El orquestador debe trasladar la nueva precedencia al contrato central y matriz
general, cuyos documentos no están autorizados para edición en esta tarea. La
retirada del cliente individual corresponde al agente Frontend/AdminWeb. Ninguna
evidencia de esta entrega equivale a revisión de esas interfaces ni a cierre de
los requisitos globales independientes.
