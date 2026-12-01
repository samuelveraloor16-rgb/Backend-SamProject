# RF17D-3.1 — Privacidad de texto, prototipo sintético aislado

## Autorización y alcance

2026-11-30. Ratificación **limitada** D17D-09…14 registrada por el orquestador en CONTRATO_API.md §21.9 (nota de precedencia), DECISIONES.md y ESTADO.md, releída antes de implementar. Contexto contrastado en ETAPA1: AGENTS, DERCAS DOCX, adicendum v1.2, §18/21/21.9, memorias completas #13 contexto-general y #15 adminweb-scope, código real17D2, schemas, puerto y render17A.

Solo tres archivos nuevos de esta entrega:

1. `src/aplicacion/asistente/privacidad-texto-17d31.ts`
2. `src/aplicacion/asistente/privacidad-texto-17d31.spec.ts`
3. `docs/RF17D31_PRIVACIDAD_TEXTO_EXPERIMENTAL.md`

Módulo síncrono sin I/O, UUID local mediante `node:crypto.randomUUID()`. No importa17D2, ni orquestador, HTTP, Prisma, proveedor o clientes. Reutiliza helpers de copia/inspección y validación/schemas17A; la dependencia del tipo ResultadoPublico17A es solo TypeScript y no ejecuta render. No hay wiring, endpoint, DI ni cambios de contratos. No se modifica17D1/17D2/17A/RF22/RF27/17C/módulo15/clientes/orquestación. AdminWeb sigue Fase5, sin cálculos propios.

**No es un gate productivo ni autoriza enviar datos.** D17D-01 sigue condicionada, D17D-02…06/08 pendientes y D17D-07 sin cifras de presupuesto. No acredita anonimato, autorización, conformidad legal ni cierre RF24–28/Fase4.

## API local experimental

`crearConsultaExperimental17D31({ proyectoId, roster: [{ id, nombre }] })`

- Contexto y roster sintéticos inyectados, sin lectura de BD ni membresías reales. Roster vacío permitido. IDs no vacíos, únicos por persona y sin prefijos reservados `persona:`/`tarea:`. Nombre normalizado no vacío, formado por letras/marcas Unicode, con guiones/apóstrofos internos y componentes separados por espacios. No demuestra que el nombre declarado sea legal/completo; la entrada sintética lo declara completo. Un monónimo declarado también se reconoce completo, sin inventar apellidos. No se aceptan dígitos ni puntuación fuera de esa gramática en nombres del roster.
- Objetos planos o null-prototype; rechazo de prototipos personalizados, extras, símbolos, claves peligrosas, accessors, ciclos y arrays dispersos/con extras. Copia inerte previa a acceso semántico: no se invocan getters/toJSON. Las trampas de Proxy pueden ejecutarse al inspeccionar: no es sandbox ni protección frente a bloqueo del hilo por código local hostil.
- Roster privado crea registros PERSONA; registros TAREA se crean al proyectar resultados, incluidos padres solo referenciados. Mapa original→registro por tipo y alias→registro en closure, sin estado global/persistido. Alias `persona:<uuid>:<ordinal>` / `tarea:<uuid>:<ordinal>`, UUID nuevo por consulta y ordinal por incorporación al registro. No son hashes de PII; el UUID es compartido por tipos dentro de la consulta, no entre consultas.

Métodos:

| Método | Comportamiento |
|---|---|
| `proyectarPregunta(unknown)` | Devuelve string proyectado local, no vacío, entrada ≤2000 UTF-16. Bloquea patrones/ambigüedad; no registra el texto original. |
| `registrar(nombre, resultado)` | Cinco nombres exactos17A; copia inerte, validación completa original, scope donde existe, proyección separada, segunda validación exacta. Devuelve solo `{nombre,datos}` proyectado congelado. |
| `entrada(pregunta)` | Copia congelada de `{pregunta:proyectada,herramientas:schemas17A,resultados:proyectados}`. No invoca ningún proveedor. |
| `validarReferencia({tipo,alias})` | Exige alias conocido local y tipo PERSONA/TAREA correcto; devuelve solo la misma referencia opaca, nunca ID original. No es una referencia de render17A ni cambia sus rutas/índices. |
| `resolverArgumentos(nombre,args)` | **SOLO backend:** responsableId exige listar_tareas y alias PERSONA registrado local; traduce a ID original y llama argumentos17A original, incluido scope/defaults informativos. Su retorno contiene IDs originales para ejecución interna; nunca se guarda en entrada/proyección ni se considera metadato para proveedor. Sin filtro no lo inventa. |
| `dispose()` | Descarte lógico idempotente, invalida todos los métodos de datos y limpia mapas/originales/proyecciones retenidas. |

