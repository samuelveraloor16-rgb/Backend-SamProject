# Actualización focal para matriz RF01–34 (solo RF20/RF21)

No cambia evaluación de RF01–19 ni RF22–34. Trasladar por el orquestador a su matriz: no se autoriza editar docs/orquestacion desde este bloque.

| RF | Estado técnico de este bloque | Estado operativo | Dispositivo/entrega pendiente |
|---|---|---|---|
| RF20 | Se reutilizan exclusivamente sus eventos actuales para productores correo RF21. Push, semántica interna y scheduler SOLO_INAPP60s sin cambios. | No se activa push ni proveedor externo. Interno operativo preexistente conservado. | Push nativo Android/iOS con app cerrada no acreditado aquí. |
| RF21 | Productores TX/opt-in/identidad, worker acotado/claim/lease/CAS/revalidación, config SMTP segura.189 Jest y15 checks PG real aislado/32HTTP/4 capturas sin red. | Parcial, no desplegado. Correo realOFF; preparaciónfalse, evidencia verificada ausente y vigencia asignación/comentario pendiente. No exactamente-una entrega SMTP. | Sin buzón ni entrega física. UI preferencias externas sigue oculta sin proveedor operativo. QA móvil y activación futura requieren autorización. |

Detalle y limitaciones: `RF21_CORREO_EVENTOS_QA_20261211.md`. API existente sin rutas/payloads nuevos. Contrato§10.5 intacto.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
