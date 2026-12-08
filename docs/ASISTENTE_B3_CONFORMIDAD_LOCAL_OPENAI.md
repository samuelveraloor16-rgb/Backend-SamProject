# B3 — Codec reversible local de argumentos (sin integración)

**Ampliación posterior autorizada (2026-12-01):** parser puro de respuestas completas Responses y fixtures nuevas, descritos en la última sección. Conformidad **LOCAL de un subconjunto estricto**, sin integración productiva ni aceptación comercial. Las declaraciones históricas «no existe parser» de las secciones anteriores describen el alcance de aquella entrega, no el estado posterior.

**Actualización autorizada 2026-12-01:** STOP levantado exclusivamente para estudiar e implementar el codec etiquetado descrito al final de este informe. Implementación pura aislada y verificaciones locales completadas: 102 pruebas nuevas, tsc y ESLint con exit code 0. **No demuestra aceptación remota ni resuelve el proveedor completo.** La traducción DIRECTA sigue siendo incompatible. Se conserva íntegro debajo el diagnóstico y STOP anteriores como historia, no como estado actual del codec.

## Informe histórico — STOP previo a la autorización del codec

Fecha: 2026-12-01. Estado: **BLOQUEADO; sin traductor, fixtures ni pruebas B3**.
Candidato exclusivamente provisional: `gpt-6.1-terra`. No selección comercial ni activación.

## Alcance revisado

Lecturas focales: `agents.md`, `DERCAS_SamProject_Movil.docx` (extracción XML completa en memoria), `ADICENDUM_DERCAS_v1.2.md`, observaciones Engram 13 y 15; `docs/orquestacion/CONTRATO_API.md` (anexo de comparación, §18, §19.5 D17-02, §21 incluyendo D17D-03). Fuentes técnicas originales, sin modificaciones:

- `src/dominio/puertos/proveedor-ia-17a.port.ts`.
- `src/aplicacion/asistente/schemas-17a.ts`.
- `src/infraestructura/ia/contrato-wire-ia-b2.ts`.
- `src/infraestructura/ia/adaptador-proveedor-http-b2.ts`.

17A continúa siendo la autoridad de argumentos y resultados. B2 transporta una notación neutral, no un wire comercial: su propia documentación, líneas 5–10, lo declara explícitamente. La autorización B3 permite investigar compatibilidad local, pero exige detenerse ante incompatibilidad esencial o necesidad de diseño adicional, no improvisar un protocolo alternativo.

## Fuentes oficiales consultadas y evidencia

Consultadas mediante lectura pública `webfetch`, sin credenciales ni inferencia. Las tres consultas devolvieron contenido; no se ejecutaron los ejemplos de las páginas.

1. https://developers.openai.com/api/docs/guides/function-calling — apartado **Strict mode**:
   - “All fields in `properties` must be marked as `required`.”
   - “You can denote optional fields by adding `null` as a `type` option”.
   - “If you send `strict: true` and your schema does not meet the requirements above, the request will be rejected”.
   - Exige también `additionalProperties:false` en cada objeto de parámetros.
   - **Parallel function calling**: `parallel_tool_calls:false` asegura cero o una tool, no por sí solo una decisión final válida de negocio.
   - **Formatting results**: “The result you pass in the `function_call_output` message should typically be a string, where the format is up to you”. No exige regenerar resultados con un schema de salida del modelo.
2. https://developers.openai.com/api/docs/guides/structured-outputs — **All fields must be required**:
   - “Although all fields must be required (and the model will return a value for each parameter), it is possible to emulate an optional parameter by using a union type with `null`.”
   - **Root objects must not be anyOf and must be an object**: “the root level object of a schema must be an object, and not use `anyOf`.”
   - Introducción: la aplicación debe gestionar refusals, respuestas incompletas, errores API y reglas de negocio no expresadas por el schema. Strict no sustituye validación backend.
3. https://developers.openai.com/api/docs/models/gpt-6.1-terra:
   - “Model ID: `gpt-6.1-terra`”.
   - “Tool calling requires the Responses API.”
   - Enumera `structured_outputs` y `function_calling` entre las capacidades. Esta ficha no aporta una excepción a los requisitos de strict para campos opcionales.

