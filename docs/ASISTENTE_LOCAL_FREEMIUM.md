# IA local / presupuesto freemium — 2026-12-07

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno. IA **PARCIAL, pendiente de validación integral**. Los estados activos/desplegados descritos son históricos, no acreditación del estado actual; esta publicación no habilita egreso ni modifica gates OFF.

> Ampliación posterior GroqCloud Free/candidato20b: [GROQ_PREPARADO_OFF.md](GROQ_PREPARADO_OFF.md) y contrato§22.5. Transporte HTTPS/config preparados, SIEMPRE OFF, sin inferencia ni medidor exacto acreditado. Sus defaults10/20k/150k se aplican solo al arnés Groq; este laboratorio histórico conserva sus fixtures y no activa servicios.

## Entregado y estado
- Adaptador Responses local que reutiliza B2/B3, bootstrap `proyecto:actual`, call_id y conversación efímera, cinco tools, final estricto de referencias, caps, abort/timeout, máximo3 llamadas incluida final. Sin red comercial, SDK ni claves.
- Composición explícita `src/interfaces/http/asistente-17b2/componer-frontera-local.ts`: preserva frontera17B2/admisión17C/orquestador17A/permisos y renderer canónicos. No importada por módulo activo.
- `PrismaPresupuestoLocal`: reserva atómica consulta17C+tokens por usuario/global/UTC y finalización conservadora idempotente. `politica-local-consumo.ts` prepara FREE/PREMIUM, siempre FREE por defecto; sin pagos, asignación de planes ni entitlement externo.
- GET propio `/api/v1/asistente/consumo` preparado en módulo interno B1. POST histórico intacto. Registro productivo OFF por constante; AppModule/main/dist/servicios actuales intactos. No hay endpoint nuevo activo.
- Contrato exacto y cifras locales **provisionales no comerciales**: `docs/orquestacion/CONTRATO_API.md` §22. La cuota histórica20 sigue techo de DB; configuración local5/10 hacia abajo.

## PostgreSQL real
Identidad comprobada:127.0.0.1:55432 / `samproject_expo` / OID<OID_LOCAL> / sysid<IDENTIDAD_CLUSTER_LOCAL> / DATA `.expo-go-sandbox-b679e217/postgres-data`. Script `scripts/asistente-local-sandbox.cjs` fija destino, lee credencial privada sin imprimirla y no arranca/para PG. Primera aplicación focal autorizada creó **3 tablas y1 índice**: cuota17C original y dos tablas de presupuesto. Sin otras migraciones ni DDL de cuentas; no `migrate deploy` ni cambios en `_prisma_migrations`. Segunda aplicación:0 DDL/noop.

Integración opt-in `RUN_ASISTENTE_SANDBOX_TESTS=1`, sin pretest/ensure-pg. Cada conexión verifica identidad. Exige tablas de cuota vacías al inicio; usa dos cuentas existentes solo por IDs leídos (ninguna creada ni modificada). Crea/limpia exclusivamente filas efímeras de esas tres tablas, incluso pruebas de días antiguos. Consulta original y métricas de negocio no se alteran. No se reiniciaron servicios móviles, PostgreSQL o AdminWeb.

## Semántica conservadora
Reserva máxima de todas las llamadas antes de egreso; uso real solo con usage del proveedor. Error/timeout/cancelación no acreditada/incompleto/usage ausente => reserva retenida. Cancelación explícita únicamente antes de envío puede devolver tokens; consultas nunca se reembolsan. Finalizar dos veces no devuelve doble. RESERVADA abandonada no se libera por TTL/reinicio; nuevo día UTC crea bolsa nueva y finalizar afecta solo el día original. No hay purga automática de nuevos registros.

Medición de input requiere **medidor exacto inyectado**, ausente/inválido=>sin envío. Fixtures solo demuestran el gate; no hay tokenizador comercial acreditado ni se presentan bytes/aproximaciones como tokens reales. Límites por llamada y por consulta están separados. Configuración global común debe ser idéntica entre instancias/niveles.

## Validación
Suite focal: B1/HTTP, frontera17B2,17A/registro, cuota17C, presupuesto SQL real, proveedor local, codec/parser B3. Incluye acceso denegado/credenciales/espacios/proyectos, OFF sin env bypass, herramientas extra, timeout, correlación, máximo3, consumo solo propio,12 reservas concurrentes con3 admitidas/usuario y4 globales, reconstrucción de servicio, saldo UTC/medianoche, finalización/reembolso idempotente e incertidumbre.

Resultado final: **9 suites /450 tests aprobados**, incluyendo **4 tests PostgreSQL reales**;24.611s en la última ejecución. El arnés nuevo prueba además race entre dos usuarios, manteniendo4 reservas totales globales y máximo3/usuario, y bloqueo de cancel/refund tras marcar intento de egreso. No confundir450 tests focales con suite global completa.

Typecheck `tsc --noEmit --incremental false`, lint de10 archivos TypeScript cambiados y compilación aislada: **exit0**. Build en `<RUTA_PRIVADA_LOCAL>`; no se sobrescribe `dist` de servicio ni se arranca el artefacto. Última verificación SQL: **0 DDL/noop**, filas finales `{cuotas:0,tokens:0,reservas:0}`. Comandos ejecutados directamente con binarios instalados, sin pretest/ensure-pg, instalaciones ni reinicios.

## Bloqueos / no demostrado
- No aceptación API/modelo real, lenguaje español inferido, coste, latencia externa, residencia/retención ni contrato de tercero. No se verificaron claims comerciales online ni se contrató servicio.
- Falta medidor exacto comercial y transporte de egreso autorizado. Names env de futura configuración documentados, no leídos ni habilitadores en código actual. Clave futura solo entorno servidor, tras autorización separada de privacidad/gasto/activación.
- Marcador resuelve bootstrap, **no anonimiza** pregunta/resultados ni incorpora17D a producción.
- Test de concurrencia es PostgreSQL real sin caída forzada/reinicio de PG; reconstrucción de instancias no prueba recuperación tras power loss. SQL usa commit síncrono y sin reintento ante incertidumbre. Cancelación remota solo best-effort.
- RF27 sigue parcial (no historial nuevo persistente); estimación conserva `COBERTURA_NO_ACREDITADA`. Adjuntos pausados. No se cierra Fase4 ni se publica endpoint. No se tocaron clientes, auth, contraseñas/TOTP, grants ni cuentas.
