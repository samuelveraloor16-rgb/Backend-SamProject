# Brevo RF03: un comando local de preparación, sin envío

**Histórico:** para el mecanismo persistente y el hook real preparado, consultar `SMTP_RUNTIME_RF03.md`. El comando de este documento sigue siendo únicamente descartable; no sustituye esa provisión ni acredita servicios activos.

El propietario confirmó cuenta gratuita, clave **SMTP** y remitente Gmail verificado en Brevo. No se recopilaron esos valores ni se comprobó la cuenta. **No envíes login, clave ni FROM por chat.** El destino aprobado es `smtp-relay.brevo.com:587`, STARTTLS obligatorio con certificado verificado.

## Qué ejecutar ahora

Desde PowerShell, situado en la raíz del espacio de trabajo (la carpeta que contiene Backend-SamProject), ejecutar **solo**:

```powershell
powershell.exe -NoProfile -File ".\Backend-SamProject\.artifacts\publicacion-20261211\tree\scripts\smtp-preparar-sesion.ps1"
```

Este archivo existe en el worktree público; **no** está instalado en el Backend privado ni en el runtime móvil. El comando no contiene secretos. Si la política de ejecución corporativa impide ejecutarlo, detenerse y pedir autorización local: no se proporciona bypass ni se cambia la política.

1. Utilizar una consola local de confianza, sin transcript, debug/trace, grabación ni sesión compartida. El script comprueba únicamente indicadores de políticas PowerShell de transcripción, ScriptBlockLogging y ModuleLogging y rechaza antes de pedir datos si están activos o si no puede comprobar una política presente. No cambia políticas ni cierra registros ajenos. Eso **no certifica** ausencia de EDR, captura de teclado o monitorización externa.
2. Introducir en sus tres prompts ocultos: login SMTP Brevo, clave SMTP (no contraseña Gmail ni API key HTTP), y dirección FROM autorizada. Los tres usan `Read-Host -AsSecureString`; no se imprimen valores ni se incluyen en argumentos.
3. Se valida solo la **forma local** con el mismo `smtpConfig` publicado, seleccionado `SHARED`: host fijo Brevo,587/secure=false, `requireTLS:true`, `rejectUnauthorized:true`, TLS>=1.2. No se consulta Brevo, no se prueba autenticación ni se llama a Nodemailer `verify`/`sendMail`.
4. Resultado válido: mensaje estático de preparación y descarte. Forma inválida/error: mensaje genérico, salida1; nunca se imprime excepción, entrada ni stderr del validador. Revisar los campos localmente, sin enviarlos a soporte.
5. Se descartan los datos al terminar. Cerrar esa consola. No se ha configurado el servidor: **RF03, RF21 y scheduler permanecen OFF en la configuración temporal**, sin modificar flags del proceso productivo actual.

Los valores pasan temporalmente como JSON **solo en RAM y stdin de un hijo local**, no como archivo, variables persistentes, argumentos, stdout o historial de comandos. El hijo recibe una allowlist mínima de variables del sistema, no el entorno SMTP/DB/JWT/IA del padre. No arranca Backend ni genera claves. Se borran los buffers Node y BSTR nativos y se liberan SecureStrings; las cadenas administradas en .NET/V8 no permiten borrado garantizado. Memoria virtual, crash dumps y administradores del equipo quedan fuera de esa garantía. No se crea custodia nueva, archivo `.env`, JSON en disco ni ACL de almacenamiento. No hay persistencia: **habrá que volver a introducirlos** en la futura activación y después de cada reinicio.

## Por qué esto todavía no configura el runtime

Se revisaron exclusivamente fuentes de arranque permitidas, no credenciales ni memoria del proceso:

- `functional-native-console.ps1` construye un diccionario propio del entorno, rechaza `.env` y genera JWT al arrancar. No hereda SMTP de otra consola. No utilizarlo como sustituto ni volver a ejecutarlo: puede cambiar sesiones.
- `mvp-private-lan.cjs` construye la generación del worker y sus variables explícitamente. El camino actual incluye un broker/custodia IA excluido por esta tarea. No se modificó, abrió ni utilizó esa custodia; tampoco se reinició supervisor/worker.
- El comando anterior es un **validador descartable**, no una ruta de configuración en caliente ni un despliegue. Cambiar `$env:SMTP_PASS` en otra consola, ejecutar otro Nest con JWT inventado o copiar `.env` al sandbox **no es una solución compatible**.

Ruta propuesta para una etapa posterior: integrar entrada efímera en el **mismo proceso Backend** y su `ConfigService` mediante un canal local autenticado autorizado por el propietario, o un hook del launcher que ya posee la generación, antes de su spawn existente. No duplicar Backend, no regenerar JWT ni leerlo de memoria. La ruta del launcher que atraviesa custodia IA **no se puede modificar bajo esta autorización**; si eso fuera necesario, detenerse y pedir alcance específico. Un canal nuevo en caliente requiere revisión de identidad del proceso, permiso local y ciclo de vida, no se declara seguro ni implementado aquí. No se abre endpoint público para secretos.