La guía general incluye ejemplos Chat Completions con otro modelo; no se extrapolan a Terra, cuya ficha exige Responses para tool calling. Capacidad publicada no demuestra aceptación remota de un schema específico.

## Incompatibilidad esencial acreditada

En `schemas-17a.ts`, líneas 33–38:

| Herramienta | Requeridos 17A | Opcionales 17A que no admiten null | Resultado documental |
|---|---|---|---|
| `obtener_resumen_proyecto` | `proyectoId` | Ninguno | Sin conflicto required/optional identificado; no prueba de aceptación remota. |
| `listar_tareas` | `proyectoId` | `estado`, `responsableId`, `prioridad`, `vencidas`, `page`, `pageSize` | Incompatible con traducción directa fiel a strict. |
| `proximos_vencimientos` | `proyectoId`, `ventana` | `page`, `pageSize` | Incompatible con traducción directa fiel a strict. |
| `carga_por_persona` | `proyectoId` | Ninguno | Argumentos sin este conflicto; tupla solo en resultado backend. |
| `estimar_termino` | `proyectoId` | Ninguno | Argumentos sin este conflicto; resultado sigue exclusivamente indisponible. |

Contraejemplo mínimo **sintético documental, no fixture ejecutado**: `listar_tareas` acepta `{ "proyectoId": "proyecto-sintetico" }` según su schema original. Mantener todas sus propiedades originales pero hacerlas requeridas elimina ese argumento válido. Ampliarlas a nullable introduce argumentos antes inválidos: por ejemplo, `page:null`. El validador 17A original rechaza null para ese entero. `vencidas` solo acepta `true`, no false ni null.

Los defaults de paginación son informativos en el schema; los ejecutores backend los aplican cuando corresponde. Completar `page:1` o `pageSize:20` en traducción destruye la distinción original entre ausencia y presencia, incluso si alguna ejecución concreta produce la misma página. No se acredita roundtrip reversible con ese mecanismo.

Por tanto, para el conjunto exacto de cinco herramientas **no queda acreditada una traducción directa estricta fiel**, y existe conflicto documental concreto en dos de ellas. §19.5 prohíbe imponer nuevos required/null y ordena excluir el candidato o pedir diseño explícito. No se afirma imposibilidad universal de diseñar otro codec; se afirma que ninguno está aprobado/acreditado para este bloque.

## Alternativas que NO se implementan ni se aprueban aquí

- Convertir null en omisión: sería una convención nueva de codec; las fuentes explican emulación nullable, no ratifican su equivalencia con los argumentos SamProject. Además oculta un null que 17A rechaza.
- Hacer obligatorios filtros o completar defaults: cambia el conjunto de argumentos admisibles y su presencia original.
- Uniones, envoltorios, máscaras de presencia, variantes por subconjuntos o argumentos serializados: requieren diseño explícito de formato y prueba de reversibilidad; no se inventan para sortear el STOP. Un `anyOf` raíz tampoco está permitido por la documentación consultada.
- `strict:false`, omitir strict, cambiar de API/modelo, añadir tools o fallback: no cumplen automáticamente el criterio ratificado ni están autorizados como solución alternativa. La guía distingue normalización/fallback al omitir strict; no debe usarse como adaptación silenciosa.

Se necesita aprobación expresa para estudiar un diseño distinto con su wire, semántica de ausencia/null/defaults y demostración de reversibilidad, o para descartar este candidato y estudiar otro. Esto no autoriza modificar 17A ni aceptar argumentos ampliados. No se elige ninguna alternativa en este informe.

## Separaciones y pendientes conservados

