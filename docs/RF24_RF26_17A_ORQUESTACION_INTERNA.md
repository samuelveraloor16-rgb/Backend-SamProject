# RF24/RF26 — 17A, orquestación interna de solo lectura

Fecha: 2026-11-30. Referencia: CONTRATO_API §18 v1.16.17A.2 y autorización ETAPA2 posterior al registro del orquestador.

## Entrega y límites de alcance

Implementación privada, sin registro AppModule/DI pública, controller ni HTTP. Composición explícita mediante `componerAsistente17A`, ligada a identidad/acceso del servidor y proyecto/espacio/usuario copiados como primitivas. No altera archivos16B–16F, RF22, módulo15, contrato, otros documentos de orquestación, clientes, package/config/schema/migraciones. Todos los archivos de esta entrega son nuevos. No instalación, PostgreSQL, servicios/red/SDK/claves, migraciones ni Git en ningún repositorio.

No completa RF24 por espacio, RF25, RF27, RF28 real ni Fase4. D17-02 proveedor real/comercial, D17-03 cuotas, D17-04 historial, D17-05 HTTP, espacio, P6 y emisor de continuidad histórica siguen pendientes.

## 1. Captura privada primero

`LecturaRetenida17A` solo expone al código servidor datos públicos inertes y una capacidad `verificarActual`. Los testigos están en campos privados ECMAScript/closures, nunca en el envelope del proveedor, resultado final, logs, errores o persistencia. Cada invocación tiene slot propio, y cada operación crea sus dependencias; no singleton de evidencia. Copias defensivas de snapshots conservan Date sin alias; copias públicas se validan por descriptores y se congelan recursivamente. El proveedor no recibe referencias a originales.

| Herramienta | Lectura original / evidencia retenida | Revalidación posterior |
|---|---|---|
| Resumen16B | `PrismaResumenRetenido17A` decora el repositorio RF22 y usa proxy Prisma LOCAL. Se ejecuta el callback y transacción RepeatableRead reales del repositorio original. Proyecto/espacio/actor/flag se acreditan antes de miembros/contables. Captura las filas exactas de ProyectoMiembro∩Membresia que originaron id/nombre; amplía exclusivamente select original de hojas con IDs/estructura. Devuelve al callback estado/fecha originales. Lee estructura completa auxiliar dentro de ESA tx y compara hojas/testigos, sin contar métricas. | Guarda vigente actor/proyecto/espacio/flag; estructura completa raíz y conjunto elegible actual de IDs proyecto∩espacio. No buscar nombres globales, no reemplazar nombres ni cifras. Pérdida de membresía/vínculo de una persona distinta del consultante invalida todo. |
| Listar16C | Wrapper `leerPagina` conserva instantánea original completa y args, incluidos contextos de todo el total, fuera de página/página vacía. | Verificador existente `verificarRelacionesActuales` con copia fiel del original; responsables expuestos/filtro, contextos y padres. No escaneo extra de todo el proyecto. |
| Próximos16D | Wrapper específico conserva instantánea, args, corte y ventana originales. | Su verificador existente delegado16C, sin recalcular ventana ni refrescar vencida. |
| Carga16E | Wrapper de repositorio conserva `InstantaneaCarga` y deja calcular al `CargaPersonaService` original. | `verificarActual` existente: estructura, asignaciones, vínculos y candidatos positivos/negativos, ceros y categorías. No suma en el ejecutor ni segundo agregador. |
| Estimar16F | Wrapper conserva `LecturaEstimacion`, objeto RF22 y testigos de la lectura original. | `verificarActual`16F existente; sin consultas adicionales de responsables/PII, no segundo request RF22. Sigue indisponible, ritmo omitido, tareasRestantes literal. |

El resumen exige formas explícitas de consultas fuente, aislamiento/transacción únicos y las dos consultas raw RF22 esperadas; evolución no reconocida falla cerrado. No cambia where ni fórmula; no proxy global. El verificador nuevo compara estructura/relaciones, no calcula progreso, cantidades o estimaciones. Solo se admite el ritmo RF22 actual indisponible por COBERTURA_NO_ACREDITADA.

