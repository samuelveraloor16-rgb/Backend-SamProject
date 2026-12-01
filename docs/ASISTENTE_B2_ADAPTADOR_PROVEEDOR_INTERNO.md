# B2 — Adaptador técnico de proveedor IA (interno, reversible, NO conectado)

**Fecha:** 2026-12-01
**Estado:** implementación técnica interna aislada. **B2 NO está conectado.**
**Autorización:** solo `Backend-SamProject`, archivos nuevos, sin Git, sin PostgreSQL, sin migraciones, sin instalaciones, sin SDK, sin claves y sin red comercial.

---

## 1. Alcance

Se implementa un **adaptador de infraestructura** que satisface `PuertoProveedorIA`
(`responder(entrada): Promise<unknown>`) sin modificar el puerto 17A, el
orquestador, los schemas, el render, la frontera 17B2, 17C, 17D, RF22, RF27, RF28,
el módulo 15 ni `AppModule`/`main`.

Lo que B2 **sí** hace:

- Define un **contrato de cable neutral, privado y versionado** (`b2-v1`) para
  transportar exactamente `{ pregunta, herramientas, resultados }`.
- Traduce la respuesta neutral a la `SalidaProveedor17A` por referencias.
- Acota una llamada con timeout propio, límite de bytes y presupuesto por
  operación, con `AbortSignal` **solo** en la frontera técnica de transporte.
- Falla cerrado sin exponer cuerpo, cabeceras, nombres, títulos, tokens, claves
  ni causas.

Lo que B2 **no** hace (explícito):

- No elige proveedor comercial, modelo, región ni formato propietario.
- No lee variables de entorno, no maneja API keys, no implementa autorización.
- No usa `fetch`, no abre sockets productivos y no implementa transporte de red
  externo. El único socket existente es el loopback `127.0.0.1` de PUERTO
  EFÍMERO que crea y cierra el spec anterior como driver de prueba.
- No registra el adaptador en DI, no lo importa desde código productivo, no
  habilita endpoint ni envía datos a ningún tercero.
- No define un límite de bytes "de producción": el tope es configuración
  explícita y en las pruebas es un valor de TEST.
- No valida argumentos de salida contra los schemas (esa sigue siendo autoridad
  de 17A), pero **sí** exige que `herramientas` sea canónicamente igual a
  `schemas17A` y que cada `resultados[].datos` valide contra el `resultado`
  ratificado de su tool antes de serializar.

---

## 2. Contrato de cable neutral `b2-v1`

### 2.1 Petición

Cabecera estática no PII:

```
x-samproject-contrato-ia: b2-v1
```

Cuerpo JSON con **exactamente tres claves** y ningún campo de identidad,
contexto, flags, historial, configuración, cuota ni autorización:

```json
{
  "pregunta": "<texto de la consulta>",
  "herramientas": { "<nombre de las 5 tools>": { "argumentos": {}, "resultado": {} } },
  "resultados": [ { "nombre": "<tool>", "datos": {} } ]
}
```

Cabeceras de petición, mínimas y sin identidad:

```
content-type: application/json; charset=utf-8
accept: application/json
x-samproject-contrato-ia: b2-v1
```

No se envía `Authorization`, cookies, `usuarioId`, `espacioId`, correo, rol,
nombre de proyecto, cuota, historial ni configuración.

**Notación interna, no traducción comercial.** `herramientas` transporta la
notación interna 17A tal cual, incluida `tuple`, `anyOf`, `enum`, `const`,
`default`, `minimum/maximum` y `additionalProperties:false`. **No** se presenta
como JSON Schema estándar ni se finge compatibilidad con ningún proveedor. La
traducción futura a un formato comercial (por ejemplo `prefixItems`/`items:false`)
sigue **PENDIENTE de diseño y aprobación**.

### 2.2 Respuesta

Sobre neutral con una sola decisión (nada de lotes):

```json
{ "decision": { "tipo": "herramienta", "nombre": "<tool>", "argumentos": {} } }
```