No hay método para obtener mapas, roster ni resultados originales. No hay método final/render ni integración; originales se retienen privados separados hasta descarte. `JSON.stringify(consulta)` produce `{}`. Referencias de render17A siguen siendo campos fijos e índices numéricos, no IDs suministrados como segmentos. Ninguna ruta diagnóstica se construye con IDs.

Cualquier fallo descarta la operación completa y arroja solo `TypeError('Consulta experimental no válida')`, sin causa, eco, candidatos, conteos del roster, valores, stacks de dependencias o datos parciales. No hay logs. Dispose no borra físicamente heap ni retira copias proyectadas entregadas anteriormente; se exige dispose al llamador al terminar. No hay temporizador, deadline real ni revalidaciónSQL.

## L-2: coincidencias y precedencia exactas

1. Normalización para comparar: NFC, `toLowerCase()`, colapso de whitespace y trim, **conservando acentos**. No se afirma casefold Unicode completo ni transliteración: `José` ≠ `Jose`, `Straße` ≠ `STRASSE`.
2. Tokens Unicode: letras/marcas/números, guion y apóstrofo interno forman una unidad. No se usa `\b` ASCII para nombres ni coincidencia por substring. Entre componentes del nombre completo solo se admite whitespace; la puntuación entre componentes impide la coincidencia completa. Puntuación externa delimita; letras/números adyacentes impiden reconocimiento del token completo.
3. Nombre completo unívoco → alias PERSONA del roster; todas sus apariciones se sustituyen. Fuera de los spans sustituidos se conserva exactamente el texto original, incluidas mayúsculas y whitespace. Alias local ya presente se conserva: idempotencia incluso junto a puntuación. Prefijos reservados persona:/tarea: reconocidos en pregunta exigen un alias local exacto; alias ajeno/malformado rechaza.
4. Homónimo completo reconocido (≥2 IDs) → rechazo, incluso si aparece contenido en otro nombre completo mayor. Fuera de ese caso, completo más largo precede al completo contenido. Completos que se solapan sin contenerse → rechazo. Ninguna elección por parecido o probabilidad.
5. Token completo conocido como componente del roster, fuera de los completos ya sustituidos → rechazo, **nunca resolución**, aunque solo una persona tenga ese componente. Puede bloquear palabras comunes del roster en una pregunta no nominativa: falso positivo conservador. Guiones/apóstrofos internos son una unidad: fragmentos internos, apodos, errores y transliteraciones no se detectan universalmente.
6. Nombre/texto desconocido permanece local: no se inventa identidad ni se presume ausencia de PII. No hay servicio NER ni tercero detector. La salida preguntaProyectada sí contiene texto residual; no se afirma «salida sin valores» universal.

## T-2 y proyección de los cinco resultados

| Tool | Transformación permitida |
|---|---|
| obtener_resumen_proyecto | miembros.id/nombre → alias PERSONA; validar proyectoId raíz y métricas |
| listar_tareas / proximos_vencimientos | id → alias TAREA, titulo → mismo alias TAREA; tareaPadreId → alias TAREA coherente o null; responsable.id/nombre → alias PERSONA conocido o null |
| carga_por_persona | personas.miembro.id/nombre → alias PERSONA conocido; categorías intactas |
| estimar_termino | Ninguna; indisponibilidad intacta |

Persona desconocida o nombre no equivalente al roster → fallo, nunca autoroster desde resultados. Homónimos estructurados con IDs distintos mantienen aliases distintos. Padre solo referenciado recibe alias estable si luego aparece como tarea. Títulos opacos pierden toda semántica temática: no se presenta como equivalencia de comprensión del modelo.

Originales no se modifican. Se preservan cifras, orden, índices, nulls, fechas, estados, prioridades, meta/paginación, ventanas y categorías SIN_ASIGNAR/EXMIEMBROS. No se recalcula ni filtra. Cada resultado registrado ocupa su índice; llamadas repetidas no reemplazan anteriores. Carga no tiene proyectoId en schema: su ligadura sintética explícita **no demuestra** origen/autorización real.

`proyectoId` permanece literal —incluido en métricas— como excepción correlacionable del fixture. No soluciona bootstrap de primera entrada17A, ni es permiso de red. Los schemas se reutilizan sin ampliación; no se traduce a JSON Schema comercial ni se acredita proveedor alguno.