Evidencia ausente, slot múltiple, fuente incompatible, consulta/verificador fallido, firma no acreditable o false sin causa demostrada → NO_DISPONIBLE. Denegación actual comprobada por guardas conserva NO_AUTENTICADO/NO_ENCONTRADO/NO_PERMITIDO. Se mantienen mensajes exactos existentes, no nuevos reasoncodes ni detalles privados. No se convierten fallos en cero, vacío, null o estimación insuficiente. No se reejecuta una herramienta para reconstruir evidencia.

## 2. Registro, proveedor y respuesta

- Allowlist exactamente cinco. `schemas17A` alimenta validación y envelope. Los ejecutores existentes conservan además su validación ejecutable y aplicación de defaults: page1/size20/max100; ventana obligatoria. Sin coerción ni filtros nuevos. `proyectoId` debe ser idéntico al del servidor; responsableId solo filtro.
- Objetos propios de datos, prototipo plano/null, sin símbolos/accessors/extras. Arrays densos de prototipo estándar, sin propiedades extra/accessors. Inspección antes de acceso/spread/toJSON; rutas prototype/constructor/__proto__ prohibidas. Copias inertes sin evaluación de expresiones.
- `PuertoProveedorIA` no tiene adaptador real. `ProveedorFalso17A` está exclusivamente en `test/helpers/`, importado solo por specs. No SDK/red/claves ni selección comercial.
- Salida del proveedor solo herramienta o final con referencias a resultados de ESTA operación. Referencias/schema se validan; no texto factual, cifras o nombres del modelo. Render determinista de datos backend citados y etiquetas fijas en español; meta/corte/ventana originales acompañan cuando existen. Arrays seleccionados completos, sin truncar ni inferir su tamaño como conteo de negocio. No suma, porcentajes nuevos, fechas/rangos/clasificaciones inventadas. Texto plano; un futuro cliente deberá tratarlo como tal.
- La salida del asistente es `Resultado<{respuesta:string}>`; sin transcript ni payload parcial. Referencias inválidas/duplicadas/ajenas o intentos de escritura/scope diferente fallan completos, sin reparación/retry.

## 3. Fronteras, deadline y concurrencia

Se verifica toda la colección retenida antes y después del proveedor y antes de liberar la respuesta, también resultados anteriores y no seleccionados. Captura verifica al salir de cada herramienta; no se añade un segundo recorrido individual inmediatamente adyacente en el orquestador. No se cachea autorización a través de proveedor/herramienta. Fallo de cualquier resultado descarta todo; ninguna eliminación parcial de nombre/fila/meta ni sustitución por una lectura fresca.

Una iteración cuenta una invocación iniciada al proveedor, incluida la final/fallida. Config explícita servidor: maxIteraciones entero1–3, deadlineTotalMs entero1–15000; ausente/inválida no se corrige ni aplica default. Al agotarse llamadas sin final no se inicia otra herramienta inútil ni otra llamada de reparación. Secuencial dentro de cada operación; sin batch/Promise.all de tools o proveedor. Operaciones distintas tienen registros separados.

Deadline total monotónico desde entrada, incluidas validación/fábrica/guardas/tools/render/final. Cada await externo tiene race con presupuesto restante, comprobación posterior y limpieza del timer; el presupuesto nunca se reinicia. Al caducar se cierra lógicamente y se absorben resoluciones/rechazos tardíos sin publicar ni continuar el orquestador. Proxy Prisma local controlado y wrappers de identidad/acceso impiden iniciar nuevas consultas tras el cierre. No cancelan SQL ya iniciado ni detienen retroactivamente un callback/promesa en curso. No se promete tiempo real bajo bloqueo del event loop.

La fuente termina/cierra su transacción antes del proveedor. Las guardas finales usan Prisma raíz independiente; no se mantiene una transacción durante la espera. No existe snapshot global atómico ni linealizabilidad entre comprobaciones finales y entrega. Una revocación posterior no retira datos ya entregados; tampoco podría retractarse información previamente enviada a un futuro proveedor real.

Coste: contextos O(total filtrado) en16C/16D, aunque la página esté vacía. Estructura O(tareas+relaciones) para B/E/F y candidatos/miembros según exposición. Mapas/sets evitan búsqueda cuadrática de hijos en B; firmas ordenadas añaden O(N log N + suma de ordenación de hijos). Hay copias defensivas y recorridos por fronteras de seguridad; no nuevo escaneo global de miembros del espacio ni nuevos conteos. No se autoriza truncar para cumplir deadline. Rendimiento/carga de PostgreSQL/heap no acreditados por estas pruebas.

