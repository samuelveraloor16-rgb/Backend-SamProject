# RF17D-4.0 — Arnés de composición exclusivamente sintética

## Autorización y archivos

2026-11-30. ETAPA2 posterior a revisión de compatibilidad y registro por el orquestador de la ratificación limitada D17D-15…19 en CONTRATO_API §21.10, DECISIONES y ESTADO. La nota de precedencia ratificada gobierna sobre el borrador histórico inferior. ETAPA1 leyó AGENTS, DERCAS DOCX, adicendum, contrato y código real; ETAPA2 releyó la precedencia registrada. No se modifica el contrato ni documentación de orquestación.

Únicamente tres archivos nuevos:

1. `test/helpers/arnes-composicion-17d4.ts` — arnés y adaptador falso, solo pruebas.
2. `test/arnes-composicion-17d4.spec.ts` — única suite nueva focal, fixtures exclusivamente sintéticos.
3. `docs/RF17D4_ARNES_COMPOSICION_SINTETICA.md` — este informe.

Ninguna edición de módulos actuales17D1/17D2/17D31/17A, schemas, puertos, ejecutores, RF22, RF27,17C, módulo15 o clientes. Sin wiring en producción, controller, DI, SDK, endpoint ni herramientas nuevas. Los nombres y exportaciones nuevos son exclusivamente utilidades locales de tests, no ampliaciones de API productiva.

## Composición real y mapas privados

Cada operación crea instancias independientes de `crearConsultaExperimental17D2` y `crearConsultaExperimental17D31`. Registra los mismos originales copiados por separado, nunca encadena una proyección como si fuera un original. Ambos módulos generan sus UUID privados independientes;31 incorpora personas inicialmente en orden de roster. No se supone interoperabilidad de sus alias ni se extraen mapas internos.

El adaptador correlaciona por las rutas allowlist de las mismas filas/índices: miembros del resumen, responsables de tareas, miembros de carga, ID/título/padre de tareas. Conserva correspondencias privadas alias interno→ID original por módulo y mapas exteriores tipados original→alias y alias→original. No serializa esas correspondencias. El namespace UUID exterior es nuevo por operación, compartido entre prefijos `persona:`/`tarea:`; ordinal por aparición exterior, incluida la pregunta nominativa. Se conservan orden, índices, nulls, relaciones, categorías y cifras originales. Padre inicialmente solo referenciado recibe el mismo alias cuando aparece como tarea.

La pregunta usa realmente la proyección L2 de31, sus patrones y rechazos. Los alias PERSONA de esa proyección se resuelven mediante el resolvedor31 solo backend y se traducen a alias exteriores. Nunca se devuelve el roster ni se inventa una persona por coincidencia parcial. Nombres completos ambiguos/patrones reconocidos/alias ajenos rechazan sin eco. Títulos opacos y IDs/padres de tarea se obtienen de la proyección31 y correspondencia con la lectura original. Ambas vistas siguen los cinco schemas originales.

## Bootstrap y resolución de ámbito

`proveedorFalso17D4` ejecuta un script local en memoria. Entrega a cada paso la instrucción estática `INSTRUCCION_FALSA_17D4`, separadamente de `EntradaProveedor17A`. No añade campo de contexto, instrucciones dinámicas, identidad, credencial o capacidad al puerto actual.

Primera entrada con resultados vacíos; no hay precarga ni ejecución anticipada. Los únicos campos siguen siendo pregunta/herramientas/resultados. La instrucción exige exclusivamente `proyecto:actual`, cinco tools, selección por referencias y ausencia de prosa factual propia.

El marcador sustituye todas las rutas de proyecto existentes en las proyecciones: raíz del resumen y estimación, `metricas.proyectoId` y `datos[].proyectoId` de ambos listados. Carga no tiene campo de proyecto en su schema: su ligadura proviene exclusivamente de la fuente/contexto sintéticos privados inyectados, no de un campo fabricado.

Solo el marcador exacto se resuelve al proyecto privado antes de `argumentos17A`; ID literal real, alias ajeno, vacío, whitespace y nuevos campos fallan. `responsableId` exige alias exterior PERSONA conocido de esa operación; se traduce solo backend antes de validación17A. Ninguna identidad, scope o autorización se toma de la salida vendor o de la pregunta. Como política conservadora del arnés se rechaza el prefijo `proyecto:` en la pregunta y la presencia literal del ID privado de proyecto o de IDs del roster: el bootstrap reside en la instrucción estática, no en texto del usuario. No es detección universal de otros identificadores desconocidos.

## Gate y control de operación

Antes de **cada** llamada al proveedor, el inventario17D1 real valida el payload completo y sus herramientas. Se informa exclusivamente medición numérica:

- `T = totalBytes`.
- `V = secciones.pregunta + secciones.resultados`.
- `F = secciones.herramientas`.
- `C = secciones.contenedor`.
- Invariante `T = V + F + C`.

`limiteVariableBytes` es obligatorio, entero seguro positivo, únicamente de prueba; `V > límite` impide la llamada. No se usa `presupuesto.excede` de17D1, porque compara T. La frontera exacta V se permite aunque T sea mayor. Sin truncamiento, división de páginas, recálculo, fallback ni reintento. Las mediciones devueltas en éxito no contienen payloads, rutas con identidades, mapas ni valores de registros; el error no devuelve mediciones parciales.

