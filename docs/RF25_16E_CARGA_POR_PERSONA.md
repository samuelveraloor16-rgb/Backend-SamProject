# RF25 — 16E carga_por_persona interna

Fecha: 2026-11-30. ETAPA 2 autorizada después del registro de DECISIONES/ESTADO por el orquestador.
Contrato aplicado sin editar: `docs/orquestacion/CONTRATO_API.md` §17.3.4, v1.15.16E.1.
Implementación local con pruebas focales offline; no despliegue ni aceptación RF25 completa.

## Archivos de esta etapa

Todos nuevos, relativos a `Backend-SamProject/`:

| Archivo | Responsabilidad |
|---|---|
| `src/dominio/puertos/carga-persona.repository.ts` | Puerto de lectura, instantánea/testigos internos y resultado exacto |
| `src/dominio/metricas/carga-persona.ts` | Validación de completitud/contextos, población/unión, atribución y único cálculo16E |
| `src/aplicacion/metricas/carga-persona.service.ts` | Proyección reusable backend de métricas; contexto no verificable produce ausencia genérica |
| `src/infraestructura/repositorios/prisma-carga-persona.repository.ts` | Snapshot autorizado RepeatableRead y revalidación independiente desde Prisma raíz |
| `src/aplicacion/asistente/carga-por-persona.ts` | Ejecutor interno consumidor, validación estricta, guardas y allowlist; no cuenta ni suma |
| `src/dominio/metricas/carga-persona.spec.ts` | Cálculo/población, coherencia RF22, fechas, orden, datos inválidos |
| `src/aplicacion/asistente/carga-por-persona.spec.ts` | Servicio/ejecutor, argumentos/getters, errores, allowlist literal y descarte total |
| `src/infraestructura/repositorios/prisma-carga-persona.repository.spec.ts` | Intención de queries, composición JWT real con repositorios dobles y carreras simuladas |
| `docs/RF25_16E_CARGA_POR_PERSONA.md` | Este informe |

No se modificó código compartido16B/C/D, RF22 global, schema, contrato, configuración, dependencias, módulos públicos, clientes ni módulo15. No se ejecutaron Git, PG, migraciones, instalaciones ni `npm test`/pretest.

## Contrato y semántica

Entrada única `{ proyectoId }`, string opaco no vacío: objeto plano/Object.prototype o null, sin normalizar, coerción, UUID/longitud añadidos, campos adicionales, símbolos, accessors, filtros ni paginación. Los getters no se ejecutan. Identidad únicamente desde puerto servidor.

Éxito exacto:

```ts
{ ok: true, datos: {
  calculadoEn: string, // ISO8601 UTC, único C de reloj BD
  personas: Array<{
    miembro: { id: string, nombre: string },
    countsPendientes: number,
    vencidas: number
  }>,
  categorias: [
    { tipo: 'SIN_ASIGNAR', countsPendientes: number, vencidas: number },
    { tipo: 'EXMIEMBROS', countsPendientes: number, vencidas: number }
  ]
}}
```