- `tuple` es notación propia 17A en el resultado de `carga_por_persona`, no un keyword JSON Schema comercial. La tupla ordenada SIN_ASIGNAR/EXMIEMBROS se valida en backend; no se envía como schema para que un LLM genere de nuevo cifras. No es el motivo del STOP de argumentos.
- Resultados backend, definiciones de inputs, contexto privado y referencias factuales son conceptos diferentes. El final seguiría seleccionando únicamente referencias a resultados originales, nunca una sexta tool de negocio ni prosa/cifras/fechas del modelo.
- El bootstrap de `proyectoId` sigue pendiente. Fixtures con contexto conocido no lo resuelven; no se añade contexto al puerto ni se rellena desde la pregunta.
- Una decisión por paso, máximo tres invocaciones incluida final y deadline total 17A ≤15000 ms permanecen intactos. Un traductor puro no probaría latencia comercial ni cancelación remota.
- No se acredita conformidad local ejecutable ni aceptación remota. Quedan pendientes roundtrips de los cinco schemas/resultados, negativos fail-closed, Unicode y números exactos sin coerción, extras/prototipos/accessors/símbolos/arrays, unknown tool, cero/múltiples calls, batches, JSON malformado, texto factual, incompletos, refusals y errores. No se declaran cubiertos sin implementación/pruebas.
- Español, tokens reales, calidad de selección, latencias p50/p95, coste efectivo, privacidad, residencia, retención, presupuesto, cuenta y activación comercial siguen pendientes y requieren autorización/evidencia independiente. Una página pública no acredita condiciones efectivas de cuenta.

## Ejecución y cambios exactos

Único archivo de proyecto creado en esta tarea: `Backend-SamProject/docs/ASISTENTE_B3_CONFORMIDAD_LOCAL_OPENAI.md`. No se modifican CONTRATO_API, ESTADO, DECISIONES, código previo, clientes, configuración ni paquetes. No hay nuevos endpoints ni integración con 17A/B1/B2/AppModule/HTTP root/17C/módulo15/prototipos17D/RF22/RF27/RF28.

Único comando shell realmente ejecutado (directorio raíz del workspace; lectura del DOCX, sin archivo extraído persistido):

```powershell
$p = Join-Path (Get-Location) 'DERCAS_SamProject_Movil.docx'; Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [IO.Compression.ZipFile]::OpenRead($p); try { $r = New-Object IO.StreamReader($z.GetEntry('word/document.xml').Open()); $xml = [xml]$r.ReadToEnd(); $r.Dispose(); $ns = New-Object Xml.XmlNamespaceManager($xml.NameTable); $ns.AddNamespace('w','http://schemas.openxmlformats.org/wordprocessingml/2006/main'); $xml.SelectNodes('//w:p',$ns) | ForEach-Object { ($_.SelectNodes('.//w:t',$ns) | ForEach-Object { $_.'#text' }) -join '' } } finally { $z.Dispose() }
```

Resultado: extracción textual entregada por la herramienta, sin error comunicado; el retorno no expuso exit code numérico, por lo que no se inventa. Las demás inspecciones fueron herramientas read/glob/grep, lecturas públicas webfetch y memoria, no comandos de pruebas.

**Pruebas ejecutadas: 0; suites ejecutadas: 0.** No hay exit codes de Jest/tsc/ESLint porque no se ejecutaron. No se crearon archivos TypeScript ni specs y, conforme al STOP solicitado, no procede ejecutar pruebas innecesarias. `tsc --noEmit --incremental false`, ESLint solo nuevos archivos y Jest solo spec B3 quedan condicionados a futura implementación autorizada y compatible; actualmente no existe spec B3 que ejecutar. No se ejecutaron suites globales ni las 42/13/33 anteriores, PG, migraciones, instalaciones, SDK, inferencia comercial o Git.

**Entrega al orquestador:** registrar este bloqueo en ESTADO/DECISIONES bajo su responsabilidad y solicitar decisión del usuario antes de reanudar. B3 queda detenido; no hay aceptación del proveedor ni cierre RF25/RF26/Fase4.

---

## Reanudación autorizada — diseño y evidencia local

Leídos nuevamente AGENTS, DERCAS DOCX (XML completo en memoria), adicendum, memorias 13/15/311, puerto17A, cinco schemas y validadores originales, datos-seguros17A, wire/adaptador B2 y contrato §18/19.5/21. No se modifica ninguna de esas fuentes. Dos interrupciones de herramienta patch no acreditaron cambios adicionales ni pruebas: la recuperación inspeccionó únicamente el archivo B3 y glob B3; existía solo `codec-argumentos-b3.ts`, recuperado sin borrarlo. No había spec ni ejecuciones verificadas anteriores que repetir.