Techo fijo de tres llamadas por operación incluyendo la final, sin retries ni reparación de salida inválida. La tercera petición de herramienta no se ejecuta, pues no quedaría llamada para final. `deadlineTotalMs` es configuración instrumental obligatoria entero1…15000. Reloj monotónico y race con presupuesto restante cubren guardas, proveedor, fuente y liberación; nunca reinicia el total por llamada.

Las fuentes falsas entregan datos sintéticos y capacidades privadas de verificación, no SQL. Se comprueba autorización sintética actual antes/después de fases proveedor/fuente y antes de liberar final, revalidando **todas** las capacidades retenidas, incluso resultados no seleccionados. Revocación/fallo/exceso/timeout invalidan toda la operación; se vacían retenciones/mapas y se dispone de ambas consultas en finally. Late resolve/reject queda observado pero no continúa registro, tools ni publicación. No es cancelación del trabajo externo ni borrado físico del heap; copias ya recibidas por el falso no se retiran retroactivamente.

## Final y diagnóstico local

La salida vendor se copia/inspecciona antes de uso: no accessors, herencia, símbolos, extras, arrays dispersos ni campos inventados. Se rechaza prosa/cifras/identidades/HTML aportados por el proveedor. La final permite exclusivamente referencias17A no vacías y válidas. Se validan contra la proyección y se renderizan con el **render17A original contra originales privados**; además `finalizar` real de17D2 debe producir exactamente ese mismo render. Una última revalidación integral precede al éxito.

La respuesta es string de texto plano backend: puede contener originales autorizados deliberadamente para backend/cliente, nunca se reenvía al proveedor. Títulos con caracteres de marcado se citan como datos por el renderer original, no se evalúan ni se convierten a HTML. Meta/página/corte/ventana se mantienen según el renderer, sin inferir cantidades desde longitudes ni completar datos ausentes.

`TEMA_DECLARADO` es un escenario explícitamente declarado por el llamador sintético: produce solo `{diagnosticoLocal:'TEMA_INDETERMINADO'}` después de controles locales, sin proveedor y sin nuevo éxito/final17A. No detecta automáticamente intención temática. No seleccionar título en una referencia es válido y no se interpreta como fallo de autorización. No se promete equivalencia funcional T2/T1 ni se añade una búsqueda por título. Publicar un nuevo resultado indeterminado17A o un nuevo canal productivo sigue requiriendo contrato y STOP separado.

## Verificación ejecutada

Desde `Backend-SamProject/`, binarios instalados directamente, sin npm/pretest/predev:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js test/helpers/arnes-composicion-17d4.ts test/arnes-composicion-17d4.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath test/arnes-composicion-17d4.spec.ts
```

**Resultado final: TypeScript exit0; ESLint focal exit0; Jest1/1 suite,80/80 PASS,0 snapshots,14.195s.** Hubo pasadas intermedias exitosas63/63,75/75 y78/78 al ampliar la misma suite: no se suman al total final80. No se ejecutaron suites históricas56/117/27,17A ni globales.

Cobertura: bootstrap/primera entrada, cinco schemas/render/cifras/metadata, dos tools más final, personas compartidas entre resumen/carga/listados, roster en orden distinto de aparición, padres referenciados primero, homónimos estructurados y nominativos, queries aisladas incluso reutilizando fábrica, scope/IDs reales/alias ajenos/tipos erróneos, T2/títulos originales solo al render, nulls/página vacía con total real, página100 íntegra, resumen/carga150 personas sin límite100 heredado, Unicode/pregunta2000 UTF16/expansión de alias que excede validación, frontera V frente T, exceso inicial y posterior, configuración inválida, tres llamadas/no reparación/retries, output y refs forjadas, getters no ejecutados, sparse/símbolos/prototipos, fuentes incompletas/no concordantes, guards antes/después de fuente/proveedor/antes tool/final, evidencia anterior no seleccionada, timeout de guard/proveedor/fuente, late resolve/reject, originales no mutados/copia retenida aislada y ausencia de logs/mapas expuestos.

## Límites y puertas intactas

- Ningún Git, PG, SQL, migración, instalación, red, SDK, clave, listener, servidor o proveedor comercial ejecutado. Ningún endpoint nuevo disponible.
- Fixtures y capacidades inyectadas no acreditan autorización SQL real, continuidad histórica, cuotas durables, métricas nuevas ni coherencia integral de clientes.16F mantiene indisponibilidad original; no se generan estimaciones.
- La composición reduce exposición; **no anonimiza**. Fechas/cifras/volumen/orden/tiempos siguen correlacionables y el texto desconocido puede conservar PII. Los detectores31 son acotados, no NER ni garantía universal contra secretos. No se autoriza enviar texto residual a terceros.
- Bytes canónicos no son wire, tokens ni coste vendor. Los fixtures amplían evidencia funcional local; no constituyen calibración comercial p50/p95 ni aprobación de límite productivo, margen o presupuesto monetario.
- No se elige candidato/modelo/región/retención ni se autoriza producción. D17D-01 sigue condicionada, D17D-02…06/08 y puertas de aviso/terceros/activación intactas. RF24–28 y Fase4 no se declaran completos; AdminWeb sigue cliente de Fase5 sin cálculos propios.