**Bloqueo explícito:** todavía no hay canal de provisión SMTP autorizado conectado al proceso móvil. Antes de activar RF03 hacen falta ese mecanismo y el despliegue selectivo autorizado de la configuración/adaptador; mantener los mismos JWT/DB/supervisor y advertir si fuera inevitable reiniciar. No se ha demostrado un reinicio seguro conservando la generación actual: no ejecutar uno ahora. Las fuentes públicas y el runtime privado no deben darse por equivalentes.

RF21 `RF21_CORREO_ENABLED`/`RF21_CORREO_SCHEDULER_ENABLED` seguirán false y `CorreoPreparacion=false`. Ni un SMTP válido ni un FROM verificado resuelven evidencia de destinatario verificado/política temporal RF21. No se implementan ni se aprueban aquí.

## Expo Go SDK58: brecha real antes de activar RF03

El proyecto usa Expo58 y React Navigation; `AppNavigator` usa `Linking` nativo y `ResetLinkCoordinator`. El parser actual solo acepta exactamente `samproject://reset?token=<64 hex>`. No hay código numérico para copiar; es un token REST de un uso, hash persistido y expiración. Backend lee `FRONTEND_URL`, no `URL_RESET_PASSWORD` ni `RESET_PASSWORD_URL`.

La documentación actual SDK58 explica que Expo Go usa `exp://<host-Metro>:8081/--/reset?token=...`; el esquema propio `samproject://` requiere una build instalada que lo registre. La ruta `/--/` separa la dirección de Metro de la ruta de la app. `expo-linking.createURL('reset')` puede producir la base correspondiente en el cliente; no es una dependencia declarada directa en el package.json actual. No se instaló ni migró navegación.

Aunque Backend puede concatenar el token a una base Expo Go autorizada sin query/fragment, **hoy cambiar solo FRONTEND_URL no basta**: el parser rechaza `exp://` y el linking general tampoco registra reset como ruta. No se cambió esa variable ni se generó un enlace real. El host debe ser el Metro LAN realmente autorizado y accesible desde el móvil, no un ejemplo ni la API Backend; puede cambiar por sesión/red.

Entrega necesaria al agente frontend (sin editarlo aquí): admitir formato Expo Go de desarrollo exclusivamente con el origen Metro de la sesión acreditado, ruta exacta `/--/reset`, un único parámetro token64hex, sin userinfo/fragment/parámetros extra ni orígenes arbitrarios. Mantener esquema de build actual, manejo en frío/caliente, dedupe y descarte de tokens del coordinador, sin logs/analítica de URL/token. No permitir que un cliente anónimo elija un host de retorno arbitrario en el endpoint recuperar. Coordinar una base servidor autorizada por el propietario, no tomada de headers no confiables. Tests cliente sintéticos y posterior QA física aprobada son pendientes, no evidencia actual.

Fuentes: [SDK58](https://docs.expo.dev/versions/v58.0.0/), [Linking SDK58](https://docs.expo.dev/versions/v58.0.0/sdk/linking/), [Expo Go y enlaces](https://docs.expo.dev/linking/into-your-app/). No se prueba con token real en CLI/informes.

## Remitente Gmail y prueba futura

Verificar Gmail como FROM en Brevo no concede control del DNS de gmail.com ni permite al propietario configurar su alineación SPF/DKIM/DMARC. El proveedor puede reescribir el remitente para cuentas de dominio gratuito; también puede haber rechazo o spam según política/receptor. No se garantiza entrega, dirección visible exacta ni reputación por haber verificado el FROM. Confirmar la política vigente en Brevo; dominio propio autenticado es una alternativa futura, no compra autorizada ni condición inventada para ejecutar esta preparación. No utilizar la contraseña de Gmail.

Tras resolver runtime y enlace móvil, solicitar consentimiento separado para una prueba RF03 con buzón controlado y cuenta destinataria autorizada, activando solo RF03 de forma acotada y manteniendo RF21 OFF. No se envía ahora ningún correo, no se resetea contraseña real y no se inicia QA física. Aceptación SMTP no acredita buzón. Esta guía no afirma producción lista.

## Validación focal

20 pruebas nuevas PASS únicamente del preparador: validación compartida, forma, gates OFF, TLS587, rechazo de degradación, stdin real sin salida sensible, payload inválido/excesivo, PowerShell5.1 real con prompts sustituidos por SecureStrings sintéticos y bloqueo previo por política de registro. Sintaxis Node y parser PowerShell válidos; lint focal CJS con globals Node/Jest declarados y grafo TypeScript del validador compartido:0 errores. No se repiten las49 pruebas previas ni QA PostgreSQL. Las pruebas no utilizan la cuenta, clave o remitente confirmados por el propietario. El comando publicado se ejerció con prompts sustituidos, no con credenciales reales ni envío.
