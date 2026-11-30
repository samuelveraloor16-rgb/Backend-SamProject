import { Prisma } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { EstimarTermino } from '../../aplicacion/asistente/estimar-termino';
import { MetricasService } from '../../aplicacion/metricas/metricas.service';
import type { TestigoEstimacion } from '../../dominio/puertos/estimacion-indisponible.port';
import type { UsuarioEntity } from '../../dominio/puertos/usuario.repository';
import { PrismaService } from '../prisma/prisma.service';
import { JwtIdentidadAsistente } from '../seguridad/jwt-identidad-asistente';
import { PrismaAccesoResumenProyecto } from './prisma-acceso-resumen-proyecto';
import { PrismaEstimacionIndisponible } from './prisma-estimacion-indisponible';

const corte = new Date('2026-11-30T12:00:00.123Z');
function filas(): TestigoEstimacion[] {
  return [
    { id: 'padre', proyectoId: 'p', tareaPadreId: null, estado: 'PENDIENTE', fechaLimite: null,
      tareaPadre: null, subtareas: [{ id: 'hija', proyectoId: 'p', tareaPadreId: 'padre' }] },
    { id: 'hija', proyectoId: 'p', tareaPadreId: 'padre', estado: 'EN_CURSO', fechaLimite: null,
      tareaPadre: { id: 'padre', proyectoId: 'p', tareaPadreId: null }, subtareas: [] },
    { id: 'sola', proyectoId: 'p', tareaPadreId: null, estado: 'HECHA', fechaLimite: null, tareaPadre: null, subtareas: [] },
  ];
}
function escenario() {
  let snapshot = filas(); let actuales = filas();
  const estado = { visible: true, activo: true, espacio: 'e', version: 0, usuario: true, token: 'token-servidor' };
  let durante: () => void = () => {};
  const proyectoRoot = jest.fn(async () => estado.visible ? { espacioId: estado.espacio, espacio: { asistenteActivo: estado.activo } } : null);
  const tareasRoot = jest.fn(async () => actuales);
  const tareasTx = jest.fn(async (args: Prisma.TareaFindManyArgs) => {
    expect(args.where?.proyectoId).toBe('p');
    expect(args.select).toHaveProperty('id', true);
    expect(args.select).toHaveProperty('tareaPadre');
    expect(args.take).toBeUndefined(); expect(args.skip).toBeUndefined();
    return args.where?.subtareas ? snapshot.filter(t => t.subtareas.length === 0) : snapshot;
  });
  const proyectoTx = jest.fn(async (args: Prisma.ProyectoFindFirstArgs) => {
    if (args.select?.nombre) return { id: 'p', nombre: 'Archivado o Bandeja' };
    return { espacioId: 'e', espacio: { asistenteActivo: true } };
  });
  const raw = jest.fn(async (sql: TemplateStringsArray) => sql.join('').includes('statement_timestamp') ? [{ corte }] : [{ inicio: new Date('2026-11-23'), finalizaciones: 90 }]);
  const tx = { proyecto: { findFirst: proyectoTx }, tarea: { findMany: tareasTx }, $queryRaw: raw,
    fronteraHistorialFinalizaciones: { findUnique: jest.fn(async () => ({ desde: new Date('2020-01-01') })) } };
  const transaction = jest.fn(async (read: (tx: unknown) => Promise<unknown>, options: unknown) => {
    expect(options).toEqual({ isolationLevel: 'RepeatableRead' });
    const result = await read(tx); durante(); return result;
  });
  const db = { $transaction: transaction, proyecto: { findFirst: proyectoRoot }, tarea: { findMany: tareasRoot } } as unknown as PrismaService;
  const fuente = new PrismaEstimacionIndisponible(db);
  const verify = jest.fn(async (token: string) => {
    if (token !== 'token-servidor') throw new Error('expired/invalid');
    return { sub: 'u', tokenVersion: 0, exp: 9999999999 };
  });
  const usuario = jest.fn(async () => estado.usuario ? { id: 'u', tokenVersion: estado.version } as UsuarioEntity : null);
  const identidad = new JwtIdentidadAsistente({ verifyAsync: verify } as unknown as JwtService,
    { buscarPorId: usuario }, () => estado.token);
  const tool = new EstimarTermino(fuente, identidad, new PrismaAccesoResumenProyecto(db));
  return { fuente, tool, estado, proyectoRoot, proyectoTx, tareasTx, tareasRoot, raw, transaction, verify, usuario,
    durante: (f: () => void) => { durante = f; }, snapshot: (xs: TestigoEstimacion[]) => { snapshot = xs; },
    actuales: (xs: TestigoEstimacion[]) => { actuales = xs; } };
}
describe('16F composición RF22 real sobre dobles (NO PostgreSQL)', () => {
  test('conserva identidad del objeto devuelto por el servicio RF22 original', async () => {
    const original = MetricasService.prototype.obtener;
    let objeto: Awaited<ReturnType<MetricasService['obtener']>> | undefined;
    const spy = jest.spyOn(MetricasService.prototype, 'obtener').mockImplementation(async function (this: MetricasService, p, u) {
      objeto = await original.call(this, p, u); return objeto;
    });
    try {
      const c = escenario(); const r = await c.fuente.leer('p', 'u', 'e');
      expect(r?.metricas).toBe(objeto);
      expect(r?.metricas.calculadoEn).toBe(corte);
      expect(spy).toHaveBeenCalledTimes(1); expect(spy).toHaveBeenCalledWith('p', 'u');
    } finally { spy.mockRestore(); }
  });
  test('única transacción, selección RF22 original enriquecida, cifra y corte originales', async () => {
    const c = escenario(); const r = await c.tool.ejecutar({ proyectoId: 'p' });
    expect(r).toEqual({ ok: true, datos: { proyectoId: 'p', calculadoEn: corte.toISOString(), tareasRestantes: 1,
      estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } } });
    expect(c.transaction).toHaveBeenCalledTimes(1);
    expect(c.tareasTx).toHaveBeenCalledTimes(2); // contables FUENTE + estructura TESTIGO, no dos fuentes.
    expect(c.tareasTx.mock.calls[0]![0].where).toEqual({ proyectoId: 'p', subtareas: { none: {} } });
    expect(c.tareasTx.mock.calls[1]![0].where).toEqual({ proyectoId: 'p' });
    expect(c.raw).toHaveBeenCalledTimes(2); expect(c.tareasRoot).toHaveBeenCalledTimes(1);
    expect(c.verify).toHaveBeenCalledTimes(2); expect(c.usuario).toHaveBeenCalledTimes(2);
  });
  test('devuelve objeto RF22 íntegro internamente, sin exponerlo al modelo', async () => {
    const c = escenario(); const r = await c.fuente.leer('p', 'u', 'e');
    expect(r?.metricas).toMatchObject({ proyectoId: 'p', calculadoEn: corte, total: 2, hechas: 1,
      pendientes: 0, enCurso: 1, trabajoPendiente: 1, progreso: 50,
      ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } });
    expect(r?.testigos).toHaveLength(3);
  });
  test('vacío autorizado acredita cero, no estimación', async () => {
    const c = escenario(); c.snapshot([]); c.actuales([]);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: true, datos: { proyectoId: 'p', calculadoEn: corte.toISOString(),
      tareasRestantes: 0, estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } } });
  });
  test('orden distinto no cambia población', async () => {
    const c = escenario(); c.actuales(filas().reverse());
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: true });
  });
  const cambios: Array<[string, (xs: TestigoEstimacion[]) => TestigoEstimacion[]]> = [
    ['estado hija', xs => { xs[1]!.estado = 'HECHA'; return xs; }],
    ['estado padre excluido', xs => { xs[0]!.estado = 'HECHA'; return xs; }],
    ['fecha', xs => { xs[1]!.fechaLimite = corte; return xs; }],
    ['borrada hoja', xs => xs.filter(t => t.id !== 'sola')],
    ['hoja nueva', xs => [...xs, { ...xs[2]!, id: 'nueva' }]],
    ['padre ahora contable', xs => [{ ...xs[0]!, subtareas: [] }, xs[2]!]],
    ['contable ahora padre', xs => { xs[2]!.subtareas = [{ id: 'nueva', proyectoId: 'p', tareaPadreId: 'sola' }];
      return [...xs, { ...xs[1]!, id: 'nueva', tareaPadreId: 'sola', tareaPadre: { id: 'sola', proyectoId: 'p', tareaPadreId: null } }]; }],
    ['movida de proyecto', xs => { xs[1]!.proyectoId = 'otro'; return xs; }],
    ['relación padre ajeno', xs => { xs[1]!.tareaPadre!.proyectoId = 'otro'; return xs; }],
    ['relación subtarea ajena', xs => { xs[0]!.subtareas[0]!.proyectoId = 'otro'; return xs; }],
    ['padre faltante', xs => xs.slice(1)],
    ['duplicado', xs => [...xs, xs[2]!]],
    ['relación desconectada', xs => { xs[1]!.tareaPadreId = null; xs[1]!.tareaPadre = null; return xs; }],
  ];
  test.each(cambios)('revalidación raíz descarta TODO ante %s', async (_nombre, cambiar) => {
    const c = escenario(); c.durante(() => c.actuales(cambiar(filas())));
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado' } });
  });
  test.each(cambios.filter(([nombre]) => ['relación padre ajeno', 'relación subtarea ajena', 'padre faltante', 'duplicado', 'relación desconectada'].includes(nombre)))('rechaza estructura incoherente inicial %s', async (_nombre, cambiar) => {
    const c = escenario(); c.snapshot(cambiar(filas()));
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'INTERNO', mensaje: 'No se pudo completar la solicitud' } });
    expect(c.tareasRoot).not.toHaveBeenCalled();
  });
  test.each([
    ['revocación tokenVersion', (c: ReturnType<typeof escenario>) => { c.estado.version++; }, 'NO_AUTENTICADO'],
    ['usuario eliminado', (c: ReturnType<typeof escenario>) => { c.estado.usuario = false; }, 'NO_AUTENTICADO'],
    ['credencial expirada', (c: ReturnType<typeof escenario>) => { c.estado.token = 'expired'; }, 'NO_AUTENTICADO'],
    ['credencial ausente', (c: ReturnType<typeof escenario>) => { c.estado.token = ''; }, 'NO_AUTENTICADO'],
    ['membresía/recurso eliminado', (c: ReturnType<typeof escenario>) => { c.estado.visible = false; }, 'NO_ENCONTRADO'],
    ['espacio movido', (c: ReturnType<typeof escenario>) => { c.estado.espacio = 'otro'; }, 'NO_ENCONTRADO'],
    ['desactivación', (c: ReturnType<typeof escenario>) => { c.estado.activo = false; }, 'NO_PERMITIDO'],
  ] as const)('cambio durante lectura %s', async (_nombre, cambiar, tipo) => {
    const c = escenario(); c.durante(() => cambiar(c));
    const r = await c.tool.ejecutar({ proyectoId: 'p' }); expect(r).toMatchObject({ ok: false, error: { tipo } });
    expect(Object.keys(r).sort()).toEqual(['error', 'ok']); expect(c.tareasRoot).not.toHaveBeenCalled();
  });
  test('flag cambia entre guarda externa final y testigos raíz', async () => {
    const c = escenario(); c.proyectoRoot.mockResolvedValueOnce({ espacioId: 'e', espacio: { asistenteActivo: true } })
      .mockResolvedValueOnce({ espacioId: 'e', espacio: { asistenteActivo: true } })
      .mockResolvedValueOnce({ espacioId: 'e', espacio: { asistenteActivo: false } });
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'NO_PERMITIDO' } });
  });
  test('snapshot no visible no lee tareas', async () => {
    const c = escenario(); c.proyectoTx.mockResolvedValue(null!);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
    expect(c.tareasTx).not.toHaveBeenCalled();
  });
  test('flag desactivado dentro del snapshot descarta todo', async () => {
    const c = escenario();
    c.proyectoTx.mockResolvedValueOnce({ id: 'p', nombre: 'Proyecto' })
      .mockResolvedValueOnce({ espacioId: 'e', espacio: { asistenteActivo: false } });
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'NO_PERMITIDO' } });
    expect(c.tareasRoot).not.toHaveBeenCalled();
  });
  test('espacio contradictorio dentro del snapshot no produce payload', async () => {
    const c = escenario();
    c.proyectoTx.mockResolvedValueOnce({ id: 'p', nombre: 'Proyecto' })
      .mockResolvedValueOnce({ espacioId: 'otro', espacio: { asistenteActivo: true } });
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } });
  });
  test('autorización inicial precede cualquier snapshot o conteo', async () => {
    const c = escenario(); c.estado.visible = false;
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
    expect(c.transaction).not.toHaveBeenCalled();
  });
  test('fallo de reloj no se sustituye', async () => {
    const c = escenario(); c.raw.mockResolvedValue([]);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } });
  });
  test('testigos faltantes NO equivalen a fuente cero', async () => {
    const c = escenario(); c.tareasTx.mockResolvedValueOnce(filas().filter(t => !t.subtareas.length)).mockResolvedValueOnce([]);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } });
  });
  test.each(['snapshot', 'root'])('error conexión %s sin datos ni secretos', async fase => {
    const c = escenario(); const err = new Prisma.PrismaClientKnownRequestError('secret sql', { code: 'P1001', clientVersion: '7' });
    if (fase === 'snapshot') c.tareasTx.mockRejectedValue(err); else c.tareasRoot.mockRejectedValue(err);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'NO_DISPONIBLE', mensaje: 'Servicio no disponible' } });
  });
  test('falla de consulta raíz no publica payload previo', async () => {
    const c = escenario(); c.tareasRoot.mockRejectedValue(new Error('secret sql'));
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'INTERNO', mensaje: 'No se pudo completar la solicitud' } });
  });
});
