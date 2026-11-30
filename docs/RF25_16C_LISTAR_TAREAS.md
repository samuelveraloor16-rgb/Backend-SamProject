# RF25 — 16C: listar_tareas interno

## Compatibilidad y contrato primero

DECISIONES/ESTADO ya registraban la ratificación operacional y autorización acotada. Se leyeron AGENTS, DERCAS DOCX, adicendum v1.2, decisiones, contrato exacto, modelo Prisma y memorias 213/216/217. Antes de escribir código se consolidó **CONTRATO_API.md §17.3.2 v1.15.16C.1**. Sin contradicción normativa detectada: DERCAS no exige compartir orden REST ni scope agregado por espacio para cada herramienta; REST no cambia.

Ratificación exclusiva de listar: proyecto obligatorio; filtros AND opcionales estado/responsableId/prioridad/vencidas:true; números JSON finitos enteros sin coerción, page=1/pageSize=20/máximo100; fechaLimite ASC NULLS LAST, ID ASC. Población visible existente (incluye padres/subtareas, archivados y Bandeja por ID). Exmiembro → responsable null, sin ID/nombre: no se encontró autorización RF25 para divulgar ID histórico; FK no es permiso. Filtro responsable ajeno/inexistente/exmiembro no elegible → NO_ENCONTRADO genérico, sin consultar cuenta global. Null acreditado no equivale a error BD.

**Sin endpoints nuevos disponibles.** Solo composición interna por constructor, sin controlador, entrada pública, registro de tools, AppModule/DI público, chat o proveedor. No acepta actor, JWT, rol ni reloj en argumentos. No declara RF25 completo ni aceptación de fases anteriores.

## Archivos exactos de esta entrega

Modificados:
- `../docs/orquestacion/CONTRATO_API.md`: exclusivamente §17.3.2, ratificación operacional anterior al código.
- `src/aplicacion/asistente/obtener-resumen-proyecto.ts`: únicamente exportar `fallo` existente, para reutilizar literalmente wrapper/categorías/mensajes 16B. Ningún cambio de comportamiento, guardas o contrato 16B.

Nuevos:
- `src/dominio/puertos/listar-tareas-asistente.port.ts`: argumentos normalizados, proyección mínima, snapshot/testigos internos y puerto de lectura/revalidación. Reutiliza enums de dominio existentes, sin dependencia Prisma en dominio.
- `src/aplicacion/asistente/listar-tareas.ts`: validación estricta y ejecutor interno; reutiliza identidad/acceso/indisponibilidad 16B y su wrapper. Reconstruye explícitamente la allowlist exacta.
- `src/infraestructura/repositorios/prisma-listar-tareas-asistente.ts`: snapshot RepeatableRead con autorización anterior a count; count, testigos de toda la población filtrada, página/relaciones y corte BD único. Guardas finales de relaciones mediante Prisma raíz fuera del snapshot.
- `src/aplicacion/asistente/listar-tareas.spec.ts`.
- `src/infraestructura/repositorios/prisma-listar-tareas-asistente.spec.ts`.
- `docs/RF25_16C_LISTAR_TAREAS.md` (este informe).

Sin modificar implementaciones JWT/acceso 16B, métricas, reportes, módulo15, schema, configuración, dependencias ni clientes. DECISIONES/ESTADO quedan al orquestador.

## Ejecución y seguridad

- Argumentos: objeto plano o prototipo null, propiedades propias de datos; rechaza extras/símbolos/accessors sin ejecutarlos, null/undefined explícitos en opcionales, enums inválidos, false en vencidas y strings numéricas/NaN/Infinity/fracciones. IDs opacos no vacíos, sin UUID obligatorio ni normalización. Página muy grande válida produce vacío con total autorizado, sin enviar skip fuera de rango a Prisma.
- Secuencia: validar → identidad JWT/existencia/tokenVersion actual → acceso/membresía/flag actuales → snapshot autorizado → construir allowlist → identidad actual independiente → acceso/espacio/flag actuales → relaciones actuales raíz → liberar todo o solo error. Usa `JwtIdentidadAsistente`, `PrismaAccesoResumenProyecto` y traducción `errorLecturaAsistente` existentes, no mecanismos paralelos.
- Snapshot vuelve a comprobar scope/membresía/flag y elegibilidad del responsable filtrado **antes de count**. Cuenta cardinalidad del listado, no población RF11 ni métricas. Filtro vencidas y booleanos usan el mismo corte BD y `inicioDelDia`/`esVencida` RF15 existentes: día local servidor, no comparación con instante actual ni UTC inventado.
- Se seleccionan solo campos necesarios. Los nombres se consultan mediante Membresia vigente del espacio, no Usuario global ni FK histórica. Se exponen solo los nueve campos de tarea autorizados y meta pagina/tamanoPagina/total/totalPaginas; sin calculadoEn adicional ni ID histórico de responsable, email, descripción, keys, ORM completo o nuevas métricas.
- Los testigos internos incluyen **todas las filas que contribuyeron al total**, aun fuera de página o en página solicitada vacía, y contexto mínimo de sus padres. La guarda raíz compara ubicación/padre, existencia, asignación filtrada/miembro filtrado y asignaciones/miembros expuestos. También verifica que el padre siga en el mismo proyecto y sea tarea superior conforme a la regla existente de un nivel (§0, TareasService). No se añade política nueva de anidación.
- Revocación, movimiento incluso a otro proyecto del mismo espacio, padre inconsistente, baja/cambio de responsable expuesto o filtro no elegible descartan **página, meta y resultados intermedios completos**. Nunca re-filtra ni reconstruye parcialmente nombres/counts. Fallo BD no se convierte en null, vacío o ceros. Errores internos genéricos 16B, sin SQL/stack/secretos/datos parciales.
- Cero escrituras de aplicación: solo SELECT/lecturas Prisma; sin auditoría, contadores, eventos, historial, reservas, locks persistentes ni almacenamiento. Sin PG, migraciones, instalaciones, configuración TEMP/PG, Git de escritura o gates módulo15.

