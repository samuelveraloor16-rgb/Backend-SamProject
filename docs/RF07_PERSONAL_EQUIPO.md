# RF07 — quitar/salir: política uniforme personal y equipo

2026-12-11. Base documental `d9b797a` y aviso interno `e31392e` preservados.
Autorización expresa del usuario sustituye la propuesta previa de propietario/
antigüedad y la prohibición personal400. No introduce reingreso automático.

## Contrato propio vigente

Prefijo `/api/v1`, JWT habitual. **Rutas, payloads y respuestas sin cambios**:

| Operación | Permiso y respuesta (ambos tipos de espacio) |
|---|---|
| DELETE `/espacios/:id/miembros/:usuarioId` | ADMIN actual quita otro MIEMBRO:204 sin body |
| DELETE misma sobre otro ADMIN |409 `Primero cambia su rol a miembro`; primero degradar por PATCH |
| PATCH misma `{ "rol": "MIEMBRO" }` | ADMIN degrada otro ADMIN:200 DTO habitual; luego DELETE204 |
| DELETE `/espacios/:id/miembros/me` | MIEMBRO sale:204; ADMIN sale204 solo si existe otro ADMIN |
| DELETE propia por usuario | ADMIN puede quitarse si existe otro ADMIN; MIEMBRO usa `/me` |
| Último ADMIN salir/quitarse/degradarse |409 **también si es el único integrante**, sin quedar vacío |
| MIEMBRO intenta quitar otro o cambiar roles |403 antes de revelar existencia del objetivo |

Último ADMIN conserva mensaje:
`Debe quedar al menos un administrador en el espacio. Transfiere el rol antes.`
Errores Nest habituales:401 sin JWT;404 actor/espacio ajeno u objetivo inexistente
para ADMIN;400 DTO inválido;409 conflictos anteriores. No hay un400 por ser personal.
GET directorio/paginación/permisos y `meta.totalAdministradores` no cambian.

Solo se retiró una guarda de `gestionarMembresia` en el repositorio. Auditoría focal
de fuente servicio/repositorio/controlador: no hay otra prohibición personal de
quitar/salir. Se conserva la TX y el orden de locks usuarios ordenados→espacio→
membresías, READ COMMITTED, relectura de autoridad/objetivo/admincount antes de
escribir; ningún count→write externo ni reintento para forzar éxito. Sin esquema,
propietario, antigüedad o cambios a creación/eliminación de la **entidad espacio**.
No se borran usuarios ni tareas ni se agregan cascadas/desasignaciones de negocio.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
