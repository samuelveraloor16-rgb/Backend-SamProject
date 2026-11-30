# RF25 — 16F: estimar_termino siempre indisponible

2026-11-30. Implementación interna conforme a CONTRATO_API.md §17.3.5 **v1.15.16F.1**, sin modificar el contrato ni archivos RF22/16B–16E. No endpoint, controller, registro de herramientas, módulo/DI pública, chat, proveedor, emisor histórico ni algoritmo predictivo. RF25 sigue parcial.

## Archivos nuevos exactos

- `src/dominio/puertos/estimacion-indisponible.port.ts`: `EstimacionIndisponiblePort.leer/verificarActual`, `LecturaEstimacion`, `TestigoEstimacion`. Puerto interno, sin dependencias de aplicación/infraestructura.
- `src/aplicacion/asistente/estimar-termino.ts`: `EstimarTermino.ejecutar`; argumento estricto, allowlist, identidad/acceso inicial/final, consumo literal de RF22 y descarte total.
- `src/infraestructura/repositorios/prisma-estimacion-indisponible.ts`: `PrismaEstimacionIndisponible.leer/verificarActual`; composición privada de RF22 y testigos de estructura completa, sin recalcular contadores.
- `src/aplicacion/asistente/estimar-termino.spec.ts`: 56 casos focales del ejecutor.
- `src/infraestructura/repositorios/prisma-estimacion-indisponible.spec.ts`: 40 casos de composición con servicios/adaptadores originales sobre dobles.
- `docs/RF25_16F_ESTIMAR_TERMINO.md`: este informe.

## Fuente única y composición sin editar RF22

`leer` crea por invocación un proxy **local** del PrismaService real. Su única capacidad es envolver `$transaction` interactiva; invoca la transacción real solicitada por `PrismaMetricasRepository.leerInstantaneaVisible`, preservando `RepeatableRead`. No sustituye el motor por una implementación en memoria, no reutiliza una transacción cerrada, no suprime/nida transacciones ni altera el cliente raíz/global.

Dentro de ese callback, un proxy local de `tx.tarea.findMany` verifica exactamente los argumentos originales RF22 (`where:{proyectoId,subtareas:{none:{}}}`, `select:{estado,fechaLimite}`). Conserva el mismo `where` y amplía solamente `select` con ID/proyecto/padre/subtareas. Las **mismas filas retornadas por esa consulta** alimentan el repositorio original y después `MetricasService.obtener` → `obtenerResumenIdentificado` → `calcular`. Ninguna fórmula RF22 se copia al adaptador o al ejecutor. Un cambio no previsto de esa consulta/transacción falla cerrado en16F, sin cambiar la ejecución RF22 normal.

Después de la lectura original, todavía en la misma transacción, se comprueba contexto proyecto/espacio/membresía/flag y se lee toda la estructura de tareas del proyecto como testigo, sin paginar. Se valida coherencia bidireccional de relaciones, IDs únicos, proyecto, estados/fechas y elegibilidad padre/subtarea. Se compara la firma de las filas contables capturadas de la consulta **fuente real** con las hojas de la estructura testigo; es verificación de selección, no una fuente alternativa de números. Los padres excluidos también quedan representados. No se usa `count`, sumar estados, total16C/16D ni counts16E para producir tareasRestantes.

`MetricasService` calcula desde esa instantánea una sola vez. La proyección conserva **el objeto RF22 retornado por el servicio**, no una reconstrucción; prueba por identidad `toBe`, con corte Date original. El ejecutor copia literalmente `metricas.proyectoId`, `metricas.trabajoPendiente` y serializa su `metricas.calculadoEn` a ISO. Una prueba aislada con cifras deliberadamente no reconstruibles verifica que el ejecutor no suma/resta. Eso es un doble de puerto para probar copia, no evidencia de una población real alternativa.

La consulta histórica original RF22 permanece intacta: finalizaciones contables por proyecto histórico, con cobertura no acreditada. Sus counts no alimentan tareasRestantes ni habilitan estimación. El ejecutor rechaza una fuente futura incompatible con la indisponibilidad actual; no la convierte silenciosamente en una rama nueva.

## Contrato y seguridad

Argumento único `{proyectoId}`: objeto plano o prototipo null, propiedad de datos string no vacía, sin normalización. No arrays/null, getter/setter, símbolos ni propiedades extra. Identidad/credencial/usuario/rol/flag/reloj nunca proceden del modelo.

