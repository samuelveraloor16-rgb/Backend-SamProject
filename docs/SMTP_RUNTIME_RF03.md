# RF03: provisión persistente SMTP y hook del worker

**Bloqueo de seguridad posterior:** `RAIZ_PRIVADA_PROPUESTA.md` documenta la ACE Modify de Usuarios en el árbol Desktop y una raíz privada candidata. No ejecutar la secuencia de Aplicar de este informe mientras ese límite no se resuelva mediante instalación autenticada. La corrección de resolución de fuente/instalación no elimina este bloqueo ni actualiza por sí sola archivos ya instalados.

## Estado: código preparado; todavía NO activado

Este procedimiento sustituye el validador descartable como vía propuesta de provisión. Reutiliza el adaptador y validador compartido de eabb7db. No declara que Brevo esté autenticado ni que se haya enviado un correo. Esta entrega solo hizo laboratorio sintético offline.

**Bloqueo del entorno observado:** sin listeners PostgreSQL55432, Backend3007 y Metro8081; no había supervisor/worker Node identificable. Existía un archivo de control, no prueba de proceso vivo. No se leyó su token ni una contraseña/JWT para intentar recuperar la generación. No se inició ni reinició ningún servicio ni se modificaron datos. No se debe inventar otro JWT ni ejecutar un segundo Backend para superar este bloqueo.

Antes de usar Instalar/Configurar/Aplicar, el responsable del runtime debe restablecer mediante su procedimiento aprobado supervisor y servicios, con identidad/rutas/BD acreditadas. Esta tarea no pudo demostrar un arranque completo seguro conservando la generación ausente; por ello no ofrece un comando full-start. Un full-start del launcher existente genera otra clave JWT y puede invalidar las sesiones móviles: debe advertirse y coordinarse antes, no hacerse implícitamente. No borrar controles/PID files, restaurar BD, initdb ni aplicar migraciones de backlog.

## Comandos exactos para el propietario

Ejecutar desde la raíz del workspace, en consola PowerShell local de confianza y del mismo propietario del runtime, sin transcript, trace/debug ni grabación. **No enviar credenciales por chat.** No ejecutar como administrador para sortear un rechazo; no cambiar políticas de Windows ni permisos generales.

Primero, solo preflight (sin prompts ni guardado):

```powershell
powershell.exe -NoProfile -File ".\Backend-SamProject\.artifacts\publicacion-20261211\tree\scripts\smtp-runtime.ps1" -Accion Preflight
```

**En el estado observado debe detenerse.** No ejecutar los pasos siguientes hasta obtener `PREFLIGHT_OWNER_RUNTIME_GROQ_OFF_OK` y confirmar que los servicios pertenecen al runtime aprobado.

Después, secuencia separada, una acción por vez, detenerse ante cualquier salida de error:

```powershell
powershell.exe -NoProfile -File ".\Backend-SamProject\.artifacts\publicacion-20261211\tree\scripts\smtp-runtime.ps1" -Accion Instalar
powershell.exe -NoProfile -File ".\Backend-SamProject\.artifacts\publicacion-20261211\tree\scripts\smtp-runtime.ps1" -Accion Configurar
powershell.exe -NoProfile -File ".\Backend-SamProject\.artifacts\publicacion-20261211\tree\scripts\smtp-runtime.ps1" -Accion Aplicar
```

- **Instalar:** verifica supervisor vivo del mismo SID, su ruta, estado y Groq OFF. Comprueba el hash exacto del broker anterior y despliega solo su extensión SMTP, biblioteca/helper de SMTP y dos módulos compilados de correo. No copia los siete archivos privados IA ni toca BD. Prepara rollback de **código** antes de escribir, verifica hashes de la instalación y revierte sus escrituras si falla esa instalación; no modifica backups de datos existentes. No reinicia. Una instalación ya acreditada es idempotente; diferencias no previstas se rechazan.
- **Configurar:** pide ocultos base reset Expo Go, login SMTP, clave SMTP y FROM. La base debe ser `exp://<host del manifest actual>:8081/--/reset`, sin token, query ni fragment. Verifica IP LAN propia y red privada, listener Metro del mismo propietario, manifest con host idéntico y SDK58; no elige una URL por parámetros de una petición anónima. Si Metro/manifest no está disponible o no coincide, se detiene **antes** de pedir la clave. El propietario debe obtener la autoridad exacta del manifest actual, no copiar un IP de una guía antigua. Solo tras validar hace TLS/STARTTLS+AUTH con Brevo mediante `verify()`, **sin enviar mensajes**, y guarda DPAPI. Si ya existe configuración, exige confirmación local explícita antes de reemplazarla. Un fallo deja la configuración anterior sin reemplazar.
- **Aplicar:** vuelve a comprobar instalación, propietario/supervisor vivo, Groq OFF, almacén y manifest actual. Solicita únicamente `restart-worker` al supervisor existente; no para/inicia PostgreSQL ni reconstruye JWT/DB. Si falta supervisor, rechaza; no hay fallback a full-start. La generación conservada por ese supervisor mantiene las sesiones. Si el worker no vuelve sano, el comando falla y no afirma éxito: detenerse y revisar el estado con el responsable; no iniciar otro servidor ni borrar controles. El rollback de código está preparado, pero no se promete recuperación automática de un restart fallido.