- T = contables RF11/RF22: hojas del proyecto (incluidas subtareas); padres con subtareas no suman ni amplían personas por su asignación. Responsable propio, sin herencia. Archivados visibles y Bandeja incluidos como RF22.
- Personas = `(ProyectoMiembro actual ∩ Membresia vigente espacio) ∪ (responsables de TODAS T ∩ Membresia vigente espacio)`. HECHA también determina personas, aunque aporte cero. Deduplicado por Usuario.id, incluye miembros del proyecto con cero, excluye miembros del espacio sin vínculo.
- Cada contable se atribuye exactamente una vez: responsable null → SIN_ASIGNAR; responsable vigente → persona; responsable no nulo sin membresía vigente → EXMIEMBROS agregado. La última etiqueta no certifica historial previo. Borrado de Usuario con SetNull usa la asignación null actual, sin reconstrucción histórica. No se consulta Usuario global ni nombre de responsables inactivos.
- `countsPendientes` = PENDIENTE + EN_CURSO, distinto de RF22.pendientes=PENDIENTE, comparable a RF22.trabajoPendiente. No se altera ningún nombre/cálculo/wire de RF22.
- `vencidas` reutiliza `esVencida` existente: no HECHA y fecha estrictamente anterior al inicio del día LOCAL servidor del mismo C. C serializado UTC no cambia esa regla. No usa UTC de16D ni ahora por fila.
- Cantidades enteras no negativas representables exactamente; no floats ni topes de producto añadidos. Ceros/array vacío solo después de lectura completa acreditada. Totales de comprobación internos concuerdan con filas, sin filas duplicadas, estados/fechas inválidos ni referencias incoherentes; fallo nunca se transforma en cero.
- Personas nombre ASC, desempate ID ASC. Concreción técnica determinista: comparación binaria de strings JavaScript por unidades UTF-16 (`<`/`>`), sin locale del host, case folding ni normalización. No se introduce requisito de colación lingüística. Categorías separadas, exactamente dos, después de personas, SIN_ASIGNAR y EXMIEMBROS; sin nombre, ID ni miembro ficticios.
- La proyección backend valida y calcula; el ejecutor copia literalmente cifras y selecciona la allowlist. Una prueba inyecta cifras distintas para verificar que el ejecutor no las reconstruye desde testigos ni categorías. Modelo/cliente tampoco agregan.

Errores/mensajes16B conservados: VALIDACION, NO_AUTENTICADO, NO_ENCONTRADO, NO_PERMITIDO, NO_DISPONIBLE, INTERNO. No hay `disponible:false`, reasoncodes nuevos, éxito parcial ni campos internos/PII en errores. Ámbito/relaciones no verificables se ocultan como NO_ENCONTRADO; datos incompletos/inválidos o fallo interno no clasificado → INTERNO; errores de conexión reconocidos reutilizan `errorLecturaAsistente` → NO_DISPONIBLE. No hay requisito de historial, semanas o completadas para obtener carga.

## Lectura, seguridad y límites

1. Ejecutor verifica identidad actual (firma/expiración/tokenVersion con `JwtIdentidadAsistente` existente), acceso/membresía actual y flag con `PrismaAccesoResumenProyecto`. No exige ProyectoMiembro al actor, ni rol administrador.
2. El adaptador vuelve a comprobar proyecto no eliminado, espacio exacto, membresía del actor y flag dentro de RepeatableRead ANTES de población/count. Captura un C con `statement_timestamp()`. Lee toda la estructura del proyecto (incluidos padres como testigos), vínculos del proyecto y membresías vigentes de candidatos. Las consultas findMany no tienen take/skip; comprobaciones count se ejecutan en el mismo snapshot. Nombres solo vía Membresia del espacio y candidatos autorizados.
3. El dominio verifica referencias padre/hijo recíprocas, contexto del mismo proyecto, IDs únicos, fecha/estado y completitud antes de producir agregados. No ensambla RF22 REST + páginas16C/D ni snapshots separados.
4. Antes de liberar: identidad/acceso/flag actuales independientes; después, adaptador raíz vuelve a acreditar scope/actor/flag antes de leer testigos actuales. Compara estructura completa, asignaciones, estados/fechas, vínculos de proyecto y conjunto de membresías vigentes de todos los candidatos (también negativos del snapshot). Incluye HECHA, miembros con cero, padres excluidos y categorías sin identidad expuesta.
5. Movimiento/borrado/inserción de tarea/subtarea, cambio de padre/asignación, revocación/incorporación de membresía relevante o cambio de vínculo descarta TODO. Incluso cambios ordinarios de estado/fecha se rechazan conservadoramente durante esa ventana; no se actualiza ninguna cifra/nombre parcialmente. La lectura final no calcula carga ni entrega sus filas. Nunca usa el tx/snapshot antiguo como evidencia de actualidad.

Testigos y memoria son O(total tareas y relaciones del proyecto + vínculos/candidatos), no solo contables expuestas. Se realizan lecturas de colecciones, no una consulta por persona. Validación usa sets de hijos; orden de personas y firma de testigos requiere ordenación. No se promete rendimiento SQL/memoria a escala ni resistencia integral a DoS, y no hay cap/truncamiento silencioso.

