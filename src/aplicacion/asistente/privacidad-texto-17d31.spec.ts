import { crearConsultaExperimental17D31 } from './privacidad-texto-17d31';
import { schemas17A, validarSchema17A } from './schemas-17a';
import type { ResultadoPublico17A } from './render-respuesta-17a';

const P = 'proyecto-fixture-17d31';
const ID = 'persona-original-fixture-A';
const N = 'Ána Ficticia';
const F = '2026-11-30T12:00:00.000Z';
const ERROR = 'Consulta experimental no válida';
const roster = () => [{ id: ID, nombre: N }, { id: 'persona-original-fixture-B', nombre: '李 明' }];
const crear = (r: unknown = roster()) => crearConsultaExperimental17D31({ proyectoId: P, roster: r });
const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
function fixture() {
  const persona = roster()[0]!;
  const tarea = { id: 'hija-fixture', titulo: 'Título secreto sintético prueba@example.test', estado: 'EN_CURSO',
    prioridad: 'ALTA', fechaLimite: F as string | null, proyectoId: P, tareaPadreId: 'padre-fixture' as string | null,
    responsable: persona as typeof persona | null, vencida: true };
  const meta = { pagina: 2, tamanoPagina: 3, total: 11, totalPaginas: 4 };
  const off = { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' };
  return {
    resumen: { proyectoId: P, calculadoEn: F, metricas: { proyectoId: P, calculadoEn: F, total: 11, hechas: 3,
      pendientes: 5, enCurso: 3, trabajoPendiente: 8, vencidas: 1, progreso: 27.272727, ritmo: off },
    fechas: { fechaInicio: null, fechaFin: F }, miembros: roster() },
    listar: { datos: [tarea, { ...tarea, id: 'padre-fixture', tareaPadreId: null, responsable: null, fechaLimite: null }], meta },
    proximos: { datos: [tarea], meta, calculadoEn: F,
      ventana: { tipo: 'HOY', zonaHoraria: 'UTC', desde: F, hastaExclusivo: '2026-12-01T00:00:00.000Z' } },
    carga: { calculadoEn: F, personas: roster().map(miembro => ({ miembro, countsPendientes: 3, vencidas: 1 })),
      categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 2, vencidas: 0 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }] },
    estimar: { proyectoId: P, calculadoEn: F, tareasRestantes: 8, estimacion: off },
  };
}
function resultados(f = fixture()): ResultadoPublico17A[] {
  return [{ nombre: 'obtener_resumen_proyecto', datos: f.resumen }, { nombre: 'listar_tareas', datos: f.listar },
    { nombre: 'proximos_vencimientos', datos: f.proximos }, { nombre: 'carga_por_persona', datos: f.carga },
    { nombre: 'estimar_termino', datos: f.estimar }];
}
function preparar() {
  const c = crear(); const f = fixture();
  const proyectados = resultados(f).map(r => c.registrar(r.nombre, r.datos));
  const resumen = proyectados[0]!.datos as typeof f.resumen;
  const listar = proyectados[1]!.datos as typeof f.listar;
  return { c, f, proyectados, alias: resumen.miembros[0]!.id, aliasB: resumen.miembros[1]!.id,
    hija: listar.datos[0]!.id, padre: listar.datos[1]!.id };
}
function falla(c: ReturnType<typeof crear>, accion: () => unknown) {
  expect(accion).toThrow(new TypeError(ERROR));
  expect(() => c.entrada('consulta posterior')).toThrow(ERROR);
  expect(() => c.validarReferencia({ tipo: 'PERSONA', alias: 'desconocido' })).toThrow(ERROR);
}

