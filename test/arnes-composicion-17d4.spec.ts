import { crearArnesSintetico17D4, proveedorFalso17D4, INSTRUCCION_FALSA_17D4, type DependenciasSinteticas17D4 } from './helpers/arnes-composicion-17d4';
import { schemas17A, validarSchema17A } from '../src/aplicacion/asistente/schemas-17a';
import { renderRespuesta17A } from '../src/aplicacion/asistente/render-respuesta-17a';
import { inventarioEstructural17D } from '../src/aplicacion/asistente/inventario-17d';
import type { EntradaProveedor17A } from '../src/dominio/puertos/proveedor-ia-17a.port';
import type { NombreTool17A } from '../src/dominio/puertos/lectura-retenida-17a.port';

const P = 'proyecto-fixture-secreto'; const U = 'persona-fixture-uno'; const N = 'Ágata Sintética';
const C = '2026-11-30T12:00:00.000Z';
const noDisponible = { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' };
const meta = { pagina: 1, tamanoPagina: 20, total: 2, totalPaginas: 1 };
const roster = [{ id: U, nombre: N }, { id: 'persona-fixture-dos', nombre: 'Bruno Sintético' }];
function tarea(id: string, padre: string | null = null) {
  return { id, titulo: `Título privado ${id} <b>dato</b>`, proyectoId: P, estado: 'PENDIENTE', prioridad: 'ALTA',
    fechaLimite: C, tareaPadreId: padre, responsable: { id: U, nombre: N }, vencida: true };
}
function fixtures(): Record<NombreTool17A, unknown> {
  return {
    obtener_resumen_proyecto: { proyectoId: P, calculadoEn: C, metricas: { proyectoId: P, calculadoEn: C, total: 2, hechas: 0,
      pendientes: 2, enCurso: 0, trabajoPendiente: 2, vencidas: 2, progreso: 0, ritmo: noDisponible },
    fechas: { fechaInicio: null, fechaFin: null }, miembros: roster },
    listar_tareas: { datos: [tarea('hija-privada', 'padre-privado'), tarea('padre-privado')], meta },
    proximos_vencimientos: { datos: [tarea('hija-privada', 'padre-privado')], meta: { ...meta, total: 1 },
      ventana: { tipo: 'HOY', zonaHoraria: 'UTC', desde: '2026-11-30T00:00:00.000Z', hastaExclusivo: '2026-12-01T00:00:00.000Z' }, calculadoEn: C },
    carga_por_persona: { calculadoEn: C, personas: roster.map(miembro => ({ miembro, countsPendientes: 2, vencidas: 2 })),
      categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 0, vencidas: 0 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }] },
    estimar_termino: { proyectoId: P, calculadoEn: C, tareasRestantes: 2, estimacion: noDisponible },
  };
}
const tool = (nombre: NombreTool17A, extras = {}) => ({ tipo: 'herramienta', nombre, argumentos: { proyectoId: 'proyecto:actual', ...extras } });
const final = (resultado = 0, ruta: Array<string | number> = []) => ({ tipo: 'final', referencias: [{ resultado, ruta }] });
type Paso = (entrada: EntradaProveedor17A, instruccion: string) => unknown | Promise<unknown>;
function entorno(pasos: Paso[], opciones: Partial<DependenciasSinteticas17D4> = {}) {
  const datos = fixtures(); const entradas: EntradaProveedor17A[] = [];
  const verificarActual = jest.fn(async () => true);
  const evidencia = jest.fn(async () => true);
  const leer = jest.fn(async (nombre: NombreTool17A, _argumentos: unknown) => ({ datos: datos[nombre], verificarActual: evidencia }));
  const falso = proveedorFalso17D4(pasos);
  const responder = jest.fn(async (entrada: EntradaProveedor17A) => { entradas.push(entrada); return falso.responder(entrada); });
  const deps: DependenciasSinteticas17D4 = { contexto: { proyectoId: P, roster }, limiteVariableBytes: 1000000,
    deadlineTotalMs: 15000, verificarActual, leer, proveedor: { responder }, ...opciones };
  const arnes = crearArnesSintetico17D4(deps);
  return { arnes, deps, datos, entradas, responder, leer, evidencia, verificarActual };
}
function exitoso(r: Awaited<ReturnType<ReturnType<typeof crearArnesSintetico17D4>['ejecutar']>>) {
  if (!('ok' in r) || !r.ok) throw new Error('Esperado éxito sintético'); return r;
}
const fallo = { ok: false, error: 'Consulta sintética no disponible' };

