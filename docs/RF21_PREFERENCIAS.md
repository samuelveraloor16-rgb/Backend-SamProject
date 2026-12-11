# RF21 — Bloque 1: preferencias (entrega local para revisión)

Fecha: 2026-11-25. **No declara RF21 completo.**

> **Superado en 2026-12-11:** la preferencia `inApp` ya **no** condiciona el aviso
> interno; el aviso se genera siempre. Lo descripto aquí sobre «otros solo in-app
> explícito» conserva valor histórico. Véase
> `AVISOS_INTERNOS_SIN_PREFERENCIA_RF21.md`.

## Baseline y alcance

- `git status --short` inicial vacío; HEAD `a8009fe feat(backend): implement RF-20 push notification infrastructure`.
- Leídos agents.md, DERCAS docx (extracción XML en memoria), Adicendum v1.2, FASES_Y_MODULOS, DECISIONES y contrato §§8/9; límites de permisos recibidos del orquestador.
- Solo cambios en Backend-SamProject y contrato técnico raíz. Sin DECISIONES/ESTADO, clientes, deps/lockfiles, credenciales, edición de .env, staging, commit o push.
- Contrato redactado antes de código: extensión v1.5 exclusivamente §10; histórico RF20 conservado.

## API y comportamiento

- `GET /api/v1/perfil/preferencias-notificaciones`: JWT vigente, matriz de cinco tipos, defaults sin escritura ni backfill.
- `PATCH /api/v1/perfil/preferencias-notificaciones`: JWT vigente, parcial por tipo/canal, 1–5 tipos únicos, uno o más canales booleanos reales por fila. Valida todo antes de transacción; MENCION.inApp=false rechaza 400 sin mutación parcial.
- Usuario exclusivamente desde JWT; sin IDs cliente ni necesidad de roles/membresías. Query desconocida rechazada; respuestas sin usuarioId.
- Defaults: push true todos; correo false todos; inApp true solo MENCION (obligatorio), false demás. Sin INVITACION/SISTEMA ni configuración de correo RF03/RF06.
- **Persistir no aplica todavía preferencias a entregas existentes**: no prometer silenciamiento de push. Ningún hook/dispatcher RF19/20 modificado; sin nuevos eventos in-app ni envíos de correo. Aplicación multicanal, outbox de correo/reintentos y mensajes genéricos quedan diferidos.

## Cambios exactos

- `src/dominio/puertos/preferencias.repository.ts`: tipos admitidos, puerto, token DI y matriz efectiva.
- `src/aplicacion/dtos/preferencias.dto.ts`: DTO parser y pipe estricto sin coerción/null opcional; errores genéricos.
- `src/aplicacion/perfil/preferencias.service.ts`: casos de uso consultar/actualizar propios y fallback.
- `src/interfaces/http/preferencias.controller.ts`: GET/PATCH con guard JWT existente.
- `src/infraestructura/repositorios/prisma-preferencias.repository.ts`: lectura proyectada y upsert SQL parametrizado por tipo, solo canales enviados, transacción única, orden fijo.
- `src/app.module.ts`: registro controller/servicio/repositorio DI, sin conexión al dispatcher.
- `prisma/schema.prisma`: enum restringido, tabla independiente `PreferenciaNotificacion`, relación Usuario.
- `prisma/migrations/20261125180000_rf21_preferencias/migration.sql`: migración offline nueva; PK usuario+tipo, FK CASCADE, CHECK MENCION.inApp. No modifica antiguas.
- `src/interfaces/http/preferencias.spec.ts`: defaults, parcial/repetido, cuentas distintas, validación sin mutación, JWT ausente/malformado/expirado/revocado/inexistente, rechazo IDs/query/body ajenos.
- `src/infraestructura/repositorios/prisma-preferencias.repository.spec.ts`: inspección parametrización y columnas parciales/orden/transacción, propagación de fallos e inspección textual SQL.
- `../docs/orquestacion/CONTRATO_API.md`: versión adicional mínima v1.5, §10 endpoints/payload/respuesta/defaults/permisos/errores/concurrencia/límites.
- Este informe.

## Concurrencia y límites

`INSERT ... ON CONFLICT ... DO UPDATE` modifica únicamente canales presentes: no lee matriz para reemplazar fila y no pisa canales omitidos. Al insertar se usan defaults de canales ausentes; ante conflicto solo se actualizan los explícitos. PostgreSQL serializa cambios de la misma fila: para mismo canal prevalece última escritura serializada, no orden de llegada HTTP. Todas las filas se actualizan dentro de una transacción y en orden fijo de tipo. Respuesta de la transacción no promete incluir commits futuros.

Es razonamiento del SQL y pruebas del adaptador con dobles, **no evidencia de concurrencia PostgreSQL ejecutada**. Inspección textual del CHECK/FK/enum no acredita aplicación real. Fallos antes de commit revierten transacción en PostgreSQL; respuesta perdida/commit incierto requiere consultar y no implica rollback garantizado. No se sustituyó PostgreSQL por SQLite.

## Pendientes para orquestador

- Revisar contrato §10 y código; no se declara cierre RF21 ni autorización de Git.
- Autorizar posteriormente aplicación/verificación de migración sobre PostgreSQL aislado: defaults sin backfill, reinicio/durabilidad, CHECK/enum/FK/cascadas, rollback multi-fila real y carreras de creación/actualización canales distintos e iguales.
- Integración móvil, aplicación efectiva de preferencias en encolado/despacho y revalidación previa al envío, correo outbox con reintentos, nuevos eventos in-app y validación física en bloques futuros autorizados.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