## Comandos y evidencia exacta

Todos desde `Backend-SamProject/`, Node directo; **sin npm test/pretest/ensure-pg ni suite global**:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js "src/**/*.ts" eslint.config.mjs --no-error-on-unmatched-pattern
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/aplicacion/asistente/listar-tareas.spec.ts src/infraestructura/repositorios/prisma-listar-tareas-asistente.spec.ts src/aplicacion/asistente/obtener-resumen-proyecto.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/aplicacion/asistente/listar-tareas.spec.ts src/infraestructura/repositorios/prisma-listar-tareas-asistente.spec.ts
```

Resultado final:
- **Typecheck OK**.
- **Lint: 0 errores, 7 warnings previos RF20**, archivos no modificados: `rf20.comentarios.spec.ts` (6), `rf20.persistence.spec.ts` (1), todos no-explicit-any. Sin warnings nuevos.
- **149 pruebas nuevas / 2 suites focales correctas**, última invocación.
- **44 pruebas existentes de obtener-resumen-proyecto / 1 suite correctas**, ejecutadas una sola vez por dependencia directa de la exportación `fallo`. No se repitieron los 127 tests 16B ni sus suites JWT/repositorio/RF22/reportes. Evidencia conjunta: 193 pruebas distintas exitosas, no un comando final de 3 suites.

Historial de invocaciones: typecheck 3 (primera detectó únicamente noUncheckedIndexedAccess en specs nuevas; corregido, últimas dos OK); lint 2 (ambas 0 errores/7 warnings previos); Jest 3. La primera invocación de Jest pasó las 44 de 16B, pero las dos suites nuevas no arrancaron por esos errores TypeScript de specs, sin fallo de comportamiento 16B. Segunda: 144 nuevas correctas; después se añadieron verificaciones de contexto del padre/regla existente y cinco casos focales; tercera/final: 149 nuevas correctas. No hubo otra ejecución de la suite 16B.

Cobertura focal: validación estricta/defaults/min-max/enums; filtros AND y vacíos; corte local RF15; orden determinista fechas/nulos/ID; páginas intermedias/fuera del final/número grande; meta/count sin RF11; proyección mínima/null exmiembro y filtros no elegibles; autorización anterior a count; relaciones de padres/otro proyecto; cambios asíncronos con barrera durante lectura (credencial/tokenVersion/cuenta/membresía/flag/proyecto/tarea/padre); revocación de responsables expuestos/filtrados, incluso sin filas en página; errores BD y descarte completo sin fugas.

## Límites y pendientes

**Dobles NO prueban PostgreSQL real.** JWT firma/verificación se ejercitan con JwtService real; tablas, consultas Prisma, reloj BD, snapshot/joins/carreras usan dobles. No acreditan SQL ejecutado, aislamiento físico, ausencia de carreras entre lecturas raíz ni rendimiento. La guarda final no promete atomicidad/linealizabilidad ni retirada retroactiva después de la última comprobación.

Los testigos internos tienen coste O(total filtrado); no se truncan ni se inventa un límite de negocio para ocultar ese coste. Escalabilidad, límites operativos Prisma/PostgreSQL y concurrencia real requieren evidencia separada, sin habilitar despliegue ahora.

Permanecen pendientes: validación PostgreSQL real separadamente autorizada; integración pública/DI, transporte, proveedor/chat/cuotas/conversaciones; `proximos_vencimientos`, `carga_por_persona`, `estimar_termino` y sus decisiones específicas. Sin estimación disponible ni cambios de métricas/cobertura. Ningún gate anterior habilitado. Entrega al orquestador y detener este bloque.
