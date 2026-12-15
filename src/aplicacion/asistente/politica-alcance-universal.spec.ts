import { AlcanceUniversalNoDisponible, PoliticaAlcanceUniversal, type AutoridadUniversal } from './politica-alcance-universal';

describe('política central de alcance universal', () => {
  const actor = 'usuario';
  const proyecto = { proyectoId: 'proyecto', espacioId: 'espacio' };
  const autoridad = (): jest.Mocked<AutoridadUniversal> => ({
    resolver: jest.fn().mockResolvedValue({ proyectos: [proyecto], completo: true }),
    vigente: jest.fn().mockResolvedValue(true),
  });
  test('prioriza cambio expreso y reautoriza la selección del cliente', async () => {
    const a = autoridad(); const p = new PoliticaAlcanceUniversal(a);
    const cambio = { tipo: 'PROYECTO' as const, id: 'proyecto' };
    const r = await p.preparar(actor, { tipo: 'INICIO' }, { tipo: 'MI_DIA' }, cambio);
    expect(a.resolver).toHaveBeenCalledWith(actor, cambio);
    expect(a.vigente).toHaveBeenCalledWith(actor, cambio, [proyecto]);
    expect(r.alcance).toEqual(cambio);
    await r.verificar(); expect(a.vigente).toHaveBeenCalledTimes(2);
  });
  test('continúa alcance previo solo tras consulta al servidor', async () => {
    const a = autoridad(); const previo = { tipo: 'TAREA' as const, id: 'tarea' };
    await new PoliticaAlcanceUniversal(a).preparar(actor, { tipo: 'INICIO' }, previo);
    expect(a.resolver).toHaveBeenCalledWith(actor, previo);
  });
  test('revocación posterior impide liberar la respuesta', async () => {
    const a = autoridad(); a.vigente.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const r = await new PoliticaAlcanceUniversal(a).preparar(actor, { tipo: 'INICIO' });
    await expect(r.verificar()).rejects.toBeInstanceOf(AlcanceUniversalNoDisponible);
  });
  test('rechaza proyectos duplicados o exceso de alcance sin devolver parcial silencioso', async () => {
    const a = autoridad(); a.resolver.mockResolvedValueOnce({ proyectos: [proyecto, proyecto], completo: true });
    await expect(new PoliticaAlcanceUniversal(a).preparar(actor, { tipo: 'INICIO' })).rejects.toBeInstanceOf(AlcanceUniversalNoDisponible);
    a.resolver.mockResolvedValueOnce({ proyectos: [proyecto, { proyectoId: 'otro', espacioId: 'espacio' }], completo: true });
    await expect(new PoliticaAlcanceUniversal(a, 1).preparar(actor, { tipo: 'INICIO' })).rejects.toBeInstanceOf(AlcanceUniversalNoDisponible);
  });
  test('mantiene la marca explícita de alcance parcial', async () => {
    const a = autoridad(); a.resolver.mockResolvedValue({ proyectos: [proyecto], completo: false });
    expect((await new PoliticaAlcanceUniversal(a).preparar(actor, { tipo: 'INICIO' })).completo).toBe(false);
  });
  test('no permite campos de autoridad extra ni identificadores vacíos', async () => {
    const a = autoridad(); const p = new PoliticaAlcanceUniversal(a);
    await expect(p.preparar(actor, { tipo: 'PROYECTO', id: ' ' })).rejects.toBeInstanceOf(AlcanceUniversalNoDisponible);
    await expect(p.preparar(actor, { tipo: 'INICIO', usuarioId: 'otro' } as never)).rejects.toBeInstanceOf(AlcanceUniversalNoDisponible);
    expect(a.resolver).not.toHaveBeenCalled();
  });
});
