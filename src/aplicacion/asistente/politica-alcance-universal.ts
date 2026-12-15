/** Alcance sugerido: los identificadores procedentes del cliente no confieren acceso. */
export type AlcanceUniversal =
  | { tipo: 'INICIO' | 'MI_DIA' }
  | { tipo: 'ESPACIO' | 'PROYECTO' | 'TAREA'; id: string }
  | { tipo: 'SELECCION'; proyectoIds: string[] };

export interface ProyectoUniversal { proyectoId: string; espacioId: string; nombre?: string; espacioNombre?: string }
export interface ResolucionUniversal {
  proyectos: readonly ProyectoUniversal[];
  /** false si se aplicó cualquier límite o no se cubrió todo el alcance. */
  completo: boolean;
}
export interface AutoridadUniversal {
  /** Resuelve desde datos del servidor, con membresía vigente y flags activos. */
  resolver(usuarioId: string, alcance: AlcanceUniversal): Promise<ResolucionUniversal>;
  /** Vuelve a comprobar identidad, membresía, existencia y flags para cada proyecto. */
  vigente(usuarioId: string, alcance: AlcanceUniversal, proyectos: readonly ProyectoUniversal[]): Promise<boolean>;
}
export class AlcanceUniversalNoDisponible extends Error {}

export function validarAlcanceUniversal(a: AlcanceUniversal): AlcanceUniversal {
  if (!a || typeof a !== 'object' || Array.isArray(a) || ![Object.prototype, null].includes(Object.getPrototypeOf(a)))
    throw new AlcanceUniversalNoDisponible();
  const keys = Reflect.ownKeys(a);
  if (keys.some(k => typeof k !== 'string')) throw new AlcanceUniversalNoDisponible();
  const tipo = Object.getOwnPropertyDescriptor(a, 'tipo');
  const id = Object.getOwnPropertyDescriptor(a, 'id');
  if (!tipo || !Object.hasOwn(tipo, 'value')) throw new AlcanceUniversalNoDisponible();
  const ids = Object.getOwnPropertyDescriptor(a, 'proyectoIds');
  if (tipo.value === 'SELECCION' && keys.length === 2 && ids && Object.hasOwn(ids, 'value') && Array.isArray(ids.value) &&
      ids.value.length > 0 && ids.value.length <= 20 && ids.value.every((s: unknown) => typeof s === 'string' && s.length > 0 && s.length <= 128) && new Set(ids.value).size === ids.value.length)
    return Object.freeze({ tipo: 'SELECCION', proyectoIds: [...ids.value] as string[] });
  if ((tipo.value === 'INICIO' || tipo.value === 'MI_DIA') && keys.length === 1)
    return Object.freeze({ tipo: tipo.value });
  if ((tipo.value === 'ESPACIO' || tipo.value === 'PROYECTO' || tipo.value === 'TAREA') && keys.length === 2 &&
      id && Object.hasOwn(id, 'value') && typeof id.value === 'string' && id.value.length > 0 &&
      id.value.length <= 128 && id.value === id.value.trim())
    return Object.freeze({ tipo: tipo.value, id: id.value });
  throw new AlcanceUniversalNoDisponible();
}

/** Centraliza el cambio de contexto y obliga a autorizar también los contextos recordados. */
export class PoliticaAlcanceUniversal {
  constructor(private readonly autoridad: AutoridadUniversal, private readonly limite = 20) {
    if (!Number.isSafeInteger(limite) || limite < 1 || limite > 100) throw new AlcanceUniversalNoDisponible();
  }

  async preparar(usuarioId: string, vista: AlcanceUniversal, anterior?: AlcanceUniversal,
    cambioExpreso?: AlcanceUniversal) {
    if (!usuarioId || typeof usuarioId !== 'string') throw new AlcanceUniversalNoDisponible();
    const alcance = validarAlcanceUniversal(cambioExpreso ?? anterior ?? vista);
    const r = await this.autoridad.resolver(usuarioId, alcance);
    if (!r || !Array.isArray(r.proyectos) || typeof r.completo !== 'boolean' || r.proyectos.length > this.limite)
      throw new AlcanceUniversalNoDisponible();
    const proyectos = r.proyectos.map(p => {
      if (!p || typeof p.proyectoId !== 'string' || !p.proyectoId || typeof p.espacioId !== 'string' || !p.espacioId)
        throw new AlcanceUniversalNoDisponible();
      return Object.freeze({ proyectoId: p.proyectoId, espacioId: p.espacioId,
        ...(p.nombre !== undefined ? { nombre: p.nombre } : {}), ...(p.espacioNombre !== undefined ? { espacioNombre: p.espacioNombre } : {}) });
    });
    if (new Set(proyectos.map(p => p.proyectoId)).size !== proyectos.length) throw new AlcanceUniversalNoDisponible();
    Object.freeze(proyectos);
    if (!await this.autoridad.vigente(usuarioId, alcance, proyectos)) throw new AlcanceUniversalNoDisponible();
    return Object.freeze({ alcance, proyectos, completo: r.completo,
      verificar: async () => {
        if (!await this.autoridad.vigente(usuarioId, alcance, proyectos)) throw new AlcanceUniversalNoDisponible();
      } });
  }
}
