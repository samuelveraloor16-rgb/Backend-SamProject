import type { EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';
import { OrquestadorAsistente17A } from '../../aplicacion/asistente/orquestador-17a';
import { RegistroHerramientasAsistente } from '../../aplicacion/asistente/registro-herramientas-17a';
import { fallo } from '../../aplicacion/asistente/obtener-resumen-proyecto';
import {
  AdaptadorProveedorHttpB2,
  ErrorTransporteB2,
  type ConfiguracionProveedorHttpB2,
  type FronteraHttpB2,
  type PeticionHttpB2,
  type RespuestaHttpB2,
} from './adaptador-proveedor-http-b2';
import { serializarEntradaB2 } from './contrato-wire-ia-b2';

/**
 * Endurecimiento focal B2 (incremento posterior al bloque de 42 pruebas ya
 * aprobado). Cubre SOLO los dos huecos detectados por el orquestador:
 *   1) `serializarEntradaB2` debe aplicar la allowlist canónica de `schemas17A`
 *      y validar cada `resultados[].datos` antes de serializar.
 *   2) el plazo debe re-comprobarse con reloj monotónico tras serializar, tras
 *      `await` y tras parsear/traducir, sin depender de que dispare el timer.
 *
 * Sin red real: este spec usa únicamente la frontera en memoria. El servidor
 * HTTP de loopback 127.0.0.1 vive en el spec anterior y aquí no se repite.
 */

const PROYECTO = 'p_fixture_b2';

const estimacionValida = () => ({
  proyectoId: PROYECTO,
  calculadoEn: '2026-12-01T12:00:00.000Z',
  tareasRestantes: 4,
  estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' },
});

const listadoValido = () => ({
  datos: [],
  meta: { pagina: 1, tamanoPagina: 20, total: 0, totalPaginas: 0 },
});

const entrada = (
  resultados: Array<{ nombre: NombreTool17A; datos: unknown }> = [],
): EntradaProveedor17A => ({
  pregunta: '¿Cómo va el proyecto?',
  herramientas: schemas17A,
  resultados,
});

function objetoLibre(x: unknown): Record<string, unknown> {
  return x as Record<string, unknown>;
}

/** Clon mutable normal del JSON de `schemas17A` (sin tocar el original congelado). */
function clonLibreB2(): Record<string, unknown> {
  return JSON.parse(JSON.stringify(schemas17A)) as Record<string, unknown>;
}

function schemaConKeywordExtra(): Record<string, unknown> {
  const clon = clonLibreB2();
  const estimar = objetoLibre(clon.estimar_termino);
  const resultado = objetoLibre(estimar.resultado);
  const propiedades = objetoLibre(resultado.properties);
  propiedades.description = { type: 'string' };
  return clon;
}

function schemaConEnumInvertido(): Record<string, unknown> {
  const clon = clonLibreB2();
  const argumentos = objetoLibre(objetoLibre(clon.listar_tareas).argumentos);
  const estado = objetoLibre(objetoLibre(argumentos.properties).estado);
  estado.enum = [...(estado.enum as string[])].reverse();
  return clon;
}

function schemaConLimiteCambiado(): Record<string, unknown> {
  const clon = clonLibreB2();
  const argumentos = objetoLibre(objetoLibre(clon.listar_tareas).argumentos);
  const pageSize = objetoLibre(objetoLibre(argumentos.properties).pageSize);
  pageSize.maximum = 99;
  return clon;
}

/** Reordena claves de todos los objetos y conserva el orden de los arrays. */
function reordenarClavesB2(x: unknown): unknown {
  if (Array.isArray(x)) return x.map((v) => reordenarClavesB2(v));
  if (x !== null && typeof x === 'object') {
    const origen = x as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(origen).reverse()) out[k] = reordenarClavesB2(origen[k]);
    return out;
  }
  return x;
}

