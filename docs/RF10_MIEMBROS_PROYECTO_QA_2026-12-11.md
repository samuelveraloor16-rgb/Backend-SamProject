# RF10 — miembros de proyecto, cotejo y QA acotada

## Resultado y fuentes

API existente suficiente: **sin bug RF10 acreditado, sin cambios de backend funcional,
sin endpoints nuevos ni despliegue**. No se cambia RF07, membresías/roles/salir del
espacio, asistente, custodios, claves, esquema ni migraciones. QA física aplazada:
esta evidencia no aprueba Android/iOS ni cierra matrices RF existentes.

## Contrato exacto para frontend (sin modificar contrato raíz)

Prefijo `/api/v1`, Bearer JWT habitual:

- **Selector** `GET /espacios/:id/miembros?page=1&pageSize=20`: cualquier miembro
  actual del espacio; `{datos:[{usuarioId,nombre,email,rol}],meta}`. `page`≥1,
  `pageSize`1–100, defecto20. Meta: `pagina,tamanoPagina,total,totalPaginas` y
  `totalAdministradores` global del espacio. Recorrer todas las páginas según
  meta; enviar **usuarioId**, no ID de Membresia. Este directorio NO son los
  miembros seleccionados del proyecto. No necesita mutaciones RF07.
- **Alta** `POST /espacios/:espacioId/proyectos`, miembro del espacio (también
  MIEMBRO), body `{nombre,descripcion?,fechaInicio?,fechaFin?,miembros?:string[]}`.
  Solo nombre obligatorio (trim,1–120); descripción hasta2000; fechas ISO8601
  opcionales/null, fin no anterior a inicio; array hasta500 strings. IDs de Usuario
  pertenecientes al espacio; deduplicados; creador añadido automáticamente.
  `201 Proyecto` con `miembros:[{id,nombre,email}]`.
- **Ficha** `GET /proyectos/:id`: miembro del espacio, incluso sin relación
  ProyectoMiembro. `200 Proyecto` con nombre, descripción/fechas nullable,
  `miembros:[{id,nombre,email}]` **completos, no paginados**, progreso calculado
  por backend y demás campos de §3. También presentes en listado de proyectos.
  No existe endpoint `/proyectos/:id/miembros`; no se inventa uno.
- **Edición** `PATCH /proyectos/:id`, miembro del espacio, al menos un campo.
  `{miembros:[usuarioId,...]}` **reemplaza todo el conjunto**; incluir IDs existentes
  para agregar, excluirlos para quitar; `[]` vacía; omitir preserva. Deduplica;
  `null`, string y elementos no string→400. No añade automáticamente al actor ni
  preserva obligatoriamente al creador al editar. `200 Proyecto` actualizado.
  Agregar/quitar miembros del proyecto **no concede ni cambia ADMINISTRADOR del
  espacio**, ni modifica sus Membresia. No exigir rol ADMIN para esta edición.
- Ajeno al espacio→404 observado en ficha/listado de candidatos/alta/edición;
  falta JWT→401. Candidato ajeno/inexistente en alta/edición→400 sin escrituras.
  El contrato raíz enumera también403 en ciertas operaciones; no inventar403 de
  edición para MIEMBRO: está permitida. DELETE proyecto sí ADMINISTRADOR;
  MIEMBRO→403 (solo prueba de permiso, no cambio de RF07).
- Archivado: ficha/listado siguen legibles; PATCH miembros→400
  `El proyecto está archivado`; desarchivar con operación existente lo restaura.
  Bandeja: permanece no eliminable y no archivable; excluida de listado ordinario.
  No se introduce prohibición nueva para miembros de Bandeja ni otras reglas.

La lista RF10 refleja las relaciones ProyectoMiembro que devuelve el repositorio
CRUD actual; no se reemplaza por todo el espacio ni por proyecciones/herramientas
del asistente. No se afirma una política nueva de limpieza de vínculos históricos.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
