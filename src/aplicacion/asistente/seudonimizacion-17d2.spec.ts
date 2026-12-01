import { crearConsultaExperimental17D2 } from './seudonimizacion-17d2';
import { renderRespuesta17A, type ResultadoPublico17A } from './render-respuesta-17a';
import { schemas17A, validarSchema17A } from './schemas-17a';

const P = 'proyecto-sintetico-17d2';
const A = 'persona-original-A';
const B = 'persona-original-B';
const NOMBRE = 'Ana Sintética Privada 漢字';
const FECHA = '2026-11-30T12:00:00.000Z';
const PREGUNTA = `¿Qué tiene ${NOMBRE}? correo-falso@example.test`;
const ERROR = 'Consulta experimental no válida';
const clonar = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

function fixture() {
  const persona = { id: A, nombre: NOMBRE };
  const meta = { pagina: 2, tamanoPagina: 3, total: 9, totalPaginas: 3 };
  const tarea = { id: 'tarea-sintetica', titulo: `Secreto sintético de ${NOMBRE}`,
    proyectoId: P, tareaPadreId: 'padre-sintetico', estado: 'EN_CURSO', prioridad: 'ALTA',
    responsable: persona as typeof persona | null, fechaLimite: FECHA as string | null, vencida: true };
  const noDisponible = { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' };
  return {
    resumen: { proyectoId: P, calculadoEn: FECHA,
      metricas: { proyectoId: P, calculadoEn: FECHA, total: 9, hechas: 3, pendientes: 4,
        enCurso: 2, trabajoPendiente: 6, vencidas: 1, progreso: 33.3333333333, ritmo: noDisponible },
      fechas: { fechaInicio: null, fechaFin: FECHA }, miembros: [persona, { id: B, nombre: NOMBRE }] },
    listar: { datos: [tarea, { ...tarea, id: 'tarea-null', responsable: null, fechaLimite: null }], meta },
    proximos: { datos: [tarea], meta, calculadoEn: FECHA,
      ventana: { tipo: 'HOY', zonaHoraria: 'UTC', desde: FECHA, hastaExclusivo: '2026-12-01T00:00:00.000Z' } },
    carga: { calculadoEn: FECHA,
      personas: [{ miembro: persona, countsPendientes: 3, vencidas: 1 },
        { miembro: { id: B, nombre: NOMBRE }, countsPendientes: 0, vencidas: 0 }],
      categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 2, vencidas: 0 },
        { tipo: 'EXMIEMBROS', countsPendientes: 1, vencidas: 0 }] },
    estimar: { proyectoId: P, calculadoEn: FECHA, tareasRestantes: 6, estimacion: noDisponible },
  };
}
function resultados(f = fixture()): ResultadoPublico17A[] {
  return [
    { nombre: 'obtener_resumen_proyecto', datos: f.resumen },
    { nombre: 'listar_tareas', datos: f.listar },
    { nombre: 'proximos_vencimientos', datos: f.proximos },
    { nombre: 'carga_por_persona', datos: f.carga },
    { nombre: 'estimar_termino', datos: f.estimar },
  ];
}
function preparar() {
  const consulta = crearConsultaExperimental17D2({ proyectoId: P });
  const proyectados = resultados().map(r => consulta.registrar(r.nombre, r.datos));
  const resumen = proyectados[0]!.datos as ReturnType<typeof fixture>['resumen'];
  return { consulta, proyectados, alias: resumen.miembros[0]!.id, aliasB: resumen.miembros[1]!.id };
}

