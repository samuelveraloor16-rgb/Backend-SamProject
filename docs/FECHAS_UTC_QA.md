# Fechas: diagnóstico UTC focal y contrato para móvil

## Corrección mínima y datos históricos

Cuatro consultas ahora expresan `clock_timestamp() AT TIME ZONE 'UTC'`:

- `prisma-espacio.repository.ts`: emitir, listar y resolver invitaciones.
- `prisma-tarea.repository.ts`: registrar finalización/cambio de estado. La misma
  consulta defectuosa estaba presente allí; no se atribuye retrospectivamente
  el error a todas las finalizaciones históricas sin evidencia adicional.

Sin cambio de esquema, versión de dependencias, TZ del host/BD, vencimientos,
fechas planificadas, registros existentes ni reglas de negocio. No se repara
automáticamente la invitación QA ni ninguna fecha histórica. Eso requiere una
autorización específica después de identificar procedencia y alcance por fila.
La corrección afecta los nuevos relojes leídos; la serialización ISO sigue igual.

La QA SQL anterior de invitaciones fijaba UTC **en sus conexiones de fixture**,
por lo que no reveló la diferencia de la sesión productiva. No se repitieron
las once comprobaciones ni las69 pruebas de esa etapa.

## Contrato temporal exacto vigente (sin cambiar endpoints)

| Contexto/campos | Tipo semántico y transporte |
|---|---|
| Invitación `creadoEn`, `expiraEn`, marcas internas `aceptadaEn`/`resueltaEn` | Instantes; JSON ISO8601 UTC con milisegundos y `Z` (marcas internas no se añaden al DTO público) |
| Proyecto `fechaInicio`, `fechaFin` | Fecha-hora/instante nullable, **no date-only** en el contrato vigente |
| Tarea y subtarea `fechaLimite`, `fechaFinalizacion` | Fecha-hora/instante nullable; finalización la establece/limpia el backend, no la envía el cliente |
| Proyecto/tarea `creadoEn`, `actualizadoEn` | Instantes, ISO UTC con `Z` |
| Calendario query y meta `desde`/`hasta` | **Date-only `YYYY-MM-DD`** o extremo abierto `null`; consulta usa literal `null`. No son instantes para formatear en zona local |
| Calendario `datos[].fechaLimite` | Sigue siendo instante; no se transforma en date-only por aparecer en calendario |
| Recordatorios | Comparan epochs: límite−86.400.000 ms y límite alcanzado; tareas y subtareas. No reloj civil ni ajuste manual de cinco horas |

Las columnas inspeccionadas de invitaciones/proyectos/tareas son
`timestamp(3) without time zone`: **convención UTC**, no guardan offset/IANA.
Prisma lee/escribe `Date`, Nest/JSON serializa `Date.toJSON()` → ISO con `Z`.
La revisión focal no encontró una conversión local en esos mapeos públicos.
No se afirma que todas las columnas del sistema tengan ese mismo tipo físico.

Entrada canónica para fechas-hora: ISO con `Z` o **offset explícito**, que se
convierte a `Date`/epoch (`19:00-05:00` = `00:00Z` del día siguiente). **Matiz de
compatibilidad existente:** DTOs usan `IsDateString` y también aceptan date-only
y datetime sin zona. Servicios usan `new Date(string)`: date-only se interpreta
como medianoche UTC; datetime sin zona depende del TZ del proceso. No se endurece
esa validación en esta corrección ni se recomienda enviar entradas ambiguas.
No convertir todas las fechas límite existentes a fin de día ni sumarle cinco
horas a los valores guardados.

Calendario vigente: extremos date-only se expanden a00:00:00.000Z y
23:59:59.999Z inclusive, default90días UTC; `meta` conserva el día civil literal.
No cambiarlo silenciosamente a rangos locales desde frontend. Si se necesita
calendario por día local, requiere decisión contractual posterior.

**Para frontend:** presentar instantes en IANA del dispositivo con fallback
`America/Guayaquil`; no eliminar `Z`, añadir/quitar horas ni usar
`toISOString().slice(...)` como hora local. Date-only se trata por componentes
civiles, sin pasarlo por conversión de zona. Probar zonas con día anterior/siguiente
y DST en mocks/frontend; esa validación y la sesión del teléfono no se certifican
por las pruebas Backend. La representación cambia; el epoch debe permanecer.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
