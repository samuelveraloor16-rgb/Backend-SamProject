# Guarda semántica focal de columnas

`scripts/catalog-column-guard.cjs` compara metadatos de columnas sin confundir la presentación de `regtype` con la identidad del tipo. Por ejemplo, `"EstadoTarea"` y `public."EstadoTarea"` pueden nombrar el mismo tipo bajo diferentes `search_path`.

## Alcance y garantías

- Resuelve los tipos esperados mediante nombres totalmente calificados y parámetros de `to_regtype`, sin quitar prefijos de esquema con expresiones regulares.
- Compara orden y nombre de columnas, OID del tipo y del namespace, nombres de tipo/esquema, `typmod`, nulabilidad, default canónico y dependencias de tipo del cast del default.
- El collector usa exclusivamente `pg_catalog` y fija `search_path=pg_catalog` localmente a la transacción. `pg_get_expr` representa el default; no lo evalúa ni lee filas de aplicación.
- La lista focal revisada admite `text`, `timestamp(3)` sin zona y los enums públicos de estado/prioridad de tareas, con sus defaults previstos. Un tipo/default esperado no revisado o una resolución ausente provoca rechazo; no se intenta adivinar equivalencias generales.
- No abre conexiones, carga credenciales, inicia procesos, instala dependencias, aplica SQL de migración ni cambia el contrato REST. No se importa automáticamente al arrancar la aplicación.

## Responsabilidades del llamador

Usar una conexión previamente acreditada y una transacción propia `REPEATABLE READ READ ONLY`. El baseline esperado debe proceder de una referencia revisada, no generarse automáticamente a partir del estado observado. La relación se pasa como parámetro totalmente calificado. Cerrar la transacción y la conexión aun cuando falle la comparación.

La resolución valida los nombres esperados contra los OIDs del **destino actual**. No demuestra continuidad histórica de OIDs si el baseline no los registró. Los OIDs no son identidades portables entre dos clústeres o entre una base original y su restauración; no utilizar este comparador para exigir igualdad numérica entre esos destinos.

No registrar excepciones crudas, objetos esperados/observados ni defaults completos: incluso un catálogo puede contener literales sensibles. El llamador debe convertir el fallo en un código depurado y conservar únicamente evidencia autorizada. El collector requiere una transacción activa; no la inicia ni verifica por sí mismo el modo de solo lectura.

Esta guarda focal no verifica índices, FK, CHECK, roles, el historial de migraciones, la procedencia completa del esquema ni la conservación de los datos. Un PASS no autoriza migrar ni sustituye un respaldo completo con restauración comprobada.

## Pruebas y evidencia

`scripts/catalog-column-guard.test.cjs`, con `scripts/catalog-column-guard.jest.config.cjs`: **16 pruebas sintéticas PASS**, sin conexión PostgreSQL. Cubren equivalencia de identidad con distinta presentación, rechazo de cambios de OID/esquema/tipo/default/cast/precisión/nulabilidad/orden/nombre/falta o adición de columnas, resolución incompleta y parametrización del collector. Son fixtures de metadatos y dobles de consulta, no una restauración ni un ensayo SQL de migración.

El mismo módulo pasó además una comprobación focal de solo lectura de las doce columnas previas de tareas: la discrepancia textual estaba limitada a calificar el esquema de dos enums y sus defaults; los OIDs y los árboles internos de esos defaults coincidían entre ambas vistas. Esta evidencia acotada no acredita un despliegue ni una migración posterior. Los recibos, respaldos y detalles físicos permanecen fuera del repositorio público.

Invocación focal, sin lifecycle `pretest`:

```sh
node node_modules/jest/bin/jest.js --runInBand --config scripts/catalog-column-guard.jest.config.cjs
```

Para esta publicación se conserva la ejecución anterior de las 16 pruebas y la guarda real ya aprobada: no se repiten porque el módulo y las pruebas no cambiaron. Se verifican sus bytes, sintaxis, lint focal y el rango Git saliente antes de publicar.