## D12: patrones bloqueados, alcance limitado

La inspección de patrones se aplica a la pregunta antes de sustituir. No redacta ni retorna la coincidencia. Los títulos se opacan íntegros, no se escanean para decidir si opacarlos.

| Familia | Sintaxis implementada |
|---|---|
| Email común | Local ASCII con caracteres comunes + `@` + dominio ASCII de ≥2 etiquetas separadas por punto. Case-insensitive; sin validar existencia/TLD ni soportar todas las direcciones RFC/EAI. |
| Teléfono | `+`, primer dígito 1–9 y total 8–15 dígitos ASCII consecutivos; sin letras/números Unicode inmediatamente adyacentes. Sin espacios, guiones, paréntesis, extensiones ni formato nacional. |
| Documento etiquetado | `dni`, `cédula`/`cedula` o `pasaporte` (case-insensitive), whitespace opcional, `:`/`=`, whitespace opcional y 5–20 caracteres ASCII alfanuméricos/guion, primero alfanumérico. No valida país, checksum ni autenticidad. |
| PEM | Cabecera exacta `-----BEGIN PRIVATE KEY-----` o variantes `RSA ` / `EC ` / `OPENSSH ` antes de PRIVATE KEY. Case-sensitive; no exige cuerpo ni footer. |
| Prefijo de token | `sk-` / `ghp_` case-insensitive + ≥16 caracteres ASCII alfanuméricos/guion/underscore, con límites no letra/número Unicode; no demuestra credencial válida. |
| Credencial etiquetada | `password`, `contraseña`/`contrasena`, `api_key`/`api-key`/`api key`/`apikey`, `token` o `secret`, case-insensitive, whitespace opcional, `:`/`=`, whitespace opcional y ≥1 carácter no whitespace. |

Los límites iniciales de las etiquetas usan `\b` de JavaScript: son detectores de formatos ASCII/acotados, no límites Unicode para nombres. Falsos positivos explícitos: `meta +12345678`, `DNI: ABCDE`, `token: 42`. Falsos negativos explícitos: teléfono espaciado o sin `+`, documento sin `:`/`=`, secretos arbitrarios sin formato, email ofuscado y nombres desconocidos. No se prometen todos los países/documentos/teléfonos/claves ni detección universal de PII. No hay heurística externa ni fallback.

## Evidencia ejecutada

Directorio `Backend-SamProject/`, binarios ya instalados, sin npm/pretest/predev:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js src/aplicacion/asistente/privacidad-texto-17d31.ts src/aplicacion/asistente/privacidad-texto-17d31.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/aplicacion/asistente/privacidad-texto-17d31.spec.ts
```

Resultado final: **tsc exit0, ESLint focal exit0, Jest 1/1 suite, 117/117 pruebas PASS, 0 snapshots, 12.381s**. Primera pasada intermedia: tsc0, lint1 por tres escapes innecesarios de guion; Jest111/111PASS. Se corrigieron escapes y ampliaron casos; esos111 no se suman al total final117. Solo suite NUEVA: no se ejecutaron las56/27 previas, suites17A ni globales.

Casos: NFC/NFD, minúsculas/acentos, espacios/Unicode/chino/guion/apóstrofo/monónimo, completos repetidos e idempotencia, ausencia de substring/inferencia, homónimos, parciales compartidos, solapes y precedencia, formatos sensibles y riesgo residual/falsos positivos, cinco schemas, igualdad integral salvo rutas permitidas, T2, padre inicialmente solo referenciado, null/categorías/arrays vacíos/indisponibilidad, namespace por consulta, referencias desconocidas/ajenas/tipo incorrecto, filtros y scope, rechazo de autoroster, originales intactos y mutaciones aisladas, congelación, getters no ejecutados, símbolos/extras/prototipos/ciclos/arrays inválidos/Proxy fallido, errores sin eco/logs y descarte.

Sin PG, SQL/migración, instalación, Git, SDK, red, claves, proveedor, listener ni ejecución de app. No acredita autorización/revalidación/deadline real, coherencia integral móvil/IA/AdminWeb, comprensión de lenguaje por proveedor ni privacidad completa. La expansión a alias puede aumentar la longitud; no se fija presupuesto de bytes/wire/tokens/coste, no se trunca y **no existe envío**. Sigue siendo obligatorio resolver bootstrap, políticas de terceros, aviso, cuotas/17C y autorización expresa antes de cualquier integración futura.
