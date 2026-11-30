# RF28 — P6, núcleo de dominio puro

Fecha: 2026-11-30. Implementación **interna aislada**, autorizada separadamente después de ratificar CONTRATO_API §20 v1.19.P6-R. No acredita cobertura histórica ni completa RF28/Fase4 como producto.

## Archivos nuevos (únicos cambios de esta entrega)

- `src/dominio/metricas/estimacion-p6.ts`
- `src/dominio/metricas/estimacion-p6.spec.ts`
- `docs/RF28_P6_DOMINIO_PURO.md`

Lecturas previas: AGENTS.md, DERCAS DOCX completo mediante extracción XML de solo lectura, adicendum v1.2, §20, DECISIONES/ESTADO y memoria P6 #251 completa. Prevalece §20: no existe regla adicional `F_d<H` (la frase histórica contraria en Learned de #251 no se aplica).

## Interfaz y límites semánticos

`calcularEstimacionP6(entrada: unknown): ResultadoEstimacionP6` recibe exactamente:

```ts
{
  coberturaAcreditada: boolean;
  semanasVerificadas: number;
  finalizacionesContablesPorSemana: readonly number[];
  tareasRestantes: number;
  fechaFin: string | null;
  calculadoEn: string;
}
```

El booleano es **dato explícito para cálculo sintético**, no evidencia, certificado ni emisor productivo. Las semanas ya vienen verificadas; no se infieren desde fechas ni se reconstruyen eventos/ventanas. `n=0/1` es válido y produce insuficiencia; `n=2/3/4` permite calcular. Cantidad y longitud deben coincidir. No requiere ni acepta `proyectoId`: identidad/autorización/obtención de datos quedan fuera del cálculo. `tareasRestantes` y `calculadoEn` se copian, no se recalculan desde tareas/RF22.

La salida copia corte y trabajo restante, e incluye la unión discriminada `estimacion`. Omite `ritmo` por cobertura/semanas; con cobertura y `n≥2` incluye ritmo disponible (incluso cero). No expone campos de fecha cuando la estimación está bloqueada. No hay BigInt ni Date en la salida JSON.

Precedencia **tras validar toda la entrada**: cobertura → mínimo de semanas → T=0 → R=0 → fórmula. T=0 devuelve punto/mejor/peor en H y categoría null aun con R=0. Con T>0 y R=0 devuelve RITMO_CERO/ritmo cero. Semana verificada cero es válida; abre peor=null si hay trabajo. Sin fechaFin la categoría es null. Con fechaFin se compara peor contra F y F+7 días, incluso si F es anterior a H. No se añade motivo de negocio.

Ritmo: suma entera exacta interna convertida a Number y dividida por n (IEEE754, sin redondeo de negocio). Techos **todos** por cociente y resto BigInt: `7*T*n/suma`, `7*T/max`, `7*T/min`. Ningún intermedio entero se calcula como Number inseguro, ningún epsilon. Calendario UTC, días naturales; no hora local/DST. La clasificación compara milisegundos enteros BigInt.

## Validación y pureza

- Raíz plain record con prototipo Object.prototype o null; claves propias exactas mediante Reflect.ownKeys/descriptores. Rechaza símbolos, campos desconocidos/faltantes, accesores y prototipos ajenos. No invoca getters.
- Arrays ordinarios con Array.prototype, densos, sin claves extra/símbolos/accesores, exactamente n posiciones. Se copian antes del negocio; acepta arrays/records congelados.
- Enteros Number seguros no negativos; rechaza NaN, infinitos, fracciones, coerción de strings y valores de otros tipos. n máximo 4.
- `calculadoEn`: `YYYY-MM-DDTHH:mm:ss[.S|.SS|.SSS]Z`, UTC Z obligatorio, segundos obligatorios. `fechaFin`: mismo formato o `YYYY-MM-DD`, o null. Años de cuatro dígitos, incluido 0000. Rechaza offsets, hora sin zona, 24:00, leap seconds, precisión fraccionaria mayor a milisegundos, rollover/días imposibles y objetos Date. Es coherente con timestamps ISO Z/corte UTC y fechas calendario del contrato. La salida conserva literalmente calculadoEn, sin normalizarlo.
- Validación calendárica por round-trip; nunca Date.now ni constructor Date sin argumento. Overflow TimeClip o resultado no expresable en YYYY-MM-DD falla cerrado, no trunca años extendidos ni inventa fecha.
- Error de validación/rango: `Error('Entrada P6 no válida')` fijo, siguiendo la convención de función pura `ventanaVencimientos` (Error ante corte inválido). No se agrega motivo HTTP ni de negocio, ni se altera contrato. Excepciones de reflexión, incluidos proxies revocados/hostiles, se normalizan con ese mensaje y sin causa externa. No se certifica que un Proxy no ejecute sus propias trampas de reflexión.
- Sin imports de producción, dependencias, servicios, Prisma, FS, red, HTTP, IA, reloj ambiental, entorno ni efectos externos. No muta entradas ni conserva/reexpone referencias mutables de ellas. Cada salida contiene objetos nuevos.

