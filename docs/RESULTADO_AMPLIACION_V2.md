# Ampliación global v2 — resultado backend, 2026-12-07

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno. El arnés público de integridad usa la referencia sintética `operador-custodio-fixture`; un entorno opt-in debe preparar su fixture, no dirigir la prueba a una cuenta real. Aquí no se aprovisionó ni ejecutó integración PG.

## Implementado y activo

Cinco GET existentes `/api/v1/operacion/{usuarios,espacios,proyectos,resumen,sistema/estado}` con opt-in estricto `version=2`. Versión omitida conserva proyecciones y capacidades históricas. Auth/sesión v1 publican solo catálogo1–5 incluso si internamente hay grants nuevos: compatibilidad con validadores cerrados actuales; sesión v2 publica catálogo vigente completo. Sesión legible solo `GET /sesion?version=2`; renovación técnica solo `POST /sesion/renovar-inactividad`, con sesión/MFA/CSRF/origen exactos, auditoría y capacidad nueva. GET/polling no extienden actividad. Absoluta1h e idle15min conservados; no se reviven vencidas. CSRF no demuestra presencia humana; acción futura cliente/manual explícita, nunca timer automático.

Contrato exacto, filtros/campos/cursor/enums/errores: `../../docs/orquestacion/CONTRATO_API.md`, sección «Ampliación global v2». No hay cambios frontend, roles locales RF29–34, estimaciones, proveedor IA ni nuevas arquitecturas. Progreso y vencidas reutilizan `leerTareasContables`/`calcularProgreso` bajo principal global explícito; no membresía simulada ni fórmula duplicada.

### Catálogo: menú estable, sin preselección

1. `plataforma:resumen:leer`
2. `plataforma:usuarios:leer-mascarado`
3. `plataforma:espacios:leer-estructura`
4. `plataforma:proyectos:leer-estructura`
5. `plataforma:salud:leer`
6. `plataforma:usuarios:leer-directorio-v2`
7. `plataforma:espacios:leer-directorio-v2`
8. `plataforma:proyectos:leer-metricas-v2`
9. `plataforma:resumen:leer-indicadores-v2`
10. `plataforma:salud:leer-v2`
11. `plataforma:sesion:leer-identificador-v2`
12. `plataforma:sesion:renovar-inactividad`

No se ejecutaron grants/revocaciones sobre operador-custodio-fixture. Los permisos v2 no son implícitos por poseer1–5, y6–12 no conceden1–5. El custodio decide cada permiso de manera independiente.

## Uso sencillo por custodio (no ejecutado sobre cuenta del usuario)

Desde `Backend-SamProject`, abrir terminal interactiva local:

```powershell
node .artifacts/operacion-mvp-dist/operacion-mvp/cli.js agregar-capacidades
```

1. Verificar identidad y autorización **por canal administrativo independiente**; escribir `VERIFICADO` solo después.
2. Escribir identificador exacto del operador existente.
3. Escribir referencia de autorización (sin datos personales ni secretos).
4. Seleccionar exclusivamente números autorizados del menú, separados por coma. Ejemplo `6,7` **solo si ambos están autorizados**; no existe selección por defecto ni «todos» implícito.

La operación hace **UNIÓN**, no reemplazo: conserva todos los permisos existentes. Audita cada alta/reactivación y confirmación; si hay cambio incrementa autorizacionVersion, revoca sesiones y consume desafíos. No recrea cuenta, no cambia password, no revoca/re-enrola TOTP. Tras cambio iniciar sesión normalmente con las mismas credenciales y TOTP. Sin cambio, audita no-op y no invalida sesión. Sin secretos en argv/stdout. No usar `recuperar`/`aprovisionar` para añadir capacidades. La CLI requiere autoridad local del custodio; no es un endpoint remoto ni autorización delegada a la UI.

## DDL mínimo aplicado

Destino verificado **antes** del DDL: `127.0.0.1:55432`, BD `samproject_expo`, OID<OID_LOCAL>, system_identifier `<IDENTIDAD_CLUSTER_LOCAL>`, DATA `Backend-SamProject/.expo-go-sandbox-b679e217/postgres-data`. No clúster principal.

Manifiesto SQL exacto: `prisma/migrations/20261207160000_capacidades_operacion_v2/migration.sql`.
SHA256 `<SHA256_RESPALDO_LOCAL>`.
Únicamente `DROP CONSTRAINT capacidades_operador_mvp_capacidad_check`, `ADD CONSTRAINT` con los12 literales anteriores `NOT VALID`, `VALIDATE CONSTRAINT`, dentro de transacción y lock de esa tabla. No DML/grants, no migración histórica editada, no ledger Prisma ni `migrate deploy` ajenas. El aplicador verifica estructura canónica exacta del CHECK, literales/validación y ausencia de cambios de filas de capacidades; identidad distinta aborta. Segunda ejecución acredita equivalencia y **NO_OP_VERIFICADO**.

```powershell
node scripts/apply-capacidades-v2.cjs --check
node scripts/apply-capacidades-v2.cjs --apply
```

Ejecutados: check válido; apply **APLICADA**; segundo apply **NO_OP_VERIFICADO**. Registro sanitizado en `.expo-go-sandbox-b679e217/capacidades-v2-{check,apply}.json`. El segundo apply reemplaza su recibo por el no-op; la primera aplicación consta además en salida de ejecución de la sesión. No es migrador general ni permite otros destinos.

