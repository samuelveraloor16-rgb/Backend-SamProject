import type { Prisma, ContextoTemporalGlobal, SesionOperacionGlobal } from '../../../.artifacts/operacion-global-prisma/client';
import type { RegistroContextoTemporalGlobal, RegistroDesafioMfaGlobal, RegistroLimiteGlobal, RegistroSesionGlobal, ResumenSeguro, SecretoServidorCifrado } from '../../dominio/operacion-global/registros-internos';
import type { EventoAuditoriaOperacionGlobal } from '../../dominio/puertos/auditoria-operacion-global.repository';
import type { SesionesSeguridadGlobal } from '../../dominio/puertos/seguridad-operacion-global.port';
import { ContextoTxSeguridadGlobal, exigir, fechaValida, referenciaValida, versionValida } from './prisma-seguridad-global.types';
import { PrismaOperadorGlobalRepository } from './prisma-operador-global.repository';
import { PrismaAuditoriaOperacionGlobalRepository, validarEventoGlobal } from './prisma-auditoria-operacion-global.repository';
import { evaluarCuotaGlobal } from '../../aplicacion/operacion-global/seguridad-operacion-global';
import { RechazoAdmisionConocido } from '../../aplicacion/operacion-global/error-seguridad-global';
export { RechazoAdmisionConocido } from '../../aplicacion/operacion-global/error-seguridad-global';

function resumen(valor: string | null, esquema: string | null): ResumenSeguro | null {
  exigir(valor === null && esquema === null || typeof valor === 'string' && valor.length > 0 && typeof esquema === 'string' && esquema.length > 0);
  return valor === null ? null : { resumen: valor, esquemaVersion: esquema! };
}
function validarResumen(r: ResumenSeguro | null): asserts r is ResumenSeguro {
  exigir(r && typeof r.resumen === 'string' && r.resumen.length > 0 && typeof r.esquemaVersion === 'string' && r.esquemaVersion.length > 0);
}
function sobre(partes: readonly (string | null)[]): SecretoServidorCifrado | null {
  exigir(partes.every(p => p === null) || partes.every(p => typeof p === 'string' && p.length > 0));
  return partes[0] === null ? null : { sobreCifrado: partes[0]!, formatoVersion: partes[1]!, claveReferencia: partes[2]!, claveVersion: partes[3]! };
}
function contexto(f: ContextoTemporalGlobal): RegistroContextoTemporalGlobal {
  exigir(versionValida(f.versionVinculoCsrf) && fechaValida(f.creadoEn) && fechaValida(f.expiraEn) && (f.consumidoEn === null || fechaValida(f.consumidoEn)) && Number.isSafeInteger(f.intentos) && f.intentos >= 0 && f.intentos <= 5);
  return { referenciaInterna: f.referenciaInterna, clase: f.clase,
    identificadorResumen: resumen(f.identificadorResumen, f.identificadorEsquemaVersion), csrfResumen: resumen(f.csrfResumen, f.csrfEsquemaVersion),
    versionVinculoCsrf: f.versionVinculoCsrf, csrfProtegido: sobre([f.csrfSobreCifrado, f.csrfFormatoVersion, f.csrfClaveReferencia, f.csrfClaveVersion]),
    creadoEn: f.creadoEn, expiraEn: f.expiraEn, consumidoEn: f.consumidoEn, intentos: f.intentos };
}
function desafio(f: ContextoTemporalGlobal): RegistroDesafioMfaGlobal {
  const b = contexto(f); const navegador = resumen(f.navegadorResumen, f.navegadorEsquemaVersion);
  exigir(f.clase === 'DESAFIO_MFA' && navegador && referenciaValida(f.contextoReferencia) && referenciaValida(f.operadorReferencia)
    && referenciaValida(f.concesionReferencia) && f.credencialVersion !== null && versionValida(f.credencialVersion)
    && f.factorVersion !== null && versionValida(f.factorVersion) && f.concesionVersion !== null && versionValida(f.concesionVersion));
  return { ...b, clase: 'DESAFIO_MFA', contextoReferencia: f.contextoReferencia, navegadorResumen: navegador, operadorReferencia: f.operadorReferencia,
    credencialVersion: f.credencialVersion, factorVersion: f.factorVersion, concesionReferencia: f.concesionReferencia, concesionVersion: f.concesionVersion };
}
function sesion(f: SesionOperacionGlobal): RegistroSesionGlobal | null {
  if (f.audiencia !== 'samproject-operacion' || f.mfaVerificada !== true) return null;
  exigir(versionValida(f.versionVinculoCsrf) && versionValida(f.version) && versionValida(f.credencialVersion) && versionValida(f.factorVersion) && versionValida(f.concesionVersion)
    && fechaValida(f.creadaEn) && fechaValida(f.ultimaActividadValidaEn) && fechaValida(f.expiraAbsolutaEn)
    && (f.revocadaEn === null || fechaValida(f.revocadaEn)) && (f.invalidadaEn === null || fechaValida(f.invalidadaEn)));
  return { referenciaInterna: f.referenciaInterna, audiencia: 'samproject-operacion', operadorReferencia: f.operadorReferencia,
    concesionReferencia: f.concesionReferencia, version: f.version, versionVinculoCsrf: f.versionVinculoCsrf, mfaVerificada: true, credencialVersion: f.credencialVersion,
    factorVersion: f.factorVersion, concesionVersion: f.concesionVersion, creadaEn: f.creadaEn, ultimaActividadValidaEn: f.ultimaActividadValidaEn,
    expiraAbsolutaEn: f.expiraAbsolutaEn, revocadaEn: f.revocadaEn, invalidadaEn: f.invalidadaEn,
    identificadorResumen: resumen(f.identificadorResumen, f.identificadorEsquemaVersion), csrfResumen: resumen(f.csrfResumen, f.csrfEsquemaVersion),
    csrfProtegido: sobre([f.csrfSobreCifrado, f.csrfFormatoVersion, f.csrfClaveReferencia, f.csrfClaveVersion]) };
}
const misma = (a: ResumenSeguro | null, b: ResumenSeguro | null) => a !== null && b !== null && a.resumen === b.resumen && a.esquemaVersion === b.esquemaVersion;
function temporalVigente(c: RegistroContextoTemporalGlobal, ahora: Date) {
  return c.consumidoEn === null && c.identificadorResumen !== null && c.csrfResumen !== null && c.creadoEn <= ahora
    && c.expiraEn > c.creadoEn && ahora.getTime() < Math.min(c.expiraEn.getTime(), c.creadoEn.getTime() + 300000);
}
function sesionVigente(s: RegistroSesionGlobal, ahora: Date) {
  return s.audiencia === 'samproject-operacion' && s.mfaVerificada === true && s.revocadaEn === null && s.invalidadaEn === null
    && s.identificadorResumen !== null && s.csrfResumen !== null && s.csrfProtegido !== null
    && fechaValida(s.creadaEn) && fechaValida(s.ultimaActividadValidaEn) && fechaValida(s.expiraAbsolutaEn)
    && s.creadaEn <= ahora && s.ultimaActividadValidaEn >= s.creadaEn && s.ultimaActividadValidaEn <= ahora
    && ahora.getTime() < Math.min(s.expiraAbsolutaEn.getTime(), s.creadaEn.getTime() + 3600000, s.ultimaActividadValidaEn.getTime() + 900000);
}
const anularSesion = (ahora: Date): Prisma.SesionOperacionGlobalUpdateManyMutationInput => ({
  version: { increment: 1 }, revocadaEn: ahora, invalidadaEn: ahora,
  identificadorResumen: null, identificadorEsquemaVersion: null, csrfResumen: null, csrfEsquemaVersion: null,
  csrfSobreCifrado: null, csrfFormatoVersion: null, csrfClaveReferencia: null, csrfClaveVersion: null,
});
const anularContexto = (ahora: Date): Prisma.ContextoTemporalGlobalUpdateManyMutationInput => ({
  consumidoEn: ahora, identificadorResumen: null, identificadorEsquemaVersion: null, csrfResumen: null, csrfEsquemaVersion: null,
  navegadorResumen: null, navegadorEsquemaVersion: null,
  csrfSobreCifrado: null, csrfFormatoVersion: null, csrfClaveReferencia: null, csrfClaveVersion: null,
  unidadActiva: false,
});
function datosSobre(c: RegistroContextoTemporalGlobal) {
  const s = c.csrfProtegido;
  exigir(s && s.formatoVersion === 'sg2-a256gcm-csrf' && versionValida(c.versionVinculoCsrf!));
  return { versionVinculoCsrf: c.versionVinculoCsrf!, csrfSobreCifrado: s.sobreCifrado, csrfFormatoVersion: s.formatoVersion,
    csrfClaveReferencia: s.claveReferencia, csrfClaveVersion: s.claveVersion };
}

