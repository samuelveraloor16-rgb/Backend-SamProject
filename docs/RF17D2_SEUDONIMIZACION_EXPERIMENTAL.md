# RF17D-2 — Seudonimización personal experimental por consulta

## Alcance y estado

2026-11-30. Experimento local aislado autorizado con fixtures exclusivamente sintéticos. **Fase 4, módulo 17, RF-24/RF-25/RF-26 y privacidad**; no termina esos requisitos ni la fase. No modifica contratos ratificados ni constituye ratificación definitiva de D17D-01. Objetivo B acreditado solo estructuralmente en estas pruebas, no anonimato ni autorización productiva.

Lecturas previas: `agents.md`, DERCAS DOCX (incluidos RF-24–28, herramientas, seguridad/privacidad e invariantes), `ADICENDUM_DERCAS_v1.2.md`, contrato §18 y diseño17D-2 de §21, `DECISIONES.md`, `ESTADO.md`, memorias completas contexto-general (#13) y adminweb-scope (#15), schemas/render/datos-seguros originales17A e inventario17D-1 en lectura. AdminWeb sigue Fase 5 y consumidor sin cálculos propios.

## Archivos nuevos, únicos cambios de esta entrega

1. `src/aplicacion/asistente/seudonimizacion-17d2.ts`: módulo experimental sin wiring.
2. `src/aplicacion/asistente/seudonimizacion-17d2.spec.ts`: única suite nueva focal.
3. `docs/RF17D2_SEUDONIMIZACION_EXPERIMENTAL.md`: este informe.

17D-1, originales17A, RF22, RF27,17C, módulo15, clientes y documentos de orquestación permanecen sin ediciones de esta entrega. No se ejecutó Git, PG, SQL, migración, instalación, red, SDK, uso de claves, proveedor, HTTP ni DI. No hay endpoints/herramientas nuevos, composición productiva, estimaciones ni persistencia.

## API interna experimental

`crearConsultaExperimental17D2({proyectoId})` crea un controlador backend por operación. Contexto explícito ligado al proyecto del fixture; no resuelve el bootstrap real ni acredita acceso. Métodos:

- `registrar(nombre, datos)`: admite solo uno de los cinco nombres existentes y un resultado completo conforme a su schema17A. Copia inerte privada, validación exacta de esa copia antes de leer campos, proyección separada y segunda validación del resultado proyectado. Conserva el orden de registro (índice de resultado17A); las herramientas repetidas no reemplazan lecturas previas. Devuelve exclusivamente `{nombre, datos}` proyectado, copiado/congelado.
- `entrada(pregunta)`: copia inmutable de `{pregunta,herramientas:schemas17A,resultados}` proyectada. Pregunta literal no vacía, hasta2000 UTF-16 como17A; no agrega contexto ni argumentos traducidos. No envía nada.
- `resolverArgumentos(nombre, argumentos)`: SOLO backend. Si existe `responsableId`, exige `listar_tareas` y alias personal previamente emitido por ESTA operación; traduce a ID original y después aplica `argumentos17A` original, incluido scope exacto. Devuelve argumentos para backend, **no son payload del proveedor**. Sin filtro personal no inventa ninguno. Rechaza ID real, nombre, alias desconocido, ajeno/no emitido o tipo incorrecto. No busca personas por nombre ni cambia el proyecto.
- `finalizar(referencias)`: copia inerte de referencias y llamada al **`renderRespuesta17A` ORIGINAL contra originales privados**, nunca contra proyección ni nombres aportados por modelo. Solo devuelve texto backend/cliente, donde los nombres originales son deliberadamente permitidos. Éxito terminal invalida la consulta.
- `dispose()`: invalidación/descarte lógico idempotente. Es también la acción que el futuro llamador usaría para una caducidad/revocación; aquí no hay scheduler, deadline, credencial ni mecanismo de autorización real. No simula revalidaciónSQL.

Cualquier fallo invalida toda la consulta, vacía registros y retenciones y lanza únicamente `TypeError('Consulta experimental no válida')`, sin eco, causa ni input. No reparación, fallback, datos parciales ni reintentos. Todo método de datos falla tras invalidación. Los objetos proyectados ya entregados no se pueden retirar retroactivamente.

## Identidades y conservación exacta

Namespace local nuevo con `node:crypto.randomUUID()` por consulta, sin inyección externa, red ni hashPII. Alias `persona:<uuid>:<ordinal>`, ordinal por primera aparición dentro de esa consulta. Dos índices privados tipados PERSONA (original→registro, alias→registro), nunca globales ni persistidos. Ambos campos personales (`id`, `nombre`) usan el mismo alias opaco. Un ID conserva alias entre herramientas y llamadas; homónimos con IDs diferentes no se fusionan. Colisión con registros ya conocidos falla cerrado.

| Resultado original | Única transformación |
|---|---|
| obtener_resumen_proyecto | miembros[].id/nombre |
| listar_tareas | datos[].responsable.id/nombre, salvo null |
| proximos_vencimientos | datos[].responsable.id/nombre, salvo null |
| carga_por_persona | personas[].miembro.id/nombre |
| estimar_termino | Ninguna; indisponibilidad original literal |

Sin otras sustituciones: cifras, orden, índices, fechas, nulls, prioridad, estado, categorías SIN_ASIGNAR/EXMIEMBROS, metadatos/paginación/ventanas y relaciones se conservan. El schema carga no expone proyectoId; su ligadura depende exclusivamente del proyecto explícito del fixture autorizado, **no prueba el origen de datos reales**. Se rechazan discrepancias de proyecto en campos disponibles (incluidas métricas del resumen y tareas).

Mapas y originales inmutables permanecen en closure privada, no en proyección, métodos serializados, errores o textos arbitrarios. Copias congeladas separadas, sin objetos mutables compartidos con el llamador. `JSON.stringify(controlador)` produce `{}`; las entradas contienen solo las tres claves17A. No se entregan mapas, originales, testigos, verificadores ni capacidades privadas. El texto final sí puede publicar originales específicamente referenciados según17A, deliberadamente fuera de cualquier entrada al proveedor.

## Frontera unknown

Reutiliza inspección por descriptores17A: objetos planos/null-prototype; sin accessors, símbolos, claves peligrosas/heredadas/extras, ciclos ni tipos ajenos a datos JSON. Arrays densos con prototipo nativo y sin extras/accessors. No spread/JSON/stringify sobre input sin inspeccionar. La copia inerte se valida antes de proyección/lectura semántica, evitando validar una vista de Proxy y usar otra. Trampas de inspección que lanzan producen error genérico. Esto no es aislamiento de ejecución de proxies hostiles: inspeccionarlos puede ejecutar sus trampas; no hay sandbox ni garantía contra bloqueo del hilo por código local malicioso.

## Evidencia ejecutada

Directorio de trabajo: `Backend-SamProject/`. Se invocaron binarios ya instalados directamente, sin npm/pretest/predev ni arranque automáticoPG:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js src/aplicacion/asistente/seudonimizacion-17d2.ts src/aplicacion/asistente/seudonimizacion-17d2.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/aplicacion/asistente/seudonimizacion-17d2.spec.ts
```

Resultado final: **tsc exit0; eslint focal exit0; Jest 1/1 suite, 56/56 pruebas PASS, 0 snapshots** (14.138s). Hubo una primera pasada focal intermedia48/48PASS, seguida de ampliación y pasada final56/56; no se suman como104 pruebas distintas. No suite global, suite comercial ni suite previa27 de17D-1, ni pruebas17A históricas.

Cobertura nueva:

- Cinco originales y cinco proyecciones conformes a schemas17A originales (5 casos parametrizados).
- Igualdad completa con fixture esperado, salvo exactamente las rutas personales autorizadas; alias entre tools, homonimia, repetición y namespace entre consultas.
- Resolución previa a validación17A; filtros, scope, ID real/nombre/unknown/tipos/alias ajeno o no emitido; no bootstrap implícito.
- Render idéntico al original17A, mismas referencias e índices, nombres originales solo al finalizar; rechazo de prosa/nombres inventados, rutas/índices ajenos, duplicadas y vacías.
- Input intacto; mutaciones posteriores del input o de copia local no alteran originales retenidos; salida congelada, registro sin serialización.
- Null, categorías, cifras/metadatos/fechas/relaciones, estimar intacto; arrays vacíos con totales de página literales sin inferencia.
- dispose/éxito terminal/error descartan todo e impiden liberación posterior.
- Accessors profundos, de argumentos y referencias sin ejecución; prototipos, símbolos, extras, arrays dispersos/con extras/getters/prototipos extraños; Proxy cambiante o con trampa fallida; contexto desconocido inválido.
- Pregunta y título con nombre/correo **sintéticos sensibles** siguen literales: prueba explícita del escape residual de texto libre, no simulación de anonimización.

No se conecta17D-1 ni se mide presupuesto/wire/tokens/coste. AliasUUID de longitud fija y ordinal variable no permiten concluir reducción de bytes ni fijar límites de producto. No se calcularon cifras de negocio nuevas.

## Límites y pendientes bloqueantes

1. **Pregunta y títulos son texto libre SIN TRANSFORMAR y NO PROTEGIDOS.** Pueden contener nombres, correos o datos sensibles que un futuro envío transmitiría. No hay asociación nominativa segura, regexPII ni solución a homónimos desde lenguaje natural.
2. **Recursos literales:** proyectoId, tareaId (`id` de tarea), tareaPadreId y relaciones permiten correlación; no seudonimizados. Sin garantía de anonimato ni protección integral.
3. Bootstrap real del proyecto y comunicación de contexto al modelo pendientes; el fixture explícito no resuelve la primera entrada17A vacía. Ningún ID se inventa o corrige silenciosamente.
4. Sin captura/revalidaciónSQL, identidad/autorización real, deadline17A, retiro de información ya liberada ni borrado físico garantizado del heap. Dispose solo descarta lógicamente referencias privadas.
5. Los cinco schemas internos son los originales; no acreditan JSON Schema de ningún vendor ni conformidad comercial.
6. RF24 sigue parcial (espacio pendiente); RF25 solo recibe evidencia local de compatibilidad estructural/render, no coherencia integral en ejecución de clientes; RF26 no cambia cinco herramientas de solo lectura, sin completar integración. RF27/17C/módulo15 y estimaciones no tocados. Asistente/proveedor/envío siguen OFF.
7. D17D-01 no ratificada definitivamente; decisiones de tercero, aviso, candidato, presupuesto, observabilidad y activación siguen pendientes. Se requiere nueva autorización para cualquier integración. El orquestador es quien actualizará contrato/DECISIONES/ESTADO.

Entrega detenida aquí, sin otra integración.
