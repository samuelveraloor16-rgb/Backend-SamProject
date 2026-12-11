# Revisión funcional RF24–28 / RF22 — cambios locales no desplegados

## Causas verificadas y cambios

1. **Salida técnica del fallback:** renderer17A añade IDs/fecha de cálculo y etiquetas internas incluso a selecciones válidas. Nueva presentación Groq sobre referencias validadas, sin modificar los archivos previos del renderer/proveedor. Orquestador/composición admiten un presentador privado opcional (default histórico intacto); solo Groq utiliza el texto humano. Cinco herramientas, campos/cifras canónicos, paginación/alcance filtrado, fechas legítimas UTC y texto autorizado citado. IDs/`calculadoEn` nunca se muestran; selección solo de identificadores se rechaza, no se inventa respuesta.
2. **Consumo remoto confundible con cuota local:** `saldoEfectivo` es mínimo entre consultas y capacidad inicial de tokens; `invocacionDisponible` además depende de egreso/rates/concurrencia/restricciones. No es saldo de consultas locales. Se añade `disponibilidad` a v2, con saldo/admisión por cuota local y motivos remotos simultáneos. Se conserva todo campo previo. Códigos de consultas, tokens propios/globales, concurrencia, cuarentena, Retry-After remoto, restricción sin plazo y rates no son causa retrospectiva de un POST. Filtros adicionales de la misma lectura distinguen cuarentena de `noAdmitirAntes`, sin cambiar predicados, política300s ni cargos.
3. **Cobertura de intención finita:** se admiten cantidad/número de tareas, «tenemos», estado singular explícito, Unicode descompuesto y espacios no separables, siempre en gramática anclada. No hay selección de entidad por texto, substring libre ni interceptación de combinaciones/negación/fechas/personas/otros proyectos. Complejas conservan Groq y sus validaciones.

## Seguridad y semántica conservadas

- JWT/identidad/membresía/espacio/flag y consentimiento persistente siguen verificados, con control diario compartido10/día UTC y throttler. Una local admitida consume consulta, no presupuesto/tokens/reserva/lease/gate remoto. Sin refund compensatorio.
- Fuente única `MetricasService` y repositorioRF22. Hojas incluyen subtareas, no duplican padre; PENDIENTE estricto difiere de trabajo pendiente. La presentación no suma filas ni calcula progreso/ritmo/fechas.
- Selección de cinco herramientas allowlist, argumentos/schema, alias, parser de JSON único, refs ofrecidas, evidencia retenida y revalidación final permanecen. Datos/factos libres del modelo, índices/rutas ajenos, escritura y salida inválida fallan cerrados. No se relaja strict ni se cambian modelo, límites, número de llamadas o plazo.
- No hay claves/PII real, nuevas trazas ni historial persistido. Solo fixtures RAM; no se crean cuentas ni proyectos reales. Tres identidades sintéticas (personal/equipo/ajena) y tres espacios/proyectos vacíos/poblados, estados, padre/subtareas y actualización33,3→66,7% por nueva lectura de servicio. Cruces usuario/proyecto/espacio devuelven404 sin fuga.

## Contrato y coordinación con Frontend

`CONTRATO_API.md` §22.5 tiene ampliación aditiva `GET /asistente/consumo` v2:

```text
disponibilidad.alcance = ADMISION_NO_AUTORIZACION
disponibilidad.local = { saldoConsultas, admisiblePorCuota }
disponibilidad.remota = { admisible, motivos[] }
```

No bloquear consultas locales por saldo remoto0 ni interpretar `admisiblePorCuota` como autorización/consentimiento. Clientes anteriores conservan campos, body/envelope POST y `Retry-After`. No usar GET posterior como prueba del motivo de una consulta anterior ni reintentar automáticamente. 429 histórico de negocio abarca consultas o tokens; 429 throttler tiene otra ventana; 503 es deliberadamente genérico. `refillEn` solo repone el día UTC, no predice fin remoto. El nuevo DTO no afirma salud Groq, fin de inferencia remota ni correlación de factura/POST. No se inventa un Retry-After ausente.

## Pendientes y límites honestos

RF27 backend sigue sin historial conversacional persistente; sesión de cliente requiere su validación independiente. No hay nueva ruta por espacioRF24 en este incremento. Ritmo/estimaciónRF28 continúan sin emisor productivo de cobertura acreditada: se informa indisponibilidad, no se fabrican promedios o fechas aunque existan filas recientes. No se acredita causa específica del400 histórico, QAAndroid posterior, disponibilidad de cuenta real ni equivalencia integral de tres clientes. Archivos previos4M+2untracked de renderer/proveedor/diagnóstico se preservan sin mezclar en commit.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
