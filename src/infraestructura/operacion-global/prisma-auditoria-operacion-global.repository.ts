import { CAPACIDADES_OPERACION_GLOBAL } from '../../dominio/operacion-global/capacidad-operacion-global';
import { randomUUID } from 'node:crypto';
import { contarRechazoGlobal, type CategoriaRechazoGlobal, type ConteosRechazoGlobal, type CoberturaRechazosGlobal, type AgregadoRechazosGlobal } from '../../dominio/puertos/auditoria-operacion-global.repository';
import type { UnidadSeguridadOperacionGlobal } from '../../dominio/puertos/seguridad-operacion-global.port';
import { ErrorSeguridadGlobal, RechazoAdmisionConocido } from '../../aplicacion/operacion-global/error-seguridad-global';
import type { AuditoriaOperacionGlobalRepository, AutoridadMantenimientoGlobal, EventoAuditoriaOperacionGlobal } from '../../dominio/puertos/auditoria-operacion-global.repository';
import { capacidadesPrisma, ContextoTxSeguridadGlobal, exigir, fechaValida, referenciaValida } from './prisma-seguridad-global.types';

function objeto(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype; }
function forma(v: unknown, claves: readonly string[]): v is Record<string, unknown> {
  return objeto(v) && Reflect.ownKeys(v).length === claves.length && Reflect.ownKeys(v).every(k => typeof k === 'string'
    && claves.includes(k) && Object.getOwnPropertyDescriptor(v, k)?.get === undefined && Object.getOwnPropertyDescriptor(v, k)?.set === undefined);
}
/** Validacion de TIPO y estructura antes de la primera escritura. Sin JSON libre,
 * spreads de eventos, texto de negocio ni resumenes de credenciales en el diario. */