describe('17D-2 experimental aislado, fixtures sintéticos', () => {
  it.each(resultados())('valida original y proyección: $nombre', r => {
    validarSchema17A(schemas17A[r.nombre].resultado, r.datos);
    const c = crearConsultaExperimental17D2({ proyectoId: P });
    const salida = c.registrar(r.nombre, r.datos);
    expect(() => validarSchema17A(schemas17A[r.nombre].resultado, salida.datos)).not.toThrow();
  });

  it('conserva alias entre herramientas y distingue homónimos por ID', () => {
    const { proyectados, alias, aliasB } = preparar();
    expect(alias).not.toBe(aliasB);
    expect(alias).toMatch(/^persona:[0-9a-f-]{36}:1$/);
    const f = fixture();
    f.resumen.miembros = [{ id: alias, nombre: alias }, { id: aliasB, nombre: aliasB }];
    f.listar.datos[0]!.responsable = { id: alias, nombre: alias };
    f.proximos.datos[0]!.responsable = { id: alias, nombre: alias };
    f.carga.personas[0]!.miembro = { id: alias, nombre: alias };
    f.carga.personas[1]!.miembro = { id: aliasB, nombre: aliasB };
    // Igualdad completa: todo el resto (orden, índices, cifras, fechas, meta y relaciones) literal.
    expect(proyectados).toEqual(resultados(f));
  });

  it('es determinista intraoperación incluso repitiendo herramienta', () => {
    const { consulta, proyectados } = preparar();
    expect(consulta.registrar('obtener_resumen_proyecto', fixture().resumen)).toEqual(proyectados[0]);
  });

  it('namespace impredecible distinto entre consultas sin mapeo global', () => {
    const uno = preparar(); const dos = preparar();
    expect(uno.alias).not.toBe(dos.alias);
    expect(uno.aliasB).not.toBe(dos.aliasB);
    expect(uno.alias).not.toContain(A);
    expect(uno.alias).not.toContain(NOMBRE);
  });

  it('resuelve solo alias ya emitidos antes de argumentos17A, conservando filtros', () => {
    const { consulta, alias } = preparar();
    expect(consulta.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId: alias,
      estado: 'EN_CURSO', prioridad: 'ALTA', page: 2, pageSize: 3, vencidas: true })).toEqual({
      nombre: 'listar_tareas', argumentos: { proyectoId: P, responsableId: A,
        estado: 'EN_CURSO', prioridad: 'ALTA', page: 2, pageSize: 3, vencidas: true },
    });
    expect(JSON.stringify(consulta.entrada('Consulta sin nombres'))).not.toContain(A);
  });

  it.each(['alias-desconocido', A, B, NOMBRE, 12, null])('rechaza responsable inválido %p y descarta todo', valor => {
    const { consulta } = preparar();
    expect(() => consulta.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId: valor })).toThrow(ERROR);
    expect(() => consulta.entrada('No liberar')).toThrow(ERROR);
    expect(() => consulta.finalizar([{ resultado: 0, ruta: ['miembros'] }])).toThrow(ERROR);
  });

  it('rechaza alias de otra consulta y alias no emitido aún', () => {
    const uno = preparar(); const dos = preparar();
    expect(() => dos.consulta.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId: uno.alias })).toThrow(ERROR);
    const vacia = crearConsultaExperimental17D2({ proyectoId: P });
    expect(() => vacia.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId: uno.alias })).toThrow(ERROR);
  });

  it.each([
    { proyectoId: 'otro-proyecto' }, { proyectoId: P, page: 0 }, { proyectoId: P, extra: true },
  ])('mantiene validación17A de argumentos y proyecto: %p', argumentos => {
    const { consulta } = preparar();
    expect(() => consulta.resolverArgumentos('listar_tareas', argumentos)).toThrow(ERROR);
  });

  it('no inventa contexto bootstrap y permite argumentos sin filtro personal', () => {
    const c = crearConsultaExperimental17D2({ proyectoId: P });
    expect(c.resolverArgumentos('estimar_termino', { proyectoId: P })).toEqual({
      nombre: 'estimar_termino', argumentos: { proyectoId: P },
    });
    expect(() => c.resolverArgumentos('listar_tareas', {})).toThrow(ERROR);
  });

  it('mantiene referencias e índices: final backend idéntica al render original, con nombres originales', () => {
    const { consulta, alias } = preparar();
    const refs = [{ resultado: 0, ruta: ['miembros', 0, 'nombre'] },
      { resultado: 1, ruta: ['datos'] }, { resultado: 2, ruta: ['ventana'] },
      { resultado: 3, ruta: ['personas'] }, { resultado: 4, ruta: ['estimacion'] }];
    const antes = clonar(refs);
    const texto = consulta.finalizar(refs);
    expect(texto).toBe(renderRespuesta17A(refs, resultados()));
    expect(refs).toEqual(antes);
    expect(texto).toContain(NOMBRE);
    expect(texto).not.toContain(alias);
    expect(() => consulta.finalizar(refs)).toThrow(ERROR);
  });

  it.each([
    [{ resultado: 0, ruta: ['miembros'], nombre: 'Nombre inventado por modelo' }],
    { tipo: 'final', referencias: [{ resultado: 0, ruta: ['miembros'] }], texto: 'Inventado' },
    [{ resultado: 8, ruta: [] }], [{ resultado: 0, ruta: ['constructor'] }],
    [{ resultado: 0, ruta: ['miembros', 9] }], [],
    [{ resultado: 0, ruta: [] }, { resultado: 0, ruta: [] }],
  ])('rechaza final libre/referencia inválida sin reparar: %p', refs => {
    const { consulta } = preparar();
    expect(() => consulta.finalizar(refs)).toThrow(ERROR);
    expect(() => consulta.entrada('Después')).toThrow(ERROR);
  });

  it('no muta input ni comparte alias mutables con originales, registro o proyecciones retenidas', () => {
    const f = fixture(); const antes = clonar(f);
    const c = crearConsultaExperimental17D2({ proyectoId: P });
    const r = c.registrar('obtener_resumen_proyecto', f.resumen);
    expect(f).toEqual(antes);
    const datos = r.datos as typeof f.resumen;
    expect(Object.isFrozen(datos.miembros[0])).toBe(true);
    expect(() => { datos.miembros[0]!.nombre = 'Mutación'; }).toThrow();
    f.resumen.miembros[0]!.nombre = 'Input cambiado';
    f.resumen.metricas.total = 1000;
    const entrada = c.entrada('Pregunta');
    const copia = clonar(entrada) as { resultados: Array<{ datos: typeof f.resumen }> };
    copia.resultados[0]!.datos.miembros[0]!.nombre = 'Mutación local';
    expect(c.entrada('Pregunta')).toEqual(entrada);
    expect(c.finalizar([{ resultado: 0, ruta: [] }])).toBe(renderRespuesta17A(
      [{ resultado: 0, ruta: [] }], [{ nombre: 'obtener_resumen_proyecto', datos: antes.resumen }]));
  });

  it('retorno serializado no contiene registros, originales ni capacidades privadas', () => {
    const { consulta } = preparar();
    expect(JSON.stringify(consulta)).toBe('{}');
    const entrada = consulta.entrada('Pregunta neutra');
    expect(Object.keys(entrada as object)).toEqual(['pregunta', 'herramientas', 'resultados']);
    const json = JSON.stringify(entrada);
    expect(json).not.toContain(A); expect(json).not.toContain(B);
    for (const privado of ['originalId', 'porId', 'porAlias', 'verificarActual']) expect(json).not.toContain(privado);
  });

  it('conserva null/categorías y estimar sin cambios ni predicciones', () => {
    const { proyectados } = preparar();
    const f = fixture();
    expect((proyectados[1]!.datos as typeof f.listar).datos[1]!.responsable).toBeNull();
    expect((proyectados[3]!.datos as typeof f.carga).categorias).toEqual(f.carga.categorias);
    expect(proyectados[4]!.datos).toEqual(f.estimar);
  });

  it('dispose idempotente invalida todos los métodos incluso con referencias previamente válidas', () => {
    const { consulta, alias } = preparar();
    consulta.dispose(); consulta.dispose();
    expect(() => consulta.registrar('estimar_termino', fixture().estimar)).toThrow(ERROR);
    expect(() => consulta.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId: alias })).toThrow(ERROR);
    expect(() => consulta.entrada(PREGUNTA)).toThrow(ERROR);
    expect(() => consulta.finalizar([{ resultado: 0, ruta: [] }])).toThrow(ERROR);
  });

  it.each(['obtener_resumen_proyecto', 'estimar_termino', 'listar_tareas', 'proximos_vencimientos'] as const)(
    'rechaza scope ajeno en resultado %s', nombre => {
      const r = resultados().find(r => r.nombre === nombre)!;
      const d = clonar(r.datos) as Record<string, unknown>;
      if ('proyectoId' in d) d.proyectoId = 'ajeno';
      else (d.datos as Array<Record<string, unknown>>)[0]!.proyectoId = 'ajeno';
      expect(() => crearConsultaExperimental17D2({ proyectoId: P }).registrar(nombre, d)).toThrow(ERROR);
    },
  );

  it('pregunta y títulos sensibles sintéticos NO se redactan; riesgo residual probado', () => {
    const { consulta, alias } = preparar();
    const entrada = consulta.entrada(PREGUNTA) as { pregunta: string; resultados: ResultadoPublico17A[] };
    expect(entrada.pregunta).toBe(PREGUNTA);
    expect((entrada.resultados[1]!.datos as ReturnType<typeof fixture>['listar']).datos[0]!.titulo)
      .toBe(fixture().listar.datos[0]!.titulo);
    expect(JSON.stringify(entrada)).toContain(NOMBRE); // Texto libre, no escape estructurado.
    expect(JSON.stringify(entrada)).toContain('correo-falso@example.test');
    expect((entrada.resultados[0]!.datos as ReturnType<typeof fixture>['resumen']).miembros[0]!.nombre).toBe(alias);
  });

  it('getters profundos y argumentos se rechazan sin ejecutarlos', () => {
    const getter = jest.fn(() => NOMBRE);
    const f = fixture(); Object.defineProperty(f.resumen.miembros[0], 'nombre', { get: getter });
    const c = crearConsultaExperimental17D2({ proyectoId: P });
    expect(() => c.registrar('obtener_resumen_proyecto', f.resumen)).toThrow(ERROR);
    const args = Object.defineProperty({ proyectoId: P }, 'responsableId', { get: getter });
    expect(() => preparar().consulta.resolverArgumentos('listar_tareas', args)).toThrow(ERROR);
    expect(getter).not.toHaveBeenCalled();
  });

  it.each(['prototipo', 'simbolo', 'extra', 'disperso', 'arrayExtra', 'arrayGetter', 'arrayProto', 'tipo', 'tool'])(
    'rechaza input no inerte/inválido: %s con error genérico y descarte', caso => {
      const f = fixture(); let datos: unknown = f.resumen;
      let nombre = 'obtener_resumen_proyecto';
      const getter = jest.fn(() => f.resumen.miembros[0]);
      if (caso === 'prototipo') datos = Object.assign(Object.create({ heredado: A }), f.resumen);
      if (caso === 'simbolo') Object.defineProperty(f.resumen, Symbol(A), { value: A });
      if (caso === 'extra') Object.defineProperty(f.resumen, 'correo', { value: A });
      if (caso === 'disperso') f.resumen.miembros = new Array(1) as typeof f.resumen.miembros;
      if (caso === 'arrayExtra') Object.defineProperty(f.resumen.miembros, 'extra', { value: A });
      if (caso === 'arrayGetter') Object.defineProperty(f.resumen.miembros, '0', { get: getter });
      if (caso === 'arrayProto') Object.setPrototypeOf(f.resumen.miembros, null);
      if (caso === 'tipo') datos = null;
      if (caso === 'tool') nombre = 'escribir';
      const { consulta } = preparar();
      try { consulta.registrar(nombre, datos); throw new Error('Aceptó'); }
      catch (error) {
        expect(error).toBeInstanceOf(TypeError); expect((error as Error).message).toBe(ERROR);
        expect(String(error)).not.toContain(A);
      }
      expect(getter).not.toHaveBeenCalled();
      expect(() => consulta.finalizar([{ resultado: 0, ruta: [] }])).toThrow(ERROR);
    },
  );

  it('inspección con trampas que fallan produce solo error genérico', () => {
    const proxy = new Proxy({}, { ownKeys: () => { throw new Error(A); } });
    expect(() => crearConsultaExperimental17D2(proxy)).toThrow(ERROR);
    expect(() => preparar().consulta.finalizar(proxy)).toThrow(ERROR);
  });

  it('valida el snapshot inerte exacto y no una lectura previa de Proxy cambiante', () => {
    const f = fixture(); let lecturas = 0;
    const proxy = new Proxy(f.resumen, {
      getOwnPropertyDescriptor: (target, key) => {
        const d = Object.getOwnPropertyDescriptor(target, key);
        if (key === 'miembros') {
          lecturas++;
          return { ...d, value: lecturas === 1 ? [{ id: A, nombre: 99 }] : target.miembros };
        }
        return d;
      },
    });
    expect(() => crearConsultaExperimental17D2({ proyectoId: P }).registrar('obtener_resumen_proyecto', proxy)).toThrow(ERROR);
    expect(lecturas).toBe(1);
  });

  it('rechaza discrepancia de scope interno de métricas sin recalcular', () => {
    const f = fixture(); f.resumen.metricas.proyectoId = 'ajeno';
    expect(() => crearConsultaExperimental17D2({ proyectoId: P })
      .registrar('obtener_resumen_proyecto', f.resumen)).toThrow(ERROR);
  });

  it('referencias con accessor o símbolos se descartan antes de render', () => {
    const getter = jest.fn(() => ['miembros']);
    const ref = Object.defineProperty({ resultado: 0 }, 'ruta', { get: getter });
    expect(() => preparar().consulta.finalizar([ref])).toThrow(ERROR);
    expect(getter).not.toHaveBeenCalled();
    const simbolo = { resultado: 0, ruta: ['miembros'], [Symbol('privado')]: NOMBRE };
    expect(() => preparar().consulta.finalizar([simbolo])).toThrow(ERROR);
  });

  it.each([null, [], { proyectoId: '' }, { proyectoId: P, extra: true }])(
    'contexto de fixture inválido falla cerrado: %p', contexto => {
      expect(() => crearConsultaExperimental17D2(contexto)).toThrow(ERROR);
    },
  );

  it('permite arrays vacíos y páginas literales sin inferir totales', () => {
    const f = fixture(); f.listar.datos = []; f.resumen.miembros = []; f.carga.personas = [];
    const c = crearConsultaExperimental17D2({ proyectoId: P });
    for (const r of resultados(f)) expect(() => validarSchema17A(schemas17A[r.nombre].resultado,
      c.registrar(r.nombre, r.datos).datos)).not.toThrow();
    expect(c.finalizar([{ resultado: 1, ruta: [] }])).toBe(renderRespuesta17A(
      [{ resultado: 1, ruta: [] }], resultados(f)));
  });
});
