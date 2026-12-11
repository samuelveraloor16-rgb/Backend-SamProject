# RF01/03 recuperación y RF07 eliminación — diagnóstico acotado

Revisión: 2026-12-11 UTC. Base Backend `6851a0e`; corrección de recuperación
separada de los commits RF07. Frontend trabaja en paralelo; solo se leyeron sus
dos fuentes pertinentes, sin editar móvil, AdminWeb ni docs de orquestación.

## Dos correcciones mínimas RF03

1. **Privacidad del diagnóstico SMTP:** antes se registraban asunto y
   `error.message` del proveedor, que pueden contener dirección, enlace/token o
   credenciales. Ahora se registra únicamente una clase de error de allowlist
   (`ECONNREFUSED`, `EAUTH`, `ETIMEDOUT`, etc.) o `SMTP_ERROR`; nunca
   message/response/stack/asunto/cuerpo. Los tests inyectan valores privados
   sintéticos y verifican que no aparecen en el registro.
2. **Respuesta uniforme si rechaza el puerto:** el servicio antes asumía que el
   mailer siempre resolvía boolean. Si rechazaba, solo una cuenta existente podía
   obtener error de envío. Ahora captura ese rechazo y conserva exactamente la
   respuesta genérica200; la advertencia ya no incluye ID de usuario.

Sin cambios de ruta, DTO, TTL, contraseña, esquema, proveedor, configuración SMTP,
transporte TLS ni consentimiento. No se añadió cola/reintento ni otra arquitectura.
El caso normal del adaptador ya devolvía false ante fallo; la captura adicional
cubre el contrato del puerto y errores futuros sin exponerlos al cliente.
No se inspeccionaron/purgaron logs históricos ni se certifica que nunca contuvieron
datos sensibles. No se afirma igualdad de tiempos: el envío sigue síncrono y su
latencia puede diferir de la cuenta ausente; no se certificó resistencia a canales
temporales ni disponibilidad de BD. DTO inválido400 y throttle5/min siguen vigentes.

### Contrato y seguridad de reset comprobados

- POST `/auth/recuperar` `{email}` válido →200
  `{ "mensaje": "Si el correo existe, recibirás un enlace para restablecer tu contraseña." }`.
  Mismo cuerpo para ausente, presente, false o rechazo de correo en QA. No devuelve
  token ni información sobre el envío. Solicitarlo no cambia contraseña/tokenVersion.
- Token aleatorio32bytes, SHA-256 persistido, default45min; un nuevo enlace
  reemplaza el anterior. El plano vive en el mensaje/enlace y en RAM, no en BD.
- POST `/auth/restablecer` `{token,contrasenaNueva}`; contraseña8–72 caracteres,
  letra+número;200 genérico de éxito o400 inválido/vencido/usado. Bcrypt cost12.
  **El token plano sí se envía en este request** para validarlo; nunca persistirlo
  ni registrarlo. La frase histórica del contrato raíz «nunca viaja en claro al
  servidor» necesita precisión del orquestador: usar HTTPS, hash en persistencia.
- Repositorio ya correcto, sin modificar: bloquea Usuario antes del reloj BD y
  ejecuta UPDATE condicional por ID/hash/expiración vigente, limpia ambos campos
  reset y hace tokenVersion++ en la misma TX. Dos consumidores: uno actualiza,
  otro400; un enlace usado no se reutiliza. JwtStrategy compara tokenVersion actual
  en BD, de modo que JWT anterior pasa a401. No se generó otro JWT de producción.

Observación fuera de este fix acotado: la escritura de contraseña desde perfil
RF04 no limpia campos reset pendientes en la fuente revisada. Requiere tratarse
aparte si el orquestador amplía ese flujo; aquí no se modificó ni se afirmó una
prueba real de esa operación. Tampoco se hizo una auditoría general de autenticación.

## Opciones y pasos del propietario para entrega real

Alternativa SMTP externa consultada en documentación oficial (2026-12-11 UTC):
[Resend precios](https://resend.com/pricing) publica Free **3.000 correos/mes,
100/día**, SMTP incluido y plan descrito como free-forever, no trial temporal.
No garantiza permanencia futura ni cuota disponible de una cuenta particular.
[Resend SMTP](https://resend.com/docs/send-with-smtp) exige **API key y dominio
verificado**, permite SMTPS465 (TLS implícito) y STARTTLS587, entre otros puertos.
La API key actúa como contraseña SMTP y pertenece exclusivamente al servidor.
El TTL45min del enlace SamProject es independiente de cuota/retención del plan.
No se abrió cuenta, verificó dominio, configuró clave ni se contactó su SMTP;
revisar términos/cuotas vigentes de nuevo antes de adoptar o contratar.

**Bloqueo pendiente:** dueño de proveedor/dominio/configuración y buzón real con
consentimiento. La corrección de privacidad/uniformidad no elimina ese bloqueo
ni permite anunciar que el usuario ya recibirá el correo.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
