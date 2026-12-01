import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { inventarioEstructural17D } from './inventario-17d';
import { schemas17A } from './schemas-17a';

const FECHA = '2026-11-30T12:00:00.000Z';
const FECHA_FIN = '2026-12-01T00:00:00.000Z';
const PROYECTO = 'proyecto-sintetico-17d';
const MIEMBRO = 'miembro-sintetico-17d';
const RESPONSABLE = 'responsable-sintetico-17d';
const TAREA = 'tarea-sintetica-17d';
const PREGUNTA = '¿Qué tareas quedan esta semana en el proyecto ficticio?';
const NOMBRE = 'Persona A';
const TITULO = 'Título ficticio de tarea 17D';
const CORREO = 'correo-ficticio@example.test';
const SENSIBLES = [PREGUNTA, NOMBRE, TITULO, PROYECTO, MIEMBRO, RESPONSABLE, TAREA, CORREO];
const NOMBRES_TOOLS = Object.keys(schemas17A);

interface ResultadoFixture17D {
  nombre: NombreTool17A;
  datos: Record<string, unknown>;
}

interface EntradaFixture17D {
  pregunta: string;
  herramientas: typeof schemas17A;
  resultados: ResultadoFixture17D[];
}

interface SchemaMutable {
  [clave: string]: unknown;
  properties?: Record<string, SchemaMutable>;
  items?: SchemaMutable;
  tuple?: SchemaMutable[];
  enum?: unknown[];
  required?: string[];
  additionalProperties?: unknown;
}

function herramientasMutables(entrada: EntradaFixture17D): Record<string, SchemaMutable> {
  return (entrada as unknown as { herramientas: Record<string, SchemaMutable> }).herramientas;
}

function meta(): Record<string, number> {
  return { pagina: 1, tamanoPagina: 20, total: 1, totalPaginas: 1 };
}

function crearFixture(nombre = NOMBRE): EntradaFixture17D {
  const tareaBase = {
    id: TAREA,
    titulo: TITULO,
    estado: 'PENDIENTE',
    prioridad: 'ALTA',
    fechaLimite: null,
    proyectoId: PROYECTO,
    tareaPadreId: null,
    responsable: { id: RESPONSABLE, nombre },
    vencida: false,
  };
  return {
    pregunta: PREGUNTA,
    herramientas: schemas17A,
    resultados: [
      {
        nombre: 'obtener_resumen_proyecto',
        datos: {
          proyectoId: PROYECTO,
          calculadoEn: FECHA,
          metricas: {
            proyectoId: PROYECTO,
            calculadoEn: FECHA,
            total: 3,
            hechas: 1,
            pendientes: 1,
            enCurso: 1,
            trabajoPendiente: 2,
            vencidas: 0,
            progreso: 50,
            ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' },
          },
          fechas: { fechaInicio: null, fechaFin: null },
          miembros: [{ id: MIEMBRO, nombre }],
        },
      },
      {
        nombre: 'listar_tareas',
        datos: { datos: [tareaBase], meta: meta() },
      },
      {
        nombre: 'proximos_vencimientos',
        datos: {
          datos: [{ ...tareaBase, estado: 'EN_CURSO', fechaLimite: FECHA, responsable: null }],
          meta: meta(),
          ventana: { tipo: 'HOY', zonaHoraria: 'UTC', desde: FECHA, hastaExclusivo: FECHA_FIN },
          calculadoEn: FECHA,
        },
      },
      {
        nombre: 'carga_por_persona',
        datos: {
          calculadoEn: FECHA,
          personas: [{ miembro: { id: MIEMBRO, nombre }, countsPendientes: 2, vencidas: 1 }],
          categorias: [
            { tipo: 'SIN_ASIGNAR', countsPendientes: 1, vencidas: 0 },
            { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 },
          ],
        },
      },
      {
        nombre: 'estimar_termino',
        datos: {
          proyectoId: PROYECTO,
          calculadoEn: FECHA,
          tareasRestantes: 3,
          estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' },
        },
      },
    ],
  };
}

