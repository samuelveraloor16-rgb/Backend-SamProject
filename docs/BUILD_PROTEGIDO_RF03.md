# Compilación protegida RF03: build válido no implica promoción autorizada

## Cambios de compilación, sin lógica ni base de datos

`tsconfig.build.json` conserva **todo `src/**/*.ts`** como entradas productivas y excluye entradas de test, harness y archivos `.spec.ts`, `.test.ts`, `.fixture.ts`. No excluye módulos productivos Global ni elimina imports transitivos: TypeScript seguirá comprobando cualquier dependencia importada por código runtime. `noEmitOnError:true` impide aceptar una compilación con errores; no se utiliza transpile-only ni se suprimen diagnósticos.

`scripts/build-protected-runtime.cjs` ejecuta, en este orden y deteniéndose en el primer fallo:

1. Prisma `generate` del esquema base.
2. `scripts/generate-global-private-client.cjs` existente.
3. `scripts/generate-global-pg-local-client.cjs` existente.
4. Nest `build --path tsconfig.build.json`.

Los generadores existentes derivan schemas locales y usan `validate`/`generate` con destino de cliente explícito. Esto **no** crea esquemas SQL ni aplica migraciones. El builder rechaza `.env`, entrega a sus hijos solo variables del sistema permitidas, motor Prisma local y una URL sintética de loopback puerto1. No hereda SMTP/JWT/IA ni una URL de BD real. No ejecuta npm install, lifecycle hooks, servidores, `migrate`, `db push` ni restore.

## Procedimiento reutilizable, solo en un staging previamente acreditado

Antes del comando debe existir una copia ejecutable de la versión aprobada bajo una frontera privada validada; no ejecutarlo desde Desktop para descifrar secretos ni convertir ese origen modificable en confiable.

```powershell
node .\scripts\build-protected-runtime.cjs
node .\scripts\smoke-protected-runtime.cjs
```

Estos comandos no son comandos de activación. Usar el Node firmado y protegido validado para la instalación, no un ejecutable arbitrario seleccionado por PATH. La generación necesita las dependencias fijadas ya instaladas y `schema-engine-windows.exe` previamente autenticado; el builder comprueba su existencia, **no sustituye** la comprobación de procedencia del preparador. Si falta, no instalar ni descargar automáticamente otra versión para continuar.

Proveniencia empleada en la preparación de esta entrega:

- Fuente del commit aprobado obtenida directamente de GitHub HTTPS por archive fijado, sin copiar el árbol local. `package.json` y lock cotejados con el mismo origen/revisión. La confianza es GitHub TLS/cuenta-repositorio aprobados, no una firma inexistente del commit ni un hash generado por el Desktop.
- Lockv3:914 paquetes, todos con SRI y URL npm registry HTTPS. `npm ci --ignore-scripts` ya completado; **no se repitió** en este cambio ni se actualizaron versiones. No copiar node_modules de Desktop ni ejecutar automáticamente los cuatro hooks de instalación presentes en dependencias.
- Motor de esquema Prisma: revisión fijada por `engines-version` contenido en paquete SRI; descarga explícita desde el origen oficial Prisma HTTPS con comprobación SHA256 comprimida y descomprimida. Ese binario externo se acredita por revisión/checksums HTTPS oficiales, no se afirma que el lock npm firme directamente el binario. No se usaron opciones para ignorar checksum.
- Staging creado con DACL exclusiva del propietario desde su creación, ancestros/reparse comprobados y handles sin compartir borrado durante preparación. El perfil y el runtime existentes no se movieron ni se cambió su ACL.
- Este cambio introduce únicamente el perfil y scripts candidatos. Antes de promover, sus bytes deben cotejarse contra el nuevo commit publicado por el mismo origen autenticado, no contra un manifiesto mutable de Desktop. No se ha declarado promovido este staging ni implementado un conmutador seguro de servicio en estos scripts.

## Validación de esta entrega

- Build protegido: **PASS, cero errores TS** después de generar ambos clientes Global y usar el perfil. No cambios de lógica IA o reglas de negocio.
-3 pruebas Jest focales nuevas: selección de entradas productivas, generadores exactos/entorno sin secretos, detención antes de build/ante dotenv. No se repiten las18 pruebas SMTP históricas.
- Smoke offline: importó **1418 módulos**, todos bajo el release privado y sin symlinks de archivo; bloqueó sockets/listeners/subprocesos durante la carga. AppModule, mailer, configuración y clientes generados presentes; `CorreoPreparacion.disponible()` permanece false. No crea NestFactory ni conecta BD/SMTP. No sustituye pruebas funcionales ni de seguridad completas.
- El grafo compilado no contiene entradas `.spec/.fixture/.test.js`. Lint focal y sintaxis Node comprobados. No se ejecutó AUTH SMTP ni se solicitó de nuevo la clave guardada.

## Barrera de compatibilidad: NO promover esta versión a la BD actual

La consulta de metadatos de BD se realizó en transacción **READ ONLY**, comprobando primero identidad del clúster operativo. No se consultaron filas de usuarios ni secretos, no hubo DDL, migraciones o cambios de cuentas. El esquema requerido por el cliente compilado **no es compatible** con esa BD: faltan estas columnas de `tareas`:

```text
recurrenciaFrecuencia
recurrenciaZonaHoraria
recurrenciaDiaAncla
recurrenciaHoraAncla
recurrenciaOrigenId
proximaTareaId
```

Estas columnas son parte del modelo runtime, no un error de fixtures: Prisma puede seleccionarlas implícitamente. No es seguro excluir archivos o cambiar el modelo para fingir compatibilidad. Tampoco se autoriza aplicar aquí la migración de recurrencia pendiente.

La comparación de forma también encontró modelos sin tabla en el esquema `public` (incluidos Global y una intención de adjuntos). Ese inventario no acredita pérdida de datos ni que todos esos modelos se usen en el móvil; no se deduce la necesidad de migrar Global ni se altera su autenticación. La incompatibilidad de las seis columnas runtime de tareas ya basta para impedir la promoción.

**Siguiente paso técnico:** preparar una versión publicada específica que conserve el esquema y comportamiento runtime actualmente aprobados, incorporando exclusivamente SMTP y este pipeline; cotejar de nuevo el grafo y esquema. Una migración real o activación de funcionalidades pendientes exige su autorización propia. No iniciar otro listener, copiar dist antiguo no autenticado, omitir guardas ni ejecutar Aplicar mientras esta barrera siga abierta. El DPAPI SMTP original y los procesos existentes permanecen intactos.
