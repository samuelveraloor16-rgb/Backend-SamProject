import { createServer, request, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { leerRespuestaLimitadaB2 } from './limitador-lectura-http-b2';

import {
  AdaptadorProveedorHttpB2,
  ErrorConfiguracionB2,
  ErrorTransporteB2,
  type ConfiguracionProveedorHttpB2,
  type FronteraHttpB2,
  type PeticionHttpB2,
  type RespuestaHttpB2,
} from './adaptador-proveedor-http-b2';
import {
  NOMBRES_HERRAMIENTA_B2,
  VERSION_CONTRATO_B2,
  parsearRespuestaB2,
  serializarEntradaB2,
} from './contrato-wire-ia-b2';
import type { EntradaProveedor17A } from '../../dominio/puertos/proveedor-ia-17a.port';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { schemas17A } from '../../aplicacion/asistente/schemas-17a';
import { OrquestadorAsistente17A } from '../../aplicacion/asistente/orquestador-17a';
import { RegistroHerramientasAsistente } from '../../aplicacion/asistente/registro-herramientas-17a';
import { fallo } from '../../aplicacion/asistente/obtener-resumen-proyecto';

const PROYECTO = 'p_fixture_b2';

const estimacionFixture = () => ({
  proyectoId: PROYECTO,
  calculadoEn: '2026-12-01T12:00:00.000Z',
  tareasRestantes: 19,
  estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' },
});

const listadoFixture = () => ({
  datos: [],
  meta: { pagina: 1, tamanoPagina: 20, total: 0, totalPaginas: 0 },
});

function datosDe(nombre: NombreTool17A): unknown {
  if (nombre === 'estimar_termino') return estimacionFixture();
  if (nombre === 'listar_tareas') return listadoFixture();
  throw new Error('fixture no previsto');
}

const entradaBase = (
  resultados: Array<{ nombre: NombreTool17A; datos: unknown }> = [],
): EntradaProveedor17A => ({
  pregunta: '¿Cuánto falta?',
  herramientas: schemas17A,
  resultados,
});

const sobreHerramienta = (nombre: string, argumentos: unknown = { proyectoId: PROYECTO }) =>
  JSON.stringify({ decision: { tipo: 'herramienta', nombre, argumentos } });

const sobreFinal = (
  referencias: Array<{ resultado: number; ruta: Array<string | number> }> = [
    { resultado: 0, ruta: ['tareasRestantes'] },
  ],
) => JSON.stringify({ decision: { tipo: 'final', referencias } });

function respuestaJson(cuerpo: string, estado = 200): RespuestaHttpB2 {
  return { estado, cabeceras: { 'content-type': 'application/json' }, cuerpo };
}

function fronteraMemoria(guion: (peticion: PeticionHttpB2, indice: number) => Promise<RespuestaHttpB2>) {
  const peticiones: PeticionHttpB2[] = [];
  const enviar = jest.fn(async (peticion: PeticionHttpB2) => {
    peticiones.push(peticion);
    return guion(peticion, peticiones.length - 1);
  });
  return { frontera: { enviar } as FronteraHttpB2, enviar, peticiones };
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

/* ------------------------------------------------------------------ */
/* Servidor HTTP falso SOLO de prueba en 127.0.0.1: puerto efímero.     */
/* No es listener productivo: el adaptador nunca abre sockets.          */
/* ------------------------------------------------------------------ */

interface ComportamientoServidorB2 {
  estado: number;
  cuerpo: string;
  tipoContenido?: string;
  retrasoMs?: number;
}

let servidorBucleLocal: ReturnType<typeof createServer> | undefined;
let urlBaseBucleLocal = '';
let comportamiento: ComportamientoServidorB2 = { estado: 200, cuerpo: '{}' };
let peticiones = 0;
let cabecerasRecibidas: IncomingHttpHeaders[] = [];
let cuerposRecibidos: string[] = [];

const fronteraNodeHttp = (maxBytes: number): FronteraHttpB2 => ({
  enviar(peticion) {
    return new Promise<RespuestaHttpB2>((resolver, rechazar) => {
      const url = new URL(peticion.url);
      const solicitud = request(
        {
          hostname: url.hostname,
          port: url.port,
          path: `${url.pathname}${url.search}`,
          method: peticion.metodo,
          headers: { ...peticion.cabeceras },
        },
        (respuesta) => {
          leerRespuestaLimitadaB2(respuesta, solicitud, peticion.senal, maxBytes).then(
            (cuerpo) => resolver({
              estado: respuesta.statusCode ?? 0,
              cabeceras: respuesta.headers,
              cuerpo,
            }),
            rechazar,
          );
        },
      );
      const abortar = () => {
        solicitud.destroy();
        rechazar(new ErrorTransporteB2());
      };
      const fallar = () => rechazar(new ErrorTransporteB2());
      const limpiar = () => {
        peticion.senal.removeEventListener('abort', abortar);
        solicitud.removeListener('error', fallar);
      };
      solicitud.on('error', fallar);
      solicitud.once('close', limpiar);
      peticion.senal.addEventListener('abort', abortar, { once: true });
      if (peticion.senal.aborted) abortar();
      solicitud.end(peticion.cuerpo);
    });
  },
});

beforeAll(async () => {
  const servidor = createServer((solicitud, respuesta) => {
    const trozos: Buffer[] = [];
    solicitud.on('error', () => undefined);
    respuesta.on('error', () => undefined);
    solicitud.on('data', (trozo: Buffer) => trozos.push(Buffer.from(trozo)));
    solicitud.on('end', () => {
      peticiones += 1;
      cabecerasRecibidas.push(solicitud.headers);
      cuerposRecibidos.push(Buffer.concat(trozos).toString('utf8'));
      const actual = comportamiento;
      let temporizador: ReturnType<typeof setTimeout> | undefined;
      const enviar = () => {
        if (respuesta.destroyed) return;
        respuesta.writeHead(actual.estado, {
          'content-type': actual.tipoContenido ?? 'application/json',
        });
        respuesta.end(actual.cuerpo);
      };
      respuesta.on('close', () => {
        if (temporizador !== undefined) clearTimeout(temporizador);
      });
      if (actual.retrasoMs !== undefined && actual.retrasoMs > 0) {
        temporizador = setTimeout(enviar, actual.retrasoMs);
      } else {
        enviar();
      }
    });
  });
  servidorBucleLocal = servidor;
  servidor.on('clientError', (_error, socket) => socket.destroy());
  await new Promise<void>((resolver, rechazar) => {
    servidor.once('error', rechazar);
    servidor.listen(0, '127.0.0.1', () => {
      const direccion = servidor.address() as AddressInfo;
      urlBaseBucleLocal = `http://127.0.0.1:${direccion.port}`;
      resolver();
    });
  });
});

afterAll(async () => {
  const servidor = servidorBucleLocal;
  if (!servidor) return;
  (servidor as unknown as { closeAllConnections?: () => void }).closeAllConnections?.();
  await new Promise<void>((resolver) => servidor.close(() => resolver()));
});

beforeEach(() => {
  comportamiento = { estado: 200, cuerpo: '{}' };
  peticiones = 0;
  cabecerasRecibidas = [];
  cuerposRecibidos = [];
});

function crearAdaptadorBucleLocal(
  sobrescritura: Partial<ConfiguracionProveedorHttpB2> = {},
): AdaptadorProveedorHttpB2 {
  const maxBytesRespuesta = sobrescritura.maxBytesRespuesta ?? 65536;
  return new AdaptadorProveedorHttpB2({
    frontera: fronteraNodeHttp(maxBytesRespuesta),
    urlBase: urlBaseBucleLocal,
    ruta: '/decision',
    timeoutMs: 300,
    presupuestoMs: 1000,
    maxBytesRespuesta,
    reloj: () => 0,
    permitirHttpBucleLocal: true,
    ...sobrescritura,
  });
}

/* ------------------------------------------------------------------ */
/* Contrato neutral: serialización/parseo puros y estrictos             */
/* ------------------------------------------------------------------ */

describe('B2 contrato neutral de cable', () => {
  test('serializa EXACTAMENTE pregunta/herramientas/resultados y allowlist de 5 tools', () => {
    const texto = serializarEntradaB2(entradaBase());
    const cuerpo = JSON.parse(texto) as Record<string, unknown>;
    expect(Object.keys(cuerpo)).toEqual(['pregunta', 'herramientas', 'resultados']);
    expect(Object.keys(cuerpo.herramientas as Record<string, unknown>)).toEqual([
      ...NOMBRES_HERRAMIENTA_B2,
    ]);
    expect(texto).not.toMatch(/usuarioId|espacioId|authorization|cookie|token|email|cuota|historial/i);
    // Notación interna 17A transportada tal cual (incluida tuple); no se finge JSON Schema estándar.
    expect(texto).toContain('"tuple"');
  });

  test('rechaza claves sobrantes/faltantes y herramientas fuera de allowlist', () => {
    expect(() => serializarEntradaB2({ ...entradaBase(), usuarioId: 'x' })).toThrow();
    const sinPregunta = { herramientas: schemas17A, resultados: [] };
    expect(() => serializarEntradaB2(sinPregunta)).toThrow();
    expect(() =>
      serializarEntradaB2({
        pregunta: 'x',
        herramientas: { ...schemas17A, crear_tarea: { argumentos: {}, resultado: {} } },
        resultados: [],
      }),
    ).toThrow();
    expect(() =>
      serializarEntradaB2({
        pregunta: 'x',
        herramientas: schemas17A,
        resultados: [{ nombre: 'crear_tarea', datos: {} }],
      }),
    ).toThrow();
  });

  test('no invoca getters/toJSON ni acepta símbolos, huecos o arrays con propiedades extra', () => {
    const getter = jest.fn(() => 'x');
    const conGetter = { ...entradaBase() } as Record<string, unknown>;
    Object.defineProperty(conGetter, 'pregunta', { get: getter, enumerable: true, configurable: true });
    expect(() => serializarEntradaB2(conGetter)).toThrow();
    expect(getter).not.toHaveBeenCalled();

    const conSimbolo = { ...entradaBase() } as Record<string, unknown>;
    Object.defineProperty(conSimbolo, Symbol('extra'), { value: 1, enumerable: true });
    expect(() => serializarEntradaB2(conSimbolo)).toThrow();

    expect(() =>
      serializarEntradaB2({ pregunta: 'x', herramientas: schemas17A, resultados: new Array(2) }),
    ).toThrow();

    const conExtra: unknown[] = [];
    Object.defineProperty(conExtra, 'extra', { value: 1, enumerable: true });
    expect(() =>
      serializarEntradaB2({ pregunta: 'x', herramientas: schemas17A, resultados: conExtra }),
    ).toThrow();

    expect(() => serializarEntradaB2(Object.create({ pregunta: 'x' }))).toThrow();
  });

  test('parsea tool call válida y final por referencias', () => {
    expect(parsearRespuestaB2(sobreHerramienta('estimar_termino'))).toEqual({
      tipo: 'herramienta',
      nombre: 'estimar_termino',
      argumentos: { proyectoId: PROYECTO },
    });
    const final = parsearRespuestaB2(sobreFinal());
    expect(final).toEqual({
      tipo: 'final',
      referencias: [{ resultado: 0, ruta: ['tareasRestantes'] }],
    });
  });

  const sobresInvalidos: string[] = [
    'no-json',
    '{"decision":',
    JSON.stringify({ decision: { tipo: 'herramienta', nombre: 'crear_tarea', argumentos: {} } }),
    JSON.stringify({ decision: { tipo: 'herramienta', nombre: 'listar_tareas' } }),
    JSON.stringify({
      decision: { tipo: 'herramienta', nombre: 'listar_tareas', argumentos: {}, extra: 1 },
    }),
    JSON.stringify({ decision: { tipo: 'herramienta', nombre: 'listar_tareas', argumentos: 'x' } }),
    JSON.stringify({ decision: { tipo: 'final', referencias: [] } }),
    JSON.stringify({ decision: { tipo: 'final', referencias: [{ resultado: -1, ruta: [] }] } }),
    JSON.stringify({ decision: { tipo: 'final', referencias: [{ resultado: 1.5, ruta: [] }] } }),
    JSON.stringify({
      decision: { tipo: 'final', referencias: [{ resultado: 0, ruta: ['__proto__'] }] },
    }),
    JSON.stringify({ decisiones: [] }),
    JSON.stringify({ decision: { tipo: 'final', referencias: [] }, otro: 1 }),
  ];

  test.each(sobresInvalidos.map((texto, i) => [i, texto] as const))(
    'rechaza sobre inválido %i sin reparar ni normalizar',
    (_indice, texto) => {
      expect(() => parsearRespuestaB2(texto)).toThrow();
    },
  );

  test('mensaje de error no incluye contenido del sobre', () => {
    let error: unknown;
    try {
      parsearRespuestaB2('{"secreto":"NO_FILTRAR"}');
    } catch (capturado) {
      error = capturado;
    }
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).not.toContain('secreto');
    expect((error as Error).message).not.toContain('NO_FILTRAR');
  });
});

/* ------------------------------------------------------------------ */
/* Adaptador: transporte, payload y fail-closed                         */
/* ------------------------------------------------------------------ */

describe('B2 adaptador HTTP con frontera inyectada', () => {
  test('traduce tool call válida y final válida', async () => {
    comportamiento = { estado: 200, cuerpo: sobreHerramienta('estimar_termino') };
    const adaptador = crearAdaptadorBucleLocal();
    expect(await adaptador.responder(entradaBase())).toEqual({
      tipo: 'herramienta',
      nombre: 'estimar_termino',
      argumentos: { proyectoId: PROYECTO },
    });

    comportamiento = { estado: 200, cuerpo: sobreFinal([{ resultado: 0, ruta: ['tareasRestantes'] }]) };
    expect(await adaptador.responder(entradaBase())).toEqual({
      tipo: 'final',
      referencias: [{ resultado: 0, ruta: ['tareasRestantes'] }],
    });
    expect(peticiones).toBe(2);
  });

  test('payload exacto, cabeceras mínimas y ninguna identidad/contexto/cuota', async () => {
    comportamiento = { estado: 200, cuerpo: sobreHerramienta('estimar_termino') };
    await crearAdaptadorBucleLocal().responder(entradaBase());

    expect(peticiones).toBe(1);
    const cuerpo = JSON.parse(cuerposRecibidos[0] ?? '{}') as Record<string, unknown>;
    expect(Object.keys(cuerpo)).toEqual(['pregunta', 'herramientas', 'resultados']);
    expect(cuerposRecibidos[0] ?? '').not.toMatch(
      /usuarioId|espacioId|authorization|cookie|token|email|rol|cuota|historial|contexto/i,
    );

    const cabeceras = cabecerasRecibidas[0] ?? {};
    expect(cabeceras['content-type']).toMatch(/^application\/json/);
    expect(cabeceras.accept).toBe('application/json');
    expect(cabeceras['x-samproject-contrato-ia']).toBe(VERSION_CONTRATO_B2);
    expect(cabeceras.authorization).toBeUndefined();
    expect(cabeceras.cookie).toBeUndefined();
  });

  test.each([429, 500, 503, 302])(
    'estado %i rechaza genérico, no reintenta y no filtra cuerpo',
    async (estado) => {
      comportamiento = { estado, cuerpo: 'SECRETO_NO_FILTRAR', tipoContenido: 'text/plain' };
      const adaptador = crearAdaptadorBucleLocal();
      let error: unknown;
      try {
        await adaptador.responder(entradaBase());
      } catch (capturado) {
        error = capturado;
      }
      expect(error).toBeInstanceOf(ErrorTransporteB2);
      expect((error as Error).message).not.toContain('SECRETO_NO_FILTRAR');
      expect(peticiones).toBe(1);
    },
  );

  test('timeout rechaza sin respuesta parcial ni reintento', async () => {
    comportamiento = { estado: 200, cuerpo: sobreFinal(), retrasoMs: 400 };
    const adaptador = crearAdaptadorBucleLocal({ timeoutMs: 40, presupuestoMs: 1000 });
    await expect(adaptador.responder(entradaBase())).rejects.toBeInstanceOf(ErrorTransporteB2);
    expect(peticiones).toBe(1);
  });

  test('content-type no JSON y respuesta sobredimensionada rechazan genérico', async () => {
    comportamiento = { estado: 200, cuerpo: sobreFinal(), tipoContenido: 'text/html' };
    await expect(crearAdaptadorBucleLocal().responder(entradaBase())).rejects.toBeInstanceOf(
      ErrorTransporteB2,
    );
    expect(peticiones).toBe(1);

    comportamiento = { estado: 200, cuerpo: 'x'.repeat(500), tipoContenido: 'application/json' };
    await expect(
      crearAdaptadorBucleLocal({ maxBytesRespuesta: 100 }).responder(entradaBase()),
    ).rejects.toBeInstanceOf(ErrorTransporteB2);
    expect(peticiones).toBe(2);
  });

  test.each(
    ['no-json', '{"decision":', JSON.stringify({ decision: { tipo: 'crear_tarea' } })].map(
      (cuerpo, indice) => [indice, cuerpo] as const,
    ),
  )('sobre inválido %i produce centinela de VALIDACION (no lanza)', async (_indice, cuerpo) => {
      comportamiento = { estado: 200, cuerpo };
      expect(await crearAdaptadorBucleLocal().responder(entradaBase())).toEqual({
        tipo: 'salida_invalida_b2',
      });
      expect(peticiones).toBe(1);
    });

  test('una sola petición por responder; error de frontera no reintenta ni expone causa', async () => {
    const { frontera, enviar } = fronteraMemoria(async () => {
      throw new Error('SECRETO_FRONTERA');
    });
    const adaptador = crearAdaptador(frontera);
    let error: unknown;
    try {
      await adaptador.responder(entradaBase());
    } catch (capturado) {
      error = capturado;
    }
    expect(error).toBeInstanceOf(ErrorTransporteB2);
    expect((error as Error).message).not.toContain('SECRETO_FRONTERA');
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  test('presupuesto privado por operación agota sin llamar a la frontera', async () => {
    let ahora = 0;
    const { frontera, enviar } = fronteraMemoria(async () => respuestaJson(sobreFinal()));
    const adaptador = crearAdaptador(frontera, {
      reloj: () => ahora,
      presupuestoMs: 1000,
      timeoutMs: 500,
    });
    const primera = (await adaptador.responder(entradaBase())) as { tipo?: string };
    expect(primera.tipo).toBe('final');
    ahora = 1001;
    await expect(adaptador.responder(entradaBase())).rejects.toBeInstanceOf(ErrorTransporteB2);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  test('timeout con resolución tardía no publica ni repite', async () => {
    let resolverTarde: ((r: RespuestaHttpB2) => void) | undefined;
    const { frontera, enviar } = fronteraMemoria(
      () =>
        new Promise<RespuestaHttpB2>((resolver) => {
          resolverTarde = resolver;
        }),
    );
    const adaptador = crearAdaptador(frontera, { timeoutMs: 20, presupuestoMs: 1000 });
    await expect(adaptador.responder(entradaBase())).rejects.toBeInstanceOf(ErrorTransporteB2);
    resolverTarde?.(respuestaJson(sobreFinal()));
    await new Promise((resolver) => setTimeout(resolver, 30));
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  test('cancelación best-effort rechaza genérico sin causa del transporte', async () => {
    const { frontera } = fronteraMemoria(
      (peticion) =>
        new Promise<RespuestaHttpB2>((_resolver, rechazar) => {
          peticion.senal.addEventListener('abort', () => rechazar(new Error('SECRETO_ABORTO')), {
            once: true,
          });
        }),
    );
    const adaptador = crearAdaptador(frontera, { timeoutMs: 20, presupuestoMs: 1000 });
    let error: unknown;
    try {
      await adaptador.responder(entradaBase());
    } catch (capturado) {
      error = capturado;
    }
    expect(error).toBeInstanceOf(ErrorTransporteB2);
    expect((error as Error).message).not.toContain('SECRETO_ABORTO');
  });

  test('no registra pregunta, resultados, cabeceras ni cuerpo en consola', async () => {
    const registro = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const errorConsola = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const aviso = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      comportamiento = { estado: 500, cuerpo: 'SECRETO_LOG' };
      await expect(crearAdaptadorBucleLocal().responder(entradaBase())).rejects.toBeInstanceOf(
        ErrorTransporteB2,
      );
      expect(registro).not.toHaveBeenCalled();
      expect(errorConsola).not.toHaveBeenCalled();
      expect(aviso).not.toHaveBeenCalled();
    } finally {
      registro.mockRestore();
      errorConsola.mockRestore();
      aviso.mockRestore();
    }
  });

  test('https obligatorio salvo 127.0.0.1 con flag; rutas absolutas y límites acotados', () => {
    const base: ConfiguracionProveedorHttpB2 = {
      frontera: fronteraMemoria(async () => respuestaJson('{}')).frontera,
      urlBase: 'https://proveedor.invalido',
      ruta: '/decision',
      timeoutMs: 10,
      presupuestoMs: 100,
      maxBytesRespuesta: 100,
      reloj: () => 0,
    };
    expect(
      () => new AdaptadorProveedorHttpB2({ ...base, urlBase: 'http://proveedor.invalido' }),
    ).toThrow(ErrorConfiguracionB2);
    expect(
      () => new AdaptadorProveedorHttpB2({ ...base, urlBase: 'http://127.0.0.1:1234' }),
    ).toThrow(ErrorConfiguracionB2);
    expect(
      () =>
        new AdaptadorProveedorHttpB2({
          ...base,
          urlBase: 'http://127.0.0.1:1234',
          permitirHttpBucleLocal: true,
        }),
    ).not.toThrow();
    expect(() => new AdaptadorProveedorHttpB2(base)).not.toThrow();
    expect(
      () =>
        new AdaptadorProveedorHttpB2({
          ...base,
          urlBase: 'https://proveedor.invalido',
          ruta: '//evil.invalido/x',
        }),
    ).toThrow(ErrorConfiguracionB2);
    expect(() => new AdaptadorProveedorHttpB2({ ...base, timeoutMs: 15001 })).toThrow(
      ErrorConfiguracionB2,
    );
    expect(() => new AdaptadorProveedorHttpB2({ ...base, presupuestoMs: 15001 })).toThrow(
      ErrorConfiguracionB2,
    );
  });
});

/* ------------------------------------------------------------------ */
/* Integración focal con el orquestador 17A ORIGINAL (sin BD/cuota)     */
/* ------------------------------------------------------------------ */

function crearEscenario17A(
  frontera: FronteraHttpB2,
  opciones: { timeoutMs?: number; presupuestoMs?: number; reloj?: () => number } = {},
) {
  const adaptador = crearAdaptador(frontera, {
    timeoutMs: opciones.timeoutMs ?? 500,
    presupuestoMs: opciones.presupuestoMs ?? 5000,
    reloj: opciones.reloj ?? (() => 0),
  });
  const ejecutadas: NombreTool17A[] = [];
  const herramientas = {
    ejecutar: jest.fn(async (nombre: NombreTool17A) => {
      ejecutadas.push(nombre);
      return {
        ok: true as const,
        datos: {
          datos: datosDe(nombre),
          verificarActual: async () => ({ ok: true as const, datos: true as const }),
        },
      };
    }),
  };
  const asistente = new OrquestadorAsistente17A(
    adaptador,
    () => ({
      registro: new RegistroHerramientasAsistente(herramientas, PROYECTO),
      verificarActual: async () => ({ ok: true as const, datos: true as const }),
    }),
    { maxIteraciones: 3, deadlineTotalMs: 15000 },
  );
  return { asistente, adaptador, herramientas, ejecutadas };
}

describe('B2 integración con 17A: mapeo VALIDACION / NO_DISPONIBLE', () => {
  test('tool válida + final por referencias llega a éxito por render backend', async () => {
    const { frontera, peticiones: enviadas } = fronteraMemoria(async (_peticion, indice) =>
      respuestaJson(
        indice === 0
          ? sobreHerramienta('estimar_termino')
          : sobreFinal([{ resultado: 0, ruta: [] }]),
      ),
    );
    const { asistente, ejecutadas } = crearEscenario17A(frontera);
    const resultado = await asistente.ejecutar('¿Cuánto falta?');
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.datos.respuesta).toContain('19');
    expect(resultado.datos.respuesta).toContain('COBERTURA_NO_ACREDITADA');
    expect(ejecutadas).toEqual(['estimar_termino']);

    const segundaEntrada = JSON.parse(enviadas[1]?.cuerpo ?? '{}') as Record<string, unknown>;
    const resultados = segundaEntrada.resultados as Array<Record<string, unknown>>;
    expect(Object.keys(resultados[0] ?? {})).toEqual(['nombre', 'datos']);
  });

  test('tool no autorizada => VALIDACION (no 503/NO_DISPONIBLE)', async () => {
    const { frontera } = fronteraMemoria(async () =>
      respuestaJson(sobreHerramienta('crear_tarea', {})),
    );
    const { asistente, ejecutadas } = crearEscenario17A(frontera);
    expect(await asistente.ejecutar('x')).toEqual(fallo('VALIDACION'));
    expect(ejecutadas).toHaveLength(0);
  });

  test('argumentos con campo extra => VALIDACION (autoridad 17A, sin completar)', async () => {
    const { frontera } = fronteraMemoria(async () =>
      respuestaJson(sobreHerramienta('listar_tareas', { proyectoId: PROYECTO, extra: true })),
    );
    const { asistente, ejecutadas } = crearEscenario17A(frontera);
    expect(await asistente.ejecutar('x')).toEqual(fallo('VALIDACION'));
    expect(ejecutadas).toHaveLength(0);
  });

  test('JSON inválido / sobre incompleto => VALIDACION', async () => {
    for (const cuerpo of ['no-json', '{"decision":', JSON.stringify({ decisiones: [] })]) {
      const { frontera } = fronteraMemoria(async () => respuestaJson(cuerpo));
      const { asistente } = crearEscenario17A(frontera);
      expect(await asistente.ejecutar('x')).toEqual(fallo('VALIDACION'));
    }
  });

  test('HTTP 5xx => NO_DISPONIBLE sin causa ni cuerpo', async () => {
    const { frontera } = fronteraMemoria(async () => respuestaJson('SECRETO_HTTP', 503));
    const { asistente } = crearEscenario17A(frontera);
    expect(await asistente.ejecutar('x')).toEqual(fallo('NO_DISPONIBLE'));
  });

  test('timeout/cancelación del adaptador => NO_DISPONIBLE', async () => {
    const { frontera } = fronteraMemoria(
      (peticion) =>
        new Promise<RespuestaHttpB2>((_resolver, rechazar) => {
          peticion.senal.addEventListener('abort', () => rechazar(new Error('tarde')), {
            once: true,
          });
        }),
    );
    const { asistente } = crearEscenario17A(frontera, { timeoutMs: 20, presupuestoMs: 5000 });
    expect(await asistente.ejecutar('x')).toEqual(fallo('NO_DISPONIBLE'));
  });

  test('máximo 3 llamadas incluidas la final y sin ejecutar tool extra', async () => {
    const { frontera, enviar } = fronteraMemoria(async () =>
      respuestaJson(sobreHerramienta('estimar_termino')),
    );
    const { asistente, ejecutadas } = crearEscenario17A(frontera);
    expect(await asistente.ejecutar('x')).toEqual(fallo('NO_DISPONIBLE'));
    expect(enviar).toHaveBeenCalledTimes(3);
    expect(ejecutadas).toHaveLength(2);
  });

  test('presupuesto del adaptador se comparte entre llamadas sin reiniciarse', async () => {
    let ahora = 0;
    const { frontera, enviar } = fronteraMemoria(async () => {
      ahora += 60;
      return respuestaJson(sobreHerramienta('estimar_termino'));
    });
    const { asistente } = crearEscenario17A(frontera, {
      reloj: () => ahora,
      presupuestoMs: 100,
      timeoutMs: 50,
    });
    expect(await asistente.ejecutar('x')).toEqual(fallo('NO_DISPONIBLE'));
    expect(enviar).toHaveBeenCalledTimes(2);
  });
});