### Evidencia oficial adicional (lectura pública, ninguna inferencia)

https://developers.openai.com/api/docs/guides/function-calling, **Strict mode**, mantiene required para todas las propiedades y additionalProperties:false para cada objeto. Su ejemplo **Function tool example** usa `{type:'function',name,parameters,strict:true}` en Responses. No se ejecutaron ejemplos.

https://developers.openai.com/api/docs/guides/structured-outputs, **For anyOf, the nested schemas must each be a valid JSON Schema per this subset**: muestra explícitamente `properties.item.anyOf` con dos ramas objeto, ambas required-all y additionalProperties:false. **Root objects must not be anyOf and must be an object**: el codec conserva raíz objeto y coloca uniones solo dentro de propiedades. **Objects have limitations on nesting depth and size** publica 5000 propiedades y 10 niveles; estos pequeños schemas tienen como máximo dos niveles de objetos (raíz y rama). Tipos string/integer/boolean, enum y minimum/maximum están en el subset publicado. La guía señala restricciones adicionales de minimum/maximum para modelos fine-tuned: no se extrapola compatibilidad a ellos ni se elige modelo. Tags string usan singleton enum; const boolean17A se representa con enum boolean singleton `[true]` sin ampliar valores.

Esta documentación permite estudiar el diseño anidado, NO acredita su aceptación por una cuenta/modelo/snapshot remoto. No hubo SDK, API comercial, secretos, pagos ni inferencia.

### Wire privado y demostración de reversibilidad

Solo un opcional se transforma: `S` pasa a `anyOf` de objeto `{estado:'ausente'}` sin valor u objeto `{estado:'presente',valor:S}`. Ambos objetos prohíben extras y requieren todas sus propiedades. Cada propiedad opcional se vuelve obligatoria SOLO en este wire interno; los argumentos ratificados17A mantienen su presencia original. Required17A pasa sin envoltorio. Ejemplo: ausencia de page → `{estado:'ausente'}`, page:1 explícito → `{estado:'presente',valor:1}`. Nunca null como sentinel, defaults, coerción, normalización de IDs ni flattening.

Las ramas son disjuntas por etiqueta y shape. Para cada propiedad opcional existe exactamente una representación de ausencia y una por cada valor original válido. Los required se conservan idénticos. El producto de estas correspondencias da `D(E(a))=a` para todo argumento admitido por la validación original con su contexto, y `E(D(w))=w` para cada wire admitido; la igualdad es semántica de claves propias/valores, no identidad de objeto, orden JSON o descriptores. No se interpreta una ausencia como page:1/pageSize:20. Esos defaults siguen siendo responsabilidad de ejecutores, que aquí NO se ejecutan.

El decoder inspecciona el objeto y cada rama por descriptores propios ANTES de desenvolver; exige todas las claves wire exactas y rechaza símbolos/accessors/prototipos/extras/arrays. Luego invoca `argumentos17A` original (schema y ámbito con proyectoId suministrado por el llamador servidor) y solo entonces devuelve copia inerte. Ese proyecto no se infiere ni se corrige. Filtro responsable vacío/blanco conserva rechazo original. El encoder valida primero con el mismo original. Errores de inspección fallan cerrado con `CodecArgumentosB3Invalido`, genérico sin contenido. Son **errores locales**, no un mapeo HTTP demostrado ni integración con errores17A.

No hay EntradaB2 ni schemas externos aceptados: el emisor lee exclusivamente `schemas17A` canónico, congelado por la fuente original. Por tanto no existe vía de inyectar schema alterado a través del codec. Tampoco hay compilador genérico: soporta solamente los escalares presentes en argumentos actuales; rechaza tipos no soportados al emitir. No ofrece nullable arbitrario ni tuple.

### Matriz de los cinco schemas reales

