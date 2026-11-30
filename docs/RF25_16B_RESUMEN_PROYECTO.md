# RF25 — 16B: obtener_resumen_proyecto interno

Implementado exclusivamente el resumen autorizado por `CONTRATO_API.md` v1.15.16A.1 §17.3.1. Contrato **sin modificaciones**: no se detectó incompatibilidad. Su rótulo documental «no implementado» describe 16A.1; este informe registra el código 16B sin alterar la ratificación. Sin nuevas rutas, controladores, proveedores de chat, registro público de herramientas ni cambios de AppModule/DI. No constituye activación HTTP ni aceptación de fases anteriores.

## Archivos exactos

Modificados:
- `src/dominio/puertos/metricas.repository.ts`: proyección opcional `RESUMEN_ASISTENTE`.
- `src/aplicacion/metricas/metricas.service.ts`: cálculo RF22 compartido privado; nueva proyección interna sin segunda fórmula.
- `src/infraestructura/repositorios/prisma-metricas.repository.ts`: fechas y miembros en la transacción RepeatableRead existente; selección básica RF22/RF23 conservada.

Nuevos:
- `src/dominio/puertos/resumen-proyecto-asistente.port.ts`: identidad de servidor y acceso actual de lectura.
- `src/aplicacion/asistente/obtener-resumen-proyecto.ts`: ejecutor, tipos y wrapper ratificados.
- `src/infraestructura/seguridad/jwt-identidad-asistente.ts`: credencial ligada por servidor, JWT verificado en cada guarda y consulta actual de tokenVersion/existencia mediante repositorio de usuarios existente.
- `src/infraestructura/repositorios/prisma-acceso-resumen-proyecto.ts`: acceso/flag desde Prisma raíz, no desde la transacción de datos.
- `src/infraestructura/repositorios/error-lectura-asistente.ts`: traducción de indisponibilidad Prisma conocida; sin logs/detalles crudos.
- `src/aplicacion/asistente/obtener-resumen-proyecto.spec.ts`.
- `src/infraestructura/seguridad/jwt-identidad-asistente.spec.ts`.
- `src/infraestructura/repositorios/prisma-resumen-proyecto-asistente.spec.ts`.
- `docs/RF25_16B_RESUMEN_PROYECTO.md` (este informe).

## Semántica y límites

- `ejecutar` recibe únicamente el objeto estricto `{proyectoId}`: rechaza extras, null, tipos incorrectos, ID vacío/blanco y propiedades accesoras. ID opaco sin UUID obligatorio ni nueva regla de formato/longitud; no normaliza el identificador. El contexto autenticador no forma parte de los argumentos. Composición exclusivamente interna mediante puertos y adaptadores, no habilitada en Nest.
- Orden: validar argumentos → JWT/existencia/tokenVersion actuales → visibilidad/membresía actual y asistenteActivo → proyección única → preparar serialización → JWT/existencia/tokenVersion actuales otra vez → visibilidad/membresía/espacio/flag actuales otra vez → entregar todo o error. La identidad del segundo control debe ser la misma. Un cambio de espacio respecto al inicial o al snapshot falla cerrado.
- La guarda final usa lecturas independientes fuera de RepeatableRead, **no** el snapshot/caché de datos. Solo autoriza o descarta: no reemplaza fechas, miembros, cifras ni corte. No promete retirada ni cancelación retroactiva tras los controles finales; tampoco prueba linealizabilidad entre lecturas distintas.
- Fechas reales nullable, miembros completos de ProyectoMiembro intersectados con Membresia vigente del espacio mediante filtro de lectura, sin `take` ni sustitución por todo el espacio. Únicamente `{id,nombre}`. ADMINISTRADOR/MIEMBRO pueden consultar sin ProyectoMiembro del consultante; no se excluyen archivados/Bandeja.
- Cifras del mismo MetricasService y del mismo snapshot/corte BD: sin cálculo en ejecutor/modelo/cliente. Única transformación pública de métricas: serializar `calculadoEn` a ISO UTC. Pendientes, trabajoPendiente, RF11/RF15 y wire RF22 preservados. Ritmo sigue `{disponible:false,motivo:'COBERTURA_NO_ACREDITADA'}`; ninguna estimación ni cero ficticio.
- Wrapper `{ok:true,datos}` / `{ok:false,error:{tipo,mensaje}}`; categorías VALIDACION, NO_AUTENTICADO, NO_ENCONTRADO, NO_PERMITIDO, NO_DISPONIBLE e INTERNO. Ajeno/inexistente/eliminado indistinguibles. Flag desactivado solo se informa tras visibilidad. Fallo de consulta no se convierte en null, lista vacía o ceros; ninguna respuesta parcial ni SQL/stack.
- Cero escrituras de aplicación: sin marcadores, contadores, eventos, almacenamiento, SQL de escritura ni locks persistentes. Sin migraciones, instalaciones, configuración, PG, fixtures reales, Git de escritura, cambios de clientes o módulo 15; cargas LISTO2D y physical-delete OFF sin intervención.