export function validarEventoGlobal(e: unknown): asserts e is EventoAuditoriaOperacionGlobal {
  exigir(forma(e, ['actor', 'operacion', 'capacidad', 'ocurridoEn', 'ambito', 'resultado', 'codigo', 'requestId', 'actoCli']));
  exigir(forma(e.actor, ['operadorReferencia']) && referenciaValida(e.actor.operadorReferencia)
    || forma(e.actor, ['preauthReferenciaNoReversible']) && referenciaValida(e.actor.preauthReferenciaNoReversible));
  exigir(typeof e.operacion === 'string' && ['PREAUTH', 'SESION', 'INICIO', 'MFA', 'LOGOUT', 'PROVISION', 'REVOCACION', 'RECUPERACION_CLI', 'LECTURA', 'MANTENIMIENTO_CLI'].includes(e.operacion));
  exigir(e.capacidad === null || CAPACIDADES_OPERACION_GLOBAL.some(c => c === e.capacidad));
  exigir(fechaValida(e.ocurridoEn));
  exigir(forma(e.ambito, ['categoria', 'referenciaOpaca']) && typeof e.ambito.categoria === 'string'
    && ['AUTENTICACION', 'OPERADOR', 'USUARIO', 'ESPACIO', 'PROYECTO', 'PLATAFORMA', 'SISTEMA'].includes(e.ambito.categoria)
    && (e.ambito.referenciaOpaca === null || referenciaValida(e.ambito.referenciaOpaca)));
  exigir(typeof e.codigo === 'number' && [200, 202, 204, 400, 401, 403, 404, 429, 500, 503].includes(e.codigo));
  exigir(e.resultado === (e.codigo < 400 ? 'ACEPTADO' : e.codigo === 503 ? 'NO_VERIFICABLE' : 'RECHAZADO'));
  exigir(typeof e.requestId === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(e.requestId));
  exigir(e.actoCli === null || forma(e.actoCli, ['actoReferencia', 'autorizacionReferencia', 'ejecutorReferencia'])
    && referenciaValida(e.actoCli.actoReferencia) && referenciaValida(e.actoCli.autorizacionReferencia) && referenciaValida(e.actoCli.ejecutorReferencia));
  if (['REVOCACION', 'RECUPERACION_CLI', 'PROVISION', 'MANTENIMIENTO_CLI'].includes(e.operacion) && e.resultado === 'ACEPTADO') exigir(e.actoCli !== null);
  exigir(Buffer.byteLength(JSON.stringify(e), 'utf8') <= 2048);
}
export class PrismaAuditoriaOperacionGlobalRepository implements AuditoriaOperacionGlobalRepository {
  constructor(private readonly c: ContextoTxSeguridadGlobal) {}
  async purgarAutorizado(acto: string, requestId: string, autoridad: AutoridadMantenimientoGlobal) {
    this.c.verificar(); exigir(this.c.intencionReferencia && referenciaValida(acto) && referenciaValida(requestId));
    const prueba = await autoridad.verificar(acto, requestId);
    exigir(prueba && prueba.actoReferencia === acto && referenciaValida(prueba.autorizacionReferencia) && referenciaValida(prueba.ejecutorReferencia));
    const filas = await this.c.tx.$queryRaw<{ registros: number }[]>`SELECT public.auth_b1_purgar_autorizado(${acto}, ${this.c.intencionReferencia}) AS registros`;
    exigir(filas.length === 1 && Number.isSafeInteger(filas[0]!.registros) && filas[0]!.registros >= 0);
    await this.anexar({ actor: { operadorReferencia: prueba.ejecutorReferencia }, operacion: 'MANTENIMIENTO_CLI',
      capacidad: null, ocurridoEn: await this.c.ahora(), ambito: { categoria: 'SISTEMA', referenciaOpaca: null },
      resultado: 'ACEPTADO', codigo: 204, requestId, actoCli: prueba });
    return filas[0]!.registros;
  }
  private async intervalo(r: CoberturaRechazosGlobal | AgregadoRechazosGlobal) {
    const ahora = await this.c.ahora();
    exigir(this.c.intencionReferencia && referenciaValida(r.instanciaReferencia) && Number.isSafeInteger(r.inicioMs)
      && r.inicioMs >= 0 && r.inicioMs % 60000 === 0 && Number.isSafeInteger(r.finMs)
      && r.finMs >= r.inicioMs && r.finMs <= r.inicioMs + 60000);
    const cobertura = r.tipo === 'COBERTURA_PRE_CORE';
    exigir(cobertura ? r.finMs === r.inicioMs + 60000 && referenciaValida(r.politicaReferencia) && r.inicioMs <= ahora.getTime() && ahora.getTime() < r.finMs
      : r.exactitud === 'MEJOR_ESFUERZO' && r.finMs <= ahora.getTime() && r.conteos.length === 6
        && r.conteos.every(v => /^(0|[1-9][0-9]{0,19})$/.test(v) && BigInt(v) <= (1n << 64n) - 1n));
    exigir(Buffer.byteLength(JSON.stringify(r), 'utf8') <= 2048);
    const n = cobertura ? ['0', '0', '0', '0', '0', '0'] : r.conteos;
    const fila = await this.c.tx.intervaloAuditoriaAuthGlobal.create({ data: { id: randomUUID(),
      instanciaReferencia: r.instanciaReferencia, politicaReferencia: cobertura ? r.politicaReferencia : 'AGREGADO_SEIS_V1',
      tipo: cobertura ? 'COBERTURA' : 'AGREGADO', inicioEn: new Date(r.inicioMs), finEn: new Date(r.finMs),
      intencionReferencia: this.c.intencionReferencia, transporteOrigen: n[0]!, entrada: n[1]!, contextoCsrf: n[2]!,
      cuota: n[3]!, capacidadAdmision: n[4]!, dependenciaNoVerificable: n[5]! } });
    this.c.eventos++;
    this.c.ultimoRecibo = { auditoriaReferencia: fila.id, actorReferencia: r.instanciaReferencia,
      ambitoReferencia: null, operacion: 'INTERVALO', codigo: 200, capacidad: null, requestId: this.c.intencionReferencia };
  }
  async confirmarCobertura(r: CoberturaRechazosGlobal) { await this.intervalo(r); }
  async confirmarRollover(anterior: AgregadoRechazosGlobal, siguiente: CoberturaRechazosGlobal | null) {
    await this.intervalo(anterior);
    if (siguiente) await this.intervalo(siguiente);
  }
  async anexar(e: EventoAuditoriaOperacionGlobal): Promise<void> {
    this.c.verificar(); validarEventoGlobal(e);
    const ahora = await this.c.ahora(); exigir(e.ocurridoEn <= ahora);
    this.c.escribir();
    const creada = await this.c.tx.eventoAuditoriaOperacionGlobal.create({ data: {
      operadorReferencia: 'operadorReferencia' in e.actor ? e.actor.operadorReferencia : null,
      preauthReferenciaNoReversible: 'preauthReferenciaNoReversible' in e.actor ? e.actor.preauthReferenciaNoReversible : null,
      operacion: e.operacion, capacidad: e.capacidad === null ? null : capacidadesPrisma[e.capacidad], ocurridoEn: new Date(e.ocurridoEn),
      ambitoCategoria: e.ambito.categoria, ambitoReferenciaOpaca: e.ambito.referenciaOpaca, resultado: e.resultado, codigo: e.codigo, requestId: e.requestId,
      actoCliReferencia: e.actoCli?.actoReferencia ?? null, actoCliAutorizacionReferencia: e.actoCli?.autorizacionReferencia ?? null,
      actoCliEjecutorReferencia: e.actoCli?.ejecutorReferencia ?? null,
    }, select: { id: true } });
    exigir(creada && referenciaValida(creada.id));
    this.c.ultimoRecibo = { auditoriaReferencia: creada.id,
      actorReferencia: 'operadorReferencia' in e.actor ? e.actor.operadorReferencia : e.actor.preauthReferenciaNoReversible,
      ambitoReferencia: e.ambito.referenciaOpaca, operacion: e.operacion, codigo: e.codigo, capacidad: e.capacidad, requestId: e.requestId };
    this.c.eventos++;
  }
}