| Tool | Required sin envolver | Opcionales etiquetados | Evidencia local |
|---|---|---|---|
| obtener_resumen_proyecto | proyectoId | ninguno | roundtrip mínimo/Unicode, subset raíz objeto |
| listar_tareas | proyectoId | estado, responsableId, prioridad, vencidas, page, pageSize | 64 máscaras de presencia, todos los enums, límites y números originales |
| proximos_vencimientos | proyectoId, ventana | page, pageSize | tres ventanas × cuatro combinaciones de presencia |
| carga_por_persona | proyectoId | ninguno | roundtrip mínimo; NO emite resultado/tuple |
| estimar_termino | proyectoId | ninguno | roundtrip mínimo; NO cambia indisponibilidad |

**Null legítimo:** ninguno de los argumentos reales de las cinco tools admite null, ni required ni opcionales. Se prueba rechazo en CADA campo, tanto encode como decode, incluido presente.valor:null. No se inventa un nullable genérico para afirmar cobertura inexistente. Una fixture sintética de resultado `listar_tareas` con fechaLimite/tareaPadreId/responsable null sí pasa el validador original de resultados; se prueba separadamente y se rechaza como argumento. El codec no transforma ni regenera resultados backend ni pide cifras al LLM.

La prueba de números conserva valores `Number` ya representados que el validador17A acepta para page, incluso enteros finitos fuera de safe-integer; no añade autorización para bigint, NaN, Infinity, strings numéricos ni precisión decimal lexical perdida ANTES de entrar en JS. No hay parser JSON comercial ni coerción. PageSize continúa 1..100; page≥1 entero; vencidas solo true, no false. Unicode (incluido combinante) se conserva literalmente sin normalizar.

### Alcance de pruebas y exclusiones expresas

Spec exclusivamente nuevo y sintético: schemas emitidos sobreviven JSON roundtrip, required-all/additionalProperties:false recursivos, raíz no anyOf, sin default/tuple; ambas identidades de roundtrip y originales sin mutar; filtros/paginación presentes-ausentes; mínimos/máximos, enums/tipos/undefined, null; extras/faltantes, símbolos, prototipos, accessors sin invocarlos, arrays/huecos/array accessor; nombres fuera de allowlist y arrays/batches como input rechazados; ámbito comprobado con `argumentos17A` original, no con validador estructural solamente.

**No existe parser de respuestas/calls/final/referencias en B3.** Unknown names se rechazan; múltiples calls o un sobre final no son argumentos admisibles. Esto NO demuestra manejo de cero/múltiples function_call de Responses, refusals, incompletos, JSON crudo malformado, batches remotos, IDs de call, referencias inválidas o errores remotos. No se fabrica una respuesta vendor simulada ni se afirma que el decoder de argumentos resuelva la decisión final. Todo eso continúa pendiente fuera del alcance exclusivo autorizado. Sin repairs/retries/fallback ni llamadas a ejecutores, orquestador17A, wireDI, B1, AppModule o HTTP root.

### Archivos y comandos realmente ejecutados

Nuevos archivos (rutas relativas a Backend-SamProject):
- `src/infraestructura/ia/codec-argumentos-b3.ts`
- `src/infraestructura/ia/codec-argumentos-b3.spec.ts`

Único archivo existente actualizado: `docs/ASISTENTE_B3_CONFORMIDAD_LOCAL_OPENAI.md`. Sin cambios al contrato público/ratificado, validadores/ejecutores17A, B2, clientes, configuración, paquetes, RF22/RF27/RF28/17C/módulo15/17D. ESTADO/DECISIONES corresponden al orquestador.

Comandos desde Backend-SamProject; ejecutados directamente con binarios ya instalados, NO npm test/pretest (no arranque PG). Cada comando añadió `; Write-Output "EXIT_CODE=$LASTEXITCODE"; exit $LASTEXITCODE` para acreditar el código numérico:

| Comando | Ejecución | Salida observada |
|---|---|---|
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | 1 | `EXIT_CODE=0`, sin diagnósticos |
| `node node_modules/eslint/bin/eslint.js src/infraestructura/ia/codec-argumentos-b3.ts src/infraestructura/ia/codec-argumentos-b3.spec.ts` | 1 | `EXIT_CODE=0`, sin diagnósticos |
| `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/infraestructura/ia/codec-argumentos-b3.spec.ts` | 1 | 1 suite passed; 102 tests passed/102 total; 0 snapshots; 13.308 s; `EXIT_CODE=0` |