```json
{ "decision": { "tipo": "final", "referencias": [ { "resultado": 0, "ruta": [] } ] } }
```

Reglas estrictas:

- Raíz exactamente `{ decision }`; `decision` exactamente 3 claves
  (`herramienta`) o 2 (`final`).
- `nombre` dentro de la allowlist de las cinco herramientas; nunca un nombre
  desconocido.
- `argumentos` debe ser objeto plano; su validez semántica la decide 17A.
- `final` exige referencias no vacías, `resultado` entero no negativo y `ruta`
  con segmentos `string|number` sin `__proto__`/`prototype`/`constructor`.
- Se rechaza JSON inválido/truncado, campos faltantes/sobrantes, tipos
  inválidos, prototipos no planos, símbolos, accessors, arrays con propiedades
  extra y huecos. Sin reparación ni normalización permisiva.
- `final` solo admite referencias backend: nunca prosa, cifras, fechas ni
  nombres aportados por el modelo.

Se preserva la finalidad de **function calling estricto**: una sola tool por
turno, sin lotes/paralelo, sin reparación y sin que el modelo calcule cifras o
redacte datos; el backend sigue siendo la única fuente de verdad.

### 2.3 Allowlist de herramientas (igualdad canónica 17A)

`obtener_resumen_proyecto`, `listar_tareas`, `proximos_vencimientos`,
`carga_por_persona`, `estimar_termino`.

La allowlist runtime se construye desde un `Record<NombreTool17A, true>` para que
el compilador exija exhaustividad con la unión ratificada en 17A. **No** se
importan validadores de 17D.

### 2.4 Allowlist canónica y validación de resultados (endurecimiento)

`serializarEntradaB2` no confía en la copia inerte: tras copiar, exige que
`herramientas` tenga **exactamente las cinco claves** y sea **canónicamente
igual** a `schemas17A` (orden de claves de objeto irrelevante; orden de arrays,
`enum`, `required`, `tuple`, `const`, `default`, `minimum/maximum` y
`additionalProperties` intactos). Un schema vacío, omitido, con keyword extra o
con cualquier valor alterado se rechaza **antes** de cualquier llamada HTTP.

Cada `resultados[].datos` se valida con
`validarSchema17A(schemas17A[nombre].resultado, datos)` original (sin 17D) y se
reconstruye como `{ nombre, datos }` exacto. Un campo adicional —incluido uno PII
sintético anidado— o un requerido faltante se rechaza. La validez de los
**argumentos** de salida sigue siendo autoridad de 17A; B2 no añade un segundo
motor permisivo.

Este filtro es defensa en profundidad: el orquestador 17A ya valida los datos de
cada tool antes de publicarlos, y la función de serialización también se protege
si un driver futuro la invoca directamente. Un fallo de integridad de payload se
trata como rechazo genérico de transporte (`NO_DISPONIBLE`), nunca como
`VALIDACION` del modelo.

---

## 3. Archivos nuevos

| Archivo | Contenido |
|---|---|
| `src/infraestructura/ia/contrato-wire-ia-b2.ts` | Serialización/parseo puros y estrictos del sobre neutral, allowlist, copia inerte por descriptores, versión `b2-v1`. |
| `src/infraestructura/ia/adaptador-proveedor-http-b2.ts` | `AdaptadorProveedorHttpB2 implements PuertoProveedorIA`; frontera HTTP abstracta inyectada; timeout, presupuesto, bytes, `AbortSignal`, clasificación de errores. |
| `src/infraestructura/ia/adaptador-proveedor-http-b2.spec.ts` | Servidor HTTP falso en `127.0.0.1` con puerto efímero, cerrado en la prueba; doble en memoria; integración focal con el orquestador 17A original. Bloque de 42 pruebas ya aprobado. |
| `src/infraestructura/ia/endurecimiento-b2.spec.ts` | Incremento focal de 13 pruebas: allowlist canónica de schemas, resultados con campo extra/PII, plazo monotónico tras serializar/`await`/traducir y presupuesto compartido. Solo frontera en memoria (sin repetir el loopback). |
| `docs/ASISTENTE_B2_ADAPTADOR_PROVEEDOR_INTERNO.md` | Este informe. |

