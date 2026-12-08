# MVP Android físico — LAN privada (2026-12-06 UTC)

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

## Exposición: verificación vigente 2026-12-08 <HORA_OPERATIVA_OMITIDA>

- API `http://<IP_LAN_LOCAL>:3007/api/v1`, worker<PID_LOCAL>/custodio16228/supervisor<PID_LOCAL>: `/espacios`401 sin JWT. No hay endpoint health contratado: `/health` y `/api/v1/health`404; no presentar esos sondeos como fallo del servicio. Ethernet<IP_LAN_LOCAL>, perfil privado, configuración móvil/AdminWeb coincide.
- Expo Go `exp://<IP_LAN_LOCAL>:8081`, Metro17140: status200 y manifest Android200 con hostUri/debuggerHost exactos. QR PNG generado offline mediante toqr0.1.1 y pngjs ya instalados: `Backend-SamProject/.artifacts/expo-go-exposicion-20261208.png` (396×396, URI exacta anterior). Sin instalación ni servicio externo; escaneo físico pendiente.
- Admin por espacio `http://localhost:5173/login`, Vite17780, HTTP200; bind127.0.0.1 conservado, no accesible por LAN.
- Global `https://localhost:8443/operacion`, PID<PID_LOCAL>: TLS validado con CA explícita, UI200, sesión/resumen401 sin sesión con Fetch Metadata y Host correcto; Host LAN incorrecto403. SAN únicamente DNS:localhost: no ofrecer URL LAN HTTPS.
- Leaf vencido desde08/12 <HORA_OPERATIVA_OMITIDA> renovado con Caddy existente/configuración existente/CA existente; vigencia real **08/12/2026 <HORA_OPERATIVA_OMITIDA>–09/12/2026 <HORA_OPERATIVA_OMITIDA>**. Caddy temporal detenido antes de iniciar servicio existente. Hash SHA256 del archivo raíz idéntico antes/después. Raíz corresponde a trust store Windows (thumbprint B9E2C386856BC59D1D8FAB750917D8AC69161BD4). Node verifica cadena, hostname y vigencia con `authorized:true`; curl/Schannel sin excepciones falla por CRYPT_E_NO_REVOCATION_CHECK: no se acredita navegador ni revocación online. No se instaló confianza ni se omitió TLS.
- Mantenimiento PS existente abortó antes de mutar por NativeCommandError al consultar leaf vencido. Se completó la misma secuencia autorizada manualmente: validar dueño8443, detener exclusivamente ese proceso según launcher, Caddy renovación y validación, detener Caddy, `operacion-mvp-servicio.ps1` sin renovar. Sin cambios de código/scripts.
- PostgreSQL **ya estaba reiniciado antes de esta continuación**, PID real<PID_LOCAL>, postmaster desde19:<HORA_OPERATIVA_OMITIDA>. Logs acreditan recuperación automática tras interrupción previa; no atribuir cierre limpio al intento interrumpido. SQL SELECT confirma mismo DATA `.expo-go-sandbox-b679e217/postgres-data`, system_identifier<IDENTIDAD_CLUSTER_LOCAL>, DBsamproject_expo/OID<OID_LOCAL>/puerto55432/loopback. No se volvió a detener ni se hizo migrate/reset/seed.
- **Ciclo completo NO realizado**: launcher existente genera JWT aleatorio en cada arranque completo (`mvp-private-lan.cjs:37`), incompatible con instrucción expresa de conservar JWT. Solo restart-worker conserva generación en RAM. Además status del supervisor conserva PG<PID_LOCAL> histórico mientras listener/postmaster real es6012: su stop verifica PID y fallaría tras cerrar worker. No ejecutar stop/rearranque completo ni editar secretos/estado del supervisor para eludirlo; requiere decisión operativa posterior. API/Metro/Vite se conservaron sin duplicarlos; global se reinició exclusivamente por renovación autorizada. No afirmar ciclo ordenado completo.
- IA: desarrollo/QA pausados, cero llamadas/reservas nuevas por esta operación. Gates runtime continúan registro/egreso=true porque configuración solo se recarga al arrancar supervisor; no se alteró custodia/configuración/cuotas. **No afirmar proveedor desactivado**. Correcciones de referencias desplegadas,44 pruebas focales previas PASS; último ensayo bloqueado por autenticación sintética RAM perdida tras cierre fixture1340 (ausente). Falta autenticación legítima para un futuro QA remoto; no hacerlo hoy.
- Cuentas, passwords, TOTP, masterkeys, capacidades, sesiones persistidas y DPAPI no modificados; no login ni prueba MFA real. No Git, cambios de API/contrato, código, pruebas masivas ni inferencia. Únicas escrituras deliberadas: TLS por mecanismo existente, logs, PNG operativo y esta nota. ESTADO/DECISIONES corresponden al orquestador.