No fallos iniciales de tsc/ESLint/Jest: las tres primeras y únicas ejecuciones pasaron. Las interrupciones/timeout de patch anteriores NO fueron ejecuciones de pruebas y no se suman como tests. No se repiten ni suman las suites históricas 42/13/33. No hubo suites globales, Git, PG, migraciones, instalación ni red productiva. La extracción DOCX fue una lectura shell sin archivo persistido; no se inventa exit code no expuesto por esa herramienta.

### Pendientes y cierre limitado

Conformidad **LOCAL del codec de argumentos**, no aceptación remota ni verificación completa de candidato/modelo. Puerto sin ampliar; bootstrap proyectoId no resuelto; final por referencias y deadline/máximo17A intactos, no probados contra proveedor. Español/selección/latencia real≤15s/cancelación/tokens/presupuesto/retención/residencia/minimización/activación siguen sin acreditar. Tiempo Jest no mide latencia IA. No se cierra RF25/RF26 ni Fase4; no endpoints nuevos. Orquestador registra el cambio de STOP a codec local aislado manteniendo el STOP de traducción directa como historia. Detener aquí, sin integración adicional.

---

## Ampliación autorizada: parser Responses puro y fixtures locales nuevas

### Fuentes oficiales efectivamente consultadas

Lecturas públicas el 2026-12-01, sin ejecutar ejemplos, SDK, claves, cuentas, endpoint comercial ni inferencia:

- https://developers.openai.com/api/reference/resources/responses/methods/create — **Returns / Response** acredita `object:'response'`, `id`, `created_at`, `model`, `output`, `error`, `incomplete_details`; `status` enum completed/failed/in_progress/cancelled/queued/incomplete. `error` e `incomplete_details` son nullable. La referencia marca status opcional; exigirlo presente es política local más restrictiva, no una obligación universal atribuida a OpenAI.
- Misma referencia, **ResponseOutputMessage**: id/type/message, role assistant, status completed/in_progress/incomplete, content con output_text o refusal; output_text contiene text, annotations y logprobs, phase opcional commentary/final_answer/null. **FunctionCall**: type function_call, name, call_id y arguments JSON string; id y status opcionales. El parser permite su ausencia, pero si están presentes exige id no vacío y status completed. Rechaza campos avanzados async/caller/namespace: subset local, no negación de su existencia oficial.
- https://developers.openai.com/api/docs/guides/function-calling — **Handling function calls** advierte cero/una/múltiples llamadas en output y distingue call_id de id. **Parallel function calling** publica parallel_tool_calls:false para cero o una tool, insuficiente para acreditar una decisión de negocio. **Strict mode** conserva required-all y additionalProperties:false.
- https://developers.openai.com/api/docs/guides/structured-outputs — **Structured Outputs via text.format** muestra JSON Schema en text.format (`type:json_schema`, name, strict, schema), separado de function calling. **Root objects must not be anyOf** y **All fields must be required** fundamentan el formato privado raíz objeto. La introducción exige gestionar refusal/incomplete/API errors y reglas de negocio no expresadas por schema.

No se consultó una cuenta ni se resolvió la selección comercial. Terra permanece candidato provisional heredado, no una compatibilidad de modelo demostrada por estas lecturas. Las guías actuales incluyen ejemplos de otros modelos: no se extrapolan ni ejecutan.

### Formato soportado y decisiones

`parser-responses-b3.ts` acepta un objeto inerte o JSON crudo de respuesta completa Responses, nunca el sobre neutral B2, output_text agregado del SDK, fragmentos SSE ni listas de respuestas. Exige id/object/created_at/model/status/error/incomplete_details/output; admite una allowlist explícita de metadatos documentados, copiados de forma inerte y nunca usados como autoridad. No pretende validar cada metadato no consumido ni soportar todas las variantes Responses.

