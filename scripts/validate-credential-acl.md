# Validador aislado de custodia

El predicado que produjo `Credential ACL mismatch` fue efímero (stdin de Node/PowerShell); no existe un archivo de aquella ejecución que pueda parchearse retroactivamente. Los validadores independientes del sandbox y el supervisor LAN no se modifican.

`validate-credential-acl.cjs` exporta la política pura `validateMetadata` y el control `checkCredentialAcl`. La CLI futura es `node scripts/validate-credential-acl.cjs`: consulta exclusivamente metadatos mediante `collect-credential-acl.ps1`, no lee contenido ni prueba credenciales. En esta tarea NO se ejecutó la CLI contra archivos privados.

Solo admite la ruta fija `private/credentials.json` del sandbox `.expo-go-sandbox-b679e217`, cadena canónica completa sin reparse points, propietario usuario actual por SID y una única ACE Allow FullControl del mismo SID. El directorio privado debe estar protegido, con ACE explícita ObjectInherit/ContainerInherit y sin flags de propagación. El archivo puede estar protegido con ACE explícita, o heredar exclusivamente esa ACE efectiva desde el padre inmediato verificado (flags de archivo normalizados a cero). Se rechazan datos ausentes, errores OS, denies, reglas adicionales y derechos/flags distintos. SYSTEM y Administradores, aunque admitidos en el predicado efímero, NO se permiten: la autorización actual exige usuario único.

La política requiere metadatos del recolector OS confiable; no acepta JSON de credenciales ni demuestra seguridad de snapshots aportados por terceros. No es un evaluador general de ACL de Windows: admite únicamente esta forma estricta, sin grupos ni ACE ambiguas. Una comprobación es puntual y no impide cambios posteriores (TOCTOU); un futuro control deberá volver a comprobar la custodia inmediatamente antes de cualquier acceso autorizado y detenerse ante cambios. No integra ni habilita automáticamente restauraciones, SQL, lectura de credenciales o servicios.

Pruebas focales, sin `npm test` ni su hook PostgreSQL:
```
node node_modules/jest/bin/jest.js --config scripts/credential-acl.jest.config.cjs --runInBand --no-cache
node --check scripts/validate-credential-acl.cjs
node --check scripts/validate-credential-acl.test.cjs
```