/** Una instancia por claim, no por sujeto. Únicamente dos tuplas de seis uint64
 * (activa/pendiente). Reloj UTC de la BD inyectada: no timer, polling ni heartbeat.
 * La UOW proporciona T1/PREPARADA+T2+T3. ACK incierto => terminal, jamás retry. */
export class DiarioPreCoreGlobal {
  private activa: { inicio: number; conteos: ConteosRechazoGlobal } | null = null;
  private pendiente: { inicio: number; conteos: ConteosRechazoGlobal } | null = null;
  private enVuelo = false;
  private fallida = false;
  private cerrada = false;
  private ultimoUtc = -1;
  constructor(private readonly unidad: UnidadSeguridadOperacionGlobal, private readonly utc: () => Promise<Date>,
    private readonly instancia: string, private readonly politica: string) { exigir(referenciaValida(instancia) && referenciaValida(politica)); }
  rechazar(categoria: CategoriaRechazoGlobal) {
    if (this.activa) this.activa.conteos = contarRechazoGlobal(this.activa.conteos, this.enVuelo ? 'CAPACIDAD_ADMISION' : categoria);
    else if (this.pendiente) this.pendiente.conteos = contarRechazoGlobal(this.pendiente.conteos, 'CAPACIDAD_ADMISION');
  }
  async verificar(cierre = false): Promise<void> {
    if (this.fallida || this.cerrada && !cierre) { this.rechazar('CAPACIDAD_ADMISION'); throw new ErrorSeguridadGlobal(503); }
    // Competidor conocido ANTES de T1: no envenenar admisión ni el rollover sano.
    if (this.enVuelo) { this.rechazar('CAPACIDAD_ADMISION'); throw new RechazoAdmisionConocido(503); }
    this.enVuelo = true;
    let vencida: boolean;
    try {
      const ahora = await this.utc(); exigir(fechaValida(ahora)); const t = ahora.getTime(); const inicio = Math.floor(t / 60000) * 60000;
      exigir(t >= this.ultimoUtc); this.ultimoUtc = t;
      if (this.activa && t < this.activa.inicio) throw new ErrorSeguridadGlobal(503);
      if (this.activa && inicio === this.activa.inicio && !cierre) return;
      if (!this.activa && cierre) { this.cerrada = true; return; }
      this.pendiente = this.activa;
      this.activa = cierre ? null : { inicio, conteos: [0n, 0n, 0n, 0n, 0n, 0n] };
      const anterior = this.pendiente;
      const cobertura: CoberturaRechazosGlobal | null = cierre ? null : { tipo: 'COBERTURA_PRE_CORE', instanciaReferencia: this.instancia,
        politicaReferencia: this.politica, inicioMs: inicio, finMs: inicio + 60000 };
      await this.unidad.ejecutar(async tx => {
        if (anterior) {
          exigir(tx.auditoria.confirmarRollover);
          const conteos = anterior.conteos.map(String) as [string, string, string, string, string, string];
          await tx.auditoria.confirmarRollover({ tipo: 'AGREGADO_PRE_CORE', instanciaReferencia: this.instancia,
            inicioMs: anterior.inicio, finMs: Math.min(t, anterior.inicio + 60000), conteos, exactitud: 'MEJOR_ESFUERZO' }, cobertura);
        } else { exigir(cobertura && tx.auditoria.confirmarCobertura); await tx.auditoria.confirmarCobertura(cobertura); }
      }, undefined, { instanciaReferencia: this.instancia, politicaReferencia: this.politica,
        inicioEn: new Date(anterior ? Math.min(t, anterior.inicio + 60000) : inicio) });
      this.pendiente = null;
      if (cierre) this.cerrada = true;
      const ack = await this.utc(); exigir(fechaValida(ack) && ack.getTime() >= this.ultimoUtc); this.ultimoUtc = ack.getTime();
      vencida = !cierre && ack.getTime() >= inicio + 60000;
    } catch (e) {
      if (e instanceof RechazoAdmisionConocido) {
        // La UOW certifica que no inició T1. Restaurar la ventana confirmada;
        // no reintentar esta petición ni confundirlo con un ACK desconocido.
        this.activa = this.pendiente; this.pendiente = null; throw e;
      }
      this.fallida = true; throw new ErrorSeguridadGlobal(503);
    }
    finally { this.enVuelo = false; }
    if (vencida) throw new RechazoAdmisionConocido(503);
  }
}
