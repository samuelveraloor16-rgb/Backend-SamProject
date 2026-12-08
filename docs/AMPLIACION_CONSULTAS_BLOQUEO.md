# Ampliación global: bloqueo focal previo a implementación — 2026-12-07

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

> **Histórico superado por autorización explícita posterior e implementación.** CHECK v2 aplicado únicamente al sandbox identificado y validado; no se concedieron capacidades a operador-custodio-fixture. Ver [RESULTADO_AMPLIACION_V2.md](RESULTADO_AMPLIACION_V2.md) y contrato raíz para disponibilidad/campos/comandos actuales. El texto inferior conserva el diagnóstico previo, no el estado vigente.

## Resultado

No se amplían permisos históricos, payloads ni servicios. Se ha leído AGENTS, DERCAS docx y adicendum v1.2. El alcance global es independiente de RF29–34 locales. La ampliación está pendiente, no terminada.

## Evidencia del bloqueo

- `prisma/migrations/20261206120000_operacion_global_mvp/migration.sql:35–41`: CHECK de grants con exactamente cinco valores históricos. Nuevos grants requieren DDL. No se ha consultado ni alterado la BD para sortearlo.
- `src/operacion-mvp/dominio/tipos.ts`: allowlist cerrada equivalente y operador público limitado a referencia/capacidades.
- `src/operacion-mvp/entrada-cli.ts:31–35`: CLI admite exclusivamente posiciones1–5. La CLI no puede conceder nuevas capacidades sin actualización coordinada del catálogo y restricción.
- `src/operacion-mvp/aplicacion/consultas-mvp.service.ts`: autorización por petición/capacidad, allowlists y cursor actuales; salud ya publica disponibilidad y `asOf` de comprobación actual, no historial de incidentes.

## Paso autorizado necesario

Solicitar aprobación específica para una migración aditiva de la restricción de capacidades (sin modificar migración histórica ni datos), catálogo v2 y CLI de grant/revocación auditada con referencia de autorización. La aprobación de DDL no debe conceder permisos a cuenta alguna. El custodio debe seleccionar operador y capacidades explícitamente; no ejecutar sobre `operador-custodio-fixture`. Después implementar opt-in y probar con operador técnico aislado, revocándolo al finalizar. No se ha aprovisionado ninguno en esta revisión.

## Campos previstos, todavía NO disponibles

| Consulta | Proyección propuesta y filtros |
|---|---|
| Usuarios | Referencia, nombre, correo original, registro y cantidad de espacios; filtros nombre/correo. PII únicamente con nueva capacidad explícita. |
| Espacios | Referencia, nombre, tipo personal/equipo, creación, miembros, proyectos ordinarios y bandejas separadas; nombre/tipo. |
| Proyectos | Referencia, nombre, espacio, estado archivado/activo, cantidad contable y progreso; nombre/espacio/estado. No inferir estados nuevos. |
| Resumen | Indicadores de usuarios/espacios/proyectos/tareas y distribuciones agregadas calculadas en servidor; sin filas ni contenido privado de tareas. |
| Salud | Disponibilidad y comprobadoEn, sin atribuir salud a proveedores no comprobados. `asOf` actual ya representa el instante de consulta vigente. |

No copiar fórmulas ni usar `count(Tarea)` como cantidad contable. RF22 cuenta hojas: tareas sin subtareas más subtareas, sin duplicar padres. Vencidas deben reutilizar el corte y función vigentes del servicio, no una comparación inventada con hora actual. La proyección global requiere adaptar el acceso de métricas al principal global de capacidad explícita; no simular membresía, ejecutar como usuario móvil ni saltarse sus guardas. No hay todavía evidencia de igualdad de cifras de una implementación v2.

Cursor futuro: conservar límite1–100/default20 y TTL15min; vincular versión, ruta, capacidad, operador, sesión, corte y todos los filtros normalizados. Rechazar mezcla de versiones/filtros o cursor vencido/manipulado con400; capacidad antigua no autoriza v2 (403). Reautorizar cada página y confirmar auditoría antes de entregar. Validación estricta y minimización final; no secretos, tokens, passwords ni contenido de tareas. Contrato definitivo de filtros/normalización y distribuciones pendiente de implementación, no prometer disponibilidad.

Sesión: identificador legible es nueva exposición que requiere opt-in y capacidad independiente; no añadirlo silenciosamente a `/sesion`. Renovación explícita solo propuesta en contrato: actualmente no existe y GET nunca renueva. CSRF/origen no prueban interacción humana y el backend no puede distinguir un clic de una automatización same-origin autorizada.

## Verificación focal realizada

Comando directo, sin pretest/arranque PG:

`node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/operacion-mvp/consultas.spec.ts src/operacion-mvp/seguridad.spec.ts src/operacion-mvp/entrada-cli.spec.ts`

Resultado: **3 suites PASS, 29 pruebas PASS, 5 omitidas** (integración real opt-in no activada). Estas pruebas verifican código actual; no acreditan nuevos permisos/filtros/métricas ni HTTP/PG real. Sin instalaciones, migraciones, reinicios ni modificaciones de credenciales/capacidades. No se afirma comprobación de puertos ni funcionalidad real nueva. ESTADO/DECISIONES quedan al orquestador para evitar cambios concurrentes de propiedad.
