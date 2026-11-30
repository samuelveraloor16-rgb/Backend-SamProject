import type { CargaPorPersona, InstantaneaCarga, ReferenciaCarga } from '../puertos/carga-persona.repository';
import { esVencida } from './progreso';

const idValido = (id: unknown): id is string => typeof id === 'string' && id.trim().length > 0;
const entero = (n: number) => Number.isSafeInteger(n) && n >= 0;
function exigir(condicion: unknown): asserts condicion {
  if (!condicion) throw new Error('Proyección de carga incompleta o incoherente');
}
export class ContextoCargaNoVerificable extends Error {}
function exigirRelacion(condicion: unknown): asserts condicion {
  if (!condicion) throw new ContextoCargaNoVerificable();
}
/** Orden binario por unidades UTF-16, sin locale ni normalización dependiente del host. */
export const compararTextoCarga = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

/** Único cálculo backend16E. No cambia las fórmulas/wire globales RF22. */
export function calcularCargaPersona(s: InstantaneaCarga): CargaPorPersona {
  exigir(s && idValido(s.proyectoId) && idValido(s.espacioId));
  exigir(s.calculadoEn instanceof Date && Number.isFinite(s.calculadoEn.getTime()));
  exigir(Array.isArray(s.tareas) && entero(s.totalTareas) && s.tareas.length === s.totalTareas);
  exigir(Array.isArray(s.miembrosProyecto) && entero(s.totalMiembrosProyecto) &&
    s.miembrosProyecto.length === s.totalMiembrosProyecto);
  exigir(Array.isArray(s.miembrosVigentes) && entero(s.totalMiembrosVigentes) &&
    s.miembrosVigentes.length === s.totalMiembrosVigentes);
  const tareas = new Map(s.tareas.map(t => [t.id, t]));
  exigir(tareas.size === s.tareas.length);
  const hijosPorPadre = new Map<string, Set<string>>();
  for (const t of s.tareas) {
    exigir(Array.isArray(t.subtareas));
    const hijos = new Set(t.subtareas.map(h => h.id));
    exigir(hijos.size === t.subtareas.length);
    hijosPorPadre.set(t.id, hijos);
  }
  const candidatos = new Set(s.miembrosProyecto);
  exigir(candidatos.size === s.miembrosProyecto.length && s.miembrosProyecto.every(idValido));
  const referenciaIgual = (r: ReferenciaCarga, id: string) => {
    const t = tareas.get(id);
    return t && r.id === t.id && r.proyectoId === t.proyectoId && r.tareaPadreId === t.tareaPadreId;
  };
  for (const t of s.tareas) {
    exigir(idValido(t.id));
    exigirRelacion(t.proyectoId === s.proyectoId);
    exigir(['PENDIENTE', 'EN_CURSO', 'HECHA'].includes(t.estado));
    exigir(t.fechaLimite === null || (t.fechaLimite instanceof Date && Number.isFinite(t.fechaLimite.getTime())));
    exigir(t.responsableId === null || idValido(t.responsableId));
    if (t.tareaPadreId === null) exigirRelacion(t.tareaPadre === null);
    else {
      exigirRelacion(idValido(t.tareaPadreId) && t.tareaPadre && referenciaIgual(t.tareaPadre, t.tareaPadreId));
      exigirRelacion(t.tareaPadre.tareaPadreId === null && t.subtareas.length === 0);
      exigirRelacion(hijosPorPadre.get(t.tareaPadreId)!.has(t.id));
    }
    for (const h of t.subtareas) {
      exigirRelacion(h && referenciaIgual(h, h.id) && h.tareaPadreId === t.id && t.tareaPadreId === null);
    }
    // RF11: solo responsables de contables, incluidos HECHA, amplían personas.
    if (t.subtareas.length === 0 && t.responsableId !== null) candidatos.add(t.responsableId);
  }
  const vigentes = new Map(s.miembrosVigentes.map(m => {
    exigir(m && idValido(m.id) && typeof m.nombre === 'string' && candidatos.has(m.id));
    return [m.id, m] as const;
  }));
  exigir(vigentes.size === s.miembrosVigentes.length);
  const personas = [...vigentes.values()].map(m => ({ miembro: { id: m.id, nombre: m.nombre },
    countsPendientes: 0, vencidas: 0 }));
  const porId = new Map(personas.map(p => [p.miembro.id, p]));
  const sinAsignar = { tipo: 'SIN_ASIGNAR' as const, countsPendientes: 0, vencidas: 0 };
  const exmiembros = { tipo: 'EXMIEMBROS' as const, countsPendientes: 0, vencidas: 0 };
  for (const t of s.tareas) {
    if (t.subtareas.length !== 0) continue;
    const grupo = t.responsableId === null ? sinAsignar : porId.get(t.responsableId) ?? exmiembros;
    if (t.estado !== 'HECHA') grupo.countsPendientes += 1;
    if (esVencida(t, s.calculadoEn)) grupo.vencidas += 1;
    exigir(entero(grupo.countsPendientes) && entero(grupo.vencidas));
  }
  personas.sort((a, b) => compararTextoCarga(a.miembro.nombre, b.miembro.nombre) ||
    compararTextoCarga(a.miembro.id, b.miembro.id));
  return { calculadoEn: s.calculadoEn.toISOString(), personas, categorias: [sinAsignar, exmiembros] };
}