Únicamente completed con error:null e incomplete_details:null puede continuar. Estados no terminales/fallidos, flags no nulos, item incompleto o refusal producen error genérico NO_DISPONIBLE, sin texto original. Status desconocido y formas inválidas producen VALIDACION. Unknown output types —incluido reasoning legítimo pero no soportado aquí— se rechazan. Se exige **exactamente un output**: function_call o message; cero, múltiples calls/messages, mezclas tool+texto o tool+unknown fallan integralmente. No first-call-wins ni ignore-rest.

Call: solo cinco nombres exactos; arguments debe ser JSON crudo válido. Se invoca `decodificarArgumentosB3` original, que termina en `argumentos17A` original y su comprobación de proyecto. El proyecto viene explícitamente del llamador servidor conocido en las fixtures, nunca de pregunta/modelo ni relleno automático. Se conservan ausencia/presencia, Unicode, enums/rangos; sin defaults/coerción/repair. Se rechazan null/enum/rangos/extras, prototipos/accessors/símbolos/arrayprops/huecos y JSON truncado/trailing. Un recorrido lexical sobre JSON ya validado detecta claves repetidas incluso escapadas: evita ocultar una decisión con last-key-wins; no es intérprete de instrucciones o plantillas.

Final: solo un message assistant completed, phase ausente/null/final_answer, un content output_text, annotations vacías y logprobs ausente/vacío. Refusal en cualquier content invalida integralmente. No prosa, agregación de varios mensajes, campos factual/respuesta/authorized/token ni una sexta tool. El JSON privado previsto es `{tipo:'final',referencias:[{resultado:integer,ruta:[string|integer]}]}`. `formatoFinalPrivadoB3` publica exclusivamente para la prueba `{type:'json_schema',name:'referencias_b3',strict:true,schema:...}`: raíz objeto, required-all, additionalProperties:false en cada objeto y uniones solo anidadas. **Es política privada de fixture, NO un formato oficial de SamProject/OpenAI, ni prueba de aceptación de una petición API con ese schema.** El parser valida localmente el contenido, no puede acreditar cómo fue solicitada o generada una respuesta sintética; text.format recibido no es autorización.

Antes de devolver el final se usa `validarSchema17A` para ese schema privado y `renderRespuesta17A` ORIGINAL para referencias contra los mismos resultados de entrada servidor. Renderer acredita índices enteros seguros, existencia, duplicados, rutas allowlist y claves prohibidas sin replicar su lógica. Se descarta el string de esa validación: el parser devuelve únicamente salida compatible herramienta/final, nunca respuesta directa al usuario. No permite texto/cifras/fechas del LLM; los únicos números del final son índices referenciales. El renderer17A original conserva literalmente los datos backend (incluidos contenido Unicode y texto con sintaxis de plantilla, sin interpretarlo), identidades y contexto/corte/meta cuando existen. No se calculan métricas nuevas.

### Frontera de confianza y pruebas de integración locales

El parser **no autentica ni revalida BD**, ni puede acreditar scope de un array arbitrario que alguien le pase como resultado servidor. No debe usarse aislado para liberar texto. Las pruebas nuevas usan el orquestador ORIGINAL, RegistroHerramientasAsistente, CapturaHerramientas17A con slots privados/copias originales, Guarda17A y renderer originales. Un adaptador del PuertoProveedorIA existe SOLO dentro del spec, no se registra en producción ni importa desde17A. Recibe las entradas auténticas de cada operación y entrega al parser esos mismos resultados. El fixture proporciona proyecto conocido; el bootstrap real sigue pendiente.

La fuente de lectura es doble de repositorio de solo lectura; la revalidación es el método ORIGINAL `PrismaListarTareasAsistente.verificarRelacionesActuales` sobre un doble de Prisma raíz que respeta el filtro de IDs. No hay PG/SQL real ni réplica de los validadores. Se prueba rechazo de relaciones de otro proyecto, padre ajeno, miembro retirado y retirada de fila no seleccionada. Dos lecturas tienen poblaciones distintas: revocar la primera, aunque final solo seleccione la segunda, invalida TODA la colección. Mutar el snapshot devuelto no sustituye el original retenido. Se comprueba revocación actor/espacio/flag, incluso en la última guarda tras render, resultados inexistentes/de operación anterior, payload LLM que intenta aportar resultados/autorización, y fallo/refusal/referencia inválida después de retener: ninguna respuesta parcial.