No se modificó ningún archivo existente fuera de los archivos B2 nuevos. La
carpeta `src/infraestructura/ia/` es nueva.

---

## 4. Frontera HTTP abstracta (sin transporte productivo)

```ts
interface FronteraHttpB2 {
  enviar(peticion: PeticionHttpB2): Promise<RespuestaHttpB2>;
}
```

- El adaptador **solo** llama a `frontera.enviar(...)`; no conoce `http`,
  `https` ni `fetch`.
- La única implementación de `FronteraHttpB2` vive en los `.spec.ts`:
  - `fronteraNodeHttp` (spec anterior): `node:http` contra `127.0.0.1` en puerto
    efímero, creado y cerrado dentro de la prueba. Ahora factoría con máximo
    privado explícito, conectado al lector limitado descrito en §11. No es un
    listener productivo.
  - `fronteraMemoria` (ambos specs): doble determinista para timeout, cancelación
    y agotamiento de plazo.
- Las pruebas **no abren conexiones externas** ni usan sockets productivos. El
  driver de loopback del spec anterior usa **TCP local real** sobre `127.0.0.1` y
  un puerto efímero, y se cierra de forma determinista; no hay destino remoto ni
  listener productivo.

Configuración **solo explícita por constructor**, sin env ni defaults
comerciales: `frontera`, `urlBase`, `ruta`, `timeoutMs`, `presupuestoMs`,
`maxBytesRespuesta`, `reloj` monotónico inyectado y `permitirHttpBucleLocal`
(falso por defecto).

HTTPS es obligatorio. `http://` solo se acepta para `127.0.0.1` con el flag
explícito de pruebas.

---

## 5. Semántica de error y preservación de `VALIDACION`

El puerto 17A no recibe `AbortSignal` ni deadline: **no se modificó**. El
orquestador traduce *cualquier* rechazo del proveedor a `NO_DISPONIBLE`. Por eso
el adaptador separa transporte de semántica:

| Situación | Adaptador | Resultado 17A |
|---|---|---|
| 2xx JSON y sobre neutral válido | devuelve `DecisionB2` | herramienta/final |
| 2xx JSON pero sobre inválido: JSON inválido/truncado, campos faltantes/sobrantes, nombre fuera de allowlist, tipos inválidos, lote | devuelve centinela `{ tipo: 'salida_invalida_b2' }` | `VALIDACION` |
| Payload propio fuera de allowlist: schemas alterados/vacíos, resultado con campo extra/PII o requerido faltante | `throw ErrorTransporteB2` **antes** de la frontera | `NO_DISPONIBLE` |
| 429/5xx/3xx, red caída, timeout, cancelación, `content-type` no JSON, exceso de bytes, forma de frontera inválida | `throw ErrorTransporteB2` genérico | `NO_DISPONIBLE` |

El centinela **no es contenido del modelo ni se renderiza**: 17A solo reconoce
`tipo:'herramienta'|'final'`, y cualquier otro `tipo` produce `VALIDACION`
(§18.3). Así se preserva la clasificación exigida sin tocar 17A y sin introducir
un segundo motor permisivo.

La validación de argumentos y de la selección final sigue siendo la de
17A/schemas/render. El adaptador **no completa argumentos**, no inserta
`proyectoId`, no resuelve alias y no repara la salida. Un nombre desconocido se
rechaza en el sobre; un campo extra en argumentos pasa la forma del cable y lo
rechaza `argumentos17A` (autoridad 17A), también como `VALIDACION`.

Nunca se propaga cuerpo, cabecera, URL, nombre, título, token, clave ni causa.
Los errores usan mensajes constantes.

---

## 6. Timeout, presupuesto y cancelación

- Instancia = **una operación/consulta**. El presupuesto privado empieza en el
  primer `responder()`; no es un singleton que interfiera entre consultas.
- `timeoutMs` y `presupuestoMs` son enteros `1..15000`; `timeoutMs ≤
  presupuestoMs`.