## Verificación focal

Generación del cliente Prisma aislado existente (sin instalación, sin tocar cliente móvil) y build `tsconfig.operacion-mvp.json`; reinicio exclusivamente8443 mediante launcher existente tras verificar PID<PID_LOCAL>/node/ruta/loopback. TLS SANlocalhost válido del7dic14:<HORA_OPERATIVA_OMITIDA> al8dic02:<HORA_OPERATIVA_OMITIDA>. Sin instalaciónCA. PG<PID_LOCAL>, backend móvil17380, Metro17140 y Vite17780 preservados.

Pruebas reales usan operadores técnicos aislados con capacidades explícitas y HTTPS CA explícita/rejectUnauthorized:true. Al cierre revocan operadores, sesiones y factores; comprueban cero activos y huella en memoria de operador-custodio-fixture (cuenta/capacidades/factores) intacta, sin imprimir hashes/secretos. No escriben datos de negocio. Pruebas de expiración alteran únicamente relojes de sesión técnica, no reloj BD ni usuario.

Se verifican v1400/401/403/429/503, payloads históricos, cinco v2200, filtros nombre/correo/tipo/estado/espacio, entrada/cursor/version400, caps antiguas→v2403, nuevas→v1403, sesión legible opt-in, actualización CLI sin password/TOTP y con invalidación/no-op, auditoría fail-closed, renovación200 y rechazosCSRF/origen403/body400/expiraciónidle-absoluta401. Comparación RF22 contra **hojas reales** y fórmula canónica usando el **mismo corte devuelto** por API. No se atribuye QA manual ni coherencia integral de tres clientes a estas pruebas: frontend sigue v1 y no se ha probado interacción móvil/asistente/AdminWeb simultánea.

**Ejecución final: 9 suites PASS, 102 pruebas PASS, 0 omitidas**, incluyendo10 pruebas HTTPS/PG de consultas/interfaz (las otras92 son focales de entrada, seguridad, CLI, HTTP offline y métricas con dobles/dominio, no todas acreditan PG). Typecheck, lint focal de14 archivos TS y build aislado PASS. Comandos:

```powershell
node node_modules/prisma/build/index.js generate --schema prisma/operacion-mvp.prisma
node node_modules/typescript/bin/tsc -p tsconfig.operacion-mvp.json
node node_modules/typescript/bin/tsc -p tsconfig.operacion-mvp.json --noEmit
$env:OPERACION_MVP_INTEGRATION='1'
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/operacion-mvp/consultas.spec.ts src/operacion-mvp/consultas-v2.spec.ts src/operacion-mvp/entrada-cli.spec.ts src/operacion-mvp/cli.spec.ts src/operacion-mvp/seguridad.spec.ts src/operacion-mvp/interfaz.spec.ts src/interfaces/http/metricas.spec.ts src/infraestructura/repositorios/prisma-metricas.repository.spec.ts src/dominio/metricas/progreso.spec.ts
Remove-Item Env:OPERACION_MVP_INTEGRATION
```

Correcciones verificadas durante ejecución: expectativas de menú actualizadas para12 opciones explícitas (no5); escenario técnico de idle ajusta creación y actividad juntas para respetar CHECK de tiempos, sin debilitar restricción; lint de rechazo deliberado de controles con exclusión puntual. Primera ejecución con esos fallos no se cuenta como aceptación; ejecución final anterior íntegramente verde. No se modificó Jest para ocultar fallos.

Estado final de listeners comprobado: PG<PID_LOCAL>/PID<PID_LOCAL>, móvil3007/PID<PID_LOCAL>, Metro8081/PID<PID_LOCAL>, Vite5173/PID<PID_LOCAL>, HTTPS8443/PID<PID_LOCAL>; todos activos. Solo8443 reiniciado con launcher, dueño verificado cada vez; el segundo reinicio publica la minimización del catálogo auth v1. El build aislado no reemplaza `dist` móvil. Recibos técnicos de limpieza/HTTPS en `.expo-go-sandbox-b679e217/operacion-mvp-bloque2-evidencia.json` y `operacion-mvp-bloque3-evidencia.json`.

### Decisiones focales de esta entrega

- No ampliar significados de capacidades históricas; catálogo separado, selección explícita sin concesión automática.
- CLI agrega por unión; no se ofrece reemplazo destructivo ni recuperación/re-enrolamiento para este caso.
- Referencias y cursor AEAD reutilizan infraestructura existente con namespace v2 separado; no nueva arquitectura ni esquema de negocio.
- Selección de hojas y fórmula canónica reutilizadas, principal global explícito; ninguna inferencia de membresía ni de cobertura histórica para estimación.
- No renovar por señales inferidas de navegador: solo POST explícito protegido; absoluta inmutable y auditoría previa a entrega.
- Estado/DECISIONES globales de orquestación no editados para evitar propiedad concurrente; este informe y contrato contienen estado/decisiones backend verificadas.

## Pendiente cliente (no implementado aquí)

Opt-in v2 y nuevos renderizados/búsquedas/gráficas/sesión legible/acción explícita de continuación. Nuevas capacidades del operador real requieren selección y autorización del custodio; deliberadamente no se automatizan. No inferir disponibilidad de IA/SMTP/S3/push a partir de salud. Paginación conserva corte de primera página pero no congela el histórico entre peticiones.
