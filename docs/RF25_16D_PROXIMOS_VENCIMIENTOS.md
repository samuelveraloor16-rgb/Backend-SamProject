# RF25 — 16D: proximos_vencimientos interno

## Autorización y contrato

Implementación acotada ETAPA2 conforme a **CONTRATO_API.md §17.3.3 v1.15.16D.1**, tras ratificación/compatibilidad documental ETAPA1 y registro previo del orquestador en DECISIONES/ESTADO (2026-11-29). Contrato sin modificaciones en ETAPA2. AGENTS, DERCAS DOCX, adicendum, modelo vigente y16B/16C contrastados en ETAPA1; contrato, decisiones y puertos/guardas reales releídos para ETAPA2. Sin contradicción real detectada ni ajuste silencioso de negocio.

**No endpoints nuevos disponibles.** Composición interna exclusivamente por constructor, sin DI pública/AppModule, controlador, registro público de herramientas, chat o proveedor. No se declara RF25 completo ni se modifica aceptación de fases anteriores.

## Archivos exactos ETAPA2

Todos nuevos, relativos a `Backend-SamProject/`:

- `src/dominio/puertos/proximos-vencimientos-asistente.port.ts`: argumentos normalizados, resultado mínimo exacto y puerto/snapshot de lectura. Reutiliza tipos de fila/meta/testigos16C; fecha no nullable y estado no HECHA.
- `src/dominio/asistente/ventana-vencimientos.ts`: calendario puro UTC derivado solo del corte recibido.
- `src/aplicacion/asistente/proximos-vencimientos.ts`: validación estricta, guardas inicial/final y reconstrucción explícita de allowlist.
- `src/infraestructura/repositorios/prisma-proximos-vencimientos-asistente.ts`: consulta específica de rango en snapshot autorizado; revalidación raíz delegada literalmente a16C.
- `src/dominio/asistente/ventana-vencimientos.spec.ts`.
- `src/aplicacion/asistente/proximos-vencimientos.spec.ts`.
- `src/infraestructura/repositorios/prisma-proximos-vencimientos-asistente.spec.ts`.
- `docs/RF25_16D_PROXIMOS_VENCIMIENTOS.md` (este informe).

**Ningún archivo16B/16C fue modificado**, tampoco métricas, RF15, schema/migraciones, dependencias, configuración, módulo15 ni clientes. DECISIONES/ESTADO son del orquestador. No se ejecutó Git, PG real, instalación, npm test/pretest/ensure-pg ni suite global. No se crearon archivos/configuración TEMP.

## Ejecución y garantías

- Argumentos exactos `{proyectoId,ventana,page?,pageSize?}`. Objeto plano/prototipo null y propiedades propias de datos; rechazo de extras/símbolos/accessors sin ejecutar getters, identidad/rol/reloj/zona/rangos del modelo, filtros16C no autorizados, null/undefined explícitos, cadenas numéricas, fracciones, NaN e Infinity. Id string opaco no vacío sin normalizar ni convertir a UUID. Defaults página1/tamaño20/máximo100.
- Identidad actual del servidor mediante puerto16B (`JwtIdentidadAsistente`), acceso/membresía/flag mediante `PrismaAccesoResumenProyecto`; no identidad acreditada solo por payload JWT ni requisito adicional ProyectoMiembro/admin. Visibilidad antes de flag para no enumerar recursos.
- Snapshot RepeatableRead vuelve a comprobar proyecto, espacio, membresía y flag **antes de contar**. Un único `SELECT statement_timestamp() AS corte` establece C. Ventanas semiabiertas UTC: HOY desde inicio hoy hasta mañana; ESTA_SEMANA desde lunes hasta lunes siguiente; PROXIMOS_14_DIAS desde inicio hoy hasta inicio hoy+14 días, hoy y siguientes13 fechas. C también es `calculadoEn`.
- Predicado **en BD**, compartido por count/testigos/página: proyecto autorizado, estado distinto de HECHA, fecha no null, `>=desde` y `<hastaExclusivo`. No filtrar después de paginar ni concatenar páginas REST16C. Orden fechaLimite ASC/ID ASC; sin creadoEn. Padres y subtareas tienen fecha/estado propios: padre HECHA o sin fecha no excluye subtarea elegible. Archivados/Bandeja por ID permitidos sin selección automática.
- `vencida` llama literalmente `esVencida(t,C)` existente: inicioDelDia **local del servidor**, no UTC y no comparación contra ahora. No nueva fórmula ni cambio de métricas/completadas/estimaciones. Ventana y RF15 son predicados independientes; vencidas incluidas solo si su fecha está dentro de ventana. No reloj nuevo por fila.
- Total es cardinalidad del listado autorizado, no población contable RF11 ni métrica nueva. Sin coincidencias: datos=[], total=0, totalPaginas=0 con ventana/C reales. Fuera de rango: datos=[] con total autorizado; no enviar skip gigante a Prisma.
- Allowlist exacta fila/meta16C, fecha obligatoria y estados PENDIENTE/EN_CURSO, más ventana efectiva `{tipo,zonaHoraria:'UTC',desde,hastaExclusivo}` y calculadoEn. Sin fuente, motivo, snapshot inventado, descripción, email, rol, historial, adjuntos/keys, conteos adicionales ni estimación. Responsable actual mínimo `{id,nombre}` consultado por membresía del espacio. No asignado/exmiembro → null sin ID histórico/indicador causal; fallo BD no fabrica null.
- Testigos internos de **todo el total filtrado**, incluso fuera de página/página vacía, y relaciones de padres. Guarda final independiente desde Prisma raíz reutiliza `PrismaListarTareasAsistente.verificarRelacionesActuales`, pasando solo proyecto/page/pageSize y snapshot16D compatible; no ejecuta leerPagina16C ni re-filtra/recuenta. Verifica existencia/proyecto/padre/nivel y asignación/membresía de responsables expuestos. Padre referenciado fuera de ventana también revalidado.
- Ejecutar vuelve a verificar credencial/revocación, identidad, membresía/acceso, espacio y flag; cambio de contexto, revocación o fallo descarta **todo** (datos/meta/ventana/C/intermedios), sin refresco parcial ni retirar solo nombres. Usa wrapper `Resultado`/`fallo`, `LecturaAsistenteNoDisponible` y `errorLecturaAsistente` existentes16B/16C. Errores genéricos VALIDACION/NO_AUTENTICADO/NO_ENCONTRADO/NO_PERMITIDO/NO_DISPONIBLE/INTERNO; no SQL/stack/PII ni nuevos códigos HTTP.
- Cero escrituras de aplicación, auditoría, contadores, reservas, historial o eventos. No garantías de snapshot global entre guardas raíz, atomicidad/linealizabilidad ni retirada retroactiva después de última comprobación/entrega.