/* ------------------------------------------------------------------ */
/* Gap 1: allowlist canónica de schemas y datos de resultados          */
/* ------------------------------------------------------------------ */

describe('B2 endurecimiento — allowlist de herramientas y resultados', () => {
  test('rechaza herramientas vacías, omitidas o con tool adicional antes de serializar', () => {
    expect(() => serializarEntradaB2({ pregunta: 'x', herramientas: {}, resultados: [] })).toThrow();
    expect(() => serializarEntradaB2({ pregunta: 'x', resultados: [] })).toThrow();
    expect(() =>
      serializarEntradaB2({
        pregunta: 'x',
        herramientas: {
          ...schemas17A,
          crear_tarea: { argumentos: { type: 'null' }, resultado: { type: 'null' } },
        },
        resultados: [],
      }),
    ).toThrow();
  });

  test('rechaza schemas alterados (keyword extra, enum invertido, límite cambiado)', () => {
    for (const herramientas of [
      schemaConKeywordExtra(),
      schemaConEnumInvertido(),
      schemaConLimiteCambiado(),
    ]) {
      expect(() =>
        serializarEntradaB2({ pregunta: 'x', herramientas, resultados: [] }),
      ).toThrow();
    }
  });

  test('acepta herramientas canónicamente iguales con orden de claves distinto', () => {
    const herramientas = reordenarClavesB2(schemas17A);
    const texto = serializarEntradaB2({ pregunta: 'x', herramientas, resultados: [] });
    const cuerpo = JSON.parse(texto) as Record<string, unknown>;
    expect(Object.keys(cuerpo.herramientas as Record<string, unknown>)).toHaveLength(5);
    expect(texto).toContain('"tuple"');
  });

  test('rechaza resultados con campo extra/PII y con requerido faltante', () => {
    // Campo PII sintético en el nivel superior del resultado.
    expect(() =>
      serializarEntradaB2(
        entrada([
          {
            nombre: 'estimar_termino',
            datos: { ...estimacionValida(), correo: 'pii-sintetica@example.test' },
          },
        ]),
      ),
    ).toThrow();

    // Campo PII sintético anidado dentro de un objeto del resultado.
    expect(() =>
      serializarEntradaB2(
        entrada([
          {
            nombre: 'estimar_termino',
            datos: {
              ...estimacionValida(),
              estimacion: {
                disponible: false,
                motivo: 'COBERTURA_NO_ACREDITADA',
                correo: 'pii-sintetica@example.test',
              },
            },
          },
        ]),
      ),
    ).toThrow();

    // Campo requerido faltante.
    const sinRequerido = {
      proyectoId: PROYECTO,
      calculadoEn: '2026-12-01T12:00:00.000Z',
      estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' },
    };
    expect(() =>
      serializarEntradaB2(entrada([{ nombre: 'estimar_termino', datos: sinRequerido }])),
    ).toThrow();
  });

  test('acepta resultados válidos de estimar_termino y listar_tareas con forma exacta', () => {
    const texto = serializarEntradaB2(
      entrada([
        { nombre: 'estimar_termino', datos: estimacionValida() },
        { nombre: 'listar_tareas', datos: listadoValido() },
      ]),
    );
    const cuerpo = JSON.parse(texto) as Record<string, unknown>;
    const resultados = cuerpo.resultados as Array<Record<string, unknown>>;
    expect(resultados).toHaveLength(2);
    expect(Object.keys(resultados[0] ?? {})).toEqual(['nombre', 'datos']);
    expect(Object.keys(resultados[1] ?? {})).toEqual(['nombre', 'datos']);
  });
});

/* ------------------------------------------------------------------ */
/* Gap 2: plazo monotónico e insensible a bloqueo / respuesta síncrona  */
/* ------------------------------------------------------------------ */

function respuestaJson(cuerpo: string, estado = 200): RespuestaHttpB2 {
  return { estado, cabeceras: { 'content-type': 'application/json' }, cuerpo };
}