Éxito exclusivamente:

```ts
{ ok: true, datos: {
  proyectoId, calculadoEn, tareasRestantes,
  estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' }
} }
```

Sin ritmo, progreso, fechas estimadas, rangos, clasificación, responsables o testigos. Cero de trabajo restante acreditado es permitido pero nunca implica una estimación. Se conservan errores/mensajes de `fallo`16B; ninguna excepción sensible ni datos parciales en errores.

Reutiliza puertos `IdentidadAsistente`/`AccesoResumenProyecto` y helper de errores de lectura existentes, sin editarlos. Las pruebas de composición usan `JwtIdentidadAsistente` y `PrismaAccesoResumenProyecto` originales; simulan expiración/revocación tokenVersion/usuario desaparecido durante lectura. No repiten las suites16B–16E.

Antes de leer se comprueba identidad actual, acceso/membresía/espacio y flag tras visibilidad. Después se repiten identidad y acceso/flag actuales independientes. `verificarActual` utiliza el PrismaService **raíz**, no el tx de datos: comprueba otra vez contexto/membresía/flag y lee la estructura completa actual. Compara firmas, sin volver a invocar métricas ni refrescar payload. Cambios de estado/fecha, altas/bajas/movimientos, padre que pasa a contable o viceversa y relaciones incoherentes descartan todo. Cambios de estado incluso en padre excluido se rechazan conservadoramente. Responsables/PII no forman parte de esta métrica y no se consultan. Archivado/Bandeja no agregan filtros ni permisos diferentes de RF22.

## Validación focal

Desde `Backend-SamProject`, sin npm/pretest/ensure-pg:

```text
node node_modules/typescript/bin/tsc --noEmit
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/aplicacion/asistente/estimar-termino.spec.ts src/infraestructura/repositorios/prisma-estimacion-indisponible.spec.ts
node node_modules/eslint/bin/eslint.js src/dominio/puertos/estimacion-indisponible.port.ts src/aplicacion/asistente/estimar-termino.ts src/aplicacion/asistente/estimar-termino.spec.ts src/infraestructura/repositorios/prisma-estimacion-indisponible.ts src/infraestructura/repositorios/prisma-estimacion-indisponible.spec.ts
```

Resultado final: **96/96 pruebas, 2 suites**; typecheck correcto; lint focal sin errores ni warnings. Una primera corrida detectó accesos de fixtures no tipados como presentes bajo noUncheckedIndexedAccess; se corrigieron únicamente los tests16F. Las repeticiones de validación no se suman como pruebas distintas.

## Límites y pendientes

- Dobles contractuales, NO ejecución PostgreSQL. No acreditan SQL físico, joins, niveles de aislamiento, carreras, transacciones reales, precisión temporal ni rendimiento productivo del proxy sobre el cliente Prisma real. La composición exige validación PG separada antes de afirmar esas garantías; aquí no se ejecutó.
- El código usa las consultas de selección completas y sin `take/skip` como evidencia de completitud. No puede detectar un motor/doble que omita simultáneamente filas de todas sus lecturas. No hay count paralelo ni límite/truncamiento para ocultar costes.
- Testigos/memoria transferida: O(N+R), N tareas completas y R relaciones. Validación estructural con mapas/sets O(N+R); firmas ordenadas O(N log N + suma d log d) y serialización O(N+R), d subtareas por tarea. Se hacen una consulta contable fuente, una lectura estructural testigo dentro del snapshot y otra estructural raíz final; consultas históricas originales conservadas. Costes de motor, carga de relaciones y volumen sin acreditar.
- Las comprobaciones finales raíz son lecturas separadas. No prometen snapshot global atómico, linealizabilidad ni impedir cambios entre la última guarda y entrega, ni cancelar retroactivamente un resultado. Un cambio posterior a la última lectura no queda garantizado como detectable.
- P6, emisor histórico, taxonomías futuras, estimación real y agregado por espacios continúan pendientes y no bloquean esta modalidad indisponible. Sin escrituras, auditoría, reservas ni contadores de uso.
- Sin cambios RF22, contrato,16B–16E, módulo15, clientes, schema, migraciones, dependencias o configuración; sin PG, instalaciones ni Git. La ampliación `select` solo existe dentro de la composición16F y no altera el wire ni la fuente de cifras RF22.

Entrega detenida: ninguna integración pública autorizada implícitamente.
