import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { EstimarTermino } from './estimar-termino';
import type { EstimacionIndisponiblePort, LecturaEstimacion } from '../../dominio/puertos/estimacion-indisponible.port';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';

function caso() {
  const lectura: LecturaEstimacion = { proyectoId: 'p', espacioId: 'e', testigos: [], metricas: {
    proyectoId: 'p', calculadoEn: new Date('2026-11-30T12:13:14.123Z'),
    total: 999, hechas: 3, pendientes: 1, enCurso: 2, trabajoPendiente: 41,
    vencidas: 1, progreso: 99, ritmo: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' },
  } };
  // Cifras deliberadamente no reconstruibles: prueba copia literal, no una fórmula nueva.
  const fuente = { leer: jest.fn().mockResolvedValue(lectura), verificarActual: jest.fn().mockResolvedValue(true) };
  const identidad = { verificarActual: jest.fn().mockResolvedValue({ usuarioId: 'u' }) };
  const acceso = { leerActual: jest.fn().mockResolvedValue({ espacioId: 'e', asistenteActivo: true }) };
  const tool = new EstimarTermino(fuente as EstimacionIndisponiblePort, identidad, acceso);
  return { tool, fuente, identidad, acceso, lectura };
}
const invalido: unknown[] = [null, undefined, [], 'p', 4, true, {}, { proyectoId: null },
  { proyectoId: '' }, { proyectoId: ' ' }, { proyectoId: 3 }, { proyectoId: ['p'] },
  new Date(), Object.create({ proyectoId: 'p' }), { proyectoId: 'p', [Symbol('extra')]: 1 },
  ...['actorId', 'usuarioId', 'JWT', 'rol', 'espacioId', 'ritmo', 'fecha', 'reloj', 'evidencia', 'asistenteActivo', 'tareasRestantes']
    .map(k => ({ proyectoId: 'p', [k]: 'x' }))];

