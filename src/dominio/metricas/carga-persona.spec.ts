import { calcularCargaPersona, compararTextoCarga } from './carga-persona';
import { calcularProgreso, esVencida, inicioDelDia } from './progreso';
import type { InstantaneaCarga, TareaCarga } from '../puertos/carga-persona.repository';

const tarea = (id: string, extra: Partial<TareaCarga> = {}): TareaCarga => ({ id, proyectoId: 'p',
  tareaPadreId: null, tareaPadre: null, subtareas: [], estado: 'PENDIENTE', fechaLimite: null,
  responsableId: null, ...extra });
const vacia = (): InstantaneaCarga => ({ proyectoId: 'p', espacioId: 'e', calculadoEn: new Date('2026-11-30T15:00:00Z'),
  tareas: [], totalTareas: 0, miembrosProyecto: [], totalMiembrosProyecto: 0, miembrosVigentes: [], totalMiembrosVigentes: 0 });
const ponerTareas = (s: InstantaneaCarga, tareas: TareaCarga[]) => { s.tareas = tareas; s.totalTareas = tareas.length; };

describe('16E cálculo backend reusable', () => {
  it('partición exhaustiva, unión/dedup incluyendo HECHA, ceros y privacidad; global RF22 intacto', () => {
    const s = vacia();
    s.miembrosProyecto = ['a', 'cero', 'viejo']; s.totalMiembrosProyecto = 3;
    s.miembrosVigentes = [{ id: 'a', nombre: 'Ana' }, { id: 'cero', nombre: 'Ana' }, { id: 'hecha', nombre: 'Bea' }];
    s.totalMiembrosVigentes = 3;
    const ayer = new Date(+inicioDelDia(s.calculadoEn) - 1);
    ponerTareas(s, [tarea('a1', { responsableId: 'a', fechaLimite: ayer }),
      tarea('a2', { responsableId: 'a', estado: 'EN_CURSO' }),
      tarea('a3', { responsableId: 'a', estado: 'HECHA', fechaLimite: ayer }),
      tarea('h', { responsableId: 'hecha', estado: 'HECHA' }),
      tarea('sin', { fechaLimite: ayer }), tarea('ex', { responsableId: 'historia-privada', estado: 'EN_CURSO', fechaLimite: ayer }),
      tarea('exh', { responsableId: 'historia-privada', estado: 'HECHA' })]);
    const r = calcularCargaPersona(s);
    expect(r).toEqual({ calculadoEn: s.calculadoEn.toISOString(), personas: [
      { miembro: { id: 'a', nombre: 'Ana' }, countsPendientes: 2, vencidas: 1 },
      { miembro: { id: 'cero', nombre: 'Ana' }, countsPendientes: 0, vencidas: 0 },
      { miembro: { id: 'hecha', nombre: 'Bea' }, countsPendientes: 0, vencidas: 0 },
    ], categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 1, vencidas: 1 },
      { tipo: 'EXMIEMBROS', countsPendientes: 1, vencidas: 1 }] });
    expect(JSON.stringify(r)).not.toMatch(/historia-privada|viejo/);
    const global = calcularProgreso(s.tareas, s.calculadoEn);
    expect(global.pendientes).toBe(2); expect(global.enCurso).toBe(2);
    expect([...r.personas, ...r.categorias].reduce((n, g) => n + g.countsPendientes, 0)).toBe(global.pendientes + global.enCurso);
    expect([...r.personas, ...r.categorias].reduce((n, g) => n + g.vencidas, 0)).toBe(global.vencidas);
  });
  it('RF11 no padre duplicado, no hereda responsable ni agrega su persona; subtarea sin asignar cuenta', () => {
    const s = vacia();
    const p = tarea('p1', { responsableId: 'solo-padre', subtareas: [{ id: 'h', proyectoId: 'p', tareaPadreId: 'p1' }] });
    const h = tarea('h', { tareaPadreId: 'p1', tareaPadre: { id: 'p1', proyectoId: 'p', tareaPadreId: null } });
    ponerTareas(s, [p, h]);
    expect(calcularCargaPersona(s)).toMatchObject({ personas: [], categorias: [
      { tipo: 'SIN_ASIGNAR', countsPendientes: 1 }, { tipo: 'EXMIEMBROS', countsPendientes: 0 }] });
  });
  it('cero real completo y categorías obligatorias aunque no haya tareas/personas', () => {
    expect(calcularCargaPersona(vacia())).toEqual({ calculadoEn: '2026-11-30T15:00:00.000Z', personas: [],
      categorias: [{ tipo: 'SIN_ASIGNAR', countsPendientes: 0, vencidas: 0 }, { tipo: 'EXMIEMBROS', countsPendientes: 0, vencidas: 0 }] });
  });
  it('orden binario determinista nombre ASC e ID ASC, sin locale/normalización ni tope de miembros', () => {
    const s = vacia(); s.miembrosProyecto = Array.from({ length: 125 }, (_, n) => `u${n}`);
    s.totalMiembrosProyecto = 125; s.miembrosVigentes = s.miembrosProyecto.map(id => ({ id, nombre: id === 'u0' ? 'á' : 'A' }));
    s.totalMiembrosVigentes = 125;
    const r = calcularCargaPersona(s); expect(r.personas).toHaveLength(125);
    expect(r.personas.at(-1)!.miembro.id).toBe('u0');
    expect(r.personas.slice(0, -1).map(p => p.miembro.id)).toEqual(s.miembrosProyecto.slice(1).sort(compararTextoCarga));
  });
  it('mismo C para helper RF15: límite local exclusivo, horas anteriores hoy no vencidas, HECHA nunca', () => {
    const s = vacia(); const d = inicioDelDia(s.calculadoEn);
    ponerTareas(s, [tarea('ayer', { fechaLimite: new Date(+d - 1) }), tarea('limite', { fechaLimite: d }),
      tarea('hoy', { fechaLimite: new Date(+s.calculadoEn - 1) }), tarea('sin'),
      tarea('hecha', { estado: 'HECHA', fechaLimite: new Date(+d - 1) })]);
    expect(calcularCargaPersona(s).categorias[0]).toEqual({ tipo: 'SIN_ASIGNAR', countsPendientes: 4, vencidas: 1 });
    expect(s.tareas.map(t => esVencida(t, s.calculadoEn))).toEqual([true, false, false, false, false]);
    if (process.env.TZ === 'America/New_York') expect(d.toISOString()).toBe('2026-11-30T05:00:00.000Z');
  });
  it.each([
    (s: InstantaneaCarga) => { s.totalTareas = 1; },
    (s: InstantaneaCarga) => { s.totalMiembrosProyecto = 1; },
    (s: InstantaneaCarga) => { s.totalMiembrosVigentes = 1; },
    (s: InstantaneaCarga) => { s.totalTareas = 0.5; },
    (s: InstantaneaCarga) => { s.totalTareas = -1; },
    (s: InstantaneaCarga) => { s.calculadoEn = new Date(NaN); },
    (s: InstantaneaCarga) => { s.miembrosProyecto = ['x', 'x']; s.totalMiembrosProyecto = 2; },
    (s: InstantaneaCarga) => { s.miembrosVigentes = [{ id: 'sin-vinculo', nombre: 'NO' }]; s.totalMiembrosVigentes = 1; },
    (s: InstantaneaCarga) => { ponerTareas(s, [tarea('x'), tarea('x')]); },
    (s: InstantaneaCarga) => { ponerTareas(s, [tarea('x', { proyectoId: 'ajeno' })]); },
    (s: InstantaneaCarga) => { ponerTareas(s, [tarea('x', { estado: 'VENCIDA' as TareaCarga['estado'] })]); },
    (s: InstantaneaCarga) => { ponerTareas(s, [tarea('x', { fechaLimite: new Date(NaN) })]); },
    (s: InstantaneaCarga) => { ponerTareas(s, [tarea('x', { responsableId: '' })]); },
    (s: InstantaneaCarga) => { ponerTareas(s, [tarea('h', { tareaPadreId: 'falta' })]); },
    (s: InstantaneaCarga) => { ponerTareas(s, [tarea('p1', { subtareas: [{ id: 'fuera', proyectoId: 'otro', tareaPadreId: 'p1' }] })]); },
    (s: InstantaneaCarga) => { ponerTareas(s, [tarea('p1'), tarea('h', { tareaPadreId: 'p1', tareaPadre: { id: 'p1', proyectoId: 'p', tareaPadreId: null } })]); },
  ])('incompleto/incoherente %# nunca cero ni parcial', mutar => {
    const s = vacia(); mutar(s); expect(() => calcularCargaPersona(s)).toThrow();
  });
});
