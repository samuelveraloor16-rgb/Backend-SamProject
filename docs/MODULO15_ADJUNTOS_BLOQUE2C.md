# Módulo 15 — Bloque 2C: entrega parcial, BLOQUEADO / OFF

2026-11-27. Se preservan íntegros los dirty 2A/2B. **No existe adaptador local operativo ni validación estructural aprobada. No se declara terminado 2C.** Ninguna ruta, DI, worker, dependencia, contrato, cliente, migración o servicio habilitado.

## Archivos añadidos

- `src/adjuntos/infrastructure/local-storage-gate.ts`: fábrica detrás del puerto existente; rechaza producción, configuración vacía y plataforma sin primitivas. Incluso en Linux rechaza por protocolo no verificado. No simula almacenamiento exitoso.
- `src/adjuntos/application/file-preflight.ts`: rechazo de metadata sin saneamiento silencioso (nombre Unicode existente, extensión y MIME concordantes); contador real de chunks 1–5 MiB y SHA256. Resultado **formatValidation: unsupported**, no certifica archivos, no devuelve bytes ni estado LISTO.
- `src/adjuntos/application/scan-final-object.ts`: compuerta interna con scanner obligatorio inyectado. Observación presente/version/digest/fin I/O exactos; solo evidencia clean con motor/política explícitamente aprobados. Undefined, ausente, incierto, error, cancelación, no limpio y discrepancias rechazan. No scanner runtime, registro fake, promoción, cleanup físico ni release de cuota.
- `src/adjuntos/application/block2c.spec.ts`: dobles exclusivamente pruebas, sin filesystem ni servicios.
- Este informe.

## Bloqueo real y modelo de amenaza

Host observado: `process.platform=win32`; `fs.constants.O_NOFOLLOW` y `O_DIRECTORY` undefined. No se intentaron escrituras ni lectura de archivos privados; **ninguna evidencia Linux real ni emulación de carreras presentada como real**. La fábrica falla antes de I/O incluso para root inexistente, interior al repo, junction/symlink o permisos no verificables. No implementa validación granular de esos casos: todos están bloqueados.

Un futuro adaptador Linux debe exigir raíz preexistente externa a TODOS los repos/static, volumen apropiado, owner y modo privados, ancestros/anchors verificados y control exclusivo de escritura por usuario OS confiable durante toda la operación. Node no ofrece dirfd/openat: `lstat` + `realpath` + `open` no elimina carreras de sustitución de padres. O_NOFOLLOW en hoja/directorio tampoco las elimina. Sin esa precondición operacional comprobable, rechazar. No se promete seguridad contra administrador/superusuario ni código hostil con el mismo usuario OS. No basta una bandera declarativa de confianza.

Pendiente: claves opacas servidor sin rutas cliente; handles anclados y nlink/inode/owner/mode para evitar hardlinks; temporales propios exclusivos, contar chunks y digest, fsync archivo, publicar sin overwrite con link exclusivo en mismo volumen (rename sobrescribe), fsync directorio, retirar temporal y sincronizar. Incompletos invisibles. Versiones inmutables independientes de filename. Reads/stat/delete exactos deben verificar identidad/digest y no borrar ajenos. Fallos de fsync/cleanup devuelven incertidumbre, no ausencia inventada. Ninguna de esas garantías está implementada o probada aquí.

Barrera de TODOS los escritores, incluidos puts tardíos y entre procesos, pendiente. Abort/timeout/lease no acreditan fin de productor ni liberación: fingerprint no usa Promise.race ni afirma settlement; un iterator pendiente puede seguir pendiente. No se libera cuota por error. Rechazos del scanner quedan como decisión interna, **sin integración transaccional 2B**; futuro orquestador debe registrar tombstone/outbox antes de limpieza, con CAS vigente. No utilizar esta compuerta aislada para llamar finalize sin validación estructural y protocolo storage aprobados. El puerto scanner se considera frontera de confianza operacional, no una acreditación de que una instancia inyectada sea antivirus real.

## Validación de formatos bloqueada

No se implementó parser PDF/JPEG/PNG ni se sustituye por magic/trailer ingenuos. Faltan validación estructural acotada (PNG longitudes/CRC, JPEG segmentos/EOI, PDF estructura/truncamiento), política de PDF activo/políglotas, presupuestos de dimensiones/descompresión y scanner real aislado. No se inventa límite de dimensiones aprobado. No hay detección completa ni promesa malware-proof. Metadata/fingerprint NO son aceptación; ningún consumidor runtime los registra. pdfjs-dist de desarrollo no se convierte en dependencia runtime. No se ejecutaron pruebas parser, malware, truncamiento o bombas.

## Evidencia

Jest DIRECTO focal **25/25 PASS**, `tsc --noEmit` completo, ESLint de cuatro archivos TS nuevos y `git diff --check`: PASS. Comandos desde backend:

```text
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/adjuntos/application/block2c.spec.ts
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js src/adjuntos/application/block2c.spec.ts src/adjuntos/application/file-preflight.ts src/adjuntos/application/scan-final-object.ts src/adjuntos/infrastructure/local-storage-gate.ts
git diff --check
```

No npm test/pretest/ensure-pg, install, BD real, migrate, requests externos, suite global ni Git add/commit/push. Cero archivos temporales de pruebas; ninguna salida de contenido privado. Tests acotan 5MiB/+1/0, fallo de productor/abort, metadata, evidencia scanner y rechazo del host real. No afirman hardlink/traversal/race/no-clobber/durabilidad probados en filesystem. §16.8 y cargas productivas siguen **OFF**. Se detiene en este bloqueo explícito, sin fallback inseguro.