## 4. Pruebas ejecutadas

Directorio de todos los comandos: `Backend-SamProject/`. Node directo: nunca npm test/pretest/ensure-pg. Primero se obtuvo PASS del bloque de evidencia (14 pruebas iniciales) **antes** de implementar el orquestador. Después se amplió esa suite y se añadieron las otras. La corrida final contiene esas pruebas: no se suman nuevamente como distintas.

Comando final focal:

```powershell
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/infraestructura/repositorios/evidencia-17a.spec.ts src/infraestructura/repositorios/prisma-controlado-17a.spec.ts src/aplicacion/asistente/registro-17a.spec.ts src/aplicacion/asistente/orquestador-17a.spec.ts
```

Resultado final: **107/107 pruebas distintas, 4/4 suites PASS** (14.994s en esta corrida):

- evidencia17A:33 — cinco adaptadores reales sobre dobles Prisma, captura original, raíz después, no nueva lectura fuente, revocación personal/vínculo, actor/flag/scope, estructura, contextos fuera de página, fallos, copias/aislamiento y barrera proveedor real de la composición privada; invalida también resumen previo no seleccionado.
- prisma-controlado17A:3 — no segunda consulta tras expiración, binding this, tx real y ausencia de monkeypatch global.
- registro17A:30 — cinco schemas, defaults, scope exacto, filtros/tipos, getters/toJSON/prototipos/símbolos, rechazo de respuesta ampliada.
- orquestador17A:41 — múltiples resultados/no seleccionados, barreras/revocación, envelopes/capacidades, límites3 inclfinal, config, salidas hostiles/rutas, aislamiento, arrays completos/meta/ventana y deadline inicial/acumulado/tool/proveedor/final con tardíos/timers.

```powershell
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js "src/**/*17a*.ts" test/helpers/proveedor-falso-17a.ts
```

Ambos correctos, exit0; lint sin errores ni warnings. Typecheck incluye el proyecto pero no ejecuta pruebas anteriores; Jest solo los cuatro archivos nuevos. No suites completas16B–16F ni globals.

Hubo corridas intermedias de diagnóstico/corrección: fallo inicial de selección Prisma tipada, tipado de fixtures/callbacks y clonación structuredClone entre realms de Jest (Date/prototipos). Se corrigieron solo archivos nuevos17A mediante copias privadas de Date/records sin alias; no relajando validadores UNTRUSTED ni cambiando guardas previas. Corridas focales intermedias y repeticiones no aumentan107 ni acreditan más escenarios distintos. No fallo vigente conocido en esas verificaciones finales.

Evidencia limitada a dobles: **no prueba PostgreSQL real, joins/aislamiento/carreras físicas, compatibilidad efectiva de proxies con Prisma real, rendimiento ni despliegue**. No certifica proveedor real ni aceptación integral de producto. No modifica baseline de seguridad/dependencias.

## 5. Archivos exactos nuevos (19)

Rutas relativas a `Backend-SamProject/`:

```text
src/dominio/puertos/lectura-retenida-17a.port.ts
src/dominio/puertos/proveedor-ia-17a.port.ts
src/aplicacion/asistente/datos-seguros-17a.ts
src/aplicacion/asistente/guarda-17a.ts
src/aplicacion/asistente/captura-herramientas-17a.ts
src/aplicacion/asistente/schemas-17a.ts
src/aplicacion/asistente/registro-herramientas-17a.ts
src/aplicacion/asistente/render-respuesta-17a.ts
src/aplicacion/asistente/orquestador-17a.ts
src/aplicacion/asistente/registro-17a.spec.ts
src/aplicacion/asistente/orquestador-17a.spec.ts
src/infraestructura/repositorios/prisma-resumen-retenido-17a.ts
src/infraestructura/repositorios/fuentes-retenidas-17a.ts
src/infraestructura/repositorios/prisma-controlado-17a.ts
src/infraestructura/repositorios/componer-asistente-17a.ts
src/infraestructura/repositorios/evidencia-17a.spec.ts
src/infraestructura/repositorios/prisma-controlado-17a.spec.ts
test/helpers/proveedor-falso-17a.ts
docs/RF24_RF26_17A_ORQUESTACION_INTERNA.md
```

No endpoints nuevos ni contrato alterado en ETAPA2. No commit/push/staging. Entrega detenida para revisión del orquestador, no activación pública implícita.