- Cada llamada usa `min(timeoutMs, restante del presupuesto recién releído)`.
- El plazo se relee con el reloj inyectado (finito y **no regresivo**) **antes de
  enviar, tras serializar, tras el `await` y tras parsear/traducir**. Un
  `setTimeout` puede no dispararse si el event loop se bloquea o si la respuesta
  llega de forma síncrona; por eso decide el reloj, no solo el temporizador.
  Nunca se envía ni se publica una decisión con el presupuesto agotado.
- `AbortSignal` se crea en la frontera de transporte y **nunca** viaja en
  `EntradaProveedor17A`.
- Exactamente **una** petición por `responder()`; sin reintentos ni backoff.
- Cancelación **best-effort**: una resolución o rechazo tardío se absorbe y no
  publica resultados parciales ni dispara llamadas nuevas.
- **No se declara garantía extremo a extremo**: el deadline global de 17A
  (máximo 3 llamadas, 15000 ms) lo fija el orquestador y no se modifica. El
  adaptador solo acota su propia llamada y su presupuesto por operación; el
  origen del deadline global no se inyecta en B2. El llamador debe configurar
  `presupuestoMs` de forma coherente con 17A (documentado, no impuesto).

---

## 7. Garantías fail-closed

- Sin `fetch` y sin imports de red en producción: el adaptador no hace I/O.
- Sin credenciales, sin `Authorization`, sin cookies y sin URLs comerciales.
- Sin logs de pregunta, resultados, nombres, títulos, tokens, claves, cabeceras
  ni cuerpo (ni en errores ni en causas); hay prueba con espías de consola.
- Prevalidación por descriptores propios antes de `JSON.stringify`: evita
  getters/`toJSON`, símbolos, prototipos extraños, huecos, arrays con propiedades
  extra, ciclos, `undefined`, `bigint`, funciones y números no finitos.
- Copia allowlist del payload; nunca se envían capacidades privadas
  (`LecturaRetenida17A`, verificadores, testigos).
- Allowlist canónica: `herramientas` debe ser estructuralmente igual a
  `schemas17A` y cada `resultados[].datos` valida con `validarSchema17A`
  original; un schema alterado o un dato extra/PII se rechaza antes de HTTP.
- Rechazo de sobre inválido, lote, nombre no autorizado, tipos inválidos,
  respuestas incompletas/truncadas y exceso de bytes.
- Error genérico sin cuerpo/causa para red, timeout, cancelación, 429, 5xx y 3xx.
- El adaptador no está registrado en DI y ningún archivo productivo lo importa
  (verificado por lectura).

---

## 8. Verificación ejecutada (honesta)

### 8.1 Registro histórico: incremento de allowlist y plazo (turno anterior)

Comandos ejecutados en `Backend-SamProject/` y salidas reales:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
TSC_EXIT=0

node node_modules/eslint/bin/eslint.js \
  src/infraestructura/ia/contrato-wire-ia-b2.ts \
  src/infraestructura/ia/adaptador-proveedor-http-b2.ts \
  src/infraestructura/ia/endurecimiento-b2.spec.ts \
  src/infraestructura/ia/adaptador-proveedor-http-b2.spec.ts
ESLINT_EXIT=0

node node_modules/jest/bin/jest.js --runInBand --runTestsByPath \
  src/infraestructura/ia/endurecimiento-b2.spec.ts
