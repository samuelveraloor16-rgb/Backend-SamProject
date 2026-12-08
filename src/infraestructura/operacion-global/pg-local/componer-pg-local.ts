import { ProtocoloPgLocal, type AprobacionPgLocal, type ClientePgLocal } from './protocolo-pg-local';
import type { TiempoBdSeguridadGlobal } from '../prisma-seguridad-global.types';

/** Composicion PRIVADA EXPLICITA del futuro ensayo. No lee env, no construye
 * PrismaClient, no conecta, no importa NTFS, Nest ni habilita HTTP. Un config del
 * harness NTFS NO satisface esta aprobacion. El caller compone SeguridadOperacionGlobal
 * con los mismos puertos obligatorios de politica/keys/autoridad; ninguno default. */
export function componerPgLocalSintetico(cliente: ClientePgLocal, reloj: TiempoBdSeguridadGlobal, aprobacion: AprobacionPgLocal) {
  return new ProtocoloPgLocal(cliente, reloj, aprobacion);
}
