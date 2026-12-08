# Revision NTFS acotada — STOP, sin cambio de aceptacion

> **Versión pública saneada.** Identidades de instalación, cuentas y registros operativos privados se omiten o se representan mediante marcadores. Los originales completos se conservan solo localmente; esta edición no es una nueva comprobación funcional ni del entorno.

2026-12-04. Fuentes Microsoft leidas por web, codigo/contratos y fixtures en
memoria; NO nueva auditoria OS, metadata real, ACL, directorios, probe o PG.
PROP-CUSTODIA-ANCESTRAL-20261204-01 sigue NO APROBADA. No se cambia el validador,
collector, preflight, barrera durable, lista SID ni politica activa.

## Resultado concreto

No es justificable hacer PASS del caso actual mediante quitar bit4 o ignorar
InheritOnly. Hay dos bloqueos diferentes, ninguno se resuelve por nombrar SYSTEM:

1. **Politica**: los ancestros tienen owner/ACE SYSTEM, Administradores y owner
   TrustedInstaller no aprobados en la allowlist. La CLI conserva solo custodio.
   PREPARACION_E2E_GLOBAL_PRIVADA.md:60-65 requiere aprobacion explicita para
   propietarios/escritores ancestrales; G0 G1.3-A/103 exige custodia/acceso minimo.
   La evidencia previa muestra FullControl efectivo en el sentido de ACE no
   InheritOnly de esos SIDs; NO demuestra AccessCheck sobre ningun token. No es
   el caso inocuo CreateDirectories aislado. Aun clasificando bit4, esos controles
   seguirian bloqueando. Final privado sigue owner U/ACE U unica protegida.
2. **Representacion/semantica**: collector:11-16 solo proyecta tipo Allow/Deny,
   rights, IsInherited, InheritanceFlags/PropagationFlags y protegido. No certifica
   tipos ACE brutos, flags/GUID de object-specific/callback ni completitud frente
   a formas no representadas. El validador:35-41 usa mascara especifica, sin
   mapping de genericos ni evaluacion completa de propagacion/AccessCheck.
   Su retorno por si solo NO acredita todos los casos ACL NTFS ni permite
   tratar metadata incompleta, object ACE o Deny complejo como prueba segura.
   No se implementa un AccessCheckEngine casero ni heuristica que les conceda PASS.

## Semantica respaldada (correccion de interpretacion, no de permisos)

- FILE_ADD_SUBDIRECTORY=4, sobre DIRECTORY, permite crear otro subdirectorio.
  Por SI SOLO no otorga DELETE, DELETE_CHILD, WRITE_DAC o WRITE_OWNER ni prueba
  poder reemplazar un componente existente. Su nombre FileSystemRights.AppendData
  corresponde al alias de FILE object; no define el significado para DIRECTORY.
- DELETE_CHILD=64 en el PADRE, DELETE en el propio componente y WRITE_DAC/
  WRITE_OWNER/owner ajeno siguen siendo amenazas a la cadena. Una DACL final
  protegida controla herencia, NO es una garantia contra borrado desde el padre.
- GENERIC_READ/WRITE/EXECUTE/ALL requieren mapping segun tipo de objeto. Por
  ejemplo GENERIC_WRITE=0x40000000 da cero con la mascara actual aunque mapea
  permisos especificos de escritura. Cero en la mascara NO es clasificacion segura.
  No se usa esto para inferir todos los permisos del usuario ni para aprobar SIDs.
- INHERIT_ONLY no controla acceso al objeto ACTUAL; OI/CI/NO_PROPAGATE, proteccion
  de cada hijo y generic mapping gobiernan descendientes. Proteger el endpoint
  no prueba que un componente intermedio no pueda eliminarse/sustituirse. No hay
  blanket-ignore ni se concluye inocuidad de la ACE previa 0xE0010000 por InheritOnly.
- SE_DACL_PROTECTED impide cambios por ACE heredables. No elimina permisos
  explicitos ni otorga confianza al owner ancestral. Mantener no-reparse,
  propietario final actual, DACL protegida y ACE final unica es obligatorio.
- Object-specific ACE incluye Flags/ObjectType/InheritedObjectType (GUID).
  Su aplicabilidad no se deduce de Allow y rights solos. Deny no cancela otra
  ACE por una resta simple de mascaras. AccessCheck requiere descriptor/token/
  mapping del objeto; NO fue ejecutado y no se promete EffectiveRights calculado.

## Fuentes Microsoft autoritativas leidas

1. Constantes FILE/DIRECTORY (4 y64):
   https://learn.microsoft.com/en-us/windows/win32/fileio/file-access-rights-constants
2. Mapping generico y descriptor del objeto:
   https://learn.microsoft.com/en-us/windows/win32/fileio/file-security-and-access-rights
3. INHERIT_ONLY/NO_PROPAGATE/tipos ACE:
   https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-ace_header
4. Herencia OI/CI, mapping por hijo y GUID:
   https://learn.microsoft.com/en-us/windows/win32/secauthz/ace-inheritance-rules
5. SE_DACL_PROTECTED:
   https://learn.microsoft.com/en-us/windows/win32/secauthz/security-descriptor-control
6. Flags/GUID object-specific:
   https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-access_allowed_object_ace
7. AccessCheck, token y GenericMapping:
   https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-accesscheck
8. Borrado/renombrado: DELETE propio O DELETE_CHILD en padre (File API):
   https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-deletefilew

## Cierre, no nueva cadena de verificaciones

**STOP sin heuristicas de aceptacion**. No se agrega confianza OS ni se altera
ninguna ACL para desbloquear. Este informe NO declara aprobado el algoritmo
actual para ACE no soportadas. La decision humana ancestral pendiente permanece;
no se sustituye por mas pruebas de durabilidad, otro host o otra capa de sistema.

Se agregaron solo regresiones en memoria al test ACL existente: CreateDirectories
aislado no se confunde con borrado/takeover y sigue conservadoramente rechazado;
generic-mask cero queda identificado como limitacion, NoPropagate/InheritOnly
no provocan bypass, DELETE_CHILD no se neutraliza con hijo protegido. Se mantienen
las25 anteriores de scopes/SID/final/errores. No nuevos ficheros fixture ni mkdir.

```powershell
node --check scripts/global-local-acl-policy.test.cjs
node node_modules/jest/bin/jest.js --config scripts/global-local-acl-policy.jest.config.cjs --runInBand --no-cache
```

Solo inspeccion manual EXISTENTE (desde Backend-SamProject), NO ejecutada aqui:

```powershell
node .\scripts\global-local-preflight.cjs metadata --expected-root '<RUTA_PRIVADA_LOCAL>' --expected-sid 'S-1-5-21-871035131-2588789623-1886727440-1001'
```

Sintaxis no acepta allowlist/config adicional. Con politica/metadata intactas se
espera ACL_REJECTED por SID no aprobado, no PASS. No ejecutar probe/E2E ni cambiar
controles en respuesta a ese rechazo. No hay build nuevo ni nueva politica activa.

Resultado de preparacion:31 tests PASS/1 suite (25 previos+6 de caracterizacion
semantica), sintaxis Node de preflight/test/config y AST PowerShell del collector
correctos. El collector NO se ejecuto. Ningun PASS de Jest acredita NTFS real,
AccessCheck, flags ausentes, custodia, fsync o reinicio privado. Sin TypeScript
modificado: no hizo falta typecheck/rebuild; ninguna generacion ni instalaciones.
