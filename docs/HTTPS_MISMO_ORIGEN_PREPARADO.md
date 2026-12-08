# HTTPS mismo origen — preparación NO ACTIVA, operación global denegada

2026-12-05. Origen único aprobado para esta preparación: **https://localhost:8443**.
No se acredita transporte operativo, proxy confiable ni autorización de exposición.
No modifica configuración usada, sandbox/tools/private, CA, confianza, servicios,
listeners, LAN3000, frontend, AdminWeb ni composición AppModule/main.

## Artefacto separado y estado denegado

`docs/ejemplos/operacion-mismo-origen-denegado.caddyfile.example` es solo texto;
ningún bootstrap lo importa. **NO ejecutar ni copiar sobre el Caddyfile usado.**
No se ejecutó Caddy (tampoco validate, adapt, provisioning o procesos).
Pruebas Jest solo inspeccionan texto; no validan sintaxis con Caddy ni TLS.

Mantiene G1.1-C/E: admin off, persist_config off, disable_redirects,
skip_install_trust, h1/h2 (sin h3/UDP), bind IPv4 **127.0.0.1** y tls internal.
No instala confianza automáticamente; `tls internal` generaría material y
escrituras si se ejecutase: no está autorizado hacerlo aquí. Storage privado
absoluto queda como sustitución **sin valor configurado**, sin fallback propuesto;
debe designarse/aprobarse fuera de repo/raíz web antes de cualquier uso. No se
reutilizan, leen ni crean claves/archivos de runtime por este ejemplo. Mantener
defaults de lifetime internos G1.1-C (leaf12h, no imponer90d como duración exacta).

`route` ordena autoridad exacta **localhost:8443**, luego `/api` y `/api/*` →
**404 para TODOS los métodos**, antes del único reverse_proxy de UI
`127.0.0.1:5173`. Incluye `/api/v1/operacion`, `/sesion`, `/auth/*`, `/resumen`,
directorios y cualquier API workspace: no proxy global, no fallback Vite/HTML
para API, no CORS credentials/wildcard. No puerto backend en configuración
ejecutable, ni bloque alternativo que pueda activar global por accidente.
El resultado404 descrito es la política del ejemplo, **no un ensayo HTTP actual**.

El upstream UI se identifica/autoriza en otro bloque antes de uso;5173 por sí
solo no acredita dueño ni bind seguro. Vite deberá escuchar solo127.0.0.1,
allowedHosts localhost y HMR WSS por8443 con path acotado aprobado; hoy no se
cambia Vite. Si eso no es viable, bundle estático autorizado, no rebajar TLS ni
exponer5173/LAN. No aliases https://127.0.0.1, otros puertos/orígenes, ::/IPv6,
hosts/DNS/firewall/túneles. Resolución localhost/fallback IPv4 pendiente real.

## Activación futura condicionada — SIN configuración activadora entregada

1. Autorizar/verificar propietario UI, certificado SAN DNS localhost y confianza
   manual del certificado público raíz en OS/navegador. No click-through,
   insecure, trust automático, emisión/instalación implícita ni cambios activos.
2. Proponer backend privado **127.0.0.1:3001**, SEPARADO de LAN3000. Es solo
   referencia futura heredada de G1.1, **no puerto aprobado, reservado, comprobado
   o listener creado**. Autorizar puerto/composición sin jobs/workers duplicados;
   no iniciar AppModule completo adicional ni reutilizar backend LAN por inferencia.
3. Diseñar/admitir adapter `verificarConexion` privado con TLS, origen HTTPS
   externo exacto y IP acreditados. Hoy no hay implementación operativa. Para
   proxy: verificar peer real **127.0.0.1 exclusivamente**, identidad de runtime y
   aislamiento del acceso directo; loopback por sí solo NO autentica Caddy frente
   a otro proceso local. Nunca `trust proxy=true`, número de saltos permisivo,
   rangos amplios,0.0.0.0/:: o confianza en Host/XFP/XFF/Forwarded del cliente.
   El proxy debe eliminar `Forwarded` recibido y sobrescribir Host/XFH/XFP/IP;
   el ejemplo solo lo ilustra para UI. En futura API preservar Host externo
   localhost:8443 (no Host upstream3001), rechazar duplicados/listas/ambigüedad y
   acreditar autoridad/SNI/TLS en canal aprobado. La frontera exige resultado
   `origenHttpsVerificado === 'https://localhost:8443'` más Host exacto y TLS;
   ese resultado no puede ser un eco de headers arbitrarios. No se añade ahora
   trust proxy, adapter falso, DI pública, registro o listener.
4. Resolver TODOS los gates inferiores y obtener permiso manual independiente de
   wiring/exposición/E2E. Recién entonces diseñar otro cambio revisado de proxy
   con allowlist **método+ruta** de las cinco rutas de la vertical preparada;
   conservar404 de cualquier otra API, sin catch-all backend ni SPA. El ejemplo
   actual permanece DENEGADO; no se ofrece configuración global activa alternativa.

## Gates NO resueltos por corregir GET

- **NTFS:** barrera durable sigue BLOQUEADA. Falta primitiva OS equivalente
  revisada/autorizada y PASS real de durabilidad/ACL en destino. No se concede
  aprobación NTFS/custodia por hacer funcionar un GET con dobles.
- **Custodia/políticas:** designar custodios/autorizador/ejecutor/canal; anillos
  separados, perfil TOTP y referencias exactas aprobadas, cotas de entrada/body/CSRF,
  cuotas bootstrap IP/contexto y demás parámetros operativos. Ningún valor Jest
  es política de producción. No claves/runtime identity inventados.
- **Provisioning:** primer operador/MFA/concesión offline auditados y autorizados
  independientemente; sin cuentas/defaults, seed, registroHTTP, grants móviles.
- **Persistencia y runtime identity:** componer unidad/repos privados, reloj BD,
  auditoría/barrera y cliente privado/permisos mínimos; acreditar antirreplay,
  límites/rotación/revocación/commit incierto/diario/entrega en destino autorizado,
  identidad de proceso y aislamiento real del backend privado frente a LAN.
- **TLS/proxy:** composición privada aún ausente; certificado/confianza navegador,
  autoridad/headers/peer/IP, resolución y spoof/direct-access negativos por probar.
  Antecedente G1.1-F no acredita este nuevo flujo navegador ni proxy-backend.
- **Wiring/E2E:** permiso explícito posterior, sin registros actuales. Pruebas
  Nest/Express con streams/dobles no son E2E ni realTCP/TLS/PG/FS; no se reclama
  separación bidireccional validada contra la aplicación móvil real.

## Impacto cliente

Sin endpoints, cuerpos, estados o tipos públicos nuevos. GET fetch mismo origen
NO debe intentar establecer Origin desde JS: navegador aporta Fetch Metadata;
usar rutas relativas bajo origen aprobado y cookies automáticas. Solo queda
obsoleta la explicación textual de bloqueo por ausencia normal de Origin. El
orquestador decide una actualización documental/texto en Frontend; no se tocó
ningún cliente y no se autoriza conexión real. Contrato exacto GET/POST en
`CONTRATO_OPERACION_GLOBAL_G0.md` y `docs/orquestacion/CONTRATO_API.md`.
