# RF27 — Corrección mínima del detalle de proyecto

## Alcance y compatibilidad

Autorización limitada: alinear exclusivamente `GET /api/v1/proyectos/:id` con la exclusión de proyectos eliminados del lector de acceso del asistente. Leídos agents.md, DERCAS v1.1 (DOCX), adicendum v1.2, CONTRATO_API, DECISIONES, ESTADO y memorias de contexto, alcance AdminWeb y bloqueo RF27.

Revisión ANTES de cambiar: `buscarPorId` alimenta `exigirProyecto`/`exigirProyectoVisible` (edición, archivo, borrado y progreso) y múltiples lecturas de TareasService (detalle, creación, movimiento y guardas). No es seguro añadirle un filtro global en este bloque. `ProyectosService.obtener` solo tiene como consumidor productivo el detalle del controlador.

Solución mínima: ampliar el puerto interno ProyectoRepository con `buscarDetalleVisible(id, usuarioId)` y añadir su implementación al adaptador ya registrado. Únicamente `ProyectosService.obtener` la invoca. No hay nuevos tokens, módulos, providers ni rutas públicas. No se modificó `buscarPorId`, las guardas compartidas ni operaciones de escritura/borrado.

Filtro Prisma real de la consulta dedicada:

```ts
{ id, eliminadoEn: null, espacio: { membresias: { some: { usuarioId } } } }
```

El filtro exige membresía actual del espacio, no rol administrador ni ProyectoMiembro. No filtra archivados ni Bandeja; no comprueba asistenteActivo (desactivar asistente no debe bloquear el resto de API). Conserva include de miembros, mapeo público y cálculo RF11 existentes. No modifica RF22 ni fórmulas.

Inexistente, ajeno y eliminado producen exactamente la misma excepción/respuesta genérica 404 (`Proyecto no encontrado`, `Not Found`), sin consultar progreso. Antes el ajeno podía recibir el mensaje `Espacio no encontrado` de la guarda compartida; se normaliza SOLO este GET para eliminar esa distinción. No cambia código, envelope, ruta ni payload de éxito ratificados; contrato/ESTADO/DECISIONES no editados, su anotación corresponde al orquestador. JWT, filtro global y throttler intactos.

## Archivos

Modificados:
- `src/dominio/puertos/proyecto.repository.ts`: método interno dedicado obligatorio.
- `src/infraestructura/repositorios/prisma-proyecto.repository.ts`: implementación dedicada, sin alterar métodos previos.
- `src/aplicacion/proyectos/proyectos.service.ts`: solo cuerpo de `obtener`.
- `src/aplicacion/proyectos/proyectos.service.spec.ts` y `src/aplicacion/tareas/tareas.service.spec.ts`: una propiedad `jest.fn()` nueva en cada doble tipado para mantener compilación del puerto; sin cambiar casos/assertions ni ejecutar esas suites.

Nuevos:
- `src/infraestructura/repositorios/proyecto-detalle-visible-rf27.spec.ts`.
- Este informe.

## Validación ejecutada

Desde `Backend-SamProject`, comandos directos (sin lifecycle npm/ensure-pg):

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js src/dominio/puertos/proyecto.repository.ts src/infraestructura/repositorios/prisma-proyecto.repository.ts src/aplicacion/proyectos/proyectos.service.ts src/aplicacion/proyectos/proyectos.service.spec.ts src/aplicacion/tareas/tareas.service.spec.ts src/infraestructura/repositorios/proyecto-detalle-visible-rf27.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/infraestructura/repositorios/proyecto-detalle-visible-rf27.spec.ts
```

Resultados: typecheck exit0; ESLint exit0 sin salida; Jest **17/17 PASS, 1 suite**, 16.002 s. Ninguna suite anterior/global ejecutada.

La suite nueva compone controlador, servicio y adaptador reales con Prisma simulado. Verifica forma exacta del filtro/include emitido (no solo un mock del puerto), éxito activo/archivado/Bandeja, acceso sin ProyectoMiembro y sin restricción de rol, error idéntico inexistente/eliminado/ajeno y variantes, ausencia de progreso ante denegación y ausencia de fallback ante fallo. Además prueba método compartido sin filtro nuevo y cableado previo de progreso/edición/archivo/borrado y prohibiciones de Bandeja, con operaciones de escritura simuladas, no ejecutadas.

Control SHA256 de 271 archivos previos (src/test/prisma, configuraciones seleccionadas y docs/orquestacion): **266 intactos**, únicamente los cinco archivos modificados arriba difieren. AppModule/main/controladores, consumidores de tareas, RF22, asistente17A/B/C, módulo15, schema/migraciones y contrato/orquestación preservados. No se afirma regresión integral por haber comprobado rutas focales y ausencia de cambios; no se ejecutaron los demás flujos reales.

## Límites y siguiente paso

- Offline, sin conexión/SQL/PostgreSQL, migraciones, instalaciones ni Git. Los dobles no acreditan SQL real, joins, aislamiento, carreras o rendimiento.
- La elegibilidad queda comprobada en la sentencia dedicada; progreso se consulta después, como antes. No se promete instantánea conjunta del detalle ni vigencia continua o cancelación retroactiva de permisos.
- No habilita HTTP del asistente, proveedor, cuota17C ni estimaciones. 17C sigue sin validación PostgreSQL y con migración sin aplicar; sus límites de limpieza anteriores no cambian.
- Sin cambios en móvil/AdminWeb ni adaptador confirmarAcceso. No convierte los dos GET de proyecto/espacio en comprobación atómica; no añade no-store ni cambios de caché.
- RF27 sigue parcial. El orquestador debe revisar esta entrega y registrar el avance; cualquier integración móvil requiere autorización aparte.