describe('17D4 composición exclusivamente sintética', () => {
  test('bootstrap vacío e instrucción fuera del payload; alias nominativo coherente y filtros solo backend', async () => {
    let persona = '';
    const e = entorno([
      (entrada, instruccion) => {
        expect(instruccion).toBe(INSTRUCCION_FALSA_17D4); expect(instruccion).toContain('proyecto:actual');
        expect(Object.keys(entrada).sort()).toEqual(['herramientas', 'pregunta', 'resultados']);
        expect(entrada.resultados).toEqual([]); expect(entrada.herramientas).toEqual(schemas17A);
        persona = entrada.pregunta.match(/persona:[\w:-]+/)![0]; return tool('obtener_resumen_proyecto');
      }, entrada => {
        const d = entrada.resultados[0]!.datos as { miembros: { id: string; nombre: string }[]; proyectoId: string; metricas: { proyectoId: string } };
        expect(d.miembros[0]).toEqual({ id: persona, nombre: persona });
        expect(d.proyectoId).toBe('proyecto:actual'); expect(d.metricas.proyectoId).toBe('proyecto:actual');
        return tool('listar_tareas', { responsableId: persona });
      }, () => final(1, ['datos']),
    ]);
    const r = exitoso(await e.arnes.ejecutar(`Pendientes de ${N}`));
    expect(e.leer.mock.calls[1]![1]).toEqual({ proyectoId: P, responsableId: U });
    expect(r.respuesta).toContain('Título privado'); expect(r.respuesta).toContain(N);
    expect(r.respuesta).toContain('Contexto de esta lectura'); expect(r.respuesta).toContain('"total":2');
    for (const entrada of e.entradas) {
      const s = JSON.stringify(entrada); for (const secreto of [P, U, N, 'Título privado', 'hija-privada', 'padre-privado']) expect(s).not.toContain(secreto);
    }
    expect(r.mediciones).toHaveLength(3); expect(JSON.stringify(r.mediciones)).not.toContain(P);
  });

  test.each(Object.keys(schemas17A) as NombreTool17A[])('schema, cifras, metadata y render original: %s', async nombre => {
    const e = entorno([() => tool(nombre, nombre === 'proximos_vencimientos' ? { ventana: 'HOY' } : {}), entrada => {
      const proyeccion = entrada.resultados[0]!.datos;
      validarSchema17A(schemas17A[nombre].resultado, proyeccion);
      // Máscara solo de las rutas de identidad/recurso autorizadas; todo lo demás literal.
      const mascara = (valor: unknown): unknown => {
        if (Array.isArray(valor)) return valor.map(mascara);
        if (valor !== null && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) =>
          [k, ['id', 'nombre', 'titulo', 'proyectoId', 'tareaPadreId'].includes(k) && v !== null ? '[OPACO]' : mascara(v)]));
        return valor;
      };
      expect(mascara(proyeccion)).toEqual(mascara(e.datos[nombre]));
      const texto = JSON.stringify(proyeccion);
      for (const secreto of [P, U, N, 'Título privado', 'hija-privada', 'padre-privado']) expect(texto).not.toContain(secreto);
      if (nombre === 'estimar_termino') expect((proyeccion as { proyectoId: string }).proyectoId).toBe('proyecto:actual');
      if (nombre === 'listar_tareas' || nombre === 'proximos_vencimientos') {
        expect((proyeccion as { datos: { proyectoId: string }[] }).datos.every(t => t.proyectoId === 'proyecto:actual')).toBe(true);
      }
      return final();
    }]);
    const antes = JSON.stringify(e.datos);
    const r = exitoso(await e.arnes.ejecutar('Resumen estructural'));
    expect(r.respuesta).toBe(renderRespuesta17A(final().referencias, [{ nombre, datos: e.datos[nombre] }]));
    expect(JSON.stringify(e.datos)).toBe(antes);
    expect(e.responder).toHaveBeenCalledTimes(2);
    expect(r.mediciones.every(m => m.T === m.V + m.F + m.C)).toBe(true);
  });

  test('tarea/padre, personas y namespace se mantienen entre tools sin traducir alias internos entre módulos', async () => {
    let primera: unknown;
    const e = entorno([() => tool('listar_tareas'), entrada => { primera = entrada.resultados[0]!.datos; return tool('proximos_vencimientos', { ventana: 'HOY' }); }, entrada => {
      const a = primera as { datos: { id: string; titulo: string; tareaPadreId: string; responsable: { id: string } }[] };
      const b = entrada.resultados[1]!.datos as typeof a;
      expect(a.datos[0]!.tareaPadreId).toBe(a.datos[1]!.id); expect(a.datos[0]!.titulo).toBe(a.datos[0]!.id);
      expect(b.datos[0]).toEqual(a.datos[0]);
      expect(a.datos[0]!.id.split(':')[1]).toBe(a.datos[0]!.responsable.id.split(':')[1]);
      return final(1);
    }]);
    exitoso(await e.arnes.ejecutar('Vencimientos'));
  });

  test('personas resumen/carga coherentes, incluso homónimos estructurados por ID', async () => {
    const iguales = roster.map(p => ({ ...p, nombre: 'Nombre Sintético' }));
    const e = entorno([() => tool('obtener_resumen_proyecto'), () => tool('carga_por_persona'), entrada => {
      const a = entrada.resultados[0]!.datos as { miembros: unknown[] };
      const b = entrada.resultados[1]!.datos as { personas: { miembro: unknown }[] };
      expect(b.personas.map(p => p.miembro)).toEqual(a.miembros); expect(a.miembros[0]).not.toEqual(a.miembros[1]); return final(1);
    }], { contexto: { proyectoId: P, roster: iguales } });
    (e.datos.obtener_resumen_proyecto as { miembros: unknown }).miembros = iguales;
    (e.datos.carga_por_persona as { personas: unknown }).personas = iguales.map(miembro => ({ miembro, countsPendientes: 0, vencidas: 0 }));
    exitoso(await e.arnes.ejecutar('Carga estructural'));
  });

  test.each([`Pendientes Ágata`, 'Persona persona:ajena:1', 'Tarea tarea:ajena:1', 'proyecto:actual', P, U, 'Correo x@example.test', 'token: secreto'])('pregunta rechazada sin eco ni proveedor: %s', async pregunta => {
    const e = entorno([]); expect(await e.arnes.ejecutar(pregunta)).toEqual(fallo); expect(e.responder).not.toHaveBeenCalled();
  });
  test('homónimo nominativo falla cerrado sin exponer roster', async () => {
    const e = entorno([], { contexto: { proyectoId: P, roster: [{ id: 'uno', nombre: N }, { id: 'dos', nombre: N }] } });
    expect(await e.arnes.ejecutar(`Carga de ${N}`)).toEqual(fallo); expect(e.responder).not.toHaveBeenCalled();
  });
  test('diagnóstico local declarado no es final17A, ni detección automática, ni fallo auth por título ausente', async () => {
    const e = entorno([]); expect(await e.arnes.ejecutar('Tema de tareas', 'TEMA_DECLARADO')).toEqual({ diagnosticoLocal: 'TEMA_INDETERMINADO' });
    expect(e.responder).not.toHaveBeenCalled();
    const estructural = entorno([() => tool('listar_tareas'), () => final(0, ['datos', 0, 'estado'])]);
    exitoso(await estructural.arnes.ejecutar('Tema no interpretado automáticamente'));
  });

  test.each([P, '', 'proyecto:otro', ' proyecto:actual', null])('scope inválido %s no alcanza fuente', async proyectoId => {
    const e = entorno([() => ({ tipo: 'herramienta', nombre: 'listar_tareas', argumentos: { proyectoId } })]);
    expect(await e.arnes.ejecutar('Listar')).toEqual(fallo); expect(e.leer).not.toHaveBeenCalled();
  });
  test.each([U, N, 'persona:otro:1', 'tarea:otro:1', ''])('responsable no emitido %s se rechaza', async responsableId => {
    const e = entorno([() => tool('listar_tareas', { responsableId })]);
    expect(await e.arnes.ejecutar('Listar')).toEqual(fallo); expect(e.leer).not.toHaveBeenCalled();
  });
  test('alias entre consultas no se reutiliza; contextos aislados', async () => {
    let a = ''; const uno = entorno([() => tool('obtener_resumen_proyecto'), entrada => {
      a = (entrada.resultados[0]!.datos as { miembros: { id: string }[] }).miembros[0]!.id; return final();
    }]); exitoso(await uno.arnes.ejecutar('Resumen'));
    const dos = entorno([() => tool('listar_tareas', { responsableId: a })]); expect(await dos.arnes.ejecutar('Listado')).toEqual(fallo);
    let b = ''; const tres = entorno([() => tool('obtener_resumen_proyecto'), entrada => {
      b = (entrada.resultados[0]!.datos as { miembros: { id: string }[] }).miembros[0]!.id; return final();
    }]); exitoso(await tres.arnes.ejecutar('Resumen')); expect(b).not.toBe(a);
  });

  test('gate V frontera exacta Unicode, aunque T excede límite; exceso inicial no llama proveedor', async () => {
    const pregunta = 'Resumen 中文 🦉'; const entrada = { pregunta, herramientas: schemas17A, resultados: [] };
    const inv = inventarioEstructural17D(entrada); const V = inv.secciones.pregunta + inv.secciones.resultados;
    expect(inv.totalBytes).toBeGreaterThan(V); expect(V).toBeGreaterThan(pregunta.length);
    const justo = entorno([() => final()], { limiteVariableBytes: V });
    expect(await justo.arnes.ejecutar(pregunta)).toEqual(fallo); expect(justo.responder).toHaveBeenCalledTimes(1); // final vacía no es válida
    const exceso = entorno([], { limiteVariableBytes: V - 1 });
    expect(await exceso.arnes.ejecutar(pregunta)).toEqual(fallo); expect(exceso.responder).not.toHaveBeenCalled();
  });
  test('gate se aplica también tras acumular resultados: no segunda llamada ni truncamiento', async () => {
    const e = entorno([() => tool('listar_tareas')], { limiteVariableBytes: 100 });
    expect(await e.arnes.ejecutar('Listado')).toEqual(fallo); expect(e.responder).toHaveBeenCalledTimes(1); expect(e.leer).toHaveBeenCalledTimes(1);
  });
  test.each([undefined, 0, -1, 1.5, '100', NaN, Infinity])('límite obligatorio inválido %s', async limiteVariableBytes => {
    const e = entorno([], { limiteVariableBytes }); expect(await e.arnes.ejecutar('Listado')).toEqual(fallo); expect(e.responder).not.toHaveBeenCalled();
  });
  test.each([undefined, 0, 15001, '100', NaN])('deadline inválido %s', async deadlineTotalMs => {
    const e = entorno([], { deadlineTotalMs }); expect(await e.arnes.ejecutar('Listado')).toEqual(fallo); expect(e.responder).not.toHaveBeenCalled();
  });

  test('máximo3 incluyendo final; tercera tool no ejecutada, sin cuarta reparación', async () => {
    const e = entorno([() => tool('estimar_termino'), () => tool('estimar_termino'), () => tool('listar_tareas'), () => final()]);
    expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo); expect(e.responder).toHaveBeenCalledTimes(3); expect(e.leer).toHaveBeenCalledTimes(2);
  });
  test('fallo proveedor no reintenta', async () => {
    const e = entorno([() => { throw new Error(`privado ${N}`); }, () => final()]);
    expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo); expect(e.responder).toHaveBeenCalledTimes(1);
  });
  test.each([
    { tipo: 'final', respuesta: '99 tareas inventadas', referencias: [] },
    { tipo: 'final', referencias: [] }, final(5), final(0, ['constructor']), final(0, ['miembros', 99]),
    { tipo: 'final', referencias: [{ resultado: 0, ruta: [] }, { resultado: 0, ruta: [] }] },
    { tipo: 'final', referencias: [{ resultado: 0, ruta: [], nombre: 'Inventado' }] },
    { tipo: 'herramienta', nombre: 'eliminar_tarea', argumentos: { proyectoId: 'proyecto:actual' } },
    tool('listar_tareas', { usuarioId: U }), tool('listar_tareas', { cifras: 999 }),
  ])('salida/refs/campos inventados fallan sin prosa proveedor %#', async salida => {
    const e = entorno([() => tool('obtener_resumen_proyecto'), () => salida]);
    expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo);
  });
  test('accessors no ejecutados, sparse/prototipos/símbolos rechazados en output', async () => {
    const getter = jest.fn(() => 'final'); const accesor = Object.defineProperty({}, 'tipo', { get: getter, enumerable: true });
    for (const mal of [accesor, { tipo: 'final', referencias: new Array(1) }, Object.assign(Object.create({ tipo: 'final' }) as object, { referencias: [] }), { tipo: 'final', referencias: [], [Symbol('x')]: 1 }]) {
      const e = entorno([() => mal]); expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo);
    }
    expect(getter).not.toHaveBeenCalled();
  });

  test('revocación antes proveedor y al retornar proveedor descarta sin tool', async () => {
    const previo = entorno([], { verificarActual: async () => false }); expect(await previo.arnes.ejecutar('Resumen')).toEqual(fallo); expect(previo.responder).not.toHaveBeenCalled();
    let valido = true;
    const e = entorno([() => { valido = false; return tool('listar_tareas'); }], { verificarActual: async () => valido });
    expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo); expect(e.leer).not.toHaveBeenCalled();
  });
  test('revocación al retornar tool y antes siguiente proveedor descarta todos los datos', async () => {
    const e = entorno([() => tool('listar_tareas')]); e.evidencia.mockResolvedValue(false);
    expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo); expect(e.responder).toHaveBeenCalledTimes(1);
  });
  test('evidencia anterior no seleccionada se revalida después de proveedor y antes de final', async () => {
    let viva = true;
    const e = entorno([() => tool('obtener_resumen_proyecto'), () => tool('listar_tareas'), () => { viva = false; return final(1); }]);
    let llamadas = 0;
    e.deps.leer = async nombre => ({ datos: e.datos[nombre], verificarActual: ++llamadas === 1 ? async () => viva : async () => true });
    expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo); expect(e.responder).toHaveBeenCalledTimes(3);
  });
  test('última revalidación ocurre después del render y puede denegar final', async () => {
    let n = 0; const e = entorno([() => tool('listar_tareas'), () => final()]);
    e.evidencia.mockImplementation(async () => ++n < 4);
    expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo); expect(n).toBe(4);
  });
  test('fallo de acreditación no es vacío ni cero; error de fuente no filtra causa', async () => {
    const e = entorno([() => tool('listar_tareas')], { leer: async () => { throw new Error(P); } });
    expect(await e.arnes.ejecutar('Resumen')).toEqual(fallo);
  });
  test('timeout proveedor: resultado tardío no continúa ni publica, sin retries', async () => {
    jest.useFakeTimers();
    try {
      let resolver!: (v: unknown) => void;
      const e = entorno([() => new Promise(resolve => { resolver = resolve; })], { deadlineTotalMs: 20 });
      const pendiente = e.arnes.ejecutar('Resumen'); await jest.advanceTimersByTimeAsync(21);
      expect(await pendiente).toEqual(fallo); resolver(tool('listar_tareas')); await jest.advanceTimersByTimeAsync(1);
      expect(e.leer).not.toHaveBeenCalled(); expect(e.responder).toHaveBeenCalledTimes(1);
    } finally { jest.useRealTimers(); }
  });
  test('timeout fuente: resolución tardía no se registra ni dispara proveedor', async () => {
    jest.useFakeTimers();
    try {
      let resolver!: (v: { datos: unknown; verificarActual(): Promise<boolean> }) => void;
      const e = entorno([() => tool('listar_tareas')], { deadlineTotalMs: 20, leer: () => new Promise(resolve => { resolver = resolve; }) });
      const pendiente = e.arnes.ejecutar('Resumen'); await jest.advanceTimersByTimeAsync(21); expect(await pendiente).toEqual(fallo);
      resolver({ datos: e.datos.listar_tareas, verificarActual: async () => true }); await jest.advanceTimersByTimeAsync(1);
      expect(e.responder).toHaveBeenCalledTimes(1);
    } finally { jest.useRealTimers(); }
  });
  test('original copiado: mutación posterior de fuente no cambia render ni cifras; provider no puede mutar entradas', async () => {
    const e = entorno([() => tool('estimar_termino'), entrada => {
      expect(Object.isFrozen(entrada.resultados[0]!.datos)).toBe(true);
      (e.datos.estimar_termino as { tareasRestantes: number }).tareasRestantes = 999;
      return final();
    }]); const r = exitoso(await e.arnes.ejecutar('Estimación')); expect(r.respuesta).toContain('"tareasRestantes":2'); expect(r.respuesta).not.toContain('999');
  });
  test('sin logs con contenido ni mapas serializados', async () => {
    const spies = [jest.spyOn(console, 'log'), jest.spyOn(console, 'warn'), jest.spyOn(console, 'error')];
    try {
      const e = entorno([() => tool('obtener_resumen_proyecto'), () => final()]); expect(JSON.stringify(e.arnes)).toBe('{}');
      exitoso(await e.arnes.ejecutar('Resumen')); spies.forEach(s => expect(s).not.toHaveBeenCalled());
    } finally { spies.forEach(s => s.mockRestore()); }
  });

  test('ordinal exterior por aparición en pregunta, no por orden de roster interno31', async () => {
    const e = entorno([entrada => {
      const a = entrada.pregunta.match(/persona:[\w:-]+/g)!;
      expect(a[0]).toMatch(/:1$/); expect(a[1]).toMatch(/:2$/);
      return tool('obtener_resumen_proyecto');
    }, entrada => {
      const a = entrada.pregunta.match(/persona:[\w:-]+/g)!;
      const miembros = (entrada.resultados[0]!.datos as { miembros: { id: string }[] }).miembros;
      expect(miembros[0]!.id).toBe(a[1]); expect(miembros[1]!.id).toBe(a[0]); return final();
    }]); exitoso(await e.arnes.ejecutar(`Carga de Bruno Sintético y ${N}`));
  });
  test('null, página vacía fuera de rango y total backend conservado, nunca inferido', async () => {
    const e = entorno([() => tool('listar_tareas', { page: 8 }), entrada => {
      expect(entrada.resultados[0]!.datos).toEqual({ datos: [], meta: { ...meta, pagina: 8 } }); return final();
    }]); e.datos.listar_tareas = { datos: [], meta: { ...meta, pagina: 8 } };
    const r = exitoso(await e.arnes.ejecutar('Listado')); expect(r.respuesta).toContain('"total":2');
    const nulo = entorno([() => tool('listar_tareas'), entrada => {
      expect((entrada.resultados[0]!.datos as { datos: { responsable: unknown; tareaPadreId: unknown }[] }).datos[0]!.responsable).toBeNull(); return final();
    }]); nulo.datos.listar_tareas = { datos: [{ ...tarea('sin-asignar'), responsable: null }], meta: { ...meta, total: 1 } };
    exitoso(await nulo.arnes.ejecutar('Listado'));
  });
  test('página máxima100 íntegra con Unicode y tres rondas acumuladas; sin truncar ni recálculo', async () => {
    const e = entorno([() => tool('listar_tareas', { pageSize: 100 }), () => tool('carga_por_persona'), entrada => {
      expect(entrada.resultados).toHaveLength(2);
      const datos = (entrada.resultados[0]!.datos as { datos: unknown[] }).datos; expect(datos).toHaveLength(100);
      return final(0, ['datos']);
    }]);
    e.datos.listar_tareas = { datos: Array.from({ length: 100 }, (_, i) => ({ ...tarea(`sintetica-${i}`), titulo: '中文 🦉 título privado' })),
      meta: { pagina: 1, tamanoPagina: 100, total: 138, totalPaginas: 2 } };
    const r = exitoso(await e.arnes.ejecutar('Listado Unicode'));
    expect(r.respuesta).toContain('"total":138'); expect(r.mediciones[2]!.V).toBeGreaterThan(r.mediciones[1]!.V);
  });
  test.each(['nombre-no-concordante', 'persona-desconocida', 'proyecto-diferente', 'schema-incompleto'])('fuente no acreditable %s descarta sin segunda llamada', async caso => {
    const e = entorno([() => tool('listar_tareas')]); const t = tarea('sintetica');
    if (caso === 'nombre-no-concordante') t.responsable.nombre = 'Otra Identidad';
    if (caso === 'persona-desconocida') t.responsable.id = 'ajeno';
    if (caso === 'proyecto-diferente') t.proyectoId = 'otro';
    e.datos.listar_tareas = caso === 'schema-incompleto' ? { datos: [t] } : { datos: [t], meta };
    expect(await e.arnes.ejecutar('Listado')).toEqual(fallo); expect(e.responder).toHaveBeenCalledTimes(1);
  });
  test('args con accessor no se ejecutan y campos extra/prototipos no se reparan', async () => {
    const getter = jest.fn(() => 'proyecto:actual');
    const args = Object.defineProperty({}, 'proyectoId', { get: getter, enumerable: true });
    const e = entorno([() => ({ tipo: 'herramienta', nombre: 'listar_tareas', argumentos: args })]);
    expect(await e.arnes.ejecutar('Listado')).toEqual(fallo); expect(getter).not.toHaveBeenCalled(); expect(e.leer).not.toHaveBeenCalled();
  });
  test('revocación inmediatamente antes tool, después de proveedor válido, no alcanza fuente', async () => {
    let comenzarCuenta = false; let n = 0;
    const e = entorno([() => { comenzarCuenta = true; return tool('listar_tareas'); }], {
      verificarActual: async () => !comenzarCuenta || ++n < 2,
    });
    expect(await e.arnes.ejecutar('Listado')).toEqual(fallo); expect(e.leer).not.toHaveBeenCalled(); expect(n).toBe(2);
  });
  test('deadline total incluye guardas; no inicia proveedor si admisión sintética vence', async () => {
    jest.useFakeTimers();
    try {
      const e = entorno([], { deadlineTotalMs: 20, verificarActual: () => new Promise(() => undefined) });
      const pendiente = e.arnes.ejecutar('Listado'); await jest.advanceTimersByTimeAsync(21);
      expect(await pendiente).toEqual(fallo); expect(e.responder).not.toHaveBeenCalled();
    } finally { jest.useRealTimers(); }
  });
  test('rechazo tardío del proveedor se observa sin rechazo no manejado ni continuación', async () => {
    jest.useFakeTimers();
    try {
      let rechazar!: (e: Error) => void;
      const e = entorno([() => new Promise((_resolve, reject) => { rechazar = reject; })], { deadlineTotalMs: 20 });
      const pendiente = e.arnes.ejecutar('Listado'); await jest.advanceTimersByTimeAsync(21); expect(await pendiente).toEqual(fallo);
      rechazar(new Error('Dato sintético privado')); await jest.advanceTimersByTimeAsync(1); expect(e.leer).not.toHaveBeenCalled();
    } finally { jest.useRealTimers(); }
  });
  test('pregunta2000 UTF16 no truncada; expansión de alias que excede2000 falla cerrado', async () => {
    const pregunta = '中'.repeat(2000); const e = entorno([entrada => { expect(entrada.pregunta).toBe(pregunta); return tool('estimar_termino'); }, () => final()]);
    exitoso(await e.arnes.ejecutar(pregunta));
    const expandida = entorno([]); expect(await expandida.arnes.ejecutar(`${N} `.repeat(80))).toEqual(fallo); expect(expandida.responder).not.toHaveBeenCalled();
  });
  test('resumen y carga completos150 personas sin heredar límite100 ni truncar', async () => {
    const muchos = Array.from({ length: 150 }, (_, i) => ({ id: `fixture-miembro-${i}`, nombre: `Persona ${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + i % 26)}` }));
    const e = entorno([() => tool('obtener_resumen_proyecto'), () => tool('carga_por_persona'), entrada => {
      const a = (entrada.resultados[0]!.datos as { miembros: unknown[] }).miembros;
      const b = (entrada.resultados[1]!.datos as { personas: { miembro: unknown }[] }).personas;
      expect(a).toHaveLength(150); expect(b.map(p => p.miembro)).toEqual(a); return final(1, ['personas']);
    }], { contexto: { proyectoId: P, roster: muchos } });
    (e.datos.obtener_resumen_proyecto as { miembros: unknown }).miembros = muchos;
    (e.datos.carga_por_persona as { personas: unknown }).personas = muchos.map(miembro => ({ miembro, countsPendientes: 0, vencidas: 0 }));
    exitoso(await e.arnes.ejecutar('Resumen estructural'));
  });
  test('reutilizar fábrica abre operación nueva sin retenciones ni namespace compartido', async () => {
    const alias: string[] = [];
    const terminar: Paso = entrada => { alias.push((entrada.resultados[0]!.datos as { miembros: { id: string }[] }).miembros[0]!.id); return final(); };
    const empezar: Paso = entrada => { expect(entrada.resultados).toEqual([]); return tool('obtener_resumen_proyecto'); };
    const e = entorno([empezar, terminar, empezar, terminar]);
    exitoso(await e.arnes.ejecutar('Resumen')); exitoso(await e.arnes.ejecutar('Resumen')); expect(alias[0]).not.toBe(alias[1]);
  });
  test('presupuesto de tres llamadas no permite reparación tras final inválida', async () => {
    const e = entorno([() => tool('listar_tareas'), () => ({ tipo: 'final', referencias: [], respuesta: '<script>inventado</script>' }), () => final()]);
    expect(await e.arnes.ejecutar('Listado')).toEqual(fallo); expect(e.responder).toHaveBeenCalledTimes(2);
  });
});