La salida malformada del parser se mapea SOLO en el adaptador de test a un objeto que17A rechaza con VALIDACION; indisponibilidad rechaza la promesa y17A conserva NO_DISPONIBLE. No se modifica el puerto ni la semántica original. Pruebas comprueban ausencia de logs de contenido en un fallo después de retener; no se afirma una auditoría general de logging.

Límites originales demostrados con fixtures nuevas: máximo3 llamadas incluida final, dos tools+final exitoso, tercera tool sin espacio para final no se ejecuta ni provoca cuarta llamada; presupuesto total15000ms no se reinicia entre llamadas. Fake timers/reloj monotónico permiten simular15s sin esperar15s reales. Resolución/rechazo tardíos tras deadline son observados y descartados sin continuación/guardas nuevas; control cerrado y timers liberados. Puerto17A NO tiene AbortSignal: la prueba de cancelación best-effort usa rechazo controlado de una promesa SOLO TEST. **No demuestra cancelación remota, cancelación SQL, señal de producción ni SLA real15s**. B2 tiene una señal técnica propia pero no se cambia, conecta ni se extrapola aquí.

### Archivos, comandos y resultados de ESTA ampliación

Únicamente nuevos:
- `src/infraestructura/ia/parser-responses-b3.ts`
- `src/infraestructura/ia/parser-responses-b3.spec.ts`

Únicamente existente actualizado: este informe. Contratos, codec previo, 17A/B2/validadores/render/ejecutores, root B1/main/HTTP, frontend/AdminWeb/diseño, RF22/RF27/RF28/17C/módulo15/17D intactos. Sin endpoints nuevos. ESTADO/DECISIONES corresponden al orquestador.

Comandos desde Backend-SamProject, binarios previamente instalados; todos con sufijo `; Write-Output "EXIT_CODE=$LASTEXITCODE"; exit $LASTEXITCODE`:

| Comando exacto (antes del sufijo) | Ejecuciones de esta ampliación y resultados |
|---|---|
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | **3**: primera exit2 por inferencia de filas-array en dos test.each nuevos (TS2345); corregido envolviendo las filas en objetos. Segunda exit0; tercera/final exit0. |
| `node node_modules/eslint/bin/eslint.js src/infraestructura/ia/parser-responses-b3.ts src/infraestructura/ia/parser-responses-b3.spec.ts` | **2**: ambas exit0, sin diagnósticos. |
| `node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/infraestructura/ia/parser-responses-b3.spec.ts` | **2**: primera 101/101 PASS, 1 suite, 0 snapshots, 15.005s, exit0; tras añadir negativos de claves JSON duplicadas y guarda final, segunda/final **105/105 PASS**, 1 suite, 0 snapshots, 11.414s, exit0. **No sumar101+105**: son revisiones del mismo spec. |

Total: **7 invocaciones de verificación**, más **1 comando shell de lectura DOCX** (mismo extractor XML en memoria documentado arriba, sin archivo persistido; su salida no explicitó exit code). El tiempo de Jest NO es latencia del proveedor. No se repitieron102 ni suites históricas42/13/33, ni tests globales, npm test/pretest, PG, migraciones, instalaciones o Git. Hubo un fallo inicial real de tsc declarado; ningún fallo de Jest/ESLint.

### Pendientes, sin cierre comercial

Resultado exclusivamente LOCAL del subset/parser/fixtures. No hay aceptación API, petición final-schema real ni evaluación comercial. Pendientes: bootstrap/contexto proyecto real, wire de petición/conversación/call_id entre turnos, soporte de reasoning/SSE/otras variantes si se autorizara, aceptación del schema por cuenta/modelo/snapshot, calidad/español/selección, privacidad/minimización/región/retención, presupuesto/coste/tokens, deadline/cancelación reales y activación. No se amplía17A, no se introduce autoridad privada17D, no se cierra RF25/RF26/Fase4. Si integrar exigiera cambiar contratos ratificados o una validación referencial no segura, corresponde STOP y autorización adicional.