Test Suites: 1 passed, 1 total
Tests:       13 passed, 13 total
JEST_EXIT=0
```

Iteración de este incremento (trazabilidad):

1. Primer `eslint` sobre el nuevo spec: 1 error `no-unused-vars` por un
   `_omitido` de desestructuración; se reemplazó por un objeto explícito sin
   campo requerido.
2. Re-ejecución: `tsc` 0, ESLint 0, Jest 13/13.

### 8.2 Registro separado (sin sumar)

- **42 pruebas previas** del bloque B2 anterior, ya aprobadas. **No se
  reejecutaron en este incremento** por instrucción explícita de no repetir la
  suite anterior; se mantienen como registro histórico separado. Su
  compatibilidad se revisó por inspección: usan `schemas17A` canónicos y
  resultados que validan contra el schema, y sus relojes son constantes o
  monótonos.
- **13 pruebas nuevas** del incremento de endurecimiento, ejecutadas arriba:
  `13 passed, 13 total`.
- Totales de este turno: **42 previas (no reejecutadas) + 13 nuevas aprobadas**,
  sin combinar conteos ni sumar pasadas/fallidas.

Casos nuevos cubiertos por `endurecimiento-b2.spec.ts`:

- Rechazo de `herramientas` vacías, omitidas o con sexta tool antes de HTTP.
- Rechazo de schemas alterados: keyword extra, `enum` invertido y
  `maximum` cambiado.
- Aceptación de schemas canónicamente iguales con claves de objeto reordenadas.
- Rechazo de `resultados[].datos` con campo extra/PII sintético en nivel superior
  y anidado, y con requerido faltante.
- Aceptación de resultados válidos de `estimar_termino` y `listar_tareas` con
  forma exacta `{ nombre, datos }`.
- Rechazo de reloj `NaN` o regresivo sin llamar a la frontera.
- Agotamiento del presupuesto tras serializar y antes de enviar.
- Agotamiento tras respuesta inmediata sin que dispare el temporizador.
- Agotamiento tras parsear/traducir sin publicar la decisión.
- Dos llamadas comparten el presupuesto de la misma operación.
- Payload fuera de allowlist rechazado por el adaptador sin llamar a la frontera.
- Integración focal con `OrquestadorAsistente17A` original: sobre con `final` sin
  referencias → `VALIDACION`; plazo agotado antes de enviar → `NO_DISPONIBLE`
  sin tocar la frontera ni ejecutar tool.

No se ejecutaron suites globales, PostgreSQL, cuota, clientes, migraciones, ni
las suites 20/20/93/107/17D. No se repitió la suite de 42.

---

## 9. Condiciones PENDIENTES para un proveedor real

Ninguna de estas condiciones está cumplida. B2 **no** selecciona ni conecta
proveedor.

- [ ] **Modelo y function calling estricto:** candidato/modelo/versión aprobados;
      JSON Schema estricto con `additionalProperties:false`, una sola tool por
      turno, rechazo de batch/paralelo y traducción fiel de `anyOf`, tuplas,
      `enum`, `const`, `default`, `minimum/maximum` sin imponer `required` ni
      `null` nuevos.
- [ ] **Región y residencia:** región fijada contractualmente, sin failover
      silencioso a otra región; prohibición de fallback en el adaptador.
- [ ] **Retención del tercero y base/consentimiento:** no entrenamiento, sin
      revisión humana, retención cero o plazo explícito aprobado, subencargados,
      borrado, DPA/condiciones aceptadas y base legal/consentimiento revisados.
- [ ] **Presupuesto, tokens y coste:** precio entrada/salida/function calling,
      coste de schemas, tope duro mensual, alertas y comportamiento al exceder;
      modelado del payload máximo con hasta 3 llamadas.
- [ ] **Conformidad y sanitización de SDK/APM/proxy:** licencia y seguridad del
      SDK si se usara, telemetría de contenido desactivada, egreso restringido,
      TLS, clave solo servidor y rotable, y garantía de que clientes/bundles no
      contienen claves.
- [ ] **Minimización y aviso:** conjunto mínimo aprobado, tratamiento de
      identidades (literal vs seudonimización), tope de bytes definitivo y aviso
      visible antes del primer envío.
- [ ] **Decisiones D17D-01…D17D-08** cerradas. Estado real y matizado:
      **D17D-07 ya está ratificada de forma limitada** — distingue bytes totales
      de bytes variables de pregunta/resultados, **sin límites numéricos**; el
      analizador 17D-1 solo informa exceso, no es gate de envío. **D17D-01 está
      condicionada** (B como objetivo de privacidad, no ratificación definitiva).
      **D17D-02…D17D-06 y D17D-08 siguen pendientes.** Faltan además
      minimización probada con fixtures, feature flag OFF por defecto, 17C
      validado con SQL real y autorización expresa de activación.

Hasta entonces: **sin proveedor aprobado, sin adaptador conectado, sin endpoint
habilitado y sin envío alguno.**

---

## 10. Limitaciones conocidas de B2

- B2 no incluye bootstrap de proyecto ni resolución de identidad/espacio: los
  escenarios de prueba usan un `proyectoId` de fixture conocido y la limitación
  queda documentada. El alcance del proyecto lo fija 17A/contexto servidor.
- `maxBytesRespuesta` es una cifra de configuración explícita; en las pruebas es
  un valor de TEST, no un límite de producción aprobado.
- El **adaptador abstracto** sigue comprobando bytes sobre el cuerpo ya recibido;
  no puede imponer un cap de lectura a cualquier frontera. §11 añade un lector
  cooperante conectado exclusivamente al driver falso de pruebas. No es un cap
  de RAM ni "wire" absoluto. Un driver productivo futuro deberá implementar y
  acreditar su propio control durante lectura antes de habilitarse.
- El adaptador no implementa la traducción a un proveedor comercial; el contrato
  neutral transporta la notación interna 17A.
- El presupuesto del adaptador no es el deadline global de 17A: no se declara
  garantía extremo a extremo.

---

## 11. ETAPA2 — Cap cooperante durante lectura HTTP B2 (2026-12-01)

Autorización posterior al dictamen ETAPA1: únicamente vía compatible de alcance
limitado. **Ningún cambio** a `PeticionHttpB2`, `RespuestaHttpB2`, `FronteraHttpB2`,
configuración del adaptador, puerto17A ni contratos ratificados. El adaptador
original no se modificó. No se modificó documentación de orquestación.

### 11.1 Archivos exactos de este incremento

| Archivo | Cambio |
|---|---|
| `src/infraestructura/ia/limitador-lectura-http-b2.ts` | Nuevo lector interno reutilizable por invocación, sin sockets ni estado compartido. |
| `src/infraestructura/ia/limitador-lectura-http-b2.spec.ts` | Nueva suite focal sintética: lector y composición privada con adaptador original. |
| `src/infraestructura/ia/adaptador-proveedor-http-b2.spec.ts` | Solo conexión/configuración del driver falso: factoría recibe máximo privado y usa lector; limpieza de cancelación/error de solicitud. Sin ejecutar su suite histórica. |
| `docs/ASISTENTE_B2_ADAPTADOR_PROVEEDOR_INTERNO.md` | Este informe y precisión del alcance actual. |

### 11.2 Funcionamiento y límites reales

- `leerRespuestaLimitadaB2(respuesta, solicitud, senal, maxBytes)` exige máximo
  entero seguro positivo explícito, sin valor predeterminado ni configuración de
  producción. Cada invocación crea buffers/contador/estado propios, sin instancia
  compartida entre operaciones. Solo retorna `Promise<string>` al EOF completo;
  no hay getters de contenido, callbacks parciales ni mecanismo de recuperación.
- Compara `trozo.byteLength` real contra `maxBytes - acumulado` **antes** de
  `Buffer.from` y de retener el chunk. No consulta `Content-Length`. Máximo exacto
  permitido; primer byte excedente rechazado. Solo acepta buffers binarios del
  driver Node, sin `setEncoding`; concatena y decodifica UTF8 una sola vez al
  final, preservando caracteres multibyte partidos entre chunks.
- Exceso, aborto, cancelación, error de respuesta/solicitud, cierre prematuro,
  EOF con `complete:false` o fallo de copia ⇒ cerrar lógicamente una vez, quitar
  listeners propios, descartar referencias de buffers/contador y destruir cada
  recurso si todavía no está destruido/cerrado. Rechaza inmediatamente con
  `ErrorTransporteB2` constante, sin causa ni contenido, sin esperar `end`.
- Errores encolados durante destrucción se absorben mediante un sink sin datos
  hasta `close`, donde se retira. Eventos `data/end/abort` tardíos no reconstruyen
  buffers ni producen nueva publicación/destrucción. No hay retry. Descartar
  referencias **no promete borrado físico del heap**.
- La factoría `crearAdaptadorBucleLocal` resuelve **una sola cifra sintética** de
  `maxBytesRespuesta` (conservando el fixture previo de 65536 si no se sobrescribe)
  y la inyecta tanto en el driver falso como en el adaptador. Esta coherencia es
  de **composición privada de pruebas**, no una garantía del contrato HTTP ni una
  encapsulación que impida inyectar otra frontera mal configurada.
- El chunk recibido ya fue asignado por Node; los buffers internos de Node/TCP,
  la concatenación y la cadena final no están cubiertos por un cap absoluto de
  RAM. Se limita lo que este lector admite/retiene de los chunks entregados por
  el parser HTTP, no todos los bytes de red. Los headers falsos se prueban con
  recursos en memoria: no se afirma eludir el framing `Content-Length` de Node.
- Se conserva el rechazo posterior del adaptador, sus errores para 429/5xx y su
  timeout/cancelación best-effort. Ningún proveedor, tercero o transporte
  productivo queda conectado ni acreditado por este lector.

### 11.3 Verificación ejecutada en este incremento

Directamente con los binarios ya instalados, desde `Backend-SamProject/`, sin
`npm test` ni hooks PostgreSQL:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
TSC_EXIT=0

node node_modules/eslint/bin/eslint.js src/infraestructura/ia/limitador-lectura-http-b2.ts src/infraestructura/ia/limitador-lectura-http-b2.spec.ts src/infraestructura/ia/adaptador-proveedor-http-b2.spec.ts
ESLINT_EXIT=0

node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/infraestructura/ia/limitador-lectura-http-b2.spec.ts
Test Suites: 1 passed, 1 total
Tests:       33 passed, 33 total
JEST_EXIT=0
```