## Verificaciones autorizadas

Directorio: `Backend-SamProject`. Leídos package.json, tsconfig.json, jest.config.js, eslint.config.mjs y existencia/cabeceras de los tres CLI antes de ejecutar. Ningún lifecycle npm: no se ejecutó ensure-pg/pretest/predev.

Comandos exactos de validación (primera pasada, los tres correctos; Jest 99/99, 1 suite, 13.749 s; tsc/lint sin diagnósticos):

```powershell
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/dominio/metricas/estimacion-p6.spec.ts
node node_modules/eslint/bin/eslint.js src/dominio/metricas/estimacion-p6.ts src/dominio/metricas/estimacion-p6.spec.ts
```

Repetición final sin cambios de código, con medición explícita; comandos PowerShell exactos:

```powershell
$timer = [Diagnostics.Stopwatch]::StartNew(); node node_modules/typescript/bin/tsc --noEmit --incremental false; $code = $LASTEXITCODE; $timer.Stop(); Write-Output "TSC exit=$code elapsed_ms=$($timer.ElapsedMilliseconds)"; exit $code
$timer = [Diagnostics.Stopwatch]::StartNew(); node node_modules/jest/bin/jest.js --runInBand --runTestsByPath src/dominio/metricas/estimacion-p6.spec.ts; $code = $LASTEXITCODE; $timer.Stop(); Write-Output "JEST exit=$code elapsed_ms=$($timer.ElapsedMilliseconds)"; exit $code
$timer = [Diagnostics.Stopwatch]::StartNew(); node node_modules/eslint/bin/eslint.js src/dominio/metricas/estimacion-p6.ts src/dominio/metricas/estimacion-p6.spec.ts; $code = $LASTEXITCODE; $timer.Stop(); Write-Output "ESLINT exit=$code elapsed_ms=$($timer.ElapsedMilliseconds)"; exit $code
```

Salidas finales:

```text
TSC exit=0 elapsed_ms=12114

Test Suites: 1 passed, 1 total
Tests:       99 passed, 99 total
Snapshots:   0 total
Time:        8.106 s, estimated 14 s
Ran all test suites within paths "src/dominio/metricas/estimacion-p6.spec.ts".
JEST exit=0 elapsed_ms=8830

ESLINT exit=0 elapsed_ms=3342
```

Verificaciones finales: 24.286 s de pared acumulados. No suites anteriores/globales; solo typecheck de proyecto autorizado. 99 pruebas distintas: gates, n=0..4, T0/R0, semanas cero, rango abierto/punto/extremos, fracciones/techos, umbrales F/F+7/F+8, F pasada ajustado/riesgo, sin F, calendario/mes/año/bisiesto/medianoche/DST UTC, intermedios exactos enormes y overflow fail-closed, validación antes de precedencia, shapes hostiles, frozen input/sin alias, determinismo y ausencia de llamadas a reloj/random/mutadores locales.

## Compatibilidad y pendientes

**Ningún endpoint nuevo o modificado.** No se importó esta función en consumidores existentes ni se habilitó una rama disponible en respuestas reales. 16F sigue COBERTURA_NO_ACREDITADA. RF22, 16F,17A/B/C, módulo15/19, contrato ratificado, AppModule/main/config/deps/clientes, DECISIONES y ESTADO no se editaron. Sin Git, PostgreSQL, migraciones, instalaciones ni IA real. Pruebas exclusivamente sintéticas: **sin cobertura acreditada productiva**. Emisor de evidencia, integración/activación y aceptación de producto siguen pendientes de autorización separada.
