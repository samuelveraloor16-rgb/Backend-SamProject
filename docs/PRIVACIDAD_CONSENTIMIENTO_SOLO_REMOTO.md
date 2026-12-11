# Privacidad: aceptación exclusivamente para la rama remota

Cambio autorizado por el usuario el10/12/2026, posterior a88cab4b. **Solo frontera/composición**; catálogo, métricas, herramientas, fechas/IANA y demás funciones intactos. Groq sigue temporalmenteOFF con `egreso:false`.

## Cambio de política y contrato mínimo

`POST /api/v1/proyectos/:id/asistente/consultas` conserva `{pregunta:string}` y200 `{respuesta:string}`. No añade campo, cabecera ni permiso del cliente para declarar «local». La clasificación la hace exclusivamente el servidor con el catálogo vigente.

- **Plan local clásico/preparado, orientación o aclaración local:** no se consulta ni exige consentimiento remoto, tampoco bajo el lock de cuota local ni antes de liberar la respuesta. Funciona desde el primer uso de cualquier cuenta/contexto autorizado, con aceptación ausente, retirada o de otra versión. No se crea ni actualiza consentimiento para hacerlo posible.
- **Sin plan local con fallback automáticoOFF:** orientación local200 sin cargo; una pregunta desconocida no obtiene datos de otro contexto. Identidad/acceso/flag se verifican antes de clasificar y otra vez al liberar orientación.
- **Rama remota si en el futuro se habilita:** consentimiento propio+versión exacta vigente obligatorio **antes del gate y la reserva**, nuevamente antes de construir/ejecutar el proveedor y después de recibir el resultado. Si falta el puerto verificador remoto, se falla cerrado. No se toma una aceptación de otro miembro ni una lectura anterior como autorización permanente. Una petición ya clasificada local no cambia a remota al abrir posteriormente el gate/fallback.
- Siguen intactos el fencing remoto `SELECT ... FOR SHARE` en la reserva y en **cada** despacho, y el control de lease/transporte. Si una retirada gana el bloqueo impide ese despacho; si el despacho gana, puede iniciarse antes de confirmar la retirada. No se promete cancelar datos ya enviados. Revocación/error después de admitir puede conservar el cargo existente; no hay reembolso ni reintento nuevo.
- JWT actual, membresía/roles por espacio, visibilidad, flag del asistente, guardas/evidencias, cuota compartida10/díaUTC y throttler no cambian. Una consulta local admitida sigue consumiendo1 consulta, incluso compuesta; orientación/ambigüedad no consume. Eliminar aceptación local no significa eliminar cuota.

### Coordinación exacta con frontend/orquestador

Los tres endpoints de consentimiento quedan **sin cambios** y autenticados:

| Endpoint relativo a `/api/v1` | Entrada | Respuesta |
|---|---|---|
| GET `/asistente/consentimiento` | JWT, sin query/body |200 `{version:"groq-aviso-v1.0",aceptado:boolean}` |
| POST `/asistente/consentimiento` | JWT, `{version:"groq-aviso-v1.0"}`, acción explícita del usuario |Mismo DTO leído después de la acción |
| DELETE `/asistente/consentimiento` | JWT, sin query/body |Mismo DTO leído después de la retirada |

**`aceptado:false` ya no bloquea el uso local.** GET estado y GET `/asistente/consumo` ya eran lecturas propias que no exigían aceptación para leer; no se cambian sus campos ni guardas. `disponibilidad.local.{saldoConsultas,admisiblePorCuota}` conserva su significado, no es consentimiento ni autorización por proyecto.

Frontend puede conservar el aviso y acciones de aceptación/retirada en Configuración; no ejecutar POST automáticamente al abrir chat, enviar localmente o leerfalse. No fingirtrue ni guardar aceptación local equivalente a consentimiento externo. Si una consulta realmente remota recibe403 `{"statusCode":403,"message":"Consentimiento del asistente requerido","error":"Forbidden"}`, sigue siendo necesario el flujo explícito de aviso/versionado; no convertirlo en503 ni repetir automáticamente. Error de almacenamiento/carrera bajo lock puede503 y no garantiza ausencia de cargo. El body legado de aceptación mantiene la sintaxis previa, pero nunca crea ni acredita consentimiento persistente. `X-Sam-Time-Zone` y default explícito no cambian.

**Orquestador:** trasladar esta precedencia a§22.5 del contrato raíz: sustituye la obligatoriedad global de aceptación, no el mecanismo remoto. No se editó `docs/orquestacion/**` ni el cliente en esta entrega.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