function clonar<T>(valor: T): T {
  return JSON.parse(JSON.stringify(valor)) as T;
}

function serializar(valor: unknown): string {
  return JSON.stringify(valor) as string;
}

describe('RF17D inventario estructural: entrada válida y rutas de schema', () => {
  it('acepta las cinco herramientas y expone solo estructura', () => {
    const r = inventarioEstructural17D(crearFixture());
    expect(r.ok).toBe(true);
    expect(r.herramientasUsadas).toEqual(NOMBRES_TOOLS);
    expect(r.manifiesto.resultados).toBe(5);
    expect(r.manifiesto.rutas).toBe(r.rutas.length);
    expect(r.manifiesto.profundidadMaxima).toBeGreaterThan(0);
    expect(r.presupuesto).toBeUndefined();
    expect(r.totalBytes).toBeGreaterThan(0);
    expect(r.rutas).toContainEqual({ ruta: 'resultados[0].datos.fechas.fechaInicio', tipo: 'null', bytes: 4 });
    expect(r.rutas).toContainEqual(expect.objectContaining({
      ruta: 'resultados[0].datos.miembros[0].nombre',
      tipo: 'string',
    }));
    expect(r.rutas).toContainEqual(expect.objectContaining({
      ruta: 'resultados[3].datos.categorias[1].countsPendientes',
      tipo: 'number',
    }));
    expect(r.rutas).toContainEqual(expect.objectContaining({
      ruta: 'resultados[2].datos.ventana.tipo',
      tipo: 'string',
    }));
  });

  it('no emite ningún valor sensible en el resultado serializado', () => {
    const r = inventarioEstructural17D(crearFixture());
    const serializado = serializar(r);
    for (const sensible of SENSIBLES) expect(serializado).not.toContain(sensible);
    for (const ruta of r.rutas) {
      expect(ruta.ruta).not.toContain(PROYECTO);
      expect(ruta.ruta).not.toContain(NOMBRE);
      expect(ruta.ruta).not.toContain(TITULO);
    }
  });

  it('cuenta bytes UTF-8 multibyte por hoja', () => {
    const nombre = 'áéíóú漢字';
    const r = inventarioEstructural17D(crearFixture(nombre));
    const ruta = r.rutas.find(item => item.ruta === 'resultados[0].datos.miembros[0].nombre');
    expect(ruta).toBeDefined();
    expect(ruta?.bytes).toBe(Buffer.byteLength(JSON.stringify(nombre), 'utf8'));
    expect(ruta?.bytes).toBe(18);
    expect(Buffer.byteLength(nombre, 'utf8')).toBe(16);
  });

  it('desglosa secciones canónicas con Unicode y conserva el invariante', () => {
    const r = inventarioEstructural17D(crearFixture('áéíóú漢字'));
    const suma = r.secciones.pregunta + r.secciones.herramientas + r.secciones.resultados;
    expect(suma + r.secciones.contenedor).toBe(r.totalBytes);
    expect(r.secciones.contenedor).toBeGreaterThanOrEqual(0);
    expect(r.secciones.pregunta).toBe(Buffer.byteLength(JSON.stringify(PREGUNTA), 'utf8'));
    expect(r.secciones.herramientas).toBeGreaterThan(0);
    expect(r.secciones.resultados).toBeGreaterThan(0);
    expect(r.secciones.contenedor).toBeGreaterThan(0);
  });

  it('permite repetir una herramienta como invocaciones distintas', () => {
    const fixture = crearFixture();
    fixture.resultados.push({
      nombre: 'estimar_termino',
      datos: clonar(fixture.resultados[4]!.datos),
    });
    const r = inventarioEstructural17D(fixture);
    expect(r.manifiesto.resultados).toBe(6);
    expect(r.herramientasUsadas).toEqual(NOMBRES_TOOLS);
  });
});