describe('16F EstimarTermino interno', () => {
  test.each(invalido.map((x, i) => [i, x]))('rechaza argumento estricto %s antes de identidad', async (_i, x) => {
    const c = caso(); expect(await c.tool.ejecutar(x)).toMatchObject({ ok: false, error: { tipo: 'VALIDACION' } });
    expect(c.identidad.verificarActual).not.toHaveBeenCalled(); expect(c.fuente.leer).not.toHaveBeenCalled();
  });
  test('no invoca getter', async () => {
    const getter = jest.fn(() => 'p'); const c = caso();
    expect(await c.tool.ejecutar(Object.defineProperty({}, 'proyectoId', { get: getter }))).toMatchObject({ ok: false, error: { tipo: 'VALIDACION' } });
    expect(getter).not.toHaveBeenCalled();
  });
  test('setter tampoco es argumento de datos', async () => {
    expect(await caso().tool.ejecutar(Object.defineProperty({}, 'proyectoId', { set() {} }))).toMatchObject({ ok: false, error: { tipo: 'VALIDACION' } });
  });
  test.each([{}, Object.create(null)])('acepta objeto plano o null prototype', async base => {
    const c = caso(); const r = await c.tool.ejecutar(Object.assign(base, { proyectoId: 'p' }));
    expect(r).toEqual({ ok: true, datos: { proyectoId: 'p', calculadoEn: '2026-11-30T12:13:14.123Z',
      tareasRestantes: 41, estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' } } });
    expect(c.fuente.leer).toHaveBeenCalledWith('p', 'u', 'e');
    expect(c.fuente.verificarActual).toHaveBeenCalledWith('p', 'u', c.lectura);
    expect(c.identidad.verificarActual).toHaveBeenCalledTimes(2);
  });
  test('ID opaco sin normalizar', async () => {
    const c = caso(); c.lectura.proyectoId = c.lectura.metricas.proyectoId = ' p ';
    expect(await c.tool.ejecutar({ proyectoId: ' p ' })).toMatchObject({ ok: true, datos: { proyectoId: ' p ' } });
    expect(c.fuente.leer).toHaveBeenCalledWith(' p ', 'u', 'e');
  });
  test('cero real no habilita estimación ni emite campos extra', async () => {
    const c = caso(); c.lectura.metricas.trabajoPendiente = 0;
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: true, datos: {
      proyectoId: 'p', calculadoEn: '2026-11-30T12:13:14.123Z', tareasRestantes: 0,
      estimacion: { disponible: false, motivo: 'COBERTURA_NO_ACREDITADA' },
    } });
  });
  test.each(['inicial', 'final'])('identidad ausente %s', async fase => {
    const c = caso(); if (fase === 'final') c.identidad.verificarActual.mockResolvedValueOnce({ usuarioId: 'u' });
    c.identidad.verificarActual.mockResolvedValue(null);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'NO_AUTENTICADO', mensaje: 'Autenticación requerida' } });
    expect(c.fuente.verificarActual).not.toHaveBeenCalled();
  });
  test('cambio de identidad descarta todo', async () => {
    const c = caso(); c.identidad.verificarActual.mockResolvedValueOnce({ usuarioId: 'u' }).mockResolvedValueOnce({ usuarioId: 'otro' });
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'NO_AUTENTICADO' } });
  });
  test.each(['inicial', 'final'])('sin membresía/recurso %s', async fase => {
    const c = caso(); if (fase === 'final') c.acceso.leerActual.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true });
    c.acceso.leerActual.mockResolvedValue(null);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado' } });
  });
  test.each(['inicial', 'final'])('flag inactivo %s', async fase => {
    const c = caso(); if (fase === 'final') c.acceso.leerActual.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true });
    c.acceso.leerActual.mockResolvedValue({ espacioId: 'e', asistenteActivo: false });
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'NO_PERMITIDO', mensaje: 'Asistente desactivado' } });
    if (fase === 'inicial') expect(c.fuente.leer).not.toHaveBeenCalled();
  });
  test('espacio cambiado en guarda final', async () => {
    const c = caso(); c.acceso.leerActual.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true }).mockResolvedValueOnce({ espacioId: 'otro', asistenteActivo: true });
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'NO_ENCONTRADO' } });
  });
  test.each(['proyectoId', 'espacioId', 'metricasId', 'ausente', 'testigos'])('descarta lectura/contexto %s', async campo => {
    const c = caso();
    if (campo === 'proyectoId') c.lectura.proyectoId = 'otro';
    if (campo === 'espacioId') c.lectura.espacioId = 'otro';
    if (campo === 'metricasId') c.lectura.metricas.proyectoId = 'otro';
    if (campo === 'ausente') c.fuente.leer.mockResolvedValue(null);
    if (campo === 'testigos') c.fuente.verificarActual.mockResolvedValue(false);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toEqual({ ok: false, error: { tipo: 'NO_ENCONTRADO', mensaje: 'Recurso no encontrado' } });
  });
  test.each([NaN, Infinity, -1, 1.1, Number.MAX_SAFE_INTEGER + 1])('no fabrica éxito con cifra inválida %s', async valor => {
    const c = caso(); c.lectura.metricas.trabajoPendiente = valor;
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } });
  });
  test('corte inválido', async () => {
    const c = caso(); c.lectura.metricas.calculadoEn = new Date(NaN);
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } });
  });
  test('fuente futura incompatible no habilita rama nueva', async () => {
    const c = caso(); c.lectura.metricas.ritmo = { disponible: false, motivo: 'SEMANAS_VERIFICADAS_INSUFICIENTES' };
    expect(await c.tool.ejecutar({ proyectoId: 'p' })).toMatchObject({ ok: false, error: { tipo: 'INTERNO' } });
  });
  test.each([
    [new NotFoundException('secret'), 'NO_ENCONTRADO'], [new ForbiddenException('secret'), 'NO_PERMITIDO'],
    [new LecturaAsistenteNoDisponible('secret'), 'NO_DISPONIBLE'], [new Error('secret'), 'INTERNO'],
  ])('errores de lectura/final sanitizados %s', async (error, tipo) => {
    for (const fase of ['leer', 'verificarActual'] as const) {
      const c = caso(); c.fuente[fase].mockRejectedValue(error);
      const r = await c.tool.ejecutar({ proyectoId: 'p' });
      expect(r).toMatchObject({ ok: false, error: { tipo } });
      expect(Object.keys(r).sort()).toEqual(['error', 'ok']); expect(JSON.stringify(r)).not.toContain('secret');
    }
  });
});
