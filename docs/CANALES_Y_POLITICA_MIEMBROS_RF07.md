# Canales actuales y política RF07 — revisión focal

Fecha: 2026-12-11 UTC. Base `e689347`. El usuario confirma físicamente que la
simplificación y el único refresh están OK: **declaración del usuario**, no prueba
automática de este agente; **RF07 sigue abierto**. Frontend trabaja en paralelo.
Sin IA, nuevas funciones de notificación, proveedores, envío push/SMTP ni rediseño.

## Política RF07 autorizada: primero degradar al otro administrador

DERCAS RF07 y adicendum RF30 exigen administración por espacio. No dicen que haya
que poder eliminar directamente a otro administrador. La regla anterior permitía
esa baja cuando quedaba otro admin; la nueva restricción explícita del usuario es
compatible con RF07 y se documentó antes del cambio, sin introducir rol global.

Contrato vigente `/api/v1`:

| Acción | Condición/resultado |
|---|---|
| PATCH `/espacios/:id/miembros/:usuarioId` `{rol:"ADMINISTRADOR"}` | Actor ADMIN actual promueve MIEMBRO→ADMIN;200 DTO previo |
| PATCH mismo `{rol:"MIEMBRO"}` sobre OTRO ADMIN | Permitido si conserva al menos1ADMIN;200 |
| DELETE misma ruta sobre OTRO MIEMBRO | Actor ADMIN actual, personal o equipo;204 |
| DELETE misma ruta sobre OTRO ADMIN | **409** `{statusCode:409,message:"Primero cambia su rol a miembro",error:"Conflict"}`; no baja |
| Autodegradar | Solo si hay otro ADMIN;200; de lo contrario409 mensaje de último administrador previo |
| Salir/me | Regla previa: miembro puede salir, ADMIN solo si queda otro; no cero ADMIN |
| Miembro intenta gestionar otro |403 antes de enumerar objetivo; ajeno404; sinJWT401 |
| Personal quitar/salir | Mismas reglas que equipo; excepción400 retirada por autorización posterior |

Nueva guarda **dentro de la TX existente**, después de actor/target/
último-admin, antes de borrar. Mantiene orden usuarios ordenados→espacio→membresías,
READ COMMITTED y locks hasta commit. Una carrera con degradación/quitar relee rol
actual: DELETE puede rechazar409 si ve ADMIN o completar204 si el PATCH ya confirmó
MIEMBRO. No hay borrado basado en rol viejo ni nuevos reintentos que fuercen éxito.
No se declara ausencia universal de deadlocks: se conservó el orden y los dos
pares focales acabaron sin bloqueo/errores de deadlock.

## Actualización 2026-12-11: aviso interno sin preferencia y espacios personales

### Aviso interno

Se confirmó que el productor in-app estaba condicionado por preferencia
(`prisma-inapp.repository.ts`: `if (evento.tipo !== 'MENCION' && preferencia?.inApp !== true) return false;`)
y se **retiró esa compuerta**. El aviso interno no es configurable por evento;
las preferencias persistidas quedan para canales externos (push/correo), que
conservan sus compuertas y siguen sin proveedor operativo. Sin cambios de rutas,
DTO, códigos ni esquema. Detalle y evidencia en
`AVISOS_INTERNOS_SIN_PREFERENCIA_RF21.md`.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
