> **Nota de publicación saneada:** este informe describe la consolidación local histórica. Los nueve commits originales se conservan exclusivamente en una rama local de respaldo; no son la genealogía del historial publicable. La publicación autorizada conserva el árbol funcional, con documentación/pruebas desidentificadas. IA **PARCIAL**, pendiente de validación integral; no hay nueva aceptación funcional ni pruebas de proveedor por esta operación.

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

# Consolidación Git local — entrega parcial por permisos

## Política ratificada por el usuario

Commits **locales** por funcionalidad implementada y validada; nunca push
automático. La excepción actual permite conservar los avances existentes una
sola vez, identificando la IA como **implementación PARCIAL pendiente de
validación**, no terminada. Esta instrucción posterior sustituye el flujo
automático `git add .`/push del AGENTS para esta operación y hacia futuro.

## Backend conservado

| Commit | Alcance |
|---|---|
| `7308e35` | Exclusión de secretos, sandbox, artefactos y runtime local |
| `62a4bed` | Resolución transaccional de invitaciones y pruebas existentes |
| `f30c86b` | Recordatorios SOLO_INAPP y harness, sin activar canales |
| `3de6d81` | Componente global preparado: dominio, persistencia, seguridad, HTTP y herramientas offline dependientes |
| `ffea012` | MVP privado, consultas/jerarquía v2 y reutilización de métricas canónicas |
| `05c4c61` | IA parcial: recursos públicos/licencias del tokenizer, sin runtime Python local |
| `7c50eb6` | IA parcial: proveedores, consentimiento, presupuesto y límites, pendiente de validación integral |
| `924e47f` | Corrección del ensamblado del índice del schema, sin alterar la fuente recibida |

Los componentes global preparado y MVP convencional son líneas distintas;
conservar sus fuentes e informes históricos no convierte los bloqueos del
primero en PASS ni crea un super-admin de workspace. Los cambios de schema
se separaron por intención. La selección parcial `unidiff-zero` desplazó
declaraciones de invitaciones al omitir hunks intermedios: se detectó al
comparar HEAD con el archivo original y se corrigió en **otro commit nuevo**,
añadiendo el schema completo original. No se reescribió historia. La validación
offline posterior de la fuente completa pasó. No utilizar las revisiones
intermedias como baseline desplegable del schema.

## Higiene y verificación ejecutadas

- Los cuatro índices estaban vacíos. Identidad Git existente utilizada. Sin
  hooks activos ni `core.hooksPath` alternativo detectados; sin scripts npm de
  commit. No se deshabilitaron hooks ni controles de seguridad.
- Inventario de tracked, untracked e ignorados y escaneo local de claves de
  proveedor, claves privadas, JWT literales, URLs con credenciales y asignaciones
  de secretos. La salida se limitó a rutas/categorías y métricas no secretas.
  Coincidencias de fuentes incluidas: fixtures sintéticos, marcadores o
  construcción dinámica; no se identificó una credencial real incrustada.
- El riesgo TLS real estaba en el sandbox, excluido íntegramente. Se preservan
  claves privadas/certcontainers, PG, DPAPI/custodia y controles privados **en
  disco**, sin cambiar sus permisos/configuración. Las fuentes de custodia,
  migraciones SQL y plantillas saneadas no se ignoraron indiscriminadamente.
- `git check-ignore`: 23 exclusiones y 5 comprobaciones de fuentes/plantillas
  preservadas PASS. Cero archivos rastreados que coincidan con las exclusiones
  finales. Staging con listas explícitas de archivos y revisión de blobs del
  índice antes de cada commit; sin `git add .`/`-A`.
- El tokenizer público grande se cotejó SHA-256 contra su manifest versionado;
  no se incluyeron Python instalado, wheels, binarios ni runtime.local.json.
- `git diff --cached --check`: PASS salvo espacios históricos conservados en
  `docs/borradores/G2_4_baseline_repositorio_pre_G2_3.prisma`; no se corrigieron
  fuentes ajenas a esta tarea por estilo.
- Comando focal ejecutado desde Backend:
  `node node_modules/prisma/build/index.js validate --config prisma/invitaciones-offline.config.ts`:
  **schema válido**. Config explícita sin dotenv, URL ficticia/puerto 1, sin BD.
- No se ejecutó Jest ni suite extensa. Los PASS funcionales de los informes
  anteriores son evidencia previa, **no reejecución ni nueva aceptación**.
- Sin inferencia, red de proveedor, fetch/pull/push, reset/clean/amend/rebase,
  cambios funcionales deliberados, arranques/paradas de servicios o migraciones.
  No se añadió ni habilitó ningún endpoint por esta tarea Git.

## Pendiente para el orquestador — sin escritor paralelo

La tarea transversal **no está terminada**. Este agente conserva una prohibición
de editar Frontend/AdminWeb; además la herramienta denegó explícitamente crear
`docs/orquestacion/.gitignore` (dos intentos, sin eludir la restricción mediante
shell). Por ello no se hizo staging/commit en esos tres repositorios ni se
editaron los documentos canónicos ESTADO/DECISIONES. No confundir los informes
históricos bajo Backend/docs/orquestacion con esos documentos canónicos.

| Repositorio pendiente | HEAD preexistente, sin commit nuevo | Cambios recibidos |
|---|---|---|
| Frontend-SamProject | `99bfbca` | 25 archivos modificados y 25 nuevos: tareas/proyectos, espacios, fechas, push Expo Go y chat/consentimiento parcial |
| AdminWeb-SamProject | `f10fe7b` | 13 modificados y 63 nuevos, incluidos cinco respaldos `.backup` que deben quedar fuera |
| docs/orquestacion | `30b39b0` | CONTRATO_API, DECISIONES, ESTADO modificados y MANIFIESTO_BD_AISLADA_EXPO_GO nuevo |

Continuación **secuencial**, no simultánea: un agente con permisos transversales
debe completar primero los gitignore Frontend/AdminWeb/documentación, repetir
el escaneo de sus candidatos y crear commits coherentes separados. Frontend ya
ignora dist/.expo y claves nativas; falta endurecer variantes `.env`, respaldos,
contenedores/custodia y temporales. Admin necesita excluir los cinco `.backup`
y material privado equivalente. Documentación necesita su nuevo gitignore.
Conservar únicamente `.env.example` realmente saneado, no asumirlo por nombre.

Después de los otros tres repos, actualizar los documentos canónicos autorizados
con resultados finales/política, y hacer el último commit de documentación sin
referencia circular a su propio hash. Esta entrega sólo deja registrada la
política en Engram `git/politica-commits-locales`, observación 471, y entrega los
resultados Backend al orquestador. No asumir sincronización remota: los conteos
ahead/behind se refieren exclusivamente al snapshot local `origin/main`, sin
consultar GitHub.
