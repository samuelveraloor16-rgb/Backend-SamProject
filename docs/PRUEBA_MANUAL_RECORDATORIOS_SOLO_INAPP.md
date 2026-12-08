# Procedimiento futuro controlado: recordatorios SOLO_INAPP

**No ejecutado. Nada activado.** Este cambio solo incorpora una opción de invocación
interna; no agrega endpoints, flags, scheduler ni hooks de arranque. El scheduler
actual sigue invocando `ejecutar()` (DEFAULT), protegido por su flag existente.
No modificar supervisor, configuración/env LAN ni procesos para esta entrega.

## Preparación (requiere autorización posterior)

1. Acordar un target backend/BD de prueba **aislado**, operador autorizado, usuario
   autorizado y tareas ficticias. El detector barre candidatos de todo el target,
   **no filtra por usuario/espacio solicitado**: no ejecutar sobre LAN/producción
   compartida para una prueba individual. No hardcodear destinatarios en código.
2. Verificar y registrar, sin revelar credenciales, flags existentes de scheduler,
   push y correo en `false` y ausencia de workers externos activos en ese target.
   DEFAULT sigue encolando/despachando como antes; los flags OFF por sí solos no
   sustituyen el modo SOLO_INAPP. Si no puede garantizarse aislamiento, detenerse.
3. Verificar que el artefacto cargado contiene **estas fuentes**. Un sandbox/dist
   compilado previamente no las incorpora automáticamente; requiere sincronización
   y compilación/despliegue autorizados posteriores. No alterar ese artefacto hoy.
4. Con acciones existentes autorizadas, preparar tarea ficticia pendiente/en curso,
   responsable miembro vigente del espacio y proyecto no archivado ni eliminado.
   Usar fecha límite en las próximas 24 h UTC (incluye exactamente +24 h), o vencida
   (fecha <= instante del barrido). Subtareas siguen las mismas reglas. El usuario
   debe tener `inApp: true` explícito para `TAREA_POR_VENCER` y/o `TAREA_VENCIDA`
   **antes** del primer barrido; no ignorar preferencias para probar. Registrar
   baseline de avisos/identidades y outbox/intentos existentes mediante lectura
   autorizada. Crear/editar tareas puede tener efectos propios de asignación:
   separar esas acciones del baseline del recordatorio y confirmar flags OFF.

## Única invocación explícita

En un harness interno autorizado que ya disponga del coordinador del target aislado
(no publicar endpoint ni arrancar la aplicación LAN para obtenerlo):

```ts
const resultado = await coordinator.ejecutar('SOLO_INAPP');
```

No usar `ejecutar()` sin argumento: conserva DEFAULT. No invocar dispatcher ni
habilitar scheduler. Un lote examina hasta 100 filas; repetir explícitamente si
hay páginas, siempre en SOLO_INAPP. El coordinador conserva instante/cursor por
modo, reintenta conflictos transitorios hasta tres veces y omite solapamiento
local; no es una autorización de usuario ni una tarea programada nueva.

## Verificaciones y cierre

1. Esperar `deteccion: OK`, `despacho: OMITIDO`, `procesadas: 0`. `generadas` cuenta
   avisos in-app nuevos de la página completada, no intentos externos; ante fallos
   parciales/reintentos no es un total fiable de todos los commits del barrido.
2. Consultar con la cuenta autorizada y las interfaces de lectura existentes:
   aparece el aviso del tipo y tarea ficticios. Verificar persistencia mediante
   lectura autorizada del target; **los tests con dobles no prueban persistencia BD**.
3. Comparar baseline: ninguna fila nueva/cambio de reserva, claim o intento en
   outbox externo atribuible a estas invocaciones; ningún envío push/correo ni
   llamada a dispatcher/proveedores. Outbox pendiente previo no se procesa.
4. Repetir el mismo modo en la misma ventana: no aparece segundo aviso por la misma
   tarea/responsable/fecha/tipo de ventana. En un nuevo harness autorizado,
   la identidad durable existente debe seguir evitando repetición. Cambiar de
   por-vencer a vencida genera otra identidad deliberadamente.
5. Controles negativos solo si se autoriza preparar más datos ficticios: sin
   `inApp: true`, sin membresía, hecha, proyecto archivado/eliminado o fuera de
   ventana no generan aviso. La preferencia OFF/ausente consume la identidad como
   antes: activarla después no reproduce ese evento; usar otra tarea ficticia
   autorizada si se necesita repetir la prueba, nunca borrar identidades.
6. Detenerse ante errores o diferencias; no activar canales para diagnosticar.
   Cleanup de datos ficticios solo con autorización y mecanismos existentes,
   sin borrar identidades de deduplicación/outbox para forzar reenvíos.

## Límites

Se reutilizan transacción Serializable, locks de tarea/proyecto/membresía,
`registrarAviso` e identidad durable existentes; no hay cambios de esquema.
Las pruebas simulan almacenamiento atómico/concurrencia, no aislamiento real de
PostgreSQL ni entrega exactly-once externa. El modo no llama puertos de push/correo,
pero no impide efectos de otros procesos o acciones: por eso exige aislamiento.
No cambia contratos API ni preferencias globales; DEFAULT conserva su comportamiento.
