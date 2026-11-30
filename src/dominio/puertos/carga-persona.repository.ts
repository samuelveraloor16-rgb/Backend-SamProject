export interface ReferenciaCarga {
  id: string;
  proyectoId: string;
  tareaPadreId: string | null;
}

export interface TareaCarga extends ReferenciaCarga {
  responsableId: string | null;
  estado: 'PENDIENTE' | 'EN_CURSO' | 'HECHA';
  fechaLimite: Date | null;
  tareaPadre: ReferenciaCarga | null;
  subtareas: ReferenciaCarga[];
}

/** Evidencia interna de lectura completa; nunca se serializa al modelo. */
export interface InstantaneaCarga {
  proyectoId: string;
  espacioId: string;
  calculadoEn: Date;
  tareas: TareaCarga[];
  totalTareas: number;
  miembrosProyecto: string[];
  totalMiembrosProyecto: number;
  miembrosVigentes: Array<{ id: string; nombre: string }>;
  totalMiembrosVigentes: number;
}

export interface CantidadesCarga {
  countsPendientes: number;
  vencidas: number;
}

export interface CargaPorPersona {
  calculadoEn: string;
  personas: Array<CantidadesCarga & { miembro: { id: string; nombre: string } }>;
  categorias: [
    CantidadesCarga & { tipo: 'SIN_ASIGNAR' },
    CantidadesCarga & { tipo: 'EXMIEMBROS' },
  ];
}

export interface CargaPersonaRepository {
  leerVisible(proyectoId: string, usuarioId: string, espacioId: string): Promise<InstantaneaCarga | null>;
  verificarActual(proyectoId: string, usuarioId: string, instantanea: InstantaneaCarga): Promise<boolean>;
}
