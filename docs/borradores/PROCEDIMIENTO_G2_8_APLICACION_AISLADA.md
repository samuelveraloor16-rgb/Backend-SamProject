# G2.8 — Procedimiento mínimo de aplicación aislada

**PROPUESTA · NO EJECUTADO · NO AUTORIZA APLICACIÓN**

Este documento describe una única operación futura, condicionada a autorización expresa. No contiene un ejecutor ni comandos listos para lanzar. Las menciones de SQL (BEGIN, SET LOCAL, COMMIT y ROLLBACK) son descripción del procedimiento, no ejecución. Hoy solo se leyeron documentos y se redactó esta propuesta; no se hicieron conexiones, consultas, respaldos ni verificaciones operativas.

## Alcance y referencias

- Único destino admisible: servidor loopback `127.0.0.1:55432`, base `samproject_expo`, rol `samapp_expo`, esquema `public`, en el clúster aislado previamente identificado. El nombre de base por sí solo no acredita el destino.
- Artefacto único: `Backend-SamProject/docs/borradores/G2_4_operacion_global.NO_EJECUTAR.sql`, leído íntegramente (174 líneas) para esta propuesta. Su SHA-256 deberá calcularse y aprobarse en la operación futura; aquí no se inventa ni se acredita un digest.
- Referencia de convenciones: `docs/orquestacion/MANIFIESTO_BD_AISLADA_EXPO_GO.md`. El sandbox `.expo-go-sandbox-b679e217` es privado y no versionable; sus evidencias históricas incluyen `migration-baseline.json`, `migration-run-report.json` y logs propios. No reutilizar ejecutores históricos ni convertir sus intentos en aplicaciones confirmadas.
- Hechos vigentes recibidos de G2.5–G2.7, no comprobados nuevamente: prefijo de once SQL aplicado directamente, sin `_prisma_migrations`; coincidencia de 30 tablas y 226 columnas; borrador de siete tablas y seis enums estructuralmente aditivo. Las notas anteriores del manifiesto son históricas y no revierten estos hechos. La causa del fallo histórico de catálogo no está acreditada y no se reabre.
- Credencial aislada correcta: `private/app-credentials.json` del sandbox, consumida únicamente en RAM por el mecanismo futuro autorizado. No usar el archivo bootstrap histórico, `.env`, valores por defecto ni credenciales del destino principal. Nunca transcribir secretos o URL de conexión en documentos, logs, recibos o argumentos de proceso; tampoco volcarlos en errores. No leer esa credencial hoy.

## Procedimiento único futuro (orden obligatorio)

### 1. Autorizar y preparar evidencia privada

Obtener autorización explícita que identifique el artefacto completo y su SHA-256, el clúster aislado esperado y su identificador de sistema PostgreSQL de referencia, directorio DATA esperado, endpoint, base, rol y esquema. El operador deberá releer íntegramente el SQL y comprobar el mismo hash inmediatamente antes de aplicarlo; cualquier diferencia bloquea y requiere nueva revisión/aprobación. No hay aprobación implícita por el nombre G2.8.

Antes de conexiones de aplicación, preparar un recibo externo privado, fuera del repositorio, con ACL restrictiva para el usuario custodio, escritura durable verificable y espacio suficiente. Registrar ejecuciónID único, UTC, identidad del operador ejecutante y referencia de aprobación, sin crear cuentas u operadores en la base. Probar la escritura y lectura del recibo; si no se puede acreditar custodia, espacio o evidencia durable, detenerse. No inventar una política de retención ni borrar recibos o backups anteriores.

### 2. Preflight de identidad y exclusión del principal

En la futura operación, contrastar la identidad contra la referencia aprobada: identificador de sistema del clúster, DATA y proceso/endpoint efectivo, dirección y puerto del servidor, base y su identidad local, usuario de sesión y rol efectivo `samapp_expo`, esquema `public` y permisos requeridos. Obtener la evidencia de clúster mediante lectura autorizada; si el rol no puede acreditarla, detenerse, sin elevar privilegios automáticamente. Rechazar cualquier desviación, destino principal, identidad no verificable o conexión resuelta fuera del endpoint literal. No explorar ni seleccionar targets alternativos.

Fijar para la sesión un search_path seguro y explícito: `public, pg_catalog`, con `public` como namespace de creación, sin `$user` ni esquemas heredados; acreditar que `public` pertenece al destino aprobado y no admite escritores ajenos no confiables durante la operación. El borrador usa nombres sin calificar: no depender del search_path heredado. Revalidar identidad y fijar de nuevo ese search_path mediante SET LOCAL dentro de la transacción. Las lecturas de catálogo se referirán explícitamente a `pg_catalog` y al namespace `public`; si no es seguro resolver los nombres así, bloquear, no modificar improvisadamente el artefacto aprobado.

