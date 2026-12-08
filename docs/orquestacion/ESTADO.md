# Estado Backend — sección acotada B1-a

## 2026-12-07 — Corrección focal CLI (precedencia sobre notas históricas de CLI)

Menú explícito 1–5, validación por campo y parser raw/UTF8/CRLF/paste corregidos. CLI aislada recompilada; Jest focal 3 suites/38 PASS, typecheck aislado y lint focal PASS. Consulta agregada sólo lectura: 1 operador inactivo no revocado, 1 factor pendiente/contexto CLI expirado, 0 factores activos o sesiones en ese pendiente; 0 operadores activos no revocados. Ninguna cuenta modificada o creada, sin reiniciar servicios. No se atribuye una entrada histórica desconocida a PowerShell ni QA manual a tests con dobles. Informe e instrucciones: [corrección CLI](../CORRECCION_CLI_OPERACION_MVP.md). No métricas/endpoints/RF locales modificados.

2026-12-05. **B1-a PARCIAL, global privado NO operativo.** Lógica AEAD sg2/reserva previa, reuse preauth, validadores/parser y watermark/quinta MFA probados offline con crypto real y UOW/dobles. J1:294PASS/0FAIL; J2:28PASS/33skip; typecheck noEmit PASS. Lint focal: 5/23 diagnósticos corregidos neutralmente y 18 residuales `no-require-imports` en `.cjs`/spec (FAIL, sin --fix ni reglas apagadas); sin baseline previo no se afirman preexistentes.

Persistencia incompatible cerrada503 antes de operar; runner NO_OP/plan offline declara bloqueos. Reserva AEAD T1, cuotas/plazas/pool, CAS escalar y cobertura/rollover/presupuesto durable pendientes. Sin cambios schema/SQL/clientes, sin PG/HTTP/red/servicios/Git/Engram ni wiring AppModule/main. Cinco GET+cuatro técnicas contractuales intactas; workspace/JWT no se sustituyen.

Detalle, inventario exhaustivo, comandos y límites: [B1_A_SEGURIDAD_GLOBAL_OFFLINE.md](../B1_A_SEGURIDAD_GLOBAL_OFFLINE.md). No PASS B1-a integral ni autorización B1-b/c/B2/B3. Próximo permiso: schema/borrador/manifiesto privado y eventual generación aislada expresamente autorizados, antes de cualquier destino/aplicación real por permiso independiente.

## Estado posterior HISTÓRICO — B1-b PREPARACIÓN (no permiso de aplicar SQL)

2026-12-05. Backend preparó schema/DDL/manifiesto/clientes privados, CAS escalar,
sg2 y kernels T1/reserva/cuotas, reutilizando repos/UOW/protocolo. Nueva suite
ejercita lógica real con TX/ACK/barrera dobles; no solo guard503. **PARCIAL/FAIL
integral**: faltan coordinador durable cobertura/rollover, presupuesto conjunto,
liberación autorizada de expirados y admisión exterior completa. No son solo
pendientes de evidencia PG. Guardia pública/runner real siguen bloqueados503.

Backend mantiene código/contrato; orquestador recibe pendientes y gestiona permisos
independientes. Ningún destino/SQL aplicado/servicio/endpoint nuevo. No sustituye
JWT/workspace. Evidencias exactas e inventario: [B1-b](../B1_B_PERSISTENCIA_AUTH_PREPARACION.md).

## RECUPERADO — reanudación B1-b, estado vigente

El informe anterior no describía el disco recibido: YA había admisión exterior,
diario/intervalos, contador canónico y purga. Se reutilizaron y corrigieron cierre
limpio/ACK/cobertura/reloj, idempotencia/vuelo/caché solo-denegación, recuperación
legítima de plazas, SQL canónico/NULL/reserva/purga y snapshots watermark.
Manifiesto55/55coherente tras validate/generate privados23+23;3SHAprotegidos intactos.
J1actual7suites353PASS/0FAIL/0skip; J2 39PASS/22skip; J3 14PASS/63skip;
typecheck0errores; lint48paths0errores/0warnings. No fullsuitePASS ni durabilidad.

**PARCIAL/FAIL preparación integral:** faltan CÓDIGO/composición/provisión T1TOTP
y política actual en fixture/harness reales (§8.4), no solo probar PG. No nuevo
coordinador/runner ni guard eliminado. PG/SQL/roles/custodia/servicios/TLS/browser
NO ejecutados; NTFS bloqueada, PG-local propuesto sin acreditación independiente.
API/RF29JWTworkspace,5GET+4técnicas y métricas intactas, sin endpoints disponibles
nuevos. Coherencia3clientes NO EJECUTADA.22manuales de reanudación separados de
32históricos; detalle/recibo/matriz P-I-R: [B1-b §8](../B1_B_PERSISTENCIA_AUTH_PREPARACION.md).

## Composición privada anterior — resultado histórico acotado

Núcleo gate/epoch/reserva y composición interna admisión+diario+hashdummy reales
validados offline:10suites completas435PASS/0FAIL/0skip; lint17paths0/0,
typecheck0,manifiesto55/55sinrehash y3protegidos intactos. Guard503 incondicional
conservado, incluidos preflight y fixture/actor/probe; ninguna ruta habilitada.
**FAIL de composición completa fixture→actor:** owner/app y claims de instancias
distintas no son compatibles con el protocolo; no se rebajan esos controles.
No PASS integral B1-b/operativo. Detalle exacto, inventario20paths y bloqueos:
[B1-b §9](../B1_B_PERSISTENCIA_AUTH_PREPARACION.md). Engram invocado por mandato
superior, no como fuente; no se afirma cumplimiento de su prohibición delegada.

## Enlace fixture→actor — preparación offline vigente

§9.2 resuelto sin transferir claim ni elevar app: owner provisiona factor inerte
sin protocolo/cifrado; app reservaT1/activaT2/sellaT3 y conserva la MISMA unidad
para AUTH del actor. Guard503 en entradas públicas intacto. Enlace compartido
del harness probado con PG/ACKdobles: **5suites185PASS/0FAIL/0skip**, lint5paths0/0,
tsc noEmit/noincremental0,manifiesto55/55sinrehashruntime/recibos. Sin PG/SQLapply,
servicios/red/Git/cliente/endpoint nuevo. No PASS integral/operativo/durabilidad.

No bloqueo de código restante identificado en ESTE enlace; siguen permisos de
perfilPGlocal/exclusiones o barrera durable real(NTFSbloqueada), destino NUEVO/
identidad/OID/roles/custodios/provisión, SQLliteral/hash/orden/manifiesto y permiso
SQLapply separado; luego ensayo multiproceso/fault/ACKsinretry. Orquestador raíz
gestiona esos permisos; Backend entrega código y evidencia. Inventario exacto7,
comandos/matriz/límites: [B1-b §9.6](../B1_B_PERSISTENCIA_AUTH_PREPARACION.md).
Engram SÍ invocado; no fuente técnica, no se cumplió su prohibición delegada.
