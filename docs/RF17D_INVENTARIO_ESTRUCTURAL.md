# RF17D — Inventario estructural y presupuesto de payload (2026-11-30)

## Alcance

Bloque **17D-1** autorizado exclusivamente como analizador puro y aislado. Recibe un
`unknown` con la forma de `EntradaProveedor17A`, lo valida con los schemas 17A ya
existentes y devuelve **solo estructura**: rutas de campo, tipos, conteos y bytes.
No devuelve, imprime ni registra valores de pregunta, títulos, nombres, IDs ni
contenidos.

No se reabre ni modifica ningún contrato ratificado. D17D-01…D17D-08 continúan
**NO ratificadas**. En particular, este bloque no decide identidad literal frente a
seudonimización (D17D-01) ni fija un tope de bytes (D17D-07).

Fuera de alcance: DI, `AppModule`, controlador, ruta HTTP, proveedor real, red, SDK,
claves, PostgreSQL, migraciones, logs, RF22, 17C, RF27, módulo 15 y clientes.
Tampoco se importan `orquestador-17a.ts` ni `captura-herramientas-17a.ts`.

## Archivos nuevos

- `src/aplicacion/asistente/inventario-17d.ts` — analizador puro.
- `src/aplicacion/asistente/inventario-17d.spec.ts` — suite focal con fixture sintético.
- `docs/RF17D_INVENTARIO_ESTRUCTURAL.md` — este informe.

No se modificó ningún archivo existente.

## Interfaz

```ts
inventarioEstructural17D(entrada: unknown, opciones?: unknown): InventarioEstructural17D
```

Respuesta serializable en éxito:

```ts
{
  ok: true;
  herramientasUsadas: NombreTool17A[];      // únicas, en orden de schema
  rutas: Array<{ ruta: string; tipo: 'string' | 'number' | 'boolean' | 'null'; bytes: number }>;
  totalBytes: number;
  secciones: { pregunta: number; herramientas: number; resultados: number; contenedor: number };
  presupuesto?: { limite: number; total: number; excede: boolean };
  manifiesto: { resultados: number; rutas: number; profundidadMaxima: number };
}
```

- `presupuesto` solo aparece si se pasó `presupuestoBytes` en las opciones.
- Sin presupuesto se informa `totalBytes` y no se impone límite de producto.
- Si se excede, `excede: true`; **no** se trunca, rechaza ni transforma el análisis.
- `secciones` desglosa los bytes canónicos de `pregunta`, `herramientas` y
  `resultados`; `contenedor` es `totalBytes` menos esas tres partes (claves, llaves,
  comas y demás puntuación del objeto de nivel superior). Invariante:
  `pregunta + herramientas + resultados + contenedor === totalBytes`, con
  `contenedor >= 0`.
- `presupuestoBytes` debe ser entero seguro `> 0`. Cualquier otro valor (cero,
  negativo, fracción, cadena, `NaN`, `Infinity`, fuera de rango seguro) falla cerrado.
- `opciones` debe ser objeto plano con, como máximo, `presupuestoBytes`; `null`,
  claves extra, accessors o símbolos fallan cerrado.
- `profundidadMaxima` cuenta componentes de ruta, incluidos índices de array. La raíz
  de cada resultado es `resultados[i].datos` (profundidad 3).

Ante cualquier entrada inválida se lanza `TypeError('Entrada de inventario no válida')`.
El mensaje es constante, sin eco de valores, sin JSON del input, sin `cause` ni datos
del error original.

## Validación fail-closed

Se reutilizan `objeto17A`, `claves17A`, `array17A`, `validarSchema17A` y `schemas17A`.
No se crean schemas paralelos.

- Entrada: objeto plano o de prototipo `null`; claves exactas
  `pregunta`, `herramientas`, `resultados`; sin claves extra.
- `pregunta`: `string`, no vacía, no solo espacios, máximo 2000 unidades UTF-16.
- `herramientas`: debe ser **canónicamente igual a `schemas17A`**. La comprobación usa
  `canonico` sobre ambos valores: claves de objeto ordenadas, arrays en orden y
  comparación estructural completa. Falla cerrado ante cualquier diferencia, incluida
  clave ausente/sobrante, keyword extra (`description`, etc.), tipo, formato, `enum`,
  `required`, `additionalProperties`, `default`, `minimum`/`maximum`, `anyOf` o tupla.
  La igualdad es estructural, no una forma laxa: una representación equivalente que un
  futuro adaptador necesitara exigirá un mapeo ratificado aparte, nunca aceptación
  silenciosa.
- `resultados`: array no disperso, sin propiedades extra; cada elemento es objeto
  plano con exactamente `nombre` y `datos`; `nombre` debe ser una de las cinco
  herramientas de `schemas17A`; `datos` se valida con
  `schemas17A[nombre].resultado`.