/** Metodos "Atomico" SOLO dentro del callback Serializable; no autocommit.
 * CAS perdidos despues de escribir lanzan 503: nunca confirmar parciales.
 */
export class PrismaSesionOperacionGlobalRepository implements SesionesSeguridadGlobal {
  constructor(private readonly c: ContextoTxSeguridadGlobal, private readonly operadores: PrismaOperadorGlobalRepository,
    private readonly auditoria: PrismaAuditoriaOperacionGlobalRepository) {}

  /** Kernel preparado de admisión; el caller servidor aporta TODOS los alias del
   * anillo finito, después de peer/canonicalización. Sin conexión ni caché/default.
   * El adaptador exterior exige cobertura ACK; composición operativa bloqueada. */
  async admitirSolicitudPreparada(aliasServidor: readonly ResumenSeguro[], lectura: boolean) {
    const ahora = await this.c.ahora();
    exigir(aliasServidor.length >= 1 && aliasServidor.length <= 8);
    for (const a of aliasServidor) { validarResumen(a); exigir(a.resumen.length <= 128 && a.esquemaVersion.length <= 128); }
    const alias = aliasServidor.map(a => JSON.stringify([a.esquemaVersion, a.resumen]));
    exigir(new Set(alias).size === alias.length);
    const global = await this.c.tx.admisionAuthGlobal.findUnique({ where: { id: 1 } });
    exigir(global && versionValida(global.version) && fechaValida(global.observadoEn) && global.observadoEn <= ahora);
    const g = evaluarCuotaGlobal(global.solicitudesEn, ahora, 60000, 120);
    if (g.retryAfter !== null) throw new RechazoAdmisionConocido(429, g.retryAfter, true);
    await this.liberarUnidadesExpiradas(ahora);
    const filas = await this.c.tx.plazaIpAuthGlobal.findMany({ take: 301 });
    exigir(filas.length <= 300 && filas.every(f => f.posicion >= 1 && f.posicion <= 300 && versionValida(f.version)
      && fechaValida(f.observadoEn) && f.observadoEn <= ahora && fechaValida(f.retenidaHasta)
      && f.aliasResumenes.length >= 1 && f.aliasResumenes.length <= 8));
    const encontradas = filas.filter(f => f.aliasResumenes.some(a => alias.includes(a)));
    exigir(encontradas.length <= 1);
    let ip = encontradas[0];
    // Reasignar una plaza legítimamente vencida no purga residuos ni diario.
    // NUNCA tomar una con ventanas/atraso/unidad/hijo/en vuelo vigentes.
    let reciclable: (typeof filas)[number] | undefined;
    if (!ip && filas.length === 300) {
      for (const f of filas) {
        if (f.enVuelo !== 0 || f.retenidaHasta > ahora
          || [...f.solicitudesEn, ...f.emisionesEn].some(t => !fechaValida(t) || t.getTime() > ahora.getTime() - 900000)) continue;
        const padres = await this.c.tx.contextoTemporalGlobal.findMany({ where: { plazaIp: f.posicion, unidadActiva: true }, take: 1 });
        if (padres.length) continue;
        let retenida = false;
        for (const a of f.aliasResumenes) {
          const partes: unknown = JSON.parse(a);
          exigir(Array.isArray(partes) && partes.length === 2 && partes.every(v => typeof v === 'string'));
          const limite = await this.obtenerLimite({ esquemaVersion: partes[0] as string, resumen: partes[1] as string }, 'ORIGEN_RED');
          if (limite && limite.ocurrenciasEn.some(t => t.getTime() > ahora.getTime() - 900000)) retenida = true;
        }
        if (!retenida) { reciclable = f; break; }
      }
      if (!reciclable) throw new RechazoAdmisionConocido(503);
    }
    const q = evaluarCuotaGlobal(ip?.solicitudesEn ?? [], ahora, 60000, 30);
    if (!lectura && q.retryAfter !== null) throw new RechazoAdmisionConocido(429, q.retryAfter);
    if (ip) exigir(ip.aliasResumenes.every(a => alias.includes(a))); // No reset por retirar versión del anillo.
    this.c.escribir();
    if (!ip && reciclable) {
      exigir((await this.c.tx.plazaIpAuthGlobal.updateMany({ where: { posicion: reciclable.posicion, version: reciclable.version, enVuelo: 0 },
        data: { version: reciclable.version + 1, aliasResumenes: [...alias], observadoEn: ahora, solicitudesEn: lectura ? [] : [ahora],
          emisionesEn: [], retenidaHasta: new Date(ahora.getTime() + 900000) } })).count === 1);
      ip = { ...reciclable, aliasResumenes: [...alias] };
    } else if (!ip) {
      const posicion = Array.from({ length: 300 }, (_, i) => i + 1).find(p => !filas.some(f => f.posicion === p))!;
      ip = await this.c.tx.plazaIpAuthGlobal.create({ data: { posicion, version: 1, aliasResumenes: [...alias], observadoEn: ahora,
        solicitudesEn: lectura ? [] : [ahora], emisionesEn: [], enVuelo: 0, retenidaHasta: new Date(ahora.getTime() + 900000) } });
    } else exigir((await this.c.tx.plazaIpAuthGlobal.updateMany({ where: { posicion: ip.posicion, version: ip.version },
      data: { version: ip.version + 1, aliasResumenes: [...alias], observadoEn: ahora,
        solicitudesEn: lectura ? q.vigentes : [...q.vigentes, ahora], retenidaHasta: new Date(Math.max(ip.retenidaHasta.getTime(), ahora.getTime() + 900000)) } })).count === 1);
    exigir((await this.c.tx.admisionAuthGlobal.updateMany({ where: { id: 1, version: global.version, observadoEn: global.observadoEn },
      data: { version: global.version + 1, observadoEn: ahora, solicitudesEn: [...g.vigentes, ahora] } })).count === 1);
    return ip.posicion;
  }

