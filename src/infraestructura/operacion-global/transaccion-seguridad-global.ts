import type { AdmisionAuthGlobal, DominioAeadGlobal, PrimitivasOperacionGlobal, TransaccionSeguridadGlobal } from '../../dominio/puertos/seguridad-operacion-global.port';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { ContextoTxSeguridadGlobal, exigir, type TiempoBdSeguridadGlobal, type TxPrismaSeguridadGlobal } from './prisma-seguridad-global.types';
import { PrismaOperadorGlobalRepository } from './prisma-operador-global.repository';
import { PrismaAuditoriaOperacionGlobalRepository } from './prisma-auditoria-operacion-global.repository';
import { PrismaSesionOperacionGlobalRepository, RechazoAdmisionConocido } from './prisma-sesion-operacion-global.repository';
import { DiarioPreCoreGlobal } from './prisma-auditoria-operacion-global.repository';
import { ErrorSeguridadGlobal } from '../../aplicacion/operacion-global/error-seguridad-global';

/** Nucleo compartido, no selecciona barrera ni abre transacciones. Todos los
 * repositorios, reloj y controles finales reciben EXACTAMENTE el tx del llamador. */
export async function ejecutarTrabajoSeguridad<T>(tx: TxPrismaSeguridadGlobal, tiempo: TiempoBdSeguridadGlobal,
  trabajo: (puertos: TransaccionSeguridadGlobal) => Promise<T>, intencionReferencia?: string, cierre = false) {
  // Núcleo interno preparado. La acreditación operativa se exige ANTES de abrir
  // T1/PG en cada UOW/composición, no convierte este algoritmo en stub503.
  const c = new ContextoTxSeguridadGlobal(tx, tiempo);
  c.intencionReferencia = intencionReferencia ?? null;
  const operadores = new PrismaOperadorGlobalRepository(c);
  const auditoria = new PrismaAuditoriaOperacionGlobalRepository(c);
  const sesiones = new PrismaSesionOperacionGlobalRepository(c, operadores, auditoria);
  const vigilar = <A extends unknown[], R>(metodo: (...args: A) => Promise<R>) => async (...args: A): Promise<R> => {
    try { c.verificar(); return await metodo(...args); }
    catch (error) {
      if (!(error instanceof ErrorSeguridadGlobal) || error.codigo === 503) c.fallida = true;
      throw error;
    }
  };
  const puertos: TransaccionSeguridadGlobal = {
    admision: {
      admitirSolicitud: vigilar(sesiones.admitirSolicitudPreparada.bind(sesiones)),
      reservarEmision: vigilar(sesiones.reservarEmisionPreparada.bind(sesiones)),
    },
    operadores: {
      buscarPorReferencia: vigilar(operadores.buscarPorReferencia.bind(operadores)),
      buscarPorIdentificador: vigilar(operadores.buscarPorIdentificador.bind(operadores)),
      obtenerConcesion: vigilar(operadores.obtenerConcesion.bind(operadores)),
      obtenerFactor: vigilar(operadores.obtenerFactor.bind(operadores)),
    },
    auditoria: { anexar: vigilar(auditoria.anexar.bind(auditoria)),
      purgarAutorizado: vigilar(auditoria.purgarAutorizado.bind(auditoria)),
      confirmarCobertura: vigilar(auditoria.confirmarCobertura.bind(auditoria)),
      confirmarRollover: vigilar(auditoria.confirmarRollover.bind(auditoria)) },
    reloj: { ahora: vigilar(c.ahora.bind(c)) },
    sesiones: {
      buscarPorResumen: vigilar(sesiones.buscarPorResumen.bind(sesiones)),
      obtenerContexto: vigilar(sesiones.obtenerContexto.bind(sesiones)),
      obtenerContextoPorReferencia: vigilar(sesiones.obtenerContextoPorReferencia.bind(sesiones)),
      obtenerDesafio: vigilar(sesiones.obtenerDesafio.bind(sesiones)),
      obtenerDesafioDeContexto: vigilar(sesiones.obtenerDesafioDeContexto.bind(sesiones)),
      guardarPreauth: vigilar(sesiones.guardarPreauth.bind(sesiones)),
      iniciarDesafioAtomico: vigilar(sesiones.iniciarDesafioAtomico.bind(sesiones)),
      registrarIntentoDesafioAtomico: vigilar(sesiones.registrarIntentoDesafioAtomico.bind(sesiones)),
      obtenerLimite: vigilar(sesiones.obtenerLimite.bind(sesiones)),
      registrarLimiteAtomico: vigilar(sesiones.registrarLimiteAtomico.bind(sesiones)),
      confirmarMfaYRotarAtomico: vigilar(sesiones.confirmarMfaYRotarAtomico.bind(sesiones)),
      registrarActividadValidaAtomica: vigilar(sesiones.registrarActividadValidaAtomica.bind(sesiones)),
      invalidarAtomico: vigilar(sesiones.invalidarAtomico.bind(sesiones)),
    },
  };
  try {
    await c.ahora();
    exigir(await c.verificarPresupuesto() || cierre);
    const valor = await trabajo(puertos);
    exigir(c.eventos > 0 && !c.fallida && c.ultimoRecibo !== null && c.emisionesReservadas.size === 0);
    for (const control of c.alFinal) await control();
    const ultimoAhora = await c.ahora();
    await c.verificarPresupuesto();
    return { valor, recibo: c.ultimoRecibo, testigo: c.testigoEntrega, ultimoAhora };
  } finally { c.cerrar(); }
}