describe('RF17D inventario estructural: fail-closed', () => {
  it('rechaza claves extra en la entrada', () => {
    const invalida = clonar(crearFixture()) as unknown as Record<string, unknown>;
    invalida.extra = 1;
    expect(() => inventarioEstructural17D(invalida)).toThrow(TypeError);
  });

  it('rechaza un campo fuera del schema de resultado', () => {
    const invalida = clonar(crearFixture());
    const tarea = (invalida.resultados[1]!.datos as { datos: Array<Record<string, unknown>> }).datos[0]!;
    tarea.email = CORREO;
    expect(() => inventarioEstructural17D(invalida)).toThrow(TypeError);
  });

  it('rechaza accessors sin invocarlos', () => {
    const invalida = clonar(crearFixture()) as unknown as Record<string, unknown>;
    let llamado = false;
    Object.defineProperty(invalida, 'pregunta', {
      enumerable: true,
      configurable: true,
      get: () => {
        llamado = true;
        return PREGUNTA;
      },
    });
    expect(() => inventarioEstructural17D(invalida)).toThrow(TypeError);
    expect(llamado).toBe(false);
  });

  it('rechaza prototipo no plano y claves símbolo', () => {
    const conProto = Object.assign(Object.create({ marca: true }), clonar(crearFixture()));
    expect(() => inventarioEstructural17D(conProto)).toThrow(TypeError);

    const conSimbolo = clonar(crearFixture()) as unknown as Record<string, unknown>;
    Object.defineProperty(conSimbolo, Symbol('marca'), { value: 1, enumerable: true });
    expect(() => inventarioEstructural17D(conSimbolo)).toThrow(TypeError);
  });

  it('rechaza una herramienta desconocida', () => {
    const invalida = clonar(crearFixture());
    (invalida.resultados[4] as { nombre: string }).nombre = 'herramienta_desconocida';
    expect(() => inventarioEstructural17D(invalida)).toThrow(TypeError);
  });

  it('rechaza arrays dispersos y con propiedades extra', () => {
    const dispersa = clonar(crearFixture());
    (dispersa.resultados[0]!.datos as { miembros: unknown }).miembros = new Array(1) as unknown[];
    expect(() => inventarioEstructural17D(dispersa)).toThrow(TypeError);

    const enriquecida = clonar(crearFixture());
    const lista = [{ id: MIEMBRO, nombre: NOMBRE }] as Array<Record<string, unknown>> & { extra?: number };
    lista.extra = 1;
    (enriquecida.resultados[0]!.datos as { miembros: unknown }).miembros = lista;
    expect(() => inventarioEstructural17D(enriquecida)).toThrow(TypeError);
  });

  it('rechaza tipos incorrectos y definiciones de herramienta nulas', () => {
    const tipoIncorrecto = clonar(crearFixture());
    const metricas = (tipoIncorrecto.resultados[0]!.datos as { metricas: Record<string, unknown> }).metricas;
    metricas.total = '3';
    expect(() => inventarioEstructural17D(tipoIncorrecto)).toThrow(TypeError);

    const definicionNula = clonar(crearFixture());
    const herramientas = definicionNula as unknown as { herramientas: Record<string, unknown> };
    herramientas.herramientas.obtener_resumen_proyecto = { argumentos: null, resultado: {} };
    expect(() => inventarioEstructural17D(definicionNula)).toThrow(TypeError);
  });

  it('exige igualdad canónica: keyword extra en el schema', () => {
    const invalida = clonar(crearFixture());
    const resultado = herramientasMutables(invalida).obtener_resumen_proyecto!.resultado as SchemaMutable;
    resultado.description = 'texto añadido';
    expect(() => inventarioEstructural17D(invalida)).toThrow(TypeError);
  });

  it('exige igualdad canónica: enum cambiado', () => {
    const invalida = clonar(crearFixture());
    const listar = herramientasMutables(invalida).listar_tareas!.resultado as SchemaMutable;
    const estado = listar.properties!.datos!.items!.properties!.estado!;
    estado.enum = ['OTRO'];
    expect(() => inventarioEstructural17D(invalida)).toThrow(TypeError);
  });

  it('exige igualdad canónica: required distinto', () => {
    const invalida = clonar(crearFixture());
    const resumen = herramientasMutables(invalida).obtener_resumen_proyecto!.resultado as SchemaMutable;
    resumen.required = [...(resumen.required ?? []), 'campoInventado'];
    expect(() => inventarioEstructural17D(invalida)).toThrow(TypeError);
  });

  it('exige igualdad canónica: additionalProperties ausente o cambiado', () => {
    const ausente = clonar(crearFixture());
    const metaAusente = herramientasMutables(ausente).listar_tareas!.resultado as SchemaMutable;
    delete metaAusente.properties!.meta!.additionalProperties;
    expect(() => inventarioEstructural17D(ausente)).toThrow(TypeError);

    const cambiado = clonar(crearFixture());
    const metaCambiado = herramientasMutables(cambiado).listar_tareas!.resultado as SchemaMutable;
    metaCambiado.properties!.meta!.additionalProperties = true;
    expect(() => inventarioEstructural17D(cambiado)).toThrow(TypeError);
  });

  it('exige igualdad canónica: argumentos vacíos, herramienta eliminada o extra', () => {
    const argumentosVacios = clonar(crearFixture());
    herramientasMutables(argumentosVacios).estimar_termino!.argumentos = {};
    expect(() => inventarioEstructural17D(argumentosVacios)).toThrow(TypeError);

    const eliminada = clonar(crearFixture());
    delete herramientasMutables(eliminada).estimar_termino;
    expect(() => inventarioEstructural17D(eliminada)).toThrow(TypeError);

    const extra = clonar(crearFixture());
    herramientasMutables(extra).herramienta_extra = { argumentos: {}, resultado: {} };
    expect(() => inventarioEstructural17D(extra)).toThrow(TypeError);
  });

  it('normaliza el error sin eco de valores ni input', () => {
    const invalida = clonar(crearFixture()) as unknown as Record<string, unknown>;
    invalida.extra = CORREO;
    try {
      inventarioEstructural17D(invalida);
      throw new Error('Se esperaba un rechazo');
    } catch (error) {
      expect(error).toBeInstanceOf(TypeError);
      const mensaje = error instanceof Error ? error.message : String(error);
      expect(mensaje).toBe('Entrada de inventario no válida');
      const texto = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
      for (const sensible of SENSIBLES) expect(texto).not.toContain(sensible);
    }
  });
});

