export type ModoRecordatorios = 'DEFAULT' | 'SOLO_INAPP';

/** Validación también en ejecución: nunca degradar un modo desconocido a envío. */
export function validarModoRecordatorios(modo: ModoRecordatorios): void {
  if (modo !== 'DEFAULT' && modo !== 'SOLO_INAPP') throw new RangeError('Modo de recordatorios inválido');
}

export interface CandidatoVencimiento {
  id: string;
  responsableId: string;
  fechaLimite: Date;
}
export interface VencimientosRepository {
  candidatos(ahora: Date, despuesDe: string | undefined, limite: number): Promise<CandidatoVencimiento[]>;
  encolarVigente(candidato: CandidatoVencimiento, ahora: Date, modo?: ModoRecordatorios): Promise<boolean>;
}
