# Fase 4: secuencia local y admisión remota — 2026-12-10

## Defecto general comprobado y corrección limitada

`componer-frontera-groq.ts` construía `PrismaPresupuestoLocal` antes de la autenticación/selección local. Su constructor valida límites remotos. Un servidor fixture con configuración remota no utilizable reproducía **HTTP500 para una directa**, sin ejecutar la ruta local. Esto es una dependencia estructural indebida, **no la causa acreditada del incidente Android**: las trazas históricas sí superaron esa construcción.

La instancia remota ahora se construye de forma diferida, por petición, exclusivamente al reservar en la rama remota. Las directas conservan JWT, acceso/espacio/flag, consentimiento/versionado/bloqueo, cuota diaria compartida y throttler. No construyen presupuesto remoto, leen clave, tokenizan ni reservan tokens. La rama compleja conserva todos los gates y falla cerrada. No cambia la gramática, el modelo, las referencias, los límites, la política incierta ni las transacciones productivas.

El registro opt-in y el preflight del host siguen exigiendo la configuración aprobada al arrancar. Esta corrección desacopla la operación local por petición, no crea un servidor alternativo ni habilita registro sin autorización.

## Nota de publicación

Versión pública de documentación técnica histórica. Se omiten secciones de ejecución, custodia y diagnóstico del entorno local; los originales se conservan exclusivamente en el repositorio local. Esta publicación no ejecuta ni acredita nueva QA, despliegue o entrega externa. No habilita gates ni cambia el alcance funcional; el asistente sigue siendo de solo lectura y su aceptación integral permanece pendiente.
