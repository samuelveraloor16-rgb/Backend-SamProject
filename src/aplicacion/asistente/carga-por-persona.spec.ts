import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { CargaPorPersonaAsistente } from './carga-por-persona';
import { CargaPersonaService } from '../metricas/carga-persona.service';
import type { InstantaneaCarga } from '../../dominio/puertos/carga-persona.repository';
import { LecturaAsistenteNoDisponible } from '../../dominio/puertos/resumen-proyecto-asistente.port';

describe('16E ejecutor consumidor y servicio', () => {
  let s: InstantaneaCarga; let leer: jest.Mock; let relaciones: jest.Mock;
  let identidad: jest.Mock; let acceso: jest.Mock; let service: CargaPersonaService; let tool: CargaPorPersonaAsistente;
  const args = { proyectoId: 'p' };
  beforeEach(() => {
    s = { proyectoId: 'p', espacioId: 'e', calculadoEn: new Date('2026-11-30T15:00:00Z'), tareas: [], totalTareas: 0,
      miembrosProyecto: ['a'], totalMiembrosProyecto: 1, miembrosVigentes: [{ id: 'a', nombre: 'Dato no instrucción' }], totalMiembrosVigentes: 1 };
    leer = jest.fn(async () => s); relaciones = jest.fn(async () => true);
    identidad = jest.fn(async () => ({ usuarioId: 'u' })); acceso = jest.fn(async () => ({ espacioId: 'e', asistenteActivo: true }));
    service = new CargaPersonaService({ leerVisible: leer, verificarActual: relaciones });
    tool = new CargaPorPersonaAsistente(service, { verificarActual: identidad }, { leerActual: acceso });
  });
  it('secuencia independiente inicial/datos/final/relaciones, solo permite identidad servidor', async () => {
    expect(await tool.ejecutar(args)).toEqual({ ok: true, datos: { calculadoEn: s.calculadoEn.toISOString(),
      personas: [{ miembro: s.miembrosVigentes[0], countsPendientes: 0, vencidas: 0 }],
      categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 0, vencidas: 0 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }] } });
    expect(leer).toHaveBeenCalledWith('p', 'u', 'e'); expect(relaciones).toHaveBeenCalledWith('p', 'u', s);
    const orden = [identidad.mock.invocationCallOrder[0], acceso.mock.invocationCallOrder[0], leer.mock.invocationCallOrder[0],
      identidad.mock.invocationCallOrder[1], acceso.mock.invocationCallOrder[1], relaciones.mock.invocationCallOrder[0]];
    expect(orden).toEqual([...orden].sort((a, b) => a! - b!));
  });
  it('allowlist y copia literal: ejecutor no reconstruye cifras desde tareas ni categorías', async () => {
    const carga = { calculadoEn: s.calculadoEn.toISOString(), secreto: 'NO', personas: [
      { miembro: { id: 'a', nombre: 'Actual', email: 'NO' }, countsPendientes: 47, vencidas: 13, otras: 'NO' }],
    categorias: [{ tipo: 'SIN_ASIGNAR' as const, countsPendientes: 19, vencidas: 7, id: 'NO' },
      { tipo: 'EXMIEMBROS' as const, countsPendientes: 23, vencidas: 11, nombre: 'NO' }] as [
        { tipo: 'SIN_ASIGNAR'; countsPendientes: number; vencidas: number; id: string },
        { tipo: 'EXMIEMBROS'; countsPendientes: number; vencidas: number; nombre: string }] };
    jest.spyOn(service, 'obtener').mockResolvedValueOnce({ instantanea: s, carga });
    const r = await tool.ejecutar(args); if (!r.ok) throw new Error('inesperado');
    expect(r.datos.personas[0]!.countsPendientes).toBe(47); expect(r.datos.categorias[1].vencidas).toBe(11);
    expect(JSON.stringify(r)).not.toContain('NO');
    expect(Object.keys(r.datos)).toEqual(['calculadoEn', 'personas', 'categorias']);
    expect(Object.keys(r.datos.personas[0]!)).toEqual(['miembro', 'countsPendientes', 'vencidas']);
    expect(Object.keys(r.datos.categorias[0])).toEqual(['tipo', 'countsPendientes', 'vencidas']);
  });
  it.each([null, undefined, [], 'p', 1, {}, { proyectoId: '' }, { proyectoId: '  ' }, { proyectoId: null },
    { proyectoId: 1 }, { proyectoId: ['p'] }, { ...args, [Symbol('s')]: 1 },
    Object.assign(Object.create({ heredado: 1 }) as object, args),
    ...['espacioId', 'usuarioId', 'actorId', 'JWT', 'rol', 'reloj', 'countsPendientes', 'vencidas', 'page', 'pageSize',
      'estado', 'responsableId', 'orden', 'calculadoEn'].map(k => ({ ...args, [k]: 'x' })),
  ])('argumentos estrictos %# sin consultas', async entrada => {
    expect(await tool.ejecutar(entrada)).toMatchObject({ ok: false, error: { tipo: 'VALIDACION' } });
    expect(identidad).not.toHaveBeenCalled(); expect(leer).not.toHaveBeenCalled();
  });
  it.each(['proyectoId', 'extra'])('no invoca getter %s', async key => {
    const get = jest.fn(() => { throw new Error('NO'); });
    expect(await tool.ejecutar(Object.defineProperty({ ...args }, key, { get })))
      .toMatchObject({ ok: false, error: { tipo: 'VALIDACION' } }); expect(get).not.toHaveBeenCalled();
  });
  it('objeto null-prototype e ID opaco sin normalizar', async () => {
    s.proyectoId = ' p ';
    expect((await tool.ejecutar(Object.assign(Object.create(null) as object, { proyectoId: ' p ' }))).ok).toBe(true);
    expect(leer).toHaveBeenCalledWith(' p ', 'u', 'e');
  });
  it.each(['identidadInicial', 'identidadFinal', 'otraIdentidad', 'accesoInicial', 'accesoFinal', 'flagInicial', 'flagFinal',
    'espacioFinal', 'snapshot', 'scopeSnapshot', 'proyectoSnapshot', 'relaciones'])('descarte total %s', async caso => {
    if (caso === 'identidadInicial') identidad.mockResolvedValueOnce(null);
    if (caso === 'identidadFinal') identidad.mockResolvedValueOnce({ usuarioId: 'u' }).mockResolvedValueOnce(null);
    if (caso === 'otraIdentidad') identidad.mockResolvedValueOnce({ usuarioId: 'u' }).mockResolvedValueOnce({ usuarioId: 'otro' });
    if (caso === 'accesoInicial') acceso.mockResolvedValueOnce(null);
    if (caso === 'accesoFinal') acceso.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true }).mockResolvedValueOnce(null);
    if (caso === 'flagInicial') acceso.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: false });
    if (caso === 'flagFinal') acceso.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true }).mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: false });
    if (caso === 'espacioFinal') acceso.mockResolvedValueOnce({ espacioId: 'e', asistenteActivo: true }).mockResolvedValueOnce({ espacioId: 'otro', asistenteActivo: true });
    if (caso === 'snapshot') leer.mockResolvedValueOnce(null);
    if (caso === 'scopeSnapshot') s.espacioId = 'otro';
    if (caso === 'proyectoSnapshot') s.proyectoId = 'otro';
    if (caso === 'relaciones') relaciones.mockResolvedValueOnce(false);
    const r = await tool.ejecutar(args);
    const tipo = caso.startsWith('identidad') || caso === 'otraIdentidad' ? 'NO_AUTENTICADO' : caso.startsWith('flag') ? 'NO_PERMITIDO' : 'NO_ENCONTRADO';
    expect(r).toMatchObject({ ok: false, error: { tipo } }); expect(r).not.toHaveProperty('datos');
  });
  it.each(['leer', 'relaciones', 'identidad', 'acceso'])('indisponibilidad %s sin éxito vacío', async etapa => {
    ({ leer, relaciones, identidad, acceso })[etapa]!.mockRejectedValueOnce(new LecturaAsistenteNoDisponible());
    expect(await tool.ejecutar(args)).toEqual({ ok: false, error: { tipo: 'NO_DISPONIBLE', mensaje: 'Servicio no disponible' } });
  });
  it.each([
    [new NotFoundException('privado'), 'NO_ENCONTRADO', 'Recurso no encontrado'],
    [new ForbiddenException('privado'), 'NO_PERMITIDO', 'Asistente desactivado'],
    [new Error('SQL secreto'), 'INTERNO', 'No se pudo completar la solicitud'],
  ])('mensajes16B sanitizados %#', async (error, tipo, mensaje) => {
    leer.mockRejectedValueOnce(error); expect(await tool.ejecutar(args)).toEqual({ ok: false, error: { tipo, mensaje } });
  });
  it('proyección incompleta da error, no cero, no entrega corte/personas ni invoca guarda con datos inválidos', async () => {
    s.totalTareas = 1;
    expect(await tool.ejecutar(args)).toEqual({ ok: false, error: { tipo: 'INTERNO', mensaje: 'No se pudo completar la solicitud' } });
    expect(relaciones).not.toHaveBeenCalled();
  });
});