Las lecturas finales raíz no forman un snapshot global atómico. Detectan los cambios observados en sus puntos de verificación; no impiden cambios posteriores ni retiran información entregada. No hay garantía retroactiva ni igualdad entre llamadas con distinto corte. Pruebas con dobles no acreditan aislamiento/joins/concurrencia PostgreSQL real.

Composición interna posible únicamente mediante constructores `PrismaCargaPersonaRepository → CargaPersonaService → CargaPorPersonaAsistente` junto con identidad/acceso existentes. No endpoint, controller, registro público de herramientas, DI/AppModule, proveedor, chat, historial, contadores persistentes ni escrituras. No se habilitó estimar_termino.

## Comandos y resultados

Desde `Backend-SamProject/`, binarios invocados directamente con Node, sin lifecycle pretest:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js src/dominio/puertos/carga-persona.repository.ts src/dominio/metricas/carga-persona.ts src/dominio/metricas/carga-persona.spec.ts src/aplicacion/metricas/carga-persona.service.ts src/aplicacion/asistente/carga-por-persona.ts src/aplicacion/asistente/carga-por-persona.spec.ts src/infraestructura/repositorios/prisma-carga-persona.repository.ts src/infraestructura/repositorios/prisma-carga-persona.repository.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/dominio/metricas/carga-persona.spec.ts src/aplicacion/asistente/carga-por-persona.spec.ts src/infraestructura/repositorios/prisma-carga-persona.repository.spec.ts
```

Resultados finales sobre el código entregado:

- tsc --noEmit: exit 0, sin diagnósticos.
- ESLint de los ocho archivos TS nuevos: exit 0, sin advertencias/errores.
- Jest focal: **3 suites / 116 pruebas PASS**, exit 0 (12.979 s).
- Mismo comando focal con `TZ=America/New_York`: **3 suites / 116 pruebas PASS**, exit 0 (8.842 s). Se guardó/restauró la variable del proceso PowerShell; no se cambió configuración/archivo. La aserción RF15 verifica inicio local `2026-11-30T05:00:00.000Z`, distinto del inicio UTC.

Invocación adicional de zona en la última verificación (después del primer Jest exitoso):

```powershell
$originalTZ = $env:TZ
try {
  $env:TZ = 'America/New_York'
  node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/dominio/metricas/carga-persona.spec.ts src/aplicacion/asistente/carga-por-persona.spec.ts src/infraestructura/repositorios/prisma-carga-persona.repository.spec.ts
  $result = $LASTEXITCODE
} finally {
  if ($null -eq $originalTZ) { Remove-Item Env:TZ -ErrorAction SilentlyContinue }
  else { $env:TZ = $originalTZ }
}
exit $result
```

Historial de depuración16E: primera corrida 90 PASS/26 FAIL; el doble usaba structuredClone nativo, que producía Date de otro realm incompatible con la validación instanceof Date de Jest. Dos ejecuciones de solo `--testNamePattern="lectura completa coherente"` localizaron la validación de fecha. Se corrigió exclusivamente la clonación de fechas del fixture usando `new Date`, sin debilitar validación de producción; se retiró la aserción diagnóstica temporal. Corridas focales posteriores: 116/116 PASS. También se optimizó comprobación recíproca de hijos a sets y se precisó clasificación de contextos no verificables antes de las verificaciones finales anteriores.

Cobertura focal: unión/deduplicación, responsable solo HECHA sin ProyectoMiembro, miembros cero, más de100 personas sin truncamiento, no herencia de responsable del padre, categorías completas/privadas, igualdad matemática con RF22 donde comparable, RF15, argumentos/getters, allowlist sin recálculo, errores/lectura incompleta, actor solo miembro espacio, scope antes de datos, revocaciones asíncronas de token/identidad/membresías/flag/personas cero/soloHECHA, cambios de padre/subtarea/proyecto/tarea/asignación, testigos raíz fuera del snapshot y fallos Prisma simulados.

No se repitieron suites históricas16B/C/D (127/149/158), ni suites globales: no hubo cambios compartidos. Los helpers/adaptadores existentes usados directamente se ejercitan mediante la composición focal16E. No evidencia de PG real, despliegue, entrega a proveedor IA ni coherencia integral en clientes.
