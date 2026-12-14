# Raíz privada común: propuesta, no migración ni activación

**Actualización de build:** `BUILD_PROTEGIDO_RF03.md` documenta un staging protegido ya preparado, compilación/generación offline válidas y un bloqueo de compatibilidad SQL por recurrencia pendiente. No equivale a promoción, traslado de DPAPI ni activación SMTP.

## Decisión propuesta

Mantener fuentes y repositorios donde están. Usar la raíz existente `SamProject-private` del perfil propietario, **fuera de Desktop**, con separación mínima:

```text
SamProject-private/
  smtp/       # cargador mínimo versionado y manifiesto autenticado; referencias a DPAPI existente
  historial/  # futura configuración del cursor, no activada aquí
  adjuntos/   # futura configuración/storage, no activado aquí
```

No se creó ninguna carpeta, movió ciphertext o secreto, cambió ACL, instaló código ni reinició un proceso. Historial y adjuntos continúan pausados. No ejecutar Aplicar con esta propuesta ni repetir Configurar: la clave SMTP ya guardada debe conservarse bajo la misma identidad Windows/DPAPI CurrentUser. No se leyó ni descifró su contenido. La propuesta puede referenciar su ubicación actual segura sin moverla; una eventual copia de ciphertext requeriría comprobar ACL, integridad, identidad y backup antes y después, sin regenerar credenciales ni eliminar el original.

## Evidencia de metadatos de la raíz existente

La inspección solo leyó ACL/propietario/reparse de la raíz y ancestros, no enumeró contenidos:

- `SamProject-private`: propietario usuario actual; permite usuario actual, SYSTEM y Administradores; herencia activa desde el perfil; sin reparse ni ACE ajena de escritura/borrado efectiva en ese directorio.
- Perfil propietario: DACL protegida, propietario de confianza, mismas clases de principales permitidos; sin ACE ajena de escritura/borrado ni reparse.
- Contenedor Users: propietario de confianza, DACL protegida; ACE de grupos generales sin escritura/borrado efectiva sobre ese directorio en la inspección.
- Raíz del volumen: propietario de confianza, sin reparse. Existe una ACE de Usuarios autenticados que permite `AppendData` sobre la raíz (crear un directorio), **no** Delete/DeleteChild/WriteDACL/TakeOwnership ni reemplazar este perfil existente. No se oculta esa concesión ni se exige eliminarla globalmente.

Es una candidata adecuada frente a la ACE Modify de Usuarios heredada desde Desktop: no se observó permiso ajeno para reemplazar los componentes existentes de esta cadena. La revisión es de ACE y sus flags de alcance, no una certificación Authz de todas las pertenencias o de ausencia de procesos maliciosos del mismo usuario. No ofrece confidencialidad contra Administradores, SYSTEM, compromiso del propietario ni lectura de memoria. Cada futuro subdirectorio/archivo deberá verificarse por separado y crearse atómicamente con DACL restrictiva, sin ventana de herencia abierta, comprobando ancestros/reparse con handles que impidan sustitución. La raíz compartida existente no debe cambiar su ACL: contiene otros bloques fuera de alcance.

## Carga segura y límite de la propuesta

Copiar solo el cargador/configuración SMTP necesarios a un release versionado bajo `smtp`, con DACL validada; preparar en directorio nuevo protegido y publicar por renombrado atómico. No copiar repositorios, JWT, contraseñas DB, custodia Groq o backlog. El broker deberá apuntar a ese release fijo y validar su identidad/integridad antes de descifrar SMTP. No arrancar otro Backend.

**Un hash y un manifiesto generados desde el mismo Desktop modificable no autentican el código.** Un atacante puede cambiar ambos antes de copiarlos. La instalación exige aprobación de un commit/release obtenido desde una fuente controlada, con firma/digest anclado fuera de ese árbol y binarios de confianza; comprobar estabilidad durante copia y publicación. No ejecutar un supuesto verificador confiable desde el mismo árbol writable para autovalidarse. Este bootstrap autenticado y el hook de carga privada aún no están implementados/aprobados como despliegue. El instalador actual sigue colocando código bajo Backend/scripts en Desktop; **no instala esta propuesta**.

No se ofrecen comandos de creación/ACL porque la raíz existe y no necesita relajarse ni modificarse. Tampoco se indica ejecutar manualmente Aplicar: antes hacen falta implementación/revisión del cargador autenticado, pruebas sintéticas de instalación y aprobación de provisión. No usar `icacls /grant`, ACL recursivas, cambios de Desktop o un salto de guarda como atajo.

## Corrección funcional independiente entregada

La biblioteca SMTP distinguía mal su ubicación de fuente de la ubicación instalada: buscaba el archivo generado `smtp-runtime-config.cjs` junto al worktree público. Ahora resuelve el layout público conocido hacia el directorio instalado y usa esa misma ubicación para **CheckCode, helper de integridad y validación previa al uso de DPAPI**. Una biblioteca ya instalada conserva su ubicación. No añade rutas por argv/entorno ni fallback silencioso, y no elimina guardas ACL/integridad/reparse.

Cuatro pruebas focales nuevas con entradas sintéticas verifican resolución pública/instalada, rechazo de layout parecido y orden de guardas antes de descifrar. Solo se extrae la función pura con el parser PowerShell; no se carga DPAPI ni se ejecuta la instalación real. No se repiten las18 pruebas anteriores. Esta corrección **no hace segura la instalación existente**: tanto la ruta fuente como Backend/scripts siguen heredando Modify del grupo Usuarios desde Desktop. Tampoco actualiza automáticamente una instalación cuyo manifiesto fija hashes anteriores. No editar ese manifiesto ni copiar la biblioteca a mano para forzar Aplicar.

## Bloques separados

- **SMTP:** reutilizar el ciphertext ya guardado, nunca pedir clave por chat, Configurar ni AUTH en este trabajo. Groq egreso configurado OFF comprobado por metadata no secreta; sin cambios de lógica/credenciales IA ni reinicios. RF21 no se activa.
- **Historial:** solo reservar futura ubicación para `HISTORIAL_CURSOR_SECRET`, sin leerlo, generarlo, migrarlo ni rehabilitar el loader/ACL pausados. Requiere autorización propia y conservación de semántica del cursor.
- **Adjuntos:** reservar ubicación no implementa almacenamiento seguro. Siguen pendientes almacenamiento/S3, cuarentena, escáner ClamAV operativo y sus políticas/autorización. No se ejecutó ClamAV ni se copiaron adjuntos o datos reales.

El objetivo es una única frontera de instalación privada con tres ámbitos, no tres nuevas custodias o servicios. La entrega actual es corrección de resolución más propuesta documentada, **no una conexión SMTP activa ni un despliegue de Historial/Adjuntos**.