describe('RF17D inventario estructural: presupuesto opcional', () => {
  it('informa el total sin presupuesto y compara sin truncar', () => {
    const base = inventarioEstructural17D(crearFixture());
    const igual = inventarioEstructural17D(crearFixture(), { presupuestoBytes: base.totalBytes });
    expect(igual.presupuesto).toEqual({ limite: base.totalBytes, total: base.totalBytes, excede: false });

    const excedido = inventarioEstructural17D(crearFixture(), { presupuestoBytes: 1 });
    expect(excedido.presupuesto).toEqual({ limite: 1, total: base.totalBytes, excede: true });
    expect(excedido.rutas).toEqual(base.rutas);
    expect(excedido.totalBytes).toBe(base.totalBytes);
  });

  it.each([0, -1, 1.5, '10', NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    'rechaza presupuesto inválido %p',
    valor => {
      expect(() => inventarioEstructural17D(crearFixture(), { presupuestoBytes: valor })).toThrow(TypeError);
    },
  );

  it('rechaza opciones con claves extra o nulas', () => {
    expect(() => inventarioEstructural17D(crearFixture(), { presupuestoBytes: 1, extra: true })).toThrow(TypeError);
    expect(() => inventarioEstructural17D(crearFixture(), null)).toThrow(TypeError);
    expect(() => inventarioEstructural17D(crearFixture(), { presupuestoBytes: undefined })).toThrow(TypeError);
  });
});