  async reservarEmisionPreparada(referencia: string, plazaIp: number) {
    const ahora = await this.c.ahora(); exigir(referenciaValida(referencia) && !this.c.emisionesReservadas.has(referencia));
    const previa = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { referenciaInterna: referencia } });
    if (previa) {
      exigir(previa.clase === 'PREAUTH' && previa.reservaSolicitud !== null && previa.plazaIp === plazaIp && previa.unidadActiva
        && previa.identificadorResumen === null && previa.consumidoEn === null && previa.expiraEn > ahora);
      this.c.emisionesReservadas.set(referencia, plazaIp); return; // Cuota ya durable T0, NO reset en rollback T2.
    }
    const global = await this.c.tx.admisionAuthGlobal.findUnique({ where: { id: 1 } });
    const ips = await this.c.tx.plazaIpAuthGlobal.findMany({ where: { posicion: plazaIp }, take: 2 }); const ip = ips[0];
    exigir(global && versionValida(global.version) && global.observadoEn <= ahora && ips.length === 1 && ip && versionValida(ip.version) && ip.observadoEn <= ahora);
    const g = evaluarCuotaGlobal(global.emisionesEn, ahora, 60000, 60), q = evaluarCuotaGlobal(ip.emisionesEn, ahora, 300000, 10);
    const retry = Math.max(g.retryAfter ?? 0, q.retryAfter ?? 0);
    if (retry) throw new RechazoAdmisionConocido(429, retry, g.retryAfter !== null);
    await this.liberarUnidadesExpiradas(ahora);
    const padres = await this.c.tx.contextoTemporalGlobal.findMany({ where: { clase: 'PREAUTH', unidadActiva: true }, take: 301 });
    if (padres.length + this.c.emisionesReservadas.size >= 300
      || padres.filter(p => p.plazaIp === plazaIp).length + [...this.c.emisionesReservadas.values()].filter(p => p === plazaIp).length >= 10) throw new RechazoAdmisionConocido(503, 1, padres.length >= 300);
    this.c.escribir();
    exigir((await this.c.tx.admisionAuthGlobal.updateMany({ where: { id: 1, version: global.version },
      data: { version: global.version + 1, observadoEn: ahora, emisionesEn: [...g.vigentes, ahora] } })).count === 1);
    exigir((await this.c.tx.plazaIpAuthGlobal.updateMany({ where: { posicion: plazaIp, version: ip.version },
      data: { version: ip.version + 1, observadoEn: ahora, emisionesEn: [...q.vigentes, ahora] } })).count === 1);
    this.c.emisionesReservadas.set(referencia, plazaIp);
    // Nuevo contexto servidor solo se emite una vez (<5/contexto); reuse cero.
  }
  private async liberarUnidadesExpiradas(ahora: Date) {
    const padres = await this.c.tx.contextoTemporalGlobal.findMany({ where: { clase: 'PREAUTH', unidadActiva: true, expiraEn: { lte: ahora } }, take: 301 });
    exigir(padres.length <= 300);
    for (const p of padres) {
      const hijo = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { contextoReferencia: p.referenciaInterna } });
      if (hijo && hijo.consumidoEn === null && hijo.intentos < 5 && hijo.expiraEn > ahora) continue;
      this.c.escribir();
      if (hijo && hijo.consumidoEn === null) exigir((await this.c.tx.contextoTemporalGlobal.updateMany({
        where: { referenciaInterna: hijo.referenciaInterna, consumidoEn: null, expiraEn: { lte: ahora } }, data: anularContexto(ahora) })).count === 1);
      exigir((await this.c.tx.contextoTemporalGlobal.updateMany({ where: { referenciaInterna: p.referenciaInterna, unidadActiva: true,
        expiraEn: { lte: ahora } }, data: anularContexto(ahora) })).count === 1);
    }
  }
  async reservarPreauthAntesDeT1(referencia: string, plazaIp: number, requestId: string) {
    await this.reservarEmisionPreparada(referencia, plazaIp);
    const ahora = await this.c.ahora();
    await this.c.tx.contextoTemporalGlobal.create({ data: { referenciaInterna: referencia, clase: 'PREAUTH', plazaIp,
      unidadActiva: true, reservaSolicitud: requestId, versionVinculoCsrf: 1, creadoEn: ahora,
      expiraEn: new Date(ahora.getTime() + 300000), consumidoEn: null, intentos: 0 } });
    this.c.emisionesReservadas.delete(referencia);
  }
  async cambiarVuelo(plaza: number, delta: 1 | -1) {
    const ahora = await this.c.ahora();
    const filas = await this.c.tx.plazaIpAuthGlobal.findMany({ where: { posicion: plaza }, take: 2 }); const f = filas[0];
    exigir(filas.length === 1 && f && f.enVuelo + delta >= 0 && f.enVuelo + delta <= 120 && f.observadoEn <= ahora);
    exigir((await this.c.tx.plazaIpAuthGlobal.updateMany({ where: { posicion: plaza, version: f.version, enVuelo: f.enVuelo },
      data: { version: f.version + 1, enVuelo: f.enVuelo + delta, observadoEn: ahora,
        retenidaHasta: new Date(Math.max(f.retenidaHasta.getTime(), ahora.getTime() + 900000)) } })).count === 1);
  }

  async buscarPorResumen(r: ResumenSeguro) {
    this.c.verificar(); validarResumen(r);
    const f = await this.c.tx.sesionOperacionGlobal.findUnique({ where: { identificadorEsquemaVersion_identificadorResumen: { identificadorEsquemaVersion: r.esquemaVersion, identificadorResumen: r.resumen } } });
    const s = f ? sesion(f) : null;
    if (s) this.c.testigoEntrega = { referencia: s.referenciaInterna, version: s.version };
    return s;
  }
  async obtenerContexto(r: ResumenSeguro) {
    this.c.verificar(); validarResumen(r);
    const f = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { identificadorEsquemaVersion_identificadorResumen: { identificadorEsquemaVersion: r.esquemaVersion, identificadorResumen: r.resumen } } });
    return f?.clase === 'PREAUTH' ? contexto(f) : null;
  }
  async obtenerContextoPorReferencia(ref: string) {
    this.c.verificar(); exigir(referenciaValida(ref));
    const f = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { referenciaInterna: ref } });
    return f?.clase === 'PREAUTH' ? { plazaIp: f.plazaIp } : null;
  }
  async obtenerDesafio(r: ResumenSeguro) {
    this.c.verificar(); validarResumen(r);
    const f = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { identificadorEsquemaVersion_identificadorResumen: { identificadorEsquemaVersion: r.esquemaVersion, identificadorResumen: r.resumen } } });
    return f?.clase === 'DESAFIO_MFA' ? desafio(f) : null;
  }
  async obtenerDesafioDeContexto(referencia: string) {
    this.c.verificar(); exigir(referenciaValida(referencia));
    const f = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { contextoReferencia: referencia } });
    return f?.clase === 'DESAFIO_MFA' ? desafio(f) : null;
  }
  async guardarPreauth(p: RegistroContextoTemporalGlobal): Promise<void> {
    const protegido = datosSobre(p);
    const plazaIp = this.c.emisionesReservadas.get(p.referenciaInterna);
    exigir(plazaIp !== undefined);
    const ahora = await this.c.ahora();
    exigir(p.clase === 'PREAUTH' && p.intentos === 0 && fechaValida(p.creadoEn) && fechaValida(p.expiraEn) && temporalVigente(p, ahora)
      && p.expiraEn.getTime() <= p.creadoEn.getTime() + 300000 && referenciaValida(p.referenciaInterna));
    validarResumen(p.identificadorResumen); validarResumen(p.csrfResumen);
    this.c.escribir();
    const datos = { ...protegido, plazaIp, unidadActiva: true, referenciaInterna: p.referenciaInterna, clase: 'PREAUTH' as const, creadoEn: p.creadoEn,
      expiraEn: p.expiraEn, consumidoEn: null, intentos: 0, identificadorResumen: p.identificadorResumen.resumen,
      identificadorEsquemaVersion: p.identificadorResumen.esquemaVersion, csrfResumen: p.csrfResumen.resumen, csrfEsquemaVersion: p.csrfResumen.esquemaVersion };
    const previa = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { referenciaInterna: p.referenciaInterna } });
    if (previa) {
      exigir(previa.reservaSolicitud !== null && previa.plazaIp === plazaIp && previa.identificadorResumen === null);
      // T0 fija tiempos del placeholder; T2 no prolonga TTL ni AAD.
      exigir(p.creadoEn.getTime() === previa.creadoEn.getTime() && p.expiraEn.getTime() === previa.expiraEn.getTime());
      exigir((await this.c.tx.contextoTemporalGlobal.updateMany({ where: { referenciaInterna: p.referenciaInterna,
        reservaSolicitud: previa.reservaSolicitud, identificadorResumen: null, consumidoEn: null }, data: { ...datos, reservaSolicitud: null } })).count === 1);
    } else await this.c.tx.contextoTemporalGlobal.create({ data: datos });
    this.c.emisionesReservadas.delete(p.referenciaInterna);
  }
  private async identidad(referencia: string, ahora: Date) {
    const o = await this.operadores.buscarPorReferencia(referencia);
    const g = await this.operadores.obtenerConcesion(referencia);
    const f = await this.operadores.obtenerFactor(referencia);
    if (!o || !g || !f || o.referencia !== referencia || g.referencia !== referencia || f.operadorReferencia !== referencia
      || o.revocadoEn !== null || g.revocadaEn !== null || f.revocadoEn !== null || !f.confirmadoEn || !f.secreto || !g.capacidades.length
      || [o.creadoEn, g.concedidaEn, g.revisadaEn, f.creadoEn, f.confirmadoEn].some(d => !fechaValida(d) || d > ahora)) return null;
    return { o, g, f };
  }
  private versiones(s: Pick<RegistroSesionGlobal, 'credencialVersion' | 'factorVersion' | 'concesionReferencia' | 'concesionVersion'>,
    i: NonNullable<Awaited<ReturnType<PrismaSesionOperacionGlobalRepository['identidad']>>>) {
    return s.credencialVersion === i.o.credencialVersion && s.factorVersion === i.f.version && s.concesionReferencia === i.g.concesionReferencia && s.concesionVersion === i.g.version;
  }
  async iniciarDesafioAtomico(ref: string, d: RegistroDesafioMfaGlobal): Promise<boolean> {
    const protegido = datosSobre(d);
    exigir(referenciaValida(ref) && referenciaValida(d.referenciaInterna));
    let ahora = await this.c.ahora();
    const fila = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { referenciaInterna: ref } });
    const p = fila && contexto(fila);
    const i = await this.identidad(d.operadorReferencia, ahora);
    ahora = await this.c.ahora();
    if (!p || !fila?.unidadActiva || fila.plazaIp === null || p.clase !== 'PREAUTH' || !temporalVigente(p, ahora) || !i || !this.versiones(d, i)) return false;
    exigir(d.clase === 'DESAFIO_MFA' && d.contextoReferencia === ref && d.intentos === 0 && fechaValida(d.creadoEn) && fechaValida(d.expiraEn)
      && temporalVigente(d, ahora) && d.expiraEn.getTime() <= d.creadoEn.getTime() + 300000 && misma(p.identificadorResumen, d.navegadorResumen));
    validarResumen(d.identificadorResumen); validarResumen(d.csrfResumen);
    this.c.escribir();
    const consumida = await this.c.tx.contextoTemporalGlobal.updateMany({ where: { referenciaInterna: ref, clase: 'PREAUTH', consumidoEn: null,
      creadoEn: { lte: ahora, gt: new Date(ahora.getTime() - 300000) }, expiraEn: { gt: ahora },
      identificadorResumen: d.navegadorResumen.resumen, identificadorEsquemaVersion: d.navegadorResumen.esquemaVersion, versionVinculoCsrf: p.versionVinculoCsrf },
      data: { consumidoEn: ahora, csrfResumen: null, csrfEsquemaVersion: null,
        csrfSobreCifrado: null, csrfFormatoVersion: null, csrfClaveReferencia: null, csrfClaveVersion: null } });
    if (consumida.count !== 1) return false;
    await this.c.tx.contextoTemporalGlobal.create({ data: { ...protegido, plazaIp: fila.plazaIp, unidadActiva: false, referenciaInterna: d.referenciaInterna, clase: 'DESAFIO_MFA',
      contextoReferencia: ref, navegadorResumen: d.navegadorResumen.resumen, navegadorEsquemaVersion: d.navegadorResumen.esquemaVersion,
      operadorReferencia: d.operadorReferencia, credencialVersion: d.credencialVersion, factorVersion: d.factorVersion,
      concesionReferencia: d.concesionReferencia, concesionVersion: d.concesionVersion, creadoEn: d.creadoEn, expiraEn: d.expiraEn, consumidoEn: null, intentos: 0,
      identificadorResumen: d.identificadorResumen.resumen, identificadorEsquemaVersion: d.identificadorResumen.esquemaVersion,
      csrfResumen: d.csrfResumen.resumen, csrfEsquemaVersion: d.csrfResumen.esquemaVersion } });
    return true;
  }
  async registrarIntentoDesafioAtomico(ref: string, intentos: number): Promise<boolean> {
    const ahora = await this.c.ahora(); exigir(referenciaValida(ref) && Number.isInteger(intentos) && intentos >= 0 && intentos < 5);
    const fila = intentos === 4 ? await this.c.tx.contextoTemporalGlobal.findUnique({ where: { referenciaInterna: ref } }) : null;
    this.c.escribir();
    const r = await this.c.tx.contextoTemporalGlobal.updateMany({ where: { referenciaInterna: ref, clase: 'DESAFIO_MFA', consumidoEn: null,
      intentos, creadoEn: { lte: ahora, gt: new Date(ahora.getTime() - 300000) }, expiraEn: { gt: ahora }, identificadorResumen: { not: null }, csrfResumen: { not: null } },
      data: { intentos: { increment: 1 }, ...(intentos === 4 ? anularContexto(ahora) : {}) } });
    if (r.count === 1 && intentos === 4) {
      exigir(fila?.contextoReferencia);
      exigir((await this.c.tx.contextoTemporalGlobal.updateMany({ where: { referenciaInterna: fila.contextoReferencia,
        clase: 'PREAUTH', unidadActiva: true, consumidoEn: { not: null } }, data: anularContexto(ahora) })).count === 1);
    }
    return r.count === 1;
  }
  async obtenerLimite(s: ResumenSeguro, clase: RegistroLimiteGlobal['clase']): Promise<RegistroLimiteGlobal | null> {
    this.c.verificar(); validarResumen(s);
    const l = await this.c.tx.limiteGlobal.findUnique({ where: { sujetoEsquemaVersion_sujetoResumen_clase: { sujetoEsquemaVersion: s.esquemaVersion, sujetoResumen: s.resumen, clase } } });
    if (!l) return null;
    exigir(versionValida(l.version) && l.ocurrenciasEn.every(fechaValida));
    return { sujetoResumen: { resumen: l.sujetoResumen, esquemaVersion: l.sujetoEsquemaVersion }, clase: l.clase, version: l.version, ocurrenciasEn: l.ocurrenciasEn };
  }
  async registrarLimiteAtomico(l: RegistroLimiteGlobal, version: number | null): Promise<boolean> {
    this.c.verificar(); validarResumen(l.sujetoResumen);
    exigir(versionValida(l.version) && l.version === (version ?? 0) + 1 && l.ocurrenciasEn.every(fechaValida));
    const clave = { sujetoEsquemaVersion: l.sujetoResumen.esquemaVersion, sujetoResumen: l.sujetoResumen.resumen, clase: l.clase };
    this.c.escribir();
    const observadoEn = await this.c.ahora();
    const r = version === null ? await this.c.tx.limiteGlobal.createMany({ data: { ...clave, observadoEn, version: l.version, ocurrenciasEn: [...l.ocurrenciasEn] }, skipDuplicates: true })
      : await this.c.tx.limiteGlobal.updateMany({ where: { ...clave, version }, data: { observadoEn, version: l.version, ocurrenciasEn: [...l.ocurrenciasEn] } });
    return r.count === 1;
  }

  async confirmarMfaYRotarAtomico(datos: Parameters<SesionesSeguridadGlobal['confirmarMfaYRotarAtomico']>[0]): Promise<'CONFIRMADA' | 'RECHAZADA'> {
    let ahora = await this.c.ahora(); const s = datos.nuevaSesion;
    exigir(referenciaValida(datos.contextoReferencia) && referenciaValida(datos.desafioReferencia)
      && (datos.sesionAnteriorReferencia === null || referenciaValida(datos.sesionAnteriorReferencia)));
    validarEventoGlobal(datos.auditoria);
    exigir(datos.auditoria.operacion === 'MFA' && datos.auditoria.codigo === 200 && datos.auditoria.requestId === datos.requestId
      && 'operadorReferencia' in datos.auditoria.actor && datos.auditoria.actor.operadorReferencia === s.operadorReferencia);
    const df = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { referenciaInterna: datos.desafioReferencia } });
    const pf = await this.c.tx.contextoTemporalGlobal.findUnique({ where: { referenciaInterna: datos.contextoReferencia } });
    const d = df?.clase === 'DESAFIO_MFA' ? desafio(df) : null; const p = pf && contexto(pf);
    const i = await this.identidad(s.operadorReferencia, ahora);
    if (!d || !p || !i || !temporalVigente(d, ahora) || d.intentos >= 5 || d.contextoReferencia !== p.referenciaInterna
      || d.operadorReferencia !== s.operadorReferencia || p.clase !== 'PREAUTH' || p.consumidoEn === null || p.consumidoEn > ahora
      || p.creadoEn > d.creadoEn || p.consumidoEn < d.creadoEn || p.consumidoEn < p.creadoEn
      || p.consumidoEn.getTime() >= Math.min(p.expiraEn.getTime(), p.creadoEn.getTime() + 300000)
      || !misma(p.identificadorResumen, d.navegadorResumen) || !this.versiones(d, i) || !this.versiones(s, i)
      || !Number.isSafeInteger(datos.pasoTotpVerificado) || datos.pasoTotpVerificado < 0 || datos.pasoTotpVerificado > 2147483647
      || Math.abs(datos.pasoTotpVerificado - Math.floor(ahora.getTime() / 30000)) > 1 || i.f.ultimoPasoAceptado !== datos.marcaAnterior
      || datos.marcaAnterior !== null && datos.pasoTotpVerificado <= datos.marcaAnterior) return 'RECHAZADA';
    exigir(sesionVigente(s, ahora) && s.version === 1 && referenciaValida(s.referenciaInterna)
      && s.expiraAbsolutaEn.getTime() <= s.creadaEn.getTime() + 3600000 && s.ultimaActividadValidaEn.getTime() === s.creadaEn.getTime());
    validarResumen(s.identificadorResumen); validarResumen(s.csrfResumen);
    const protegido = s.csrfProtegido; exigir(protegido && protegido.formatoVersion === 'sg2-a256gcm-csrf' && versionValida(s.versionVinculoCsrf!)
      && sobre([protegido.sobreCifrado, protegido.formatoVersion, protegido.claveReferencia, protegido.claveVersion]));
    let anterior: RegistroSesionGlobal | null = null;
    if (datos.sesionAnteriorReferencia !== null) {
      const fila = await this.c.tx.sesionOperacionGlobal.findUnique({ where: { referenciaInterna: datos.sesionAnteriorReferencia } });
      anterior = fila && sesion(fila);
      if (!anterior || anterior.operadorReferencia !== s.operadorReferencia || !sesionVigente(anterior, ahora) || !this.versiones(anterior, i)) return 'RECHAZADA';
      exigir(anterior.referenciaInterna !== s.referenciaInterna);
    }
    ahora = await this.c.ahora();
    if (!temporalVigente(d, ahora) || !sesionVigente(s, ahora)
      || Math.abs(datos.pasoTotpVerificado - Math.floor(ahora.getTime() / 30000)) > 1
      || anterior && !sesionVigente(anterior, ahora)) return 'RECHAZADA';
    // Desde aqui cualquier CAS perdido => excepcion503/rollback + gate cerrado.
    this.c.escribir();
    exigir((await this.c.tx.factorTotpGlobal.updateMany({ where: { operadorReferencia: i.o.referencia, version: i.f.version,
      revocadoEn: null, confirmadoEn: i.f.confirmadoEn, ultimoPasoAceptado: datos.marcaAnterior },
      data: { ultimoPasoAceptado: datos.pasoTotpVerificado } })).count === 1);
    exigir((await this.c.tx.contextoTemporalGlobal.updateMany({ where: { referenciaInterna: d.referenciaInterna, clase: 'DESAFIO_MFA',
      consumidoEn: null, intentos: d.intentos, operadorReferencia: i.o.referencia, credencialVersion: i.o.credencialVersion,
      factorVersion: i.f.version, concesionReferencia: i.g.concesionReferencia, concesionVersion: i.g.version,
      versionVinculoCsrf: d.versionVinculoCsrf, expiraEn: { gt: ahora } }, data: anularContexto(ahora) })).count === 1);
    exigir((await this.c.tx.contextoTemporalGlobal.updateMany({ where: { referenciaInterna: p.referenciaInterna, clase: 'PREAUTH', consumidoEn: p.consumidoEn,
      identificadorResumen: d.navegadorResumen.resumen, identificadorEsquemaVersion: d.navegadorResumen.esquemaVersion }, data: anularContexto(ahora) })).count === 1);
    if (anterior) exigir((await this.c.tx.sesionOperacionGlobal.updateMany({ where: { referenciaInterna: anterior.referenciaInterna, operadorReferencia: s.operadorReferencia,
      version: anterior.version, revocadaEn: null, invalidadaEn: null }, data: anularSesion(ahora) })).count === 1);
    await this.auditoria.anexar(datos.auditoria);
    await this.c.tx.sesionOperacionGlobal.create({ data: { referenciaInterna: s.referenciaInterna, audiencia: 'samproject-operacion',
       operadorReferencia: s.operadorReferencia, concesionReferencia: s.concesionReferencia, version: 1, versionVinculoCsrf: s.versionVinculoCsrf!, mfaVerificada: true,
      credencialVersion: s.credencialVersion, factorVersion: s.factorVersion, concesionVersion: s.concesionVersion,
      creadaEn: s.creadaEn, ultimaActividadValidaEn: s.ultimaActividadValidaEn, expiraAbsolutaEn: s.expiraAbsolutaEn, revocadaEn: null, invalidadaEn: null,
      identificadorResumen: s.identificadorResumen.resumen, identificadorEsquemaVersion: s.identificadorResumen.esquemaVersion,
      csrfResumen: s.csrfResumen.resumen, csrfEsquemaVersion: s.csrfResumen.esquemaVersion, csrfSobreCifrado: protegido.sobreCifrado,
      csrfFormatoVersion: protegido.formatoVersion, csrfClaveReferencia: protegido.claveReferencia, csrfClaveVersion: protegido.claveVersion } });
    this.c.alFinal.push(async () => {
      await this.revalidarFinal(s.referenciaInterna, 1);
      const final = await this.c.ahora();
      exigir(temporalVigente(d, final) && Math.abs(datos.pasoTotpVerificado - Math.floor(final.getTime() / 30000)) <= 1);
    });
    this.c.testigoEntrega = { referencia: s.referenciaInterna, version: 1, pasoTotp: datos.pasoTotpVerificado };
    return 'CONFIRMADA';
  }
  async registrarActividadValidaAtomica(ref: string, version: number): Promise<boolean> {
    exigir(referenciaValida(ref) && versionValida(version));
    let ahora = await this.c.ahora();
    const fila = await this.c.tx.sesionOperacionGlobal.findUnique({ where: { referenciaInterna: ref } });
    const s = fila && sesion(fila);
    if (!s || s.version !== version || !sesionVigente(s, ahora)) return false;
    const i = await this.identidad(s.operadorReferencia, ahora);
    if (!i || !this.versiones(s, i)) return false;
    ahora = await this.c.ahora();
    if (!sesionVigente(s, ahora)) return false;
    this.c.escribir();
    const r = await this.c.tx.sesionOperacionGlobal.updateMany({ where: { referenciaInterna: ref, version, audiencia: 'samproject-operacion', mfaVerificada: true,
      revocadaEn: null, invalidadaEn: null, credencialVersion: i.o.credencialVersion, factorVersion: i.f.version,
      concesionReferencia: i.g.concesionReferencia, concesionVersion: i.g.version, ultimaActividadValidaEn: s.ultimaActividadValidaEn,
      creadaEn: { lte: ahora, gt: new Date(ahora.getTime() - 3600000) }, expiraAbsolutaEn: { gt: ahora } },
      data: { ultimaActividadValidaEn: ahora, version: { increment: 1 } } });
    if (r.count !== 1) return false;
    this.c.alFinal.push(() => this.revalidarFinal(ref, version + 1));
    this.c.testigoEntrega = { referencia: ref, version: version + 1 };
    return true;
  }
  async revalidarFinal(ref: string, version: number) {
    const fila = await this.c.tx.sesionOperacionGlobal.findUnique({ where: { referenciaInterna: ref } });
    const s = fila && sesion(fila); const ahora = await this.c.ahora();
    exigir(s && s.version === version && sesionVigente(s, ahora));
    const i = await this.identidad(s.operadorReferencia, ahora);
    exigir(i && this.versiones(s, i) && sesionVigente(s, await this.c.ahora()));
  }
  async invalidarAtomico(ambito: { readonly sesionReferencia: string } | { readonly operadorReferencia: string }, requestId: string,
    evento: EventoAuditoriaOperacionGlobal): Promise<void> {
    const ahora = await this.c.ahora(); validarEventoGlobal(evento);
    exigir(evento.requestId === requestId && evento.codigo === 204);
    if ('sesionReferencia' in ambito) {
      exigir(evento.operacion === 'LOGOUT' && referenciaValida(ambito.sesionReferencia) && !('operadorReferencia' in ambito));
      const fila = await this.c.tx.sesionOperacionGlobal.findUnique({ where: { referenciaInterna: ambito.sesionReferencia } });
      const s = fila && sesion(fila);
      exigir(s && sesionVigente(s, ahora) && 'operadorReferencia' in evento.actor && evento.actor.operadorReferencia === s.operadorReferencia);
      const i = await this.identidad(s.operadorReferencia, ahora); exigir(i && this.versiones(s, i));
      this.c.escribir();
      exigir((await this.c.tx.sesionOperacionGlobal.updateMany({ where: { referenciaInterna: s.referenciaInterna, version: s.version,
        audiencia: 'samproject-operacion', revocadaEn: null, invalidadaEn: null }, data: anularSesion(ahora) })).count === 1);
    } else {
      exigir(evento.operacion === 'REVOCACION' && evento.actoCli !== null && referenciaValida(ambito.operadorReferencia));
      const o = await this.operadores.buscarPorReferencia(ambito.operadorReferencia); exigir(o);
      this.c.escribir();
      // No reactivacion ni cambio de Usuario.tokenVersion. Revoca identidad/grants
      // en el mismo tx; version historica del grant no se renumera (clave unica).
      exigir((await this.c.tx.operadorGlobal.updateMany({ where: { referencia: o.referencia, credencialVersion: o.credencialVersion },
        data: { revocadoEn: ahora, credencialVersion: { increment: 1 } } })).count === 1);
      await this.c.tx.concesionGlobal.updateMany({ where: { operadorReferencia: o.referencia, revocadaEn: null }, data: { revocadaEn: ahora, revisadaEn: ahora } });
      await this.c.tx.factorTotpGlobal.updateMany({ where: { operadorReferencia: o.referencia, revocadoEn: null }, data: {
        revocadoEn: ahora, secretoSobreCifrado: null, secretoFormatoVersion: null, secretoClaveReferencia: null, secretoClaveVersion: null } });
      await this.c.tx.sesionOperacionGlobal.updateMany({ where: { operadorReferencia: o.referencia, audiencia: 'samproject-operacion' }, data: anularSesion(ahora) });
      const desafios = await this.c.tx.contextoTemporalGlobal.findMany({ where: { operadorReferencia: o.referencia } });
      const refs = desafios.flatMap(d => d.contextoReferencia ? [d.contextoReferencia] : []);
      await this.c.tx.contextoTemporalGlobal.updateMany({ where: { OR: [{ operadorReferencia: o.referencia }, { referenciaInterna: { in: refs } }] }, data: anularContexto(ahora) });
    }
    await this.auditoria.anexar(evento);
  }
}
