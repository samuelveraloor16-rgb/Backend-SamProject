# RF28 — Verificador puro de cobertura (2026-11-30)

## Alcance y compatibilidad real

Leídos AGENTS.md, DERCAS_SamProject_Movil.docx completo, ADICENDUM v1.2,
CONTRATO_API §12–14, §17.3.5 y §20; memorias contexto-general (#13),
adminweb-scope (#15), cobertura-promedio (#152) y propuesta de emisor (#254).
La propuesta #254 es contexto, NO aprobación del emisor.

Compatible con §14.2 y `calcularRitmoSemanal` en `ritmo-semanal.ts`: ambos
exigen existencia desde inicio y contención de toda semana por UN intervalo.
El adaptador actual sigue sin evidencia y RF22/16F permanecen fail-closed.
No se modifica ni importa el cálculo RF22 existente. No hay integración,
endpoint nuevo, DI, emisor, almacenamiento, SQL, migración, red ni reloj ambiental.
P6, 16F, 17A/B/C, módulo15 y clientes permanecen intactos.

Ratificación LIMITADA autorizada para este bloque: D-EV01 épocas explícitas
como entrada sintética (NO tabla ni emisor); D-EV05 creación real backend del
proyecto (NO fechaFin/fechaInicio opcional ni primer evento/migración);
D-EV06 semanas completas lunes-lunes UTC por único intervalo sin fusión;
D-EV07 auditoría general NO evidencia; D-EV08 estimaciones OFF.
D-EV02 escritor BD, D-EV03 interrupciones y D-EV04 confianza continúan
PENDIENTES NO aprobadas. Este módulo no las resuelve.

## Interfaz interna y política mínima no operativa

`verificarCoberturaHistorica(entrada: unknown)` recibe exactamente:

```ts
{ epocas: Array<{desde: string; hasta: string}>,
  proyectoCreadoEn: string, corteUtc: string }
```

Instantes ISO UTC canónicos `YYYY-MM-DDTHH:mm:ss.sssZ`, calendario válido.
La procedencia/acreditación de épocas y creación real es SUPUESTO sintético
del llamador de pruebas, no algo comprobado operacionalmente aquí. La función
solo verifica estructura y relaciones temporales. No es entrada HTTP/modelo.

Devuelve copias `intervalos` sin fusionar ni reordenar y cuatro `semanas`
cronológicas `{desde,hasta,verificada}`, más creación y corte explícitos.
Semanas [lunes,lunes), última termina en lunes de la semana del corte;
actual excluida incluso lunes exacto. Verificada exige creación <= inicio y
contención completa en un único intervalo. No recupera semanas más antiguas.

Rechaza con TypeError genérico: campos adicionales/faltantes, símbolos,
accessors, objetos no plain (se admiten prototipos Object/null), arrays dispersos
o enriquecidos, proxies incluidos revocados, fechas inválidas/NaN/no canónicas,
desde >= hasta, hasta > corte, creación > corte y solapamientos/duplicados.
`hasta:null` se RECHAZA: nunca se sustituye por corte ni se infiere continuidad.
Épocas futuras se rechazan enteras: no se truncan ni fabrican límites.
Adyacentes son válidas pero NO se unen. Épocas globales anteriores a creación
son válidas; se aplica existencia a cada semana, no una exigencia nueva sobre
el inicio global del historial. Creación igual al corte es válida, sin semanas
verificadas. Ventana debe ser representable con el mismo formato ISO.

`node:util.types.isProxy` detecta proxies antes de reflexión: sin ejecutar traps
ni filtrar sus errores. No hay efectos externos; entradas congeladas válidas.

No recibe eventos: NO devuelve conteos, no fabrica cero ni promedio ni
`disponible:true`. Solo cobertura válida permite que un FUTURO lector interprete
ausencia de eventos como cero, después de leer eventos con las garantías del
contrato; una marca verificada aquí no demuestra ausencia de eventos.

## Archivos nuevos (únicos cambios de este bloque)

- `src/dominio/metricas/verificar-cobertura-historica.ts`
- `src/dominio/metricas/verificar-cobertura-historica.spec.ts`
- `docs/RF28_VERIFICADOR_COBERTURA_PURO.md` (este informe)

## Verificación directa

Desde Backend-SamProject, ejecución final:

```text
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js src/dominio/metricas/verificar-cobertura-historica.ts src/dominio/metricas/verificar-cobertura-historica.spec.ts
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/dominio/metricas/verificar-cobertura-historica.spec.ts
```

Resultado final: tsc exit0; eslint exit0 sin diagnósticos; Jest 1 suite,
41/41 pruebas PASS. Intentos previos detectaron accesos indexados posiblemente
undefined y tipado de tabla Jest; corregidos exclusivamente en estos archivos.
Pruebas: lunes exacto/domingo, corte intrasemanal, gaps, adyacencia, solapamiento,
abiertos/futuros/invertidos/vacíos, creación reciente, elegibilidad sin conteos,
mes/año/bisiesto, validación estricta anidada, accessors/proxies y frozen input.
No npm lifecycle, PostgreSQL, instalación, suite global ni Git.

## Delta documental mínimo recomendado al orquestador (NO aplicado)

> D-EV01/05/06/07/08 ratificadas SOLO para verificador puro sintético:
> épocas explícitas cerradas sin fusión, creación real backend y corte UTC
> explícitos; últimas cuatro semanas cerradas completas verificadas por un
> único intervalo y existencia desde inicio. Abiertos, futuros y solapamientos
> se rechazan sin truncación. No emite evidencia operativa ni cuenta eventos;
> auditoría general no acredita cobertura. D-EV02/03/04 pendientes no aprobadas.
> RF22 y 16F siguen fail-closed; estimaciones OFF y sin integraciones.

No se editan CONTRATO_API, ESTADO ni DECISIONES. Entregado y detenido.