describe('17D-3.1 aislado, datos íntegramente sintéticos', () => {
  it.each(['Ána Ficticia', 'ÁNA FICTICIA', 'A\u0301na   Ficticia', 'Ána\nFicticia', 'Ána\tFicticia'])('NFC/minúsculas/espacios: %p', nombre => {
    const { c, alias } = preparar(); expect(c.proyectarPregunta(`¿Qué tiene ${nombre}?`)).toBe(`¿Qué tiene ${alias}?`);
  });
  it('sustituye todas las apariciones, conserva resto y es idempotente', () => {
    const { c, alias } = preparar();
    const salida = c.proyectarPregunta(`Hola ${N}, ¿${N}? ${N}.`);
    expect(salida).toBe(`Hola ${alias}, ¿${alias}? ${alias}.`); expect(c.proyectarPregunta(salida)).toBe(salida);
  });
  it('soporta límites Unicode y nombres no latinos', () => {
    const { c, aliasB } = preparar(); expect(c.proyectarPregunta('（李 明）')).toBe(`（${aliasB}）`);
  });
  it('roster declara el nombre completo; no inventa componentes para un monónimo', () => {
    const c = crear([{ id: 'mono-fixture', nombre: 'Ficticia' }]);
    expect(c.proyectarPregunta('Ficticia')).toMatch(/^persona:[a-f0-9-]{36}:1$/);
  });
  it('guion/apóstrofo forman una unidad léxica; nombre completo se reconoce', () => {
    const c = crear([{ id: 'compuesto-fixture', nombre: "Ána-María O'Ficticia" }]);
    expect(c.proyectarPregunta("(ÁNA-MARÍA O'FICTICIA)")).toMatch(/^\(persona:[a-f0-9-]{36}:1\)$/);
  });
  it.each(['Ana Ficticia', 'Ána', 'Ficticia', '¿Qué hace FICTICIA?', 'Ána Ficticia y Ána'])('parcial conocido solo rechazo: %p', p => {
    const c = crear(); falla(c, () => c.proyectarPregunta(p));
  });
  it.each(['XÁna FicticiaY', 'ÁnaX FicticiaY', 'preÁnaFicticiapost', 'áNAficticia', 'áNAficticia漢'])('no sustituye substrings: %p', p => {
    const c = crear(); expect(c.proyectarPregunta(p)).toBe(p);
  });
  it('conserva acentos, no promete casefold ni infiere desconocidos', () => {
    const c = crear([{ id: 'id-falso', nombre: 'José Inventado' }]);
    expect(c.proyectarPregunta('Jose Inventadoo y Nombre Desconocido')).toBe('Jose Inventadoo y Nombre Desconocido');
    const d = crear([{ id: 'otro-id', nombre: 'Straße Imaginaria' }]);
    expect(d.proyectarPregunta('STRASSE IMAGINARIO')).toBe('STRASSE IMAGINARIO');
  });
  it('homónimo reconocido rechaza sin candidatos; roster homónimo solo no invalida', () => {
    const c = crear([{ id: 'a', nombre: N }, { id: 'b', nombre: 'ÁNA  FICTICIA' }]);
    expect(c.proyectarPregunta('¿Cómo vamos?')).toBe('¿Cómo vamos?'); falla(c, () => c.proyectarPregunta(N));
  });
  it('parcial compartido no resuelve por parecido', () => {
    const c = crear([{ id: 'a', nombre: 'Luna Sintética' }, { id: 'b', nombre: 'Luna Imaginaria' }]);
    falla(c, () => c.proyectarPregunta('Luna'));
  });
  it('completo más largo precede a completo contenido', () => {
    const c = crear([{ id: 'a', nombre: 'Luna Sintética' }, { id: 'b', nombre: 'Luna Sintética Imaginaria' }]);
    const salida = c.proyectarPregunta('Luna Sintética Imaginaria');
    expect(salida).toMatch(/^persona:[a-f0-9-]{36}:2$/);
  });
  it('solapes completos no contenidos rechazan', () => {
    const c = crear([{ id: 'a', nombre: 'Luna Sol' }, { id: 'b', nombre: 'Sol Estrella' }]);
    falla(c, () => c.proyectarPregunta('Luna Sol Estrella'));
  });
  it('homónimo completo contenido también rechaza por precedencia conservadora', () => {
    const c = crear([{ id: 'a', nombre: 'Luna Sol' }, { id: 'b', nombre: 'Luna Sol' }, { id: 'c', nombre: 'Luna Sol Estrella' }]);
    falla(c, () => c.proyectarPregunta('Luna Sol Estrella'));
  });
  it.each(['x-fixture@example.test', 'Llame +593999999999', 'DNI: 12345678Z', 'cédula=0000000000',
    'pasaporte: FAKE-123', '-----BEGIN PRIVATE KEY-----', '-----BEGIN RSA PRIVATE KEY-----',
    '-----BEGIN EC PRIVATE KEY-----', '-----BEGIN OPENSSH PRIVATE KEY-----', 'sk-abcdefghijklmnop',
    'ghp_abcdefghijklmnop', 'password: sintético', 'contraseña=fixture', 'api_key: fixture',
    'api-key=fixture', 'token: fixture', 'secret=fixture'])('bloqueo patrón acotado sin eco %p', pregunta => {
    const c = crear(); falla(c, () => c.proyectarPregunta(pregunta));
  });
  it.each(['meta +12345678', 'DNI: ABCDE', 'token: 42'])('falso positivo conservador documentado %p', pregunta => {
    const c = crear(); falla(c, () => c.proyectarPregunta(pregunta));
  });
  it.each(['12345678', '593999999999', '+593 999 999 999', 'DNI 12345678', 'clave sin etiqueta',
    'secreto arbitrario', 'x arroba example punto test', 'Tercera Persona Desconocida'])('riesgo residual no detectable permanece local %p', pregunta => {
    expect(crear().proyectarPregunta(pregunta)).toBe(pregunta);
  });
  it.each([null, 42, {}, '', '   ', 'x'.repeat(2001)])('pregunta inválida sin reparación %p', pregunta => {
    const c = crear(); falla(c, () => c.proyectarPregunta(pregunta));
  });
  it.each(resultados())('original/proyección conformes schema exacto $nombre', r => {
    validarSchema17A(schemas17A[r.nombre].resultado, r.datos);
    const salida = crear().registrar(r.nombre, r.datos);
    expect(() => validarSchema17A(schemas17A[r.nombre].resultado, salida.datos)).not.toThrow();
  });
  it('igualdad completa salvo rutas autorizadas T2/persona/tarea/padre', () => {
    const { c, f, proyectados, alias, aliasB, hija, padre } = preparar();
    const esperado = clonar(f); const persona = { id: alias, nombre: alias };
    esperado.resumen.miembros = [persona, { id: aliasB, nombre: aliasB }];
    esperado.listar.datos[0] = { ...esperado.listar.datos[0]!, id: hija, titulo: hija, tareaPadreId: padre, responsable: persona };
    esperado.listar.datos[1] = { ...esperado.listar.datos[1]!, id: padre, titulo: padre };
    esperado.proximos.datos[0] = { ...esperado.proximos.datos[0]!, id: hija, titulo: hija, tareaPadreId: padre, responsable: persona };
    esperado.carga.personas[0]!.miembro = persona; esperado.carga.personas[1]!.miembro = { id: aliasB, nombre: aliasB };
    expect(proyectados).toEqual(resultados(esperado));
    expect(c.proyectarPregunta(N)).toBe(alias);
    expect(c.registrar('listar_tareas', f.listar)).toEqual(proyectados[1]);
  });
  it('padre solo referenciado mantiene alias cuando aparece posteriormente', () => {
    const c = crear(); const f = fixture();
    const antes = c.registrar('proximos_vencimientos', f.proximos).datos as typeof f.proximos;
    const despues = c.registrar('listar_tareas', f.listar).datos as typeof f.listar;
    expect(antes.datos[0]!.tareaPadreId).toBe(despues.datos[1]!.id);
    expect(c.validarReferencia({ tipo: 'TAREA', alias: antes.datos[0]!.tareaPadreId })).toEqual({ tipo: 'TAREA', alias: despues.datos[1]!.id });
  });
  it('arrays vacíos y estimación indisponible intactos', () => {
    const c = crear([]); const f = fixture(); f.listar.datos = [];
    expect(c.registrar('listar_tareas', f.listar).datos).toEqual(f.listar);
    expect(c.registrar('estimar_termino', f.estimar).datos).toEqual(f.estimar);
  });
  it('sin mapas ni originales en JSON; alias no derivado de PII', () => {
    const { c, alias, hija } = preparar(); const json = JSON.stringify(c.entrada(N));
    expect(JSON.stringify(c)).toBe('{}');
    for (const privado of [ID, N, 'hija-fixture', 'padre-fixture', 'Título secreto', 'prueba@example.test']) expect(json).not.toContain(privado);
    expect(json).toContain(P); expect(json).toContain(alias); expect(json).toContain(hija);
    expect(alias).toMatch(/^persona:[a-f0-9-]{36}:1$/); expect(hija).toMatch(/^tarea:[a-f0-9-]{36}:1$/);
    expect(Object.keys(c.entrada('Consulta') as object).sort()).toEqual(['herramientas', 'pregunta', 'resultados']);
  });
  it('namespace nuevo entre consultas', () => {
    const a = preparar(); const b = preparar(); expect(a.alias).not.toBe(b.alias); expect(a.hija).not.toBe(b.hija);
  });
  it('resolver solo backend valida scope y conserva filtros sin filtrar al payload', () => {
    const { c, alias } = preparar();
    expect(c.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId: alias, page: 2, pageSize: 3,
      estado: 'EN_CURSO', prioridad: 'ALTA', vencidas: true })).toEqual({ nombre: 'listar_tareas', argumentos: {
      proyectoId: P, responsableId: ID, page: 2, pageSize: 3, estado: 'EN_CURSO', prioridad: 'ALTA', vencidas: true } });
    expect(JSON.stringify(c.entrada('Consulta'))).not.toContain(ID);
  });
  it.each([ID, N, 'persona:desconocida:1', null, 3])('rechaza responsableId no local %p', responsableId => {
    const c = crear(); falla(c, () => c.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId }));
  });
  it('alias tarea no puede resolver persona', () => {
    const { c, hija } = preparar(); falla(c, () => c.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId: hija }));
  });
  it.each(['PERSONA', 'TAREA'])('rechaza referencia ajena tipo %p', tipo => {
    const uno = preparar(); const dos = preparar();
    falla(dos.c, () => dos.c.validarReferencia({ tipo, alias: tipo === 'PERSONA' ? uno.alias : uno.hija }));
  });
  it('rechaza filtro de otra consulta', () => {
    const a = preparar(); const b = preparar(); falla(b.c, () => b.c.resolverArgumentos('listar_tareas', { proyectoId: P, responsableId: a.alias }));
  });
  it.each([{ tipo: 'PERSONA', alias: 'unknown' }, { tipo: 'OTRO', alias: 'unknown' },
    { tipo: 'PERSONA', alias: ID }, { tipo: 'PERSONA', alias: 'unknown', extra: true }])('referencia inválida %p', ref => {
    const c = crear(); falla(c, () => c.validarReferencia(ref));
  });
  it('rechaza alias de tipo erróneo en referencia y alias ajeno en pregunta', () => {
    const a = preparar(); falla(a.c, () => a.c.validarReferencia({ tipo: 'TAREA', alias: a.alias }));
    const b = preparar(); falla(b.c, () => b.c.proyectarPregunta(a.alias));
  });
  it.each([{ proyectoId: 'otro' }, { proyectoId: P, page: 0 }, { proyectoId: P, extra: true }])('argumentos17A intactos %p', args => {
    const c = crear(); falla(c, () => c.resolverArgumentos('listar_tareas', args));
  });
  it('resultado con persona desconocida o nombre discordante falla sin autoroster', () => {
    for (const miembro of [{ id: 'otra', nombre: N }, { id: ID, nombre: 'Otra Inventada' }]) {
      const c = crear(); const f = fixture(); f.resumen.miembros = [miembro];
      falla(c, () => c.registrar('obtener_resumen_proyecto', f.resumen));
    }
  });
  it('resultado con nombre equivalente normalizado se liga al roster', () => {
    const c = crear(); const f = fixture(); f.resumen.miembros[0]!.nombre = 'A\u0301NA  FICTICIA';
    const p = c.registrar('obtener_resumen_proyecto', f.resumen).datos as typeof f.resumen;
    expect(p.miembros[0]!.nombre).toBe(c.proyectarPregunta(N));
  });
  it('homónimos en resultados no fusionan IDs', () => {
    const r = [{ id: 'a', nombre: N }, { id: 'b', nombre: N }]; const c = crear(r); const f = fixture(); f.resumen.miembros = r;
    const p = c.registrar('obtener_resumen_proyecto', f.resumen).datos as typeof f.resumen;
    expect(p.miembros[0]!.id).not.toBe(p.miembros[1]!.id);
  });
  it('entradas originales y mutaciones posteriores aisladas; salida congelada', () => {
    const r = roster(); const c = crear(r); r[0]!.nombre = 'Otra Persona';
    const f = fixture(); const original = clonar(f); const p = c.registrar('listar_tareas', f.listar);
    expect(f).toEqual(original); f.listar.datos[0]!.titulo = 'Modificado'; f.listar.datos[0]!.responsable!.nombre = 'Otra Persona';
    expect(c.registrar('listar_tareas', original.listar)).toEqual(p);
    expect(Object.isFrozen(p)).toBe(true); expect(Object.isFrozen(p.datos)).toBe(true);
    expect(() => Object.assign(p.datos as object, { extra: true })).toThrow();
  });
  it('dispose idempotente invalida todos los métodos de datos', () => {
    const { c, alias } = preparar(); c.dispose(); c.dispose();
    for (const accion of [() => c.entrada('Consulta'), () => c.proyectarPregunta(N),
      () => c.registrar('estimar_termino', fixture().estimar), () => c.validarReferencia({ tipo: 'PERSONA', alias }),
      () => c.resolverArgumentos('listar_tareas', { proyectoId: P })]) expect(accion).toThrow(ERROR);
  });
  it.each([null, {}, [{ id: '', nombre: N }], [{ id: 'a', nombre: '   ' }],
    [{ id: 'a', nombre: N, extra: true }], [{ id: 'a', nombre: N }, { id: 'a', nombre: N }],
    [{ id: 'persona:externa:1', nombre: N }], [{ id: 'a', nombre: 3 }], [{ id: 'a', nombre: 'Ana 123' }]])('roster inválido %p', r => {
    expect(() => crear(r)).toThrow(new TypeError(ERROR));
  });
  it('rechaza getter de roster sin ejecutarlo', () => {
    const getter = jest.fn(() => N); const p = { id: 'a' }; Object.defineProperty(p, 'nombre', { get: getter, enumerable: true });
    expect(() => crear([p])).toThrow(ERROR); expect(getter).not.toHaveBeenCalled();
  });
  it.each([Object.create({ id: 'a', nombre: N }), new Date(), Object.assign([roster()[0]], { extra: true }), new Array(1)])('rechaza prototipos/arrays inválidos %p', r => {
    expect(() => crear(Array.isArray(r) ? r : [r])).toThrow(ERROR);
  });
  it('rechaza símbolos y contexto extra', () => {
    expect(() => crear([{ ...roster()[0], [Symbol('oculto')]: true }])).toThrow(ERROR);
    expect(() => crearConsultaExperimental17D31({ proyectoId: P, roster: [], extra: true })).toThrow(ERROR);
  });
  it('getter profundo de resultado no ejecutado, invalida operación', () => {
    const c = crear(); const f = fixture(); const getter = jest.fn(() => N);
    Object.defineProperty(f.listar.datos[0]!.responsable, 'nombre', { get: getter });
    falla(c, () => c.registrar('listar_tareas', f.listar)); expect(getter).not.toHaveBeenCalled();
  });
  it('getter en referencia/argumentos sin ejecución', () => {
    const getter = jest.fn(() => ID); const valor = {};
    Object.defineProperty(valor, 'responsableId', { enumerable: true, get: getter });
    const c = crear(); falla(c, () => c.resolverArgumentos('listar_tareas', valor)); expect(getter).not.toHaveBeenCalled();
    const d = crear(); falla(d, () => d.validarReferencia(valor)); expect(getter).not.toHaveBeenCalled();
  });
  it('contexto con getter, prototipo o proyecto inválido no se acepta', () => {
    const getter = jest.fn(() => P); const contexto = { roster: roster() };
    Object.defineProperty(contexto, 'proyectoId', { get: getter, enumerable: true });
    for (const valor of [contexto, Object.create({ proyectoId: P, roster: roster() }),
      { proyectoId: '', roster: [] }, { proyectoId: 3, roster: [] }]) expect(() => crearConsultaExperimental17D31(valor)).toThrow(ERROR);
    expect(getter).not.toHaveBeenCalled();
  });
  it('extras de resultado, prototipos/ciclos y claves peligrosas fallan cerrado', () => {
    const ciclo: unknown[] = []; ciclo.push(ciclo);
    for (const valor of [{ ...fixture().estimar, extra: true }, ciclo,
      JSON.parse('{"__proto__":{}}') as unknown, Object.create({ proyectoId: P })]) {
      const c = crear(); falla(c, () => c.registrar('estimar_termino', valor));
    }
  });
  it('fallos no producen logs ni metadatos de entrada', () => {
    const spies = [jest.spyOn(console, 'log'), jest.spyOn(console, 'error'), jest.spyOn(console, 'warn')];
    try {
      const c = crear(); let capturado: unknown;
      try { c.proyectarPregunta('password: secreto-fixture'); } catch (error) { capturado = error; }
      expect(capturado).toBeInstanceOf(TypeError);
      expect((capturado as Error).message).toBe(ERROR);
      expect((capturado as Error).cause).toBeUndefined();
      expect(JSON.stringify(capturado)).toBe('{}');
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally { for (const spy of spies) spy.mockRestore(); }
  });
  it('fallo inspección Proxy es genérico, sin eco', () => {
    const c = crear(); const proxy = new Proxy({}, { ownKeys() { throw new Error('secreto-fixture'); } });
    falla(c, () => c.registrar('listar_tareas', proxy));
  });
  it.each(['desconocida', '__proto__', 'constructor'])('tool fuera de allowlist %p', nombre => {
    const c = crear(); falla(c, () => c.registrar(nombre, fixture().estimar));
  });
  it('proyecto discordante en resultados o métricas rechaza', () => {
    for (const cambiar of [(f: ReturnType<typeof fixture>) => { f.resumen.proyectoId = 'otro'; },
      (f: ReturnType<typeof fixture>) => { f.resumen.metricas.proyectoId = 'otro'; },
      (f: ReturnType<typeof fixture>) => { f.listar.datos[0]!.proyectoId = 'otro'; }]) {
      const c = crear(); const f = fixture(); cambiar(f);
      falla(c, () => { c.registrar('obtener_resumen_proyecto', f.resumen); c.registrar('listar_tareas', f.listar); });
    }
  });
});