Para comprobar únicamente TLS/AUTH de una configuración ya guardada, sin correo ni reinicio:

```powershell
powershell.exe -NoProfile -File ".\Backend-SamProject\.artifacts\publicacion-20261211\tree\scripts\smtp-runtime.ps1" -Accion Conectar
```

Estas acciones están implementadas y su núcleo se probó con dobles y datos sintéticos. **No se ejecutaron con el runtime real ni con credenciales del propietario en esta entrega.** El preflight no sustituye una comprobación SQL autenticada de identidad/health de la BD para restaurar servicios; no se realizó esa restauración.

## Persistencia y flujo efectivo

- Archivo fijo bajo el perfil propietario: `%LOCALAPPDATA%` → `SamProject-SmtpRF03/secrets/brevo-rf03.dpapi`. Solo ciphertext DPAPI **CurrentUser**, con separación de propósito. No es una copia de la custodia IA ni un `.env`/JSON secreto en disco.
- Directorios y archivo con propietario SID actual y DACL protegida exclusiva de ese SID. Comprueba ancestros, propietarios admitidos del sistema, permisos peligrosos ajenos y reparse points; mantiene handles de directorios sin compartir borrado mientras opera. Un acceso/ACL no acreditado falla cerrado. No amplía ACL generales ni pide SeSecurityPrivilege.
- El broker conserva su allowlist original; el hook SMTP lee exclusivamente este almacén e incorpora al **ProcessStartInfo del hijo real** `SMTP_CONFIG_SOURCE/HOST/PORT/SECURE/USER/PASS/FROM`, `FRONTEND_URL` y los tres gates. No confía en variables SMTP heredadas de otra consola. Sin almacén deja RF03 OFF; con almacén exige que la generación ya tenga egreso Groq OFF. No cambia lógica/credenciales IA, JWT ni DATABASE_URL.
- Destino fijo `smtp-relay.brevo.com:587`, `secure:false` con **`requireTLS:true`**, certificados verificados y TLS>=1.2. RF03 ON únicamente al cargar configuración persistida; RF21 y su scheduler siempre OFF. `CorreoPreparacion=false` no se modifica.
- Cada restart del worker vuelve a cargar DPAPI; no requiere reintroducir los datos mientras se conserve el mismo perfil Windows y la configuración siga válida. Si cambia el host Metro, volver a Configurar con el manifest actual y luego Aplicar. No se autoadapta a un host no acreditado.
- Secretos solo por prompts `Read-Host -AsSecureString`, memoria y stdin privado del helper; nunca por argv, historial de comandos, stdout, logs o Git. Se limpian buffers/BSTR/SecureStrings cuando es factible; .NET/V8 no garantizan borrar todas las copias de cadenas ni protegen de un proceso malicioso del mismo usuario/administrador. Las políticas de registro PowerShell activas/no comprobables bloquean. No se certifica ausencia de EDR o captura externa.

## Evidencia focal y corrección del bloqueo anterior

18 pruebas nuevas de este bloque PASS, sin repetir las49 anteriores ni suites PG/HTTP históricas. La prueba negativa de permisos ahora lee/escribe **Access/DACL exclusivamente** mediante FileInfo, sin Owner/Group/Audit/SACL ni elevación; pasó sin nuevas denegaciones. La operación anterior Set-Acl que solicitó SeSecurityPrivilege no se repitió.

La fixture del hijo falso ahora incluye únicamente las variables básicas Windows que el launcher ya conserva; su omisión provocaba exit134 antes de ejecutar la aserción. Se ejerció el filtro real y el hook con almacén sintético inyectado, dos arranques del hijo falso, flags y conservación de JWT/DB sintéticos; no se arrancó Nest productivo. Otra prueba usó DPAPI y ACL Windows reales en un directorio de laboratorio propio y recuperó el ciphertext en un segundo proceso. El rollback de código se probó con fallo sintético. No se descifró una clave real ni se hizo conexión AUTH Brevo, envío o QA física. En caso de otra denegación de permisos, detener el bloque, no cambiar mecanismo/cuenta/ruta para eludirla.

Frontend f6ac65d ya admite el destino Expo Go acreditado por su manifest; se preservó sin cambios. No hay código numérico: recuperación utiliza token REST64hex de uso único. FROM Gmail verificado en Brevo no garantiza alineación SPF/DKIM/DMARC, ausencia de reescritura ni entrega al buzón. Probar una solicitud de recuperación con buzón real requiere autorización específica posterior; estos comandos no la realizan.
