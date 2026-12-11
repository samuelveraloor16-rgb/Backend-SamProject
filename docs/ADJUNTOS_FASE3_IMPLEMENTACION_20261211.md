# Adjuntos Fase3 — frontera HTTP y adaptadores privados, entrega parcial

## Alcance y precedencia

AGENTS, DERCAS DOCX (Fase3 y RF09), adicendum1.2, contrato§16/delta2A e informes2A–2D/PG conservados. No se simplifica la seguridad aprobada. Esto NO completa upload/open/delete operativo ni RF09 global. Sin cambios IA, autenticación, miembros, clientes o documentos de orquestación.

## Plan de esquema ANTES de aplicar

`20261211190000_adjuntos_lectura_acotada` añade únicamente un índice parcial a las reservas visibles. No modifica columnas, filas, constraints, cascadas, cuotas, ordenes o marcadores. La lista primero selecciona como máximo11 reservas activas; más de10 falla503 y no publica una página aparentemente válida.

**Operación: NO aplicar aquí.** Antes de aplicar al clúster real: inventario/identidad de columnas e índices en transacción de solo lectura, backup completo custodiado con hashes y ensayo restaurable, revisión de compatibilidad de las14 migraciones existentes ya presentes y del índice, autorización y ventana para el lock del índice; si falta esquema no ejecutar automáticamente la cadena completa. Ante fallo, mantener gates cerrados; no rollback destructivo de deuda/outbox. La migración tiene coste/lock y no se presume inocua por ser aditiva. No requiere cambiar schema Prisma (índice parcial SQL).

## Componentes

- `AttachmentsModule` registrado en `AppModule` fuente, sin activar scanner/storage/worker. No desplegado ni reiniciado host.
- GET lista: autorización actual, fence compartido con writers existentes, cursor AEAD con secreto dedicado >=32 bytes `ADJUNTOS_CURSOR_SECRET` (sin fallbackJWT), keyset/corteUTC y consulta acotada. Excluye URLlegacy, cuarentena/rechazados/tombstones, relaciones incompletas y evidencia ausente antes de paginar. Proyección explícita§16.
- POST/GETcontenido/DELETE: autorización/validación y fallo cerrado. No aceptación202 ficticia, cuota/I/O ni trabajo efímero que se pierda. POST valida headers, NO implementa ingesta/parser multipart. Descarga no emite ningún byte ni redirect; ANALIZANDO409, LISTO503. DELETE no crea orden nueva mientras no existe procesador físico supervisado acreditado.
- `LinuxPrivateStorage`: candidato real filesystem detrás del puerto, desarrolloLinux exclusivamente. Raíz externa preexistente privada0700 con ancestros no escribibles por terceros; magic filesystem familiaEXT (no certifica opciones de montaje ni distingue ext4), rechazo de NFS/FUSE/overlay/tmpfs/desconocidos; handles anclados `/proc/self/fd`, O_NOFOLLOW, archivos0600, clavesUUID servidor, mkdir exclusivo permanente por intento, no-clobber por link, digest/tamaño real<=5MiB, fsync, sello solo tras cierre de escritura. Lectura privada acotada valida hash/versión; directorio/sello permanecen tras delete y evitan PUT tardío/reuso. Incompletos/crashes permanecen inciertos/deuda: no TTL ni eliminación por lease. No protección frente a root/código hostil mismoUID. No configuración productiva ni sustitución de factory históricaOFF.
- `ClamAvScanner`: adaptador REAL de protocolo clamd VERSION/INSTREAM en loopback, sin shell/rutas cliente, frames64KiB, bytes/hash exactos, respuesta acotada y timeout; motor/base de firmas aprobado exacto comprobado antes/después, evidencia ligada a objeto/versión/digest/política. No fake/autopass. **No hay ClamAV instalado/configurado ni análisis antivirus real ejecutado**; los tests de daemon son dobles de protocolo, no seguridad real. No sustituye validación estructural de PDF/JPEG/PNG, aislamiento/presupuestos o aprobación§16.8.

## Gates y contrato para el orquestador/frontend

No cambian rutas/payloads/permisos/límites§16. El responsable de orquestación debe actualizar su registro de disponibilidad: las cuatro rutas están preparadas/registradas en fuente, pero solo lectura de metadatos es funcional al disponer del esquema y secreto dedicado. POST y DELETE válidos devuelven503, nunca202; GETcontenido409/503/404 según estado/visibilidad. No exponer aún controles de subida/descarga/eliminación como usables. Falta ingesta streaming completa, parsers estructurales, confirmación2D, worker durable/supervisor, scanner y almacenamiento operativoWindows. Ningún flag libera los gates.

Host observado Windows; `clamd`, `clamdscan`, `clamscan` no encontrados en PATH. FactoryWindows anterior permanece cerrada; no se instala nada ni se toca custodioIA para provisionar secretos. Un booleano de confianza no resuelve ACL/reparse/carreras de Windows. El adaptadorLinux no se presenta como soluciónWindows ni como QAfilesystem acreditada.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
