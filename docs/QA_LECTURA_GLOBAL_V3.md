# Evidencia focal — lectura global v3

Fecha: 2026-12-11. Resultado: **implementación en fuente, sin despliegue**. Contrato exacto: [CONTRATO_LECTURA_GLOBAL_V3.md](CONTRATO_LECTURA_GLOBAL_V3.md).

## Comprobaciones finales

- Cliente Prisma aislado de operación regenerado desde su proyección actual; cliente móvil no regenerado. Generador global previo, necesario para tipos, ejecutado offline en el worktree. Sin instalaciones.
- Typecheck y build `tsconfig.operacion-mvp.json`: PASS. ESLint focal de los10 archivos TS modificados/nuevos: PASS. `git diff --check`: PASS.
- **8 suites offline,174 pruebas PASS**: lecturas ampliadas, consultas-v2, protección de consultas global, seguridad MVP, entrada CLI, CLI, progreso canónico y preservación global tras retirar workspace web.
- **1 suite PostgreSQL real aislado,4 pruebas PASS**: stock único compartido; hojas versus filas físicas; Bandejas/archivados/eliminados; fechas/progreso; membresía real y Personal compartido sin propiedad inferida; total filtrado antes del cursor; cursor ligado al padre/versión; categorías opacas; integrantes/tareas contextualizados; v2 exacto; SUM/COUNT ledger real y fallo cuando falta la fuente.
- Total focal final: **178 pruebas PASS**. Las8 suites offline no acreditan PostgreSQL. Las4 de PG prueban consultas reales, no un login legítimo de operador ni UI autenticada de producción.

Las pruebas nuevas de autoridad ejecutan la envoltura `conLectura` real con dependencias controladas:401 token no canónico/sesión no aprobada por frontera MFA,403 grant ausente o revocado al final,503 auditoría fallida. El callback no se invoca antes de autoridad válida y el resultado no se libera tras fallo final. La frontera de sesión/MFA se simula: no se proclama una nueva certificación del flujo criptográfico/HTTPS completo. Regresión de transporte rechaza JWT workspace y exige TLS/Host/Metadata/Origin existentes; no se modifica seguridad para obtener resultados.

## Fixture aislado

Cluster QA permitido por la tarea, no BD de usuarios. Guard de loopback/puerto e identidad exacta configurada antes de cualquier DDL. Se inició únicamente ese cluster, antes detenido; al cierre se detuvo únicamente ese proceso propio. No se imprimieron ni publicaron credenciales o identidades de instalación. El esquema sintético aleatorio propio se eliminó al finalizar. No se copió tabla/dato real, no se ejecutaron migraciones históricas ni se aprovisionaron operadores del usuario.

Población sintética:2 usuarios,2 espacios (uno Personal con2 miembros),4 membresías,2 proyectos ordinarios vigentes (1 activo/1 archivado),1 Bandeja y1 proyecto eliminado.6 filas de tareas:1 pertenece al proyecto eliminado; entre las5 visibles hay3 raíces y2 subtareas, con4 hojas contables. Proyecto activo:4 filas físicas/3 hojas/progreso33.3. Ledger sintético:1 reserva finalizada con10 tokens entrada/5 salida y1 incierta; no evidencia de consumo de una cuenta real ni costo monetario.

## Comandos reproducibles

Requiere dependencias ya existentes y generación **aislada** del cliente, sin instalar. Configuración local de generación offline debe apuntar al esquema `prisma/operacion-mvp.prisma` y su output ya definido; no usar el schema principal para esta operación.

```powershell
node node_modules/typescript/bin/tsc -p tsconfig.operacion-mvp.json --noEmit
node node_modules/typescript/bin/tsc -p tsconfig.operacion-mvp.json
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/operacion-mvp/lecturas-ampliadas.spec.ts src/operacion-mvp/consultas-v2.spec.ts test/operacion-global/proteccion-consultas-global.spec.ts src/operacion-mvp/seguridad.spec.ts src/operacion-mvp/entrada-cli.spec.ts src/operacion-mvp/cli.spec.ts src/dominio/metricas/progreso.spec.ts src/interfaces/http/admin-global-preservado.spec.ts
# Solo con GLOBAL_V3_QA_URL / GLOBAL_V3_QA_SYSTEM_ID configurados para el QA autorizado:
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/operacion-mvp/lectura-v3-pg.spec.ts
```

Sin esas variables la suite PG se omite deliberadamente; omisión no equivale a PASS real. Esta entrega sí la ejecutó mediante configuración local no publicada con resultado4/4.

## Incidencias y límites declarados

Un intento adicional de `interfaz.spec.ts` no pudo iniciar por ausencia de credenciales locales en el worktree público. No se tomaron credenciales reales ni se modificó esa suite para eludir el requisito; **no forma parte de las178 pruebas** y no se declara validada. Fallos iniciales propios (expectativa del antiguo catálogo12 e importes de retorno TS) se corrigieron antes de las ejecuciones finales verdes.

No se ejecutó suite IA completa ni se modificó ningún archivo del asistente, cuota, estado o proveedor. No se invocó IA ni API remota. No se modificó el árbol privado principal, móvil, AdminWeb, diseño, credenciales, grants, MFA, sesión, cookies, CSRF o TLS. La comprobación final observó móvil/Metro/PostgreSQL de la aplicación activos; no se inició/reinició ninguno. En ese momento no se observó listener global HTTPS, por lo que **no hay afirmación de disponibilidad operativa de esta versión**.

CHECK nuevo preparado/no aplicado; configuración/TLS actual, despliegue, selección de capacidades por autoridad y prueba UI autenticada siguen pendientes. El frontend debe mostrar acceso no disponible a cada capacidad ausente y «No disponible» para estado/propiedad/costo, sin inferir ni inventar cifras.
