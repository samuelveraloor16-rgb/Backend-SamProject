import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { fuentesRetenidas17A } from './fuentes-retenidas-17a';
import { CapturaHerramientas17A } from '../../aplicacion/asistente/captura-herramientas-17a';
import { Guarda17A } from '../../aplicacion/asistente/guarda-17a';
import { fallo } from '../../aplicacion/asistente/obtener-resumen-proyecto';
import type { NombreTool17A } from '../../dominio/puertos/lectura-retenida-17a.port';
import { clonarInterno17A } from '../../aplicacion/asistente/datos-seguros-17a';
import { componerAsistente17A } from './componer-asistente-17a';
import { ProveedorFalso17A, diferido17A } from '../../../test/helpers/proveedor-falso-17a';
import { PrismaResumenRetenido17A } from './prisma-resumen-retenido-17a';

const fecha = new Date('2026-11-30T12:00:00.000Z');
function escenario() {
  const t = { id: 't', proyectoId: 'p', tareaPadreId: null, tareaPadre: null, subtareas: [],
    responsableId: 'persona', estado: 'EN_CURSO', prioridad: 'ALTA', titulo: 'Texto', fechaLimite: fecha };
  const snapshot = [clonarInterno17A(t)]; const actuales = [clonarInterno17A(t)];
  const estado = { actor: true, visible: true, activo: true, espacio: 'e', persona: true, vinculo: true, rompe: false, abierta: false };
  const identidad = { verificarActual: jest.fn(async () => estado.actor ? { usuarioId: 'u' } : null) };
  const acceso = { leerActual: jest.fn(async () => estado.visible ? { espacioId: estado.espacio, asistenteActivo: estado.activo } : null) };
  const proyectoTx = jest.fn(async (a: Prisma.ProyectoFindFirstArgs) => a.select?.nombre ?
    { id: 'p', nombre: 'Nombre', espacioId: 'e', fechaInicio: null, fechaFin: null } : { espacioId: 'e', espacio: { asistenteActivo: true } });
  const miembrosTx = jest.fn(async (a: Prisma.ProyectoMiembroFindManyArgs) => a.select?.usuario ?
    [{ usuario: { id: 'persona', nombre: 'Ana' } }] : [{ usuarioId: 'persona' }]);
  const tareasTx = jest.fn(async (a: Prisma.TareaFindManyArgs) => clonarInterno17A(a.where?.subtareas ? snapshot.filter(t => !t.subtareas.length) : snapshot));
  const rawTx = jest.fn(async (sql: TemplateStringsArray, ..._args: unknown[]) => {
    const forma=sql.join('?').replace(/\s+/g,' ').trim();
    if(forma==="SELECT statement_timestamp() AT TIME ZONE 'UTC' AS corte"||forma==='SELECT statement_timestamp() AS corte')return [{corte:fecha}];
    if(forma.includes('AS "tareasPrincipales"'))return [{tareasPrincipales:snapshot.filter(t=>t.tareaPadreId===null).length,subtareas:snapshot.filter(t=>t.tareaPadreId!==null).length}];
    if(forma.includes('FROM "eventos_finalizacion_tarea"'))return [];
    throw new Error('SQL de fixture no acreditado');
  });
  const tx = { proyecto: { findFirst: proyectoTx }, proyectoMiembro: { findMany: miembrosTx, count: async () => 1 },
    tarea: { findMany: tareasTx, count: async () => snapshot.length },
    membresia: { findMany: async () => [{ usuario: { id: 'persona', nombre: 'Ana' } }], count: async () => 1 },
    $queryRaw: rawTx,
    fronteraHistorialFinalizaciones: { findUnique: async () => null } };
  const transaction = jest.fn(async (f: (x: unknown) => Promise<unknown>) => {
    estado.abierta = true; try { return await f(tx); } finally { estado.abierta = false; }
  });
  const rootTareas = jest.fn(async () => { if (estado.rompe) throw new Error('privado'); return clonarInterno17A(actuales); });
  const rootMiembros = jest.fn(async () => estado.persona && estado.vinculo ? [{ usuarioId: 'persona' }] : []);
  const db = { $transaction: transaction, tarea: { findMany: rootTareas }, proyectoMiembro: { findMany: rootMiembros },
    proyecto: { findFirst: async () => estado.visible ? { espacioId: estado.espacio, espacio: { asistenteActivo: estado.activo } } : null },
    membresia: { findMany: async () => estado.persona ? [{ usuarioId: 'persona' }] : [] } } as unknown as PrismaService;
  const guarda = new Guarda17A(identidad, acceso, 'p', 'e', 'u');
  const herramientas = new CapturaHerramientas17A(fuentesRetenidas17A(db, 'p', 'u', 'e'), identidad, acceso, guarda);
  return { db, identidad, acceso, herramientas, estado, snapshot, transaction, tareasTx, proyectoTx, miembrosTx, rootTareas, rootMiembros, rawTx,
    cambiar: () => { actuales[0]!.proyectoId = 'otro'; }, mutarOriginal: () => { snapshot[0]!.titulo = 'NO'; } };
}
describe('17A evidencia ORIGINAL con adaptadores reales sobre dobles (no PG)', () => {
  const nombres: NombreTool17A[] = ['obtener_resumen_proyecto', 'listar_tareas', 'proximos_vencimientos', 'carga_por_persona', 'estimar_termino'];
  test.each(nombres)('%s captura y vuelve a usar evidencia fuera de tx sin nueva lectura fuente', async nombre => {
    const c = escenario(); const r = await c.herramientas.ejecutar(nombre, { proyectoId: 'p',
      ...(nombre === 'proximos_vencimientos' ? { ventana: 'HOY' } : {}) });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(c.estado.abierta).toBe(false); expect(c.transaction).toHaveBeenCalledTimes(1);
    const lecturas = c.tareasTx.mock.calls.length;
    expect(await r.datos.verificarActual()).toEqual({ ok: true, datos: true });
    expect(c.transaction).toHaveBeenCalledTimes(1); expect(c.tareasTx).toHaveBeenCalledTimes(lecturas);
    expect(JSON.stringify(r)).not.toMatch(/testigos|contextos|miembrosVigentes|verificarActual|responsableId/);
    c.cambiar(); expect(await r.datos.verificarActual()).toEqual(fallo('NO_DISPONIBLE'));
  });
  test.each(nombres)('%s no devuelve éxito cuando falla acreditación inicial', async nombre => {
    const c = escenario(); c.estado.rompe = true;
    expect(await c.herramientas.ejecutar(nombre, { proyectoId: 'p',
      ...(nombre === 'proximos_vencimientos' ? { ventana: 'HOY' } : {}) })).toEqual(fallo('NO_DISPONIBLE'));
  });
  test.each(['listar_tareas', 'proximos_vencimientos', 'carga_por_persona'] as const)('%s revoca identidad expuesta sin retirar solo nombre', async nombre => {
    const c = escenario(); const r = await c.herramientas.ejecutar(nombre, { proyectoId: 'p',
      ...(nombre === 'proximos_vencimientos' ? { ventana: 'HOY' } : {}) });
    expect(r.ok).toBe(true); if (!r.ok) return;
    c.estado.persona = false;
    expect(await r.datos.verificarActual()).toEqual(fallo('NO_DISPONIBLE'));
  });
  test.each(['persona', 'vinculo'] as const)('resumen invalida nombre de otra persona al perder %s', async campo => {
    const c = escenario(); const r = await c.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.datos.datos).toMatchObject({ miembros: [{ id: 'persona', nombre: 'Ana' }], metricas: { trabajoPendiente: 1, total: 1 } });
    c.estado[campo] = false;
    expect(await r.datos.verificarActual()).toEqual(fallo('NO_DISPONIBLE'));
    expect(c.rootMiembros.mock.calls.length).toBeGreaterThan(1);
  });
  test.each(['actor', 'visible', 'activo', 'espacio'] as const)('guarda actual confirma denegación %s', async campo => {
    const c = escenario(); const r = await c.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' });
    expect(r.ok).toBe(true); if (!r.ok) return;
    if (campo === 'espacio') c.estado.espacio = 'otro'; else c.estado[campo] = false;
    expect(await r.datos.verificarActual()).toEqual(fallo(campo === 'actor' ? 'NO_AUTENTICADO' : campo === 'activo' ? 'NO_PERMITIDO' : 'NO_ENCONTRADO'));
  });
  test('fallo raíz no filtra error ni se convierte en cero', async () => {
    const c = escenario(); const r = await c.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' });
    if (!r.ok) throw new Error('fixture'); c.estado.rompe = true;
    expect(await r.datos.verificarActual()).toEqual(fallo('NO_DISPONIBLE'));
  });
  test('resumen select fuente ampliado exacto, una tx y estructura antes del cierre', async () => {
    const c = escenario(); const r = await c.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' });
    expect(r.ok).toBe(true); expect(c.tareasTx).toHaveBeenCalledTimes(2);
    expect(c.tareasTx.mock.calls[0]![0].where).toEqual({ proyectoId: 'p', subtareas: { none: {} } });
    expect(c.tareasTx.mock.calls[0]![0].select).toMatchObject({ estado: true, fechaLimite: true, id: true, tareaPadre: expect.anything() });
    expect(c.tareasTx.mock.calls[1]![0].where).toEqual({ proyectoId: 'p' });
    expect(c.miembrosTx).toHaveBeenCalledWith({ where: { proyectoId: 'p', usuario: { membresias: { some: { espacioId: 'e' } } } },
      select: { usuario: { select: { id: true, nombre: true } } }, orderBy: { usuarioId: 'asc' } });
  });
  test('resumen retenido ejecuta RF22 actual: reloj UTC, agregado físico y ventana ISO en la misma tx',async()=>{
    const c=escenario();const r=await c.herramientas.ejecutar('obtener_resumen_proyecto',{proyectoId:'p'});
    expect(r.ok).toBe(true);if(!r.ok)throw Error('resumen');
    expect(r.datos.datos).toMatchObject({metricas:{total:1,tareasPrincipales:1,subtareas:0}});
    expect(c.transaction).toHaveBeenCalledTimes(1);expect(c.rawTx).toHaveBeenCalledTimes(3);
    expect(c.rawTx.mock.calls[0]![0].join('?').replace(/\s+/g,' ').trim()).toBe("SELECT statement_timestamp() AT TIME ZONE 'UTC' AS corte");
    expect(c.rawTx.mock.calls[1]!.slice(1)).toEqual(['p']);
    expect(c.rawTx.mock.calls[2]!.slice(1)).toEqual(['p',expect.any(String),fecha.toISOString()]);
  });
  test('reloj inválido de RF22 no se sustituye por cero ni libera resultado',async()=>{
    const c=escenario();c.rawTx.mockResolvedValueOnce([{corte:new Date(NaN)}]);
    expect(await c.herramientas.ejecutar('obtener_resumen_proyecto',{proyectoId:'p'})).toEqual(fallo('NO_DISPONIBLE'));
    expect(c.rawTx).toHaveBeenCalledTimes(1);
  });
  test('mutación del origen y de resultado no altera evidencia privada ni otra operación', async () => {
    const a = escenario(); const b = escenario();
    const ra = await a.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' });
    const rb = await b.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' });
    if (!ra.ok || !rb.ok) throw new Error('fixture');
    a.mutarOriginal(); expect(() => { (ra.datos.datos as { miembros: unknown[] }).miembros.push('mal'); }).toThrow();
    a.estado.persona = false;
    expect(await ra.datos.verificarActual()).toEqual(fallo('NO_DISPONIBLE'));
    expect(await rb.datos.verificarActual()).toEqual({ ok: true, datos: true });
  });
  test('resumen exige slot de lectura única; jamás reconstruye evidencia al verificar', async () => {
    const c = escenario(); const f = new PrismaResumenRetenido17A(c.db, 'p', 'u', 'e');
    expect(await f.verificarActual()).toBe(false); expect(c.rootTareas).not.toHaveBeenCalled();
    await f.leerInstantaneaVisible('p', 'u', 'RESUMEN_ASISTENTE');
    await expect(f.leerInstantaneaVisible('p', 'u', 'RESUMEN_ASISTENTE')).rejects.toThrow();
    expect(c.transaction).toHaveBeenCalledTimes(1);
  });
  test('espacio del proyecto original diferente detiene antes de miembros/contables', async () => {
    const c = escenario(); c.proyectoTx.mockImplementation(async () => ({ id: 'p', nombre: 'Nombre', espacioId: 'otro',
      fechaInicio: null, fechaFin: null }));
    expect(await c.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' })).toEqual(fallo('NO_DISPONIBLE'));
    expect(c.miembrosTx).not.toHaveBeenCalled(); expect(c.tareasTx).not.toHaveBeenCalled();
  });
  test('población auxiliar incompleta falla sin cero fabricado', async () => {
    const c = escenario(); c.tareasTx.mockImplementation(async a => a.where?.subtareas ? clonarInterno17A(c.snapshot) : []);
    expect(await c.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' })).toEqual(fallo('NO_DISPONIBLE'));
  });
  test.each(['listar_tareas', 'proximos_vencimientos'] as const)('%s conserva contextos de todo el total, incluso fuera de página', async nombre => {
    const c = escenario(); const r = await c.herramientas.ejecutar(nombre, { proyectoId: 'p', page: 2,
      ...(nombre === 'proximos_vencimientos' ? { ventana: 'HOY' } : {}) });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.datos.datos).toMatchObject({ datos: [], meta: { pagina: 2, total: 1 } });
    c.cambiar(); expect(await r.datos.verificarActual()).toEqual(fallo('NO_DISPONIBLE'));
  });
  test.each(['obtener_resumen_proyecto', 'carga_por_persona', 'estimar_termino'] as const)('%s descarta estructura padre/subtarea no acreditable', async nombre => {
    const c = escenario(); const r = await c.herramientas.ejecutar(nombre, { proyectoId: 'p' });
    expect(r.ok).toBe(true); if (!r.ok) return;
    c.rootTareas.mockImplementation(async () => {
      const xs = clonarInterno17A(c.snapshot);
      Object.assign(xs[0]!, { tareaPadreId: 'padre', tareaPadre: { id: 'padre', proyectoId: 'ajeno', tareaPadreId: null } });
      return xs;
    });
    expect(await r.datos.verificarActual()).toEqual(fallo('NO_DISPONIBLE'));
  });
  test('dos llamadas concurrentes a captura no cruzan evidencia', async () => {
    const a = escenario(); const b = escenario();
    const [ra, rb] = await Promise.all([
      a.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' }),
      b.herramientas.ejecutar('obtener_resumen_proyecto', { proyectoId: 'p' }),
    ]);
    if (!ra.ok || !rb.ok) throw new Error('fixture'); a.estado.persona = false;
    expect(await ra.datos.verificarActual()).toEqual(fallo('NO_DISPONIBLE'));
    expect(await rb.datos.verificarActual()).toEqual({ ok: true, datos: true });
  });
  test('barrera real de composición: revoca miembro no consultante durante proveedor, sin tx abierta', async () => {
    const c = escenario(); const dentro = diferido17A<void>(); const respuesta = diferido17A<unknown>();
    const proveedor = new ProveedorFalso17A([
      () => ({ tipo: 'herramienta', nombre: 'obtener_resumen_proyecto', argumentos: { proyectoId: 'p' } }),
      e => { expect(c.estado.abierta).toBe(false); expect(JSON.stringify(e)).not.toMatch(/testigos|contextos|verificarActual|usuarioId/);
        dentro.resolver(); return respuesta.promesa; },
    ]);
    const a = componerAsistente17A(c.db, c.identidad, c.acceso, { proyectoId: 'p', espacioId: 'e', usuarioId: 'u' }, proveedor,
      { maxIteraciones: 3, deadlineTotalMs: 15000 });
    const tarea = a.ejecutar('miembros'); await dentro.promesa; c.estado.persona = false;
    respuesta.resolver({ tipo: 'final', referencias: [{ resultado: 0, ruta: ['miembros'] }] });
    expect(await tarea).toEqual(fallo('NO_DISPONIBLE')); expect(c.transaction).toHaveBeenCalledTimes(1);
  });
  test('resultado anterior no seleccionado también revocado, sin recalcular ni refrescar', async () => {
    const c = escenario();
    const proveedor = new ProveedorFalso17A([
      () => ({ tipo: 'herramienta', nombre: 'obtener_resumen_proyecto', argumentos: { proyectoId: 'p' } }),
      () => ({ tipo: 'herramienta', nombre: 'estimar_termino', argumentos: { proyectoId: 'p' } }),
      () => { c.estado.vinculo = false; return { tipo: 'final', referencias: [{ resultado: 1, ruta: [] }] }; },
    ]);
    const a = componerAsistente17A(c.db, c.identidad, c.acceso, { proyectoId: 'p', espacioId: 'e', usuarioId: 'u' }, proveedor,
      { maxIteraciones: 3, deadlineTotalMs: 15000 });
    expect(await a.ejecutar('avance')).toEqual(fallo('NO_DISPONIBLE'));
    expect(c.transaction).toHaveBeenCalledTimes(2);
  });
});