## Verificación ejecutada

Desde `Backend-SamProject/`, directamente con Node, sin npm test/pretest/ensure-pg:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node node_modules/eslint/bin/eslint.js "src/**/*.ts" eslint.config.mjs --no-error-on-unmatched-pattern
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/aplicacion/asistente/obtener-resumen-proyecto.spec.ts src/infraestructura/repositorios/prisma-resumen-proyecto-asistente.spec.ts src/infraestructura/seguridad/jwt-identidad-asistente.spec.ts src/infraestructura/repositorios/prisma-metricas.repository.spec.ts src/interfaces/http/metricas.spec.ts
node --experimental-vm-modules node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/interfaces/http/reportes.spec.ts
```

Resultado final: **typecheck OK; lint 0 errores, 7 warnings en archivos RF20 no modificados** (`rf20.comentarios.spec.ts`: 6; `rf20.persistence.spec.ts`: 1). **5 suites / 96 tests OK**: 68 nuevos (44 ejecutor/compatibilidad RF23 con renderer doble, 13 adaptadores/composición, 11 identidad JWT) y 28 existentes RF22/repositorio/HTTP. Se cubren guardas inicial/final, cambios asíncronos durante consulta, revocación/tokenVersion/cuenta eliminada, acceso/flag/espacio, metadatos/corte, intersección/minimización, literalidad de cifras, error sin payload y ausencia de fallback.

El intento inicial añadiendo `src/interfaces/http/reportes.spec.ts` sin flag ESM **no pudo arrancar esa suite** por `fontkit` ESM/CommonJS al importar pdfmake. La memoria previa RF23 #154 documenta el requisito de `--experimental-vm-modules`: se repitió solo esa suite con dicho flag Node, sin cambiar configuración/dependencias, y pasó **1 suite / 31 tests** HTTP/PDF/CSV. El caso de uso y payload también se comprobaron con renderer doble en la nueva prueba focal. Evidencia final conjunta de los dos comandos focales: **6 suites / 127 tests OK** (68 nuevos + 59 existentes), no una suite global. En los ciclos iniciales se corrigieron un matcher inexistente y el formateo de un caso Jest con getter; no quedan fallos 16B en la ejecución final. Totales de invocaciones durante el bloque: typecheck 4, lint 2, Jest focal 5 (las tres últimas, 96/96, 96/96 y 31/31).

**Límite de evidencia:** JWT firma/expiración se ejecutan realmente; repositorios, intersección y concurrencia usan dobles. Predicados Prisma, aislamiento, reloj BD y carreras SQL **no están probados contra PostgreSQL**. Los dobles no acreditan las garantías físicas de transacción/joins ni una revocación retroactiva. No se ejecutó suite global ni se abrió BD.

## Pendiente / siguiente candidato (no implementado)

Permanecen sin ejecutor `listar_tareas`, `proximos_vencimientos`, `carga_por_persona`, `estimar_termino`, con P1–P6 aplicables pendientes. Sin proveedor IA, chat, cuotas/conversaciones ni estimación disponible. Antes de cualquier exposición se requiere autorización separada de integración y evidencia SQL real. Próximo candidato funcional: **ratificación contractual de listar_tareas (scope, filtros, población, orden/paginación y guardas; P1/P2/P3/P5)**, únicamente tras decisión explícita; no se adelantó su implementación.