Solo en esta ejecución futura, comprobar que las siete tablas y los seis tipos enumerados abajo están ausentes en `public`, incluyendo colisiones de nombres de relaciones/tipos/índices que impidan el DDL. Cualquier presencia o discrepancia detiene el procedimiento, sin IF NOT EXISTS ni intento de completar parcialmente. No repetir la auditoría de las 30 tablas/226 columnas del prefijo.

### 3. Respaldo previo consistente y acreditado

Antes del DDL, usar únicamente una herramienta `pg_dump` ya disponible y de versión compatible con el servidor, en modo de lectura sobre el mismo destino cuya identidad se haya acreditado. Si falta o es incompatible, detenerse; esta propuesta no autoriza instalaciones. Generar un respaldo lógico consistente de la base en formato custom restaurable, en ruta privada del usuario fuera del repositorio y de los directorios versionables; proteger archivo, metadatos y salida con ACL restrictiva. No pasar credenciales ni URL por argv: el mecanismo aprobado deberá suministrar autenticación de manera privada sin persistir nuevos secretos.

Acreditar previamente espacio, custodia, destino del archivo y herramientas de recuperación compatibles. Conservar resultado/exit status satisfactorio, metadatos sin secretos (UTC, identidad de origen, versión de herramienta, formato, tamaño, ruta privada y ejecuciónID), SHA-256 del archivo y lectura satisfactoria de su catálogo con la herramienta compatible ya disponible. Un listado legible no prueba una restauración. No afirmar restore validado sin prueba real; registrar expresamente si no se ensayó. Si no puede acreditarse una vía de recuperación aceptada por el responsable, o falta herramienta, espacio, custodia o evidencia de éxito, bloquear antes de aplicar. El respaldo no se sobrescribe ni se eliminan anteriores; su retención queda pendiente de la política autorizada.

El dump usa su propia conexión de lectura consistente, anterior y separada de la conexión aplicadora. Mantener una ventana aprobada sin DDL concurrente; si cambia el contexto de identidad/artefacto o aparece actividad incompatible, detenerse. No restaurar ahora ni automáticamente.

### 4. Una aplicación, una conexión y una transacción

Abrir una única conexión aplicadora al destino autorizado y mantenerla para todo el lote. Sin reconexión automática, invocaciones duplicadas o retries. Revalidar identidad antes de DDL. Registrar preflight satisfactorio, hash SQL y evidencia/hash del backup en el recibo, y acreditar la escritura antes de comenzar.

Iniciar BEGIN explícito. Aplicar SET LOCAL para el search_path anterior y timeouts propuestos: `lock_timeout` de 5 segundos y `statement_timeout` de 60 segundos por sentencia, sujetos a aprobación previa; no alterar configuración permanente ni ampliar tiempos automáticamente. Registrar BEGIN observado. Repetir en esta transacción la comprobación de ausencia de los objetos nuevos para cerrar la ventana de preflight, sin repetir auditorías locales históricas.

Procesar una sola vez el SQL íntegro aprobado en su orden original, con parada al primer error y sin continuar sentencias tras un fallo. No usar diff, migrate, db push, migrate resolve ni carpetas de migraciones oficiales. No insertar filas de operadores, sesiones u otros datos de aplicación; el alcance es exclusivamente la estructura del borrador.

Antes de COMMIT, verificar por lectura dentro de la misma transacción el inventario esperado que sigue, comparando definiciones con el artefacto aprobado: columnas, tipos/arrays, nulabilidad, precisión temporal, ausencia/presencia de defaults según SQL, valores y orden de enums, PK y orden de columnas, índices y unicidad, FK y acciones RESTRICT. La discrepancia es un fallo y obliga a ROLLBACK. Acreditar en el recibo la validación y la intención de commit antes de enviarlo; si falla esa escritura, no enviar COMMIT y revertir mientras la conexión permita acreditar ROLLBACK.

Enviar COMMIT una única vez solo tras todos los controles satisfactorios. Registrar su confirmación real, no inferida del envío. Si se pierde conexión o la respuesta no permite conocer el resultado, clasificar **commit incierto**, detenerse y pasar exclusivamente a reconciliación de lectura: nunca volver a ejecutar el lote.

### 5. Confirmación posterior y cierre