## Comandos exactos y resultados

Desde `Backend-SamProject/`, Node directo:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js src/dominio/puertos/proximos-vencimientos-asistente.port.ts src/dominio/asistente/ventana-vencimientos.ts src/dominio/asistente/ventana-vencimientos.spec.ts src/aplicacion/asistente/proximos-vencimientos.ts src/aplicacion/asistente/proximos-vencimientos.spec.ts src/infraestructura/repositorios/prisma-proximos-vencimientos-asistente.ts src/infraestructura/repositorios/prisma-proximos-vencimientos-asistente.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/aplicacion/asistente/proximos-vencimientos.spec.ts src/infraestructura/repositorios/prisma-proximos-vencimientos-asistente.spec.ts src/dominio/asistente/ventana-vencimientos.spec.ts
node -e "process.env.TZ='America/New_York'; require('jest').run(['--runInBand','--runTestsByPath','src/infraestructura/repositorios/prisma-proximos-vencimientos-asistente.spec.ts','src/dominio/asistente/ventana-vencimientos.spec.ts','--testNamePattern=RF15 local|calendario puro UTC']);"
```

Resultados finales:

- **Typecheck OK**, exit0.
- **Lint focal: 0 errores / 0 warnings**, exit0. No lint global ni afirmación sobre warnings de archivos fuera de alcance.
- **158 pruebas nuevas / 3 suites focales correctas**, exit0, última ejecución completa16D.
- **15 casos focales adicionales correctos / 2 suites seleccionadas**, exit0, en proceso Node con `TZ=America/New_York` (51 casos no seleccionados). Son repetición acotada de casos16D, no15 pruebas distintas adicionales. Una aserción verifica inicio local real `2026-11-29T05:00:00.000Z` frente a inicio UTC `00:00Z`, vencida true/false alrededor del corte local y mismo C. La zona solo se configura en memoria del proceso Node, no en archivos/configuración del proyecto/host.
- **0 pruebas anteriores16B/16C repetidas**, sin cambios compartidos que requieran repetirlas; reutilización ejercitada en las nuevas composiciones16D con guardas reales.

Historial exacto: tsc3 invocaciones (primera falló solo por tipado de tabla it.each vacía en spec nueva; corregido envolviendo valor, últimas2 correctas). Lint focal2 invocaciones, ambas sin errores/warnings. Jest3 invocaciones: primera157 nuevas correctas; segunda selecciónTZ15 correctas; tercera/final158 nuevas correctas tras añadir caso de subtarea independiente del padre. No fallo de comportamiento ni suite global; ningún npm hook.

Cobertura focal: esquema estricto/defaults/min-max/getters/símbolos/extras/identidad; ventanas hoy/lunes/domingo/14 fechas/extremos exactos/cambio mes-año/bisiesto/fechas de transiciónDST; no usar calendario local para ventana; RF15 local independiente con mismoC y ejecuciónTZ noUTC; exclusión HECHA/null/fuera de rango, vencidas dentro/fuera, padre/subtareas; orden/total/páginas y vacío/fuera del final; autorización anterior a count/scope; exmiembros/null y allowlist en cada nivel; revocación asíncrona con barreras de token/credencial/cuenta/membresía/flag/proyecto/tarea/padre/responsable; testigos fuera de página/página vacía y padre fuera de ventana; fallos BD/reloj/invariantes con descarte total.

## Límites de evidencia y pendientes

**Dobles NO prueban SQL/PostgreSQL real**, joins/aislamiento físico/carreras ni rendimiento. JwtService real firma/verifica credencial; BD/transacciones/reloj BD/tablas son dobles. TZ noUTC acredita calendario de Node y separación RF15, no timezone de conexión/PostgreSQL. La selección SQL se verifica como intención/predicados Prisma, no como ejecución real.

Testigos y revalidación cuestan **O(total filtrado)**, con memoria/listas `IN` proporcionales; no cap de producto ni truncamiento oculto. Escalabilidad, límites operativos Prisma/PG y concurrencia física requieren validación separada autorizada. No prueba de atomicidad o retirada retroactiva.

Pendientes: evidencia PostgreSQL real separadamente autorizada; `carga_por_persona` y `estimar_termino` con sus decisiones; transporte/entrada pública/DI, proveedor/chat, cuotas/conversaciones e integración clientes. RF25 parcial. No estimaciones inventadas, gates módulo15 ni aceptación previa habilitados. Entregar al orquestador y detener.