Trazabilidad de runs (no sumar ejecuciones):

1. Primer run: typecheck falló por firma genérica de `jest.fn` y accesos a índice
   posiblemente ausente; Jest no compiló la suite (0 tests ejecutados); lint 0.
2. Corregidos los tipos y añadido caso de fallo de copia: typecheck 0, lint 0,
   Jest **31/31** nuevas aprobadas.
3. Añadidos dos casos de recursos ya destruidos: run final arriba, typecheck 0,
   lint 0 y Jest **33/33** nuevas aprobadas. Es la misma suite incrementada, no
   31 pruebas adicionales a 33.

Cobertura nueva: caps inválidos, vacío completo, máximo exacto UTF8 dividido,
exceso primero/acumulado antes de copia, headers ausentes/falsos, multibyte,
aborted/close/error de ambos recursos/EOF incompleto/cancelación, señal
preabortada, recursos destruidos, chunk no binario, copia defensiva y fallo de
copia, aislamiento por invocación, errores encolados con cleanup, 429/500/503,
misma cifra privada lector/adaptador y timeout del adaptador sin EOF ni logs.

**Separación histórica obligatoria:** las **42 pruebas previas** y las **13 de
allowlist/plazo** NO se reejecutaron en este incremento ni se suman a las 33.
No se ejecutó el spec histórico del loopback: su conexión al lector está revisada
por lectura y typecheck/lint, no acreditada aquí con TCP. Las 33 nuevas usan
recursos EventEmitter sintéticos, sin sockets, y el adaptador original en los
casos de composición; no ejecutan 17A ni acreditan SQL/producción.

### 11.4 Pendientes sin cambios

Bootstrap de proyecto para un modelo real, traducción comercial de schemas,
selección de modelo/proveedor/región, privacidad y condiciones de retención,
claves/egreso, presupuesto productivo, límites numéricos ratificados y checklist
de activación siguen pendientes. El lector no resuelve ninguna de esas puertas,
no conecta17D, no cambia17A ni valida 17C con SQL. No se ejecutaron Git, PG,
migraciones, instalaciones, suites anteriores, SDK ni red externa; sin DI,
AppModule, endpoints, rutas ni clientes nuevos.