Después de un COMMIT confirmado, hacer una lectura posterior separada de la transacción aplicadora, en conexión de solo lectura con identidad nuevamente acreditada y namespace explícito. Confirmar persistencia de las siete tablas, seis enums y todas sus definiciones/restricciones/índices esperados. No reauditar las estructuras históricas. Registrar resultado y UTC: **aplicación confirmada** exige COMMIT confirmado y verificación posterior satisfactoria; COMMIT confirmado con verificación fallida conserva ambos hechos y abre incidente, no se rotula rollback.

## Inventario exacto que deberá validar la operación futura

Todos los objetos se esperan en `public`; las definiciones completas de columnas y enums se toman del SQL aprobado, no de una inferencia por cantidades.

- Tablas: `operadores_globales`, `concesiones_globales`, `factores_totp_globales`, `sesiones_operacion_global`, `contextos_temporales_globales`, `limites_globales`, `eventos_auditoria_operacion_global`.
- Enums: `CapacidadOperacionGlobal`, `ClaseContextoTemporalGlobal`, `ClaseLimiteGlobal`, `OperacionAuditoriaGlobal`, `CategoriaAuditoriaGlobal`, `ResultadoAuditoriaGlobal`.
- Siete PK con nombre `<tabla>_pkey`; compuestas: factores (`operadorReferencia`, `version`) y límites (`sujetoEsquemaVersion`, `sujetoResumen`, `clase`). Las otras cinco son las claves simples especificadas en el borrador.
- Once índices explícitos adicionales a las PK: cuatro únicos (identificador interno de operador; operador/version de concesión; esquema/resumen de identificador en sesiones y en contextos) y siete no únicos (revocación de concesiones; operador, concesión, expiración y revocación de sesiones; expiración de contextos; fecha de eventos). Comparar sus nombres literales y columnas/orden con las líneas 131–162 del artefacto, sin regenerarlos por convención.
- Cuatro FK con nombre y columnas exactos del borrador: concesiones→operadores, factores→operadores, sesiones→operadores y sesiones→concesiones; todas ON DELETE RESTRICT y ON UPDATE RESTRICT. No añadir CHECK, triggers, índices ni restricciones inexistentes en el SQL.

## Recibo externo, fallos y reconciliación

No se crea tabla de registro, historial Prisma ni `_prisma_migrations`. El recibo privado externo respeta el antecedente SQL directo y conserva, sin secretos: ejecuciónID, UTC por fase, ejecutante, aprobación, destino/clúster/DATA/base/rol/schema identificados, SHA-256 SQL y backup, referencia a metadatos del respaldo, estados de preflight/BEGIN/validación/intención de commit/commit confirmado/verificación posterior, errores depurados y resultados. No registrar passwords, hashes de contraseñas, tokens, URL ni volcado indiscriminado de entorno.

El recibo **no es atómico con PostgreSQL**: puede existir una intención sin commit o un commit sin recibo final. Por eso distinguir intento, rollback confirmado, commit incierto, commit confirmado con verify fallida y aplicación confirmada. Conservar evidencia parcial sin reescribirla como éxito.

- Fallo antes de COMMIT: parar al primer error, solicitar ROLLBACK si la conexión lo permite y registrar fallo y resultado real del rollback. Si no puede confirmarse el desenlace, detener y reconciliar por lectura; no afirmar reversión comprobada.
- Fallo de escritura del recibo antes o durante aplicación: bloquear avance; antes de COMMIT, revertir y detener. Si la pérdida de evidencia impide conocer si se envió/confirmó commit, clasificar incierto.
- Fallo del recibo después de COMMIT: no fingir rollback ni repetir aplicación. Reportar incidente por canal privado autorizado, conservar evidencia disponible y reconciliar con lectura del destino acreditado y contraste del inventario/hash/backup; completar el recibo con la incertidumbre y evidencia real cuando sea posible.
- Commit incierto: reconciliación solo lectura autorizada. La presencia de objetos no demuestra por sí sola autoría de este intento; contrastar definiciones y evidencias temporales con el recibo y el contexto de exclusión de DDL. Si no basta, mantener incertidumbre y escalar, sin reejecución.
- Tras commit no hay DROP como rollback. Restaurar un backup sobre una base existente no es automático ni queda autorizado: exige autorización específica y plan de recuperación separado, con destino y efectos revisados.

## Puertas pendientes reales

Faltan autorización explícita de ejecución y aprobación del hash/objetivo; identidad y permisos efectivos a comprobar entonces; disponibilidad/compatibilidad de herramientas y espacio; custodia privada y escritura verificable del recibo; respaldo consistente verificable y vía de recuperación acreditable. Ninguno de esos controles operativos se afirma satisfecho hoy. Esta propuesta no crea servicios, secretos, sesiones, operadores, código, schema ni migraciones oficiales y termina aquí.