Servicios propios dejados activos, supervisor persistente en herramienta background sin timeout.

- URL Expo: **http://<IP_LAN_LOCAL>:3007/api/v1**.
- Wi-Fi, interfaz 18, perfil **Private**, red <IP_LAN_LOCAL>. Sin cambios de perfil ni firewall.
- Backend PID **<PID_LOCAL>**, binding exclusivo **<IP_LAN_LOCAL>:3007**; supervisor PID **<PID_LOCAL>**.
- PostgreSQL PID **<PID_LOCAL>**, binding exclusivo **127.0.0.1:55432**. DATA `.expo-go-sandbox-b679e217/postgres-data`, BD `samproject_expo`, OID **<OID_LOCAL>**, system_identifier **<IDENTIDAD_CLUSTER_LOCAL>**. Identidad comprobada por SELECT, incluido DATA.
- GET desde el PC a `http://<IP_LAN_LOCAL>:3007/api/v1/espacios`, sin JWT: **401** (launcher y curl independiente). No acredita conexión del teléfono ni permiso entrante del firewall.

Reutiliza `mvp-local-worker.cjs` y su pipeline HTTP real; cambio mínimo del binding con allowlist explícita `mvp-private-policy.cjs` (IP exacta, opt-in, puerto3007, ambos flags pushfalse). Loopback original sigue admitido. Sin SMTP/IA heredados ni cambios globales, producto, frontend, contratos, BD/schema o migraciones. Credenciales solo en archivos privados existentes; JWT aleatorio en RAM.

Instrumentación nueva bajo el sandbox: `mvp-private-lan.cjs` (preflight, PG y worker bajo supervisor), `mvp-private-control.cjs` (named pipe privado autenticado, status/stop), `mvp-private-policy.cjs`, `mvp-private-policy.spec.cjs`. Evidencia no secreta: `mvp-private-report.json`. No versionar sandbox.

Primer intento falló antes de arrancar PG por binario auxiliar pg_controldata ausente. Evidencia conservada en `mvp-private-preflight-missing-tool.json`. Se sustituyó exclusivamente ese chequeo por lectura del uint64 de pg_control y se realizó un nuevo arranque controlado, sin instalaciones. Control de proceso acepta también el argv relativo exacto observado, comprobando PID/executable/argv y token privado. No hubo parada de procesos ajenos.

Pruebas: sintaxis Node y **Jest 8/8** de política, invocado directamente (sin npm/pretest/ensure-pg); integración real SQL de identidad + HTTP401 + sockets. No se ejercitó stop porque los servicios deben quedar activos.

## Estado y parada futura (desde Backend-SamProject)

```powershell
node .expo-go-sandbox-b679e217/mvp-private-control.cjs status
# SOLO cuando se decida terminar pruebas: app.close propio, luego pg_ctl fast del DATA propio
node .expo-go-sandbox-b679e217/mvp-private-control.cjs stop
```

No borrar PID, ni cerrar todos los node/postgres, ni reejecutar launcher mientras siga activo. El control privado permanece como guardia de duplicación tras la parada.

Si el teléfono en la misma Wi-Fi no puede entrar, pedir autorización antes de aplicar esta regla exacta (no aplicada):

```powershell
New-NetFirewallRule -DisplayName 'SamProject MVP LAN 3007 WiFi Private' -Direction Inbound -Action Allow -Protocol TCP -LocalAddress <IP_LAN_LOCAL> -LocalPort 3007 -RemoteAddress <IP_LAN_LOCAL> -Profile Private -InterfaceAlias 'Wi-Fi' -Program 'C:\Program Files\nodejs\node.exe'
```

HTTP es exclusivamente desarrollo local; no sustituye HTTPS de producción. Frontend gestiona EXPO_PUBLIC_API_URL y Metro por separado.