- Se rechazan prototipos no planos, accessors/getters (sin invocarlos), símbolos,
  claves `prototype`/`constructor`/`__proto__`, arrays dispersos o enriquecidos,
  `null` donde no corresponde, tipos incorrectos, números no finitos y herramientas
  desconocidas.
- Las rutas se generan **solo** recorriendo `schemas17A[nombre].resultado`; nunca se
  itera el conjunto de claves recibidas para decidir una ruta.
- Repetir la misma herramienta en `resultados` es válido: son invocaciones distintas
  con su propio corte, conforme a §18.4.1. No se deduplican resultados; solo
  `herramientasUsadas` resume nombres únicos.

## Definición de bytes

`bytes` por hoja es `Buffer.byteLength(canonico(valorHoja), 'utf8')`, donde
`canonico` serializa solo el valor primitivo ya validado:

- `string`: JSON con comillas y escapes de control/comillas/barra invertida;
- `number`: su representación JSON;
- `boolean`: `true`/`false`;
- `null`: `null` (4 bytes).

`totalBytes` es `Buffer.byteLength(canonico({ pregunta, herramientas, resultados }),
'utf8')`: JSON canónico del payload validado, con claves de objeto ordenadas,
arrays en su orden, comillas, comas, llaves y corchetes incluidos. Incluye la
pregunta y las cinco definiciones de herramientas, aunque no se emitan como rutas.
No incluye las opciones de la llamada.

`secciones.pregunta`, `secciones.herramientas` y `secciones.resultados` son los bytes
UTF-8 canónicos de cada valor de nivel superior, calculados por separado con
`canonico`. `secciones.contenedor = totalBytes − (pregunta + herramientas +
resultados)` y representa las claves, comillas de clave, dos puntos, comas y llaves
del objeto de nivel superior. La prueba verifica la invariante
`suma + contenedor === totalBytes` y `contenedor >= 0`.

Consecuencias explícitas:

- La suma de `rutas[].bytes` **no** es igual a `totalBytes`: el total incluye
  nombres de campo, definiciones de herramientas, pregunta, contenedores y
  puntuación JSON.
- `rutas[]` cubre solo hojas de datos de resultados derivadas de los schemas 17A.
  La pregunta y las definiciones de herramientas no generan rutas, pero sí cuentan
  en `totalBytes` y tienen su propio valor en `secciones`.
- Unicode multibyte se cuenta en UTF-8. Para el valor `áéíóú漢字`, la cadena canónica
  `"áéíóú漢字"` mide 18 bytes; el valor sin comillas mide 16 bytes.
- Este bloque **no** decide si el producto prefiere medir bytes de valor, bytes de
  JSON canónico u otra unidad. La unidad anterior es la definida y probada aquí.

## Tipos identificados por tool (solo nombres de campo)

| Tool | Hojas y tipos observados |
|---|---|
| `obtener_resumen_proyecto` | `proyectoId` string; `calculadoEn` string; `metricas.proyectoId` string; `metricas.calculadoEn` string; `metricas.total/hechas/pendientes/enCurso/trabajoPendiente/vencidas` number; `metricas.progreso` number; `metricas.ritmo.disponible` boolean; `metricas.ritmo.motivo` string; `fechas.fechaInicio/fechaFin` string o null; `miembros[].id/nombre` string. |
| `listar_tareas` | `datos[].id/titulo/proyectoId` string; `datos[].estado/prioridad` string; `datos[].fechaLimite` string o null; `datos[].tareaPadreId` string o null; `datos[].responsable` objeto o null; `datos[].responsable.id/nombre` string; `datos[].vencida` boolean; `meta.pagina/tamanoPagina/total/totalPaginas` number. |
| `proximos_vencimientos` | `datos[]` con los mismos campos de tarea, sin estado `HECHA` y con `fechaLimite` string; `meta.*` number; `ventana.tipo/zonaHoraria` string; `ventana.desde/hastaExclusivo` string; `calculadoEn` string. |
| `carga_por_persona` | `calculadoEn` string; `personas[].miembro.id/nombre` string; `personas[].countsPendientes/vencidas` number; `categorias` tupla de dos objetos; `categorias[].tipo` string; `categorias[].countsPendientes/vencidas` number. |
| `estimar_termino` | `proyectoId` string; `calculadoEn` string; `tareasRestantes` number; `estimacion.disponible` boolean; `estimacion.motivo` string. |

## Resultados objetivos con el fixture sintético

Fixture con pregunta, títulos, nombres e IDs inventados (`Persona A`,
`proyecto-sintetico-17d`, etc.) y las cinco herramientas:

```text
resultados:          5
rutas:               65
profundidadMaxima:   7
totalBytes:          9223
suma rutas[].bytes:  725

secciones:
  pregunta:          59
  herramientas:      7189
  resultados:        1932
  contenedor:        43
  suma + contenedor: 9223
```

Con el nombre Unicode `áéíóú漢字`, las hojas de resultados crecen y el desglose
cambia sin alterar pregunta, herramientas ni contenedor:

```text
totalBytes:          9244
secciones.pregunta:  59
secciones.herramientas: 7189
secciones.resultados: 1953
secciones.contenedor: 43
suma + contenedor:   9244
```

Rutas representativas verificadas:

- `resultados[0].datos.fechas.fechaInicio` → `null`, 4 bytes (rama `anyOf`).
- `resultados[0].datos.miembros[0].nombre` → `string`.
- `resultados[3].datos.categorias[1].countsPendientes` → `number` (tupla).
- `resultados[2].datos.ventana.tipo` → `string`.

Presupuesto:

- `presupuestoBytes = totalBytes` → `excede: false`.
- `presupuestoBytes = 1` → `excede: true`, mismas rutas y mismo `totalBytes`.
- Valores inválidos → `TypeError` genérico.

Aserción explícita: `JSON.stringify(resultado)` no contiene la pregunta, títulos,
nombres, IDs ni el correo ficticio usados en el fixture.

## Verificación ejecutada

Desde `Backend-SamProject/`, sin npm lifecycle, sin PostgreSQL y sin suites previas:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
→ exit 0, sin diagnósticos

node node_modules/eslint/bin/eslint.js src/aplicacion/asistente/inventario-17d.ts src/aplicacion/asistente/inventario-17d.spec.ts
→ exit 0, sin diagnósticos

node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/aplicacion/asistente/inventario-17d.spec.ts
→ 1 suite, 27/27 pruebas PASS, ~7.0 s
```

Cobertura de la suite: entrada válida con los cinco tools; `anyOf` de fechas null;
tupla `categorias`; clave extra; campo fuera de schema; accessor sin invocación;
prototipo no plano; símbolo; tool desconocida; array disperso y con propiedad extra;
tipo incorrecto; definición de herramienta nula; **igualdad canónica de
`herramientas`** (keyword extra, `enum`, `required`, `additionalProperties`,
`argumentos:{}`, herramienta eliminada o extra); Unicode multibyte; desglose de
secciones con invariante; presupuesto no excedido, excedido e inválido; repetición
legítima de herramienta; ausencia de valores sensibles en el resultado serializado.

## Límites

- No acredita SQL, red, proveedor, SDK, despliegue ni comportamiento de un adaptador
  real. Solo analiza el objeto que recibe en memoria.
- No prueba que un futuro adaptador entregue exactamente este payload; produce
  evidencia estructural para esa revisión. La igualdad de `herramientas` es canónica
  y estructural contra `schemas17A`: cualquier representación equivalente distinta
  requiere un mapeo ratificado aparte, no aceptación silenciosa.
- No decide D17D-01 (literal frente a seudonimización) ni D17D-07 (cifra de tope y
  política de exceso). No hay límite por defecto.
- No redacta ni detecta PII en la pregunta: solo cuenta sus bytes. La pregunta libre
  sigue siendo el mayor riesgo residual de §21 y puede contener secretos.
- No modifica 17A, 17B, 17C, RF22, módulo 15 ni clientes; no hay migraciones ni
  instalaciones.
- No se actualizan `ESTADO.md`, `CONTRATO_API.md` ni `DECISIONES.md`; esa actualización
  corresponde al orquestador.

## Decisiones pendientes

- **D17D-01:** conjunto mínimo e identidades (A literal / B seudonimización). Sin
  decisión no se conecta proveedor.
- **D17D-07:** tope de bytes y comportamiento al exceder. Este bloque solo informa
  `excede`; no fija cifra ni falla por tamaño.
- **Unidad de medida:** confirmar si el producto quiere bytes de JSON canónico,
  bytes de valor o ambos. Aquí se define y prueba JSON canónico por hoja, por sección
  y total.
- **Alcance de rutas:** confirmar si la pregunta y las definiciones de herramientas
  deben aparecer también como rutas. Aquí solo se resumen en `secciones` y
  `totalBytes`.
- **Representación equivalente de herramientas:** cualquier adaptador futuro que no
  use exactamente `schemas17A` necesitará un mapeo ratificado que preserve la
  validación backend; este analizador no acepta variantes silenciosamente.
- **D17D-02…D17D-06 y D17D-08:** aviso, candidato/modelo, condiciones del tercero,
  presupuesto, observabilidad y autorización de activación siguen pendientes.