const sobreFinalValido = JSON.stringify({
  decision: { tipo: 'final', referencias: [{ resultado: 0, ruta: [] }] },
});

function fronteraMemoria(respuesta: RespuestaHttpB2) {
  const enviar = jest.fn(async (_peticion: PeticionHttpB2) => respuesta);
  return { frontera: { enviar } as FronteraHttpB2, enviar };
}

function crearAdaptador(
  frontera: FronteraHttpB2,
  sobrescritura: Partial<ConfiguracionProveedorHttpB2> = {},
): AdaptadorProveedorHttpB2 {
  return new AdaptadorProveedorHttpB2({
    frontera,
    urlBase: 'https://proveedor.invalido',
    ruta: '/decision',
    timeoutMs: 200,
    presupuestoMs: 1000,
    maxBytesRespuesta: 65536,
    reloj: () => 0,
    ...sobrescritura,
  });
}

/** Reloj guionado: devuelve los valores indicados y repite el último. */
function relojGuion(valores: readonly number[]): () => number {
  let indice = 0;
  return () => {
    const valor = valores[Math.min(indice, valores.length - 1)];
    indice += 1;
    return valor as number;
  };
}

describe('B2 endurecimiento — plazo monotónico y agotamiento', () => {
  test('reloj NaN o regresivo rechaza antes de llamar a la frontera', async () => {
    for (const reloj of [relojGuion([0, Number.NaN]), relojGuion([0, -1])]) {
      const { frontera, enviar } = fronteraMemoria(respuestaJson(sobreFinalValido));
      await expect(crearAdaptador(frontera, { reloj }).responder(entrada())).rejects.toBeInstanceOf(
        ErrorTransporteB2,
      );
      expect(enviar).not.toHaveBeenCalled();
    }
  });

  test('agota el presupuesto tras serializar y antes de enviar', async () => {
    const { frontera, enviar } = fronteraMemoria(respuestaJson(sobreFinalValido));
    const adaptador = crearAdaptador(frontera, {
      presupuestoMs: 100,
      timeoutMs: 50,
      // 1ª lectura inicio, 2ª comprobación de entrada, 3ª tras serializar.
      reloj: relojGuion([0, 0, 1000]),
    });
    await expect(adaptador.responder(entrada())).rejects.toBeInstanceOf(ErrorTransporteB2);
    expect(enviar).not.toHaveBeenCalled();
  });

  test('agota el presupuesto tras respuesta inmediata sin que dispare el temporizador', async () => {
    const { frontera, enviar } = fronteraMemoria(respuestaJson(sobreFinalValido));
    const adaptador = crearAdaptador(frontera, {
      presupuestoMs: 100,
      timeoutMs: 50,
      // inicio, entrada, tras serializar y tras el await (ya fuera de plazo).
      reloj: relojGuion([0, 0, 0, 900]),
    });
    await expect(adaptador.responder(entrada())).rejects.toBeInstanceOf(ErrorTransporteB2);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  test('agota el presupuesto tras parsear/traducir y no publica la decisión', async () => {
    const { frontera, enviar } = fronteraMemoria(respuestaJson(sobreFinalValido));
    const adaptador = crearAdaptador(frontera, {
      presupuestoMs: 100,
      timeoutMs: 50,
      // inicio, entrada, serializar, await y traducción (esta última agota).
      reloj: relojGuion([0, 0, 0, 0, 400]),
    });
    await expect(adaptador.responder(entrada())).rejects.toBeInstanceOf(ErrorTransporteB2);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  test('dos llamadas comparten el presupuesto de la misma operación', async () => {
    let ahora = 0;
    const { frontera, enviar } = fronteraMemoria(respuestaJson(sobreFinalValido));
    const adaptador = crearAdaptador(frontera, {
      presupuestoMs: 100,
      timeoutMs: 50,
      reloj: () => ahora,
    });
    const primera = await adaptador.responder(entrada());
    expect(primera).toMatchObject({ tipo: 'final' });

    ahora = 150;
    await expect(adaptador.responder(entrada())).rejects.toBeInstanceOf(ErrorTransporteB2);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  test('payload fuera de allowlist rechaza en el adaptador sin llamar a la frontera', async () => {
    const { frontera, enviar } = fronteraMemoria(respuestaJson(sobreFinalValido));
    const adaptador = crearAdaptador(frontera);

    const sinHerramientas = { pregunta: 'x', herramientas: {}, resultados: [] } as unknown as
      EntradaProveedor17A;
    await expect(adaptador.responder(sinHerramientas)).rejects.toBeInstanceOf(ErrorTransporteB2);

    const conPii = {
      pregunta: 'x',
      herramientas: schemas17A,
      resultados: [
        {
          nombre: 'estimar_termino',
          datos: { ...estimacionValida(), correo: 'pii-sintetica@example.test' },
        },
      ],
    } as unknown as EntradaProveedor17A;
    await expect(adaptador.responder(conPii)).rejects.toBeInstanceOf(ErrorTransporteB2);

    expect(enviar).not.toHaveBeenCalled();
  });
});

/* ------------------------------------------------------------------ */
/* Integración focal con el orquestador 17A ORIGINAL (sin BD/cuota)     */
/* ------------------------------------------------------------------ */

function crearEscenario17A(
  frontera: FronteraHttpB2,
  datosHerramienta: unknown,
  opciones: { reloj?: () => number; presupuestoMs?: number; timeoutMs?: number } = {},
) {
  const adaptador = crearAdaptador(frontera, {
    timeoutMs: opciones.timeoutMs ?? 500,
    presupuestoMs: opciones.presupuestoMs ?? 5000,
    reloj: opciones.reloj ?? (() => 0),
  });
  const herramientas = {
    ejecutar: jest.fn(async (_nombre: NombreTool17A, _argumentos: unknown) => ({
      ok: true as const,
      datos: {
        datos: datosHerramienta,
        verificarActual: async () => ({ ok: true as const, datos: true as const }),
      },
    })),
  };
  const asistente = new OrquestadorAsistente17A(
    adaptador,
    () => ({
      registro: new RegistroHerramientasAsistente(herramientas, PROYECTO),
      verificarActual: async () => ({ ok: true as const, datos: true as const }),
    }),
    { maxIteraciones: 3, deadlineTotalMs: 15000 },
  );
  return { asistente, enviarHerramienta: herramientas.ejecutar };
}

describe('B2 endurecimiento — integración focal con 17A original', () => {
  test('sobre de modelo con final sin referencias => VALIDACION', async () => {
    const { frontera } = fronteraMemoria(
      respuestaJson(JSON.stringify({ decision: { tipo: 'final', referencias: [] } })),
    );
    const { asistente, enviarHerramienta } = crearEscenario17A(frontera, estimacionValida());
    expect(await asistente.ejecutar('¿Cómo va?')).toEqual(fallo('VALIDACION'));
    expect(enviarHerramienta).not.toHaveBeenCalled();
  });

  test('plazo agotado antes de enviar => NO_DISPONIBLE sin tocar la frontera', async () => {
    const { frontera, enviar } = fronteraMemoria(
      respuestaJson(
        JSON.stringify({
          decision: {
            tipo: 'herramienta',
            nombre: 'estimar_termino',
            argumentos: { proyectoId: PROYECTO },
          },
        }),
      ),
    );
    const { asistente, enviarHerramienta } = crearEscenario17A(frontera, estimacionValida(), {
      reloj: relojGuion([0, 1000]),
      presupuestoMs: 100,
      timeoutMs: 50,
    });
    expect(await asistente.ejecutar('¿Cómo va?')).toEqual(fallo('NO_DISPONIBLE'));
    expect(enviar).not.toHaveBeenCalled();
    expect(enviarHerramienta).not.toHaveBeenCalled();
  });
});
