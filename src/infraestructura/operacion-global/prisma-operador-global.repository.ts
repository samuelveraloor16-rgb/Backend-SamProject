import type { RegistroConcesionGlobal, RegistroFactorTotp } from '../../dominio/operacion-global/registros-internos';
import type { OperadorGlobalRepository } from '../../dominio/puertos/operador-global.repository';
import { capacidadDominio, ContextoTxSeguridadGlobal, exigir, fechaValida, referenciaValida, versionValida } from './prisma-seguridad-global.types';

/** Solo construible en la UOW privada. No provisiona ni recupera identidades. */
export class PrismaOperadorGlobalRepository implements OperadorGlobalRepository {
  constructor(private readonly c: ContextoTxSeguridadGlobal) {}
  async buscarPorReferencia(referencia: string) {
    this.c.verificar(); exigir(referenciaValida(referencia));
    const admision = await this.c.tx.admisionAuthGlobal.findUnique({ where: { id: 1 } });
    exigir(admision && admision.operadores.length <= 32 && new Set(admision.operadores).size === admision.operadores.length
      && admision.operadores.every(referenciaValida));
    if (!admision.operadores.includes(referencia)) return null;
    // Escritura neutra: lock de identidad hasta commit; SSI aborta snapshots
    // obsoletos. Todos los caminos grant/factor/sesion usan este mismo ancla.
    this.c.escribir();
    await this.c.tx.operadorGlobal.updateMany({ where: { referencia }, data: { credencialVersion: { increment: 0 } } });
    const o = await this.c.tx.operadorGlobal.findUnique({ where: { referencia } });
    if (o) exigir(versionValida(o.credencialVersion) && fechaValida(o.creadoEn) && (o.revocadoEn === null || fechaValida(o.revocadoEn)));
    return o;
  }
  async buscarPorIdentificador(identificadorInterno: string) {
    this.c.verificar(); exigir(typeof identificadorInterno === 'string' && identificadorInterno.length > 0);
    const o = await this.c.tx.operadorGlobal.findUnique({ where: { identificadorInterno } });
    return o ? this.buscarPorReferencia(o.referencia) : null;
  }
  async obtenerConcesion(operadorReferencia: string): Promise<RegistroConcesionGlobal | null> {
    if (!await this.buscarPorReferencia(operadorReferencia)) return null;
    const filas = await this.c.tx.concesionGlobal.findMany({ where: { operadorReferencia, revocadaEn: null }, take: 2 });
    if (filas.length !== 1) return null; // Ambiguedad NO se resuelve eligiendo un grant.
    const g = filas[0]!;
    exigir(versionValida(g.version) && fechaValida(g.concedidaEn) && fechaValida(g.revisadaEn));
    return { referencia: g.operadorReferencia, concesionReferencia: g.concesionReferencia, version: g.version,
      capacidades: g.capacidades.map(capacidadDominio), concedidaEn: g.concedidaEn, revisadaEn: g.revisadaEn, revocadaEn: g.revocadaEn };
  }
  async obtenerFactor(operadorReferencia: string): Promise<RegistroFactorTotp | null> {
    if (!await this.buscarPorReferencia(operadorReferencia)) return null;
    const filas = await this.c.tx.factorTotpGlobal.findMany({ where: { operadorReferencia, revocadoEn: null }, take: 2 });
    if (filas.length !== 1) return null;
    const f = filas[0]!;
    exigir(versionValida(f.version) && fechaValida(f.creadoEn) && (f.confirmadoEn === null || fechaValida(f.confirmadoEn))
      && (f.ultimoPasoAceptado === null || Number.isSafeInteger(f.ultimoPasoAceptado) && f.ultimoPasoAceptado >= 0));
    const partes = [f.secretoSobreCifrado, f.secretoFormatoVersion, f.secretoClaveReferencia, f.secretoClaveVersion];
    exigir(partes.every(p => p === null) || partes.every(p => typeof p === 'string' && p.length > 0));
    return { operadorReferencia, version: f.version, creadoEn: f.creadoEn, confirmadoEn: f.confirmadoEn,
      revocadoEn: f.revocadoEn, ultimoPasoAceptado: f.ultimoPasoAceptado,
      secreto: f.secretoSobreCifrado === null ? null : { sobreCifrado: f.secretoSobreCifrado,
        formatoVersion: f.secretoFormatoVersion!, claveReferencia: f.secretoClaveReferencia!, claveVersion: f.secretoClaveVersion! } };
  }
}