/** Adaptador pre-core persistente. conocida() es la transacción del MISMO claim
 * PG-local, con lock/epoch/destino, sin crear PREPARADA. No cliente/default/env
 * propio ni segunda UOW. WeakMap solo deduplica la referencia servidor viva;
 * TODA autorización vuelve a comprobar almacenamiento/gate. Negativas RAM solo
 * deniegan; su vencimiento nunca concede permiso sin consultar UTC/BD. */
export class PrismaAdmisionAuthGlobal implements AdmisionAuthGlobal {
  private readonly solicitudes = new WeakMap<object, { id: string; ip: string; plaza: number; lectura: boolean;
    emision?: { referencia: string; creadoEn: Date; expiraEn: Date } }>();
  private readonly terminadas = new WeakSet<object>();
  private readonly negativas: ({ ip: string | null; hasta: number; error: RechazoAdmisionConocido } | null)[] = Array(301).fill(null);
  private readonly admitiendo = new WeakMap<object, Promise<void>>();
  private fallida = false;
  constructor(private readonly conocida: <T>(trabajo: (tx: TxPrismaSeguridadGlobal) => Promise<T>) => Promise<T>,
    private readonly tiempo: TiempoBdSeguridadGlobal, private readonly primitivas: Pick<PrimitivasOperacionGlobal, 'resumenesConocidos'>,
    private readonly diario: DiarioPreCoreGlobal) {}
  private async enTx<T>(trabajo: (c: ContextoTxSeguridadGlobal, sesiones: PrismaSesionOperacionGlobalRepository) => Promise<T>) {
    return this.conocida(async tx => {
      const c = new ContextoTxSeguridadGlobal(tx, this.tiempo);
      try {
        if (!await c.verificarPresupuesto()) return { error: new RechazoAdmisionConocido(503, 1, true) };
        const repo = new PrismaSesionOperacionGlobalRepository(c, new PrismaOperadorGlobalRepository(c), new PrismaAuditoriaOperacionGlobalRepository(c));
        try { return { valor: await trabajo(c, repo) }; }
        catch (e) { if (e instanceof RechazoAdmisionConocido) return { error: e }; throw e; }
      } finally { c.cerrar(); }
    });
  }
  private negar(ip: string, e: RechazoAdmisionConocido, cache = true) {
    const posicion = e.global ? 300 : this.negativas.findIndex((n, i) => i < 300 && (!n || n.hasta <= performance.now()));
    if (cache && posicion >= 0 && (!this.negativas[posicion] || this.negativas[posicion]!.hasta <= performance.now()))
      this.negativas[posicion] = { ip: e.global ? null : ip, hasta: performance.now() + (e.reintentarEnSegundos ?? 1) * 1000, error: e };
    this.diario.rechazar(e.codigo === 429 ? 'CUOTA' : 'CAPACIDAD_ADMISION'); throw e;
  }
  async admitirSolicitud(id: string, ip: string, lectura: boolean, referencia?: object): Promise<void> {
    exigir(referencia && /^[A-Za-z0-9_-]{1,96}$/.test(id));
    const pendiente = this.admitiendo.get(referencia);
    if (pendiente) { await pendiente; return this.admitirSolicitud(id, ip, lectura, referencia); }
    const trabajo = this.admitir(id, ip, lectura, referencia);
    this.admitiendo.set(referencia, trabajo);
    try { await trabajo; } finally { if (this.admitiendo.get(referencia) === trabajo) this.admitiendo.delete(referencia); }
  }
  private async admitir(id: string, ip: string, lectura: boolean, referencia: object) {
    if (this.fallida) throw new ErrorSeguridadGlobal(503);
    const negativa = this.negativas.find(n => n && n.hasta > performance.now() && (n.ip === null || n.ip === ip));
    if (negativa) {
      this.diario.rechazar(negativa.error.codigo === 429 ? 'CUOTA' : 'CAPACIDAD_ADMISION');
      throw new RechazoAdmisionConocido(negativa.error.codigo as 429 | 503, Math.max(1, Math.ceil((negativa.hasta - performance.now()) / 1000)), negativa.error.global);
    }
    try {
      await this.diario.verificar(); // ACK de cobertura antes de admitir al core.
      const previa = this.solicitudes.get(referencia);
      const r = await this.enTx(async (c, repo) => {
        if (previa) {
          exigir(previa.id === id && previa.ip === ip && previa.lectura === lectura);
          const filas = await c.tx.plazaIpAuthGlobal.findMany({ where: { posicion: previa.plaza }, take: 2 });
          exigir(filas.length === 1);
          if (this.terminadas.has(referencia)) await repo.cambiarVuelo(previa.plaza, 1);
          else exigir(filas[0]!.enVuelo > 0);
          await c.ahora(); return previa.plaza;
        }
        const alias = await this.primitivas.resumenesConocidos(JSON.stringify(['COMPARTIDA', ip]), 'ORIGEN_RED');
        const plaza = await repo.admitirSolicitudPreparada(alias, lectura); await repo.cambiarVuelo(plaza, 1); return plaza;
      });
      if ('error' in r) this.negar(ip, r.error!);
      if (!previa) this.solicitudes.set(referencia, { id, ip, lectura, plaza: r.valor! });
      this.terminadas.delete(referencia);
    } catch (e) { if (e instanceof RechazoAdmisionConocido) throw e; this.fallida = true; throw new ErrorSeguridadGlobal(503); }
  }
  async prepararOperacion(referencia: object, dominio: DominioAeadGlobal | undefined) {
    exigir(!this.fallida); const s = this.solicitudes.get(referencia); exigir(s);
    if (dominio !== 'PREAUTH' || s.emision) return;
    try {
      const ref = randomUUID();
      const r = await this.enTx(async (c, repo) => {
        await repo.reservarPreauthAntesDeT1(ref, s.plaza, s.id);
        const f = await c.tx.contextoTemporalGlobal.findUnique({ where: { referenciaInterna: ref } }); exigir(f);
        return { referencia: ref, creadoEn: f.creadoEn, expiraEn: f.expiraEn };
      });
      if ('error' in r) this.negar(s.ip, r.error!, false); // Emisión no bloquea reuso/lecturas que no requieren plaza.
      s.emision = r.valor;
    } catch (e) { if (e instanceof RechazoAdmisionConocido) throw e; this.fallida = true; throw new ErrorSeguridadGlobal(503); }
  }
  referenciaEmision(referencia: object) { const s = this.solicitudes.get(referencia); exigir(s?.emision); return s.emision.referencia; }
  tiemposEmision(referencia: object) { const s = this.solicitudes.get(referencia); exigir(s?.emision); return s.emision; }
  async reservarEmision(tx: TransaccionSeguridadGlobal, ref: string, ip: string) {
    // La referencia no procede de un input/cookie: debe corresponder a una reserva
    // durable T0 y al peer del caller. El contexto mantiene su plaza hasta terminar.
    exigir(tx.admision && ip.length > 0);
    const valores = await tx.sesiones.obtenerContextoPorReferencia?.(ref); exigir(valores?.plazaIp);
    await tx.admision.reservarEmision(ref, valores.plazaIp);
  }
  transicionarDesafio(tx: TransaccionSeguridadGlobal, padre: string, desafio: Parameters<AdmisionAuthGlobal['transicionarDesafio']>[2]) {
    return tx.sesiones.iniciarDesafioAtomico(padre, desafio);
  }
  async finalizarSolicitud(referencia: object) {
    const s = this.solicitudes.get(referencia); if (!s || this.terminadas.has(referencia)) return;
    this.terminadas.add(referencia);
    if (this.fallida) throw new ErrorSeguridadGlobal(503);
    try { await this.conocida(async tx => {
      const c = new ContextoTxSeguridadGlobal(tx, this.tiempo);
      try { await new PrismaSesionOperacionGlobalRepository(c, new PrismaOperadorGlobalRepository(c), new PrismaAuditoriaOperacionGlobalRepository(c)).cambiarVuelo(s.plaza, -1); }
      finally { c.cerrar(); }
    }); } catch { this.fallida = true; throw new ErrorSeguridadGlobal(503); }
  }
}
