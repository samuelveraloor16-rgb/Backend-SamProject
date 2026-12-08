import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient, GateEnsayoPgLocal, IntentoEnsayoPgLocal, EventoAuditoriaOperacionGlobal, RaizAeadGlobal, UsoAeadGlobal } from '../../../../.artifacts/operacion-global-pg-local-prisma/client';
import type { ClaveSelladoGlobal, PermisoSelladoGlobal, ReservaDurableAeadGlobal, TransaccionSeguridadGlobal, TransicionDiarioGlobal } from '../../../dominio/puertos/seguridad-operacion-global.port';
import type { AutoridadMantenimientoGlobal } from '../../../dominio/puertos/auditoria-operacion-global.repository';
import type { ProtocoloPgLocalSintetico } from '../../../dominio/puertos/protocolo-pg-local.port';
import { ErrorSeguridadGlobal, RechazoAdmisionConocido } from '../../../aplicacion/operacion-global/error-seguridad-global';
import { capacidadesPrisma, ContextoTxSeguridadGlobal, exigir, type TiempoBdSeguridadGlobal, type TxPrismaSeguridadGlobal } from '../prisma-seguridad-global.types';
import { ejecutarTrabajoSeguridad } from '../transaccion-seguridad-global';
import { PrismaOperadorGlobalRepository } from '../prisma-operador-global.repository';
import { PrismaSesionOperacionGlobalRepository } from '../prisma-sesion-operacion-global.repository';
import { PrismaAuditoriaOperacionGlobalRepository } from '../prisma-auditoria-operacion-global.repository';
import { exigirPersistenciaAuthB1 } from '../compatibilidad-auth-b1';

export interface TxPgLocal extends TxPrismaSeguridadGlobal {
  raizAeadGlobal: {
    create(args: { data: Prisma.RaizAeadGlobalUncheckedCreateInput }): Promise<unknown>;
    findUnique(args: Omit<Prisma.RaizAeadGlobalFindUniqueArgs, 'select' | 'include' | 'omit'>): Promise<RaizAeadGlobal | null>;
  };
  usoAeadGlobal: {
    createMany(args: { data: Prisma.UsoAeadGlobalCreateManyInput[] }): Promise<Prisma.BatchPayload>;
    findUnique(args: Omit<Prisma.UsoAeadGlobalFindUniqueArgs, 'select' | 'include' | 'omit'>): Promise<UsoAeadGlobal | null>;
    updateMany(args: Prisma.UsoAeadGlobalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  gateEnsayoPgLocal: {
    findUnique(args: Omit<Prisma.GateEnsayoPgLocalFindUniqueArgs, 'select' | 'include' | 'omit'>): Promise<GateEnsayoPgLocal | null>;
    create(args: { data: Prisma.GateEnsayoPgLocalUncheckedCreateInput }): Promise<GateEnsayoPgLocal>;
    updateMany(args: Prisma.GateEnsayoPgLocalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  intentoEnsayoPgLocal: {
    findUnique(args: Omit<Prisma.IntentoEnsayoPgLocalFindUniqueArgs, 'select' | 'include' | 'omit'>): Promise<IntentoEnsayoPgLocal | null>;
    create(args: { data: Prisma.IntentoEnsayoPgLocalUncheckedCreateInput }): Promise<IntentoEnsayoPgLocal>;
    updateMany(args: Prisma.IntentoEnsayoPgLocalUpdateManyArgs): Promise<Prisma.BatchPayload>;
  };
  eventoAuditoriaOperacionGlobal: TxPrismaSeguridadGlobal['eventoAuditoriaOperacionGlobal'] &
    { findUnique(args: Omit<Prisma.EventoAuditoriaOperacionGlobalFindUniqueArgs, 'select' | 'omit'>): Promise<EventoAuditoriaOperacionGlobal | null> };
}
/** Preparación INTERNA de T1 sobre el tx del gate ya adquirido. No abre/commit
 * otra transacción ni genera material. El permiso depende del ACK del llamador.
 * Solo consume contadores provisionados; NO inserta raíces/rota ni borra tombstones. */
export async function reservarUsoAeadEnT1(tx: Pick<TxPgLocal, 'raizAeadGlobal' | 'usoAeadGlobal'>,
  clave: ClaveSelladoGlobal, cantidad: number) {
  exigir(Number.isSafeInteger(cantidad) && cantidad > 0 && cantidad <= 65536
    && /^[A-Za-z0-9_-]{1,128}$/.test(clave.claveReferencia) && /^[A-Za-z0-9_-]{1,128}$/.test(clave.claveVersion)
    && ['PREAUTH', 'DESAFIO_MFA', 'SESION', 'sobre-totp'].includes(clave.dominio));
  const raiz = await tx.raizAeadGlobal.findUnique({ where: { claveReferencia_claveVersion: {
    claveReferencia: clave.claveReferencia, claveVersion: clave.claveVersion } } });
  exigir(raiz && raiz.retiradaEn === null && Number.isInteger(raiz.posicion) && raiz.posicion >= 1 && raiz.posicion <= 8);
  const dominio = clave.dominio === 'sobre-totp' ? 'TOTP' : clave.dominio;
  const uso = await tx.usoAeadGlobal.findUnique({ where: { raizPosicion_dominio: { raizPosicion: raiz.posicion, dominio } } });
  exigir(uso && Number.isInteger(uso.usados) && uso.usados >= 0 && uso.usados <= 65536
    && Number.isInteger(uso.version) && uso.version > 0 && uso.version < 2147483647);
  if (uso.usados + cantidad > 65536) return null; // Conocido: no cierre incierto.
  exigir((await tx.usoAeadGlobal.updateMany({ where: { raizPosicion: raiz.posicion, dominio, version: uso.version, usados: uso.usados },
    data: { usados: uso.usados + cantidad, version: uso.version + 1 } })).count === 1);
  return { aeadRaizPosicion: raiz.posicion, aeadDominio: dominio, aeadCantidad: cantidad,
    aeadDesde: uso.usados, aeadHasta: uso.usados + cantidad };
}
/** Algoritmo interno de la T1 EXISTENTE. Recibe el lock/destino ya comprobados
 * por Protocolo; no es UOW/runner/composición alternativa ni abre conexiones.
 * Gate, reserva y PREPARADA son escrituras indivisibles en ESTE tx. */
export async function registrarPreparacionPgLocal(tx: TxPgLocal, gateBloqueado: GateEnsayoPgLocal | null,
  datos: { propietario: string; epoch: string; id: string; correlacion: string; preparadaEn: Date;
    clave?: ClaveSelladoGlobal; cantidad?: number;
    rollover?: TransicionDiarioGlobal }) {
  let gate = gateBloqueado;
  if (!gate) gate = await tx.gateEnsayoPgLocal.create({ data: { id: 1, propietario: datos.propietario,
    epoch: datos.epoch, secuencia: 0, activaReferencia: null, creadoEn: datos.preparadaEn } });
  exigir(gate.propietario === datos.propietario && gate.epoch === datos.epoch && gate.activaReferencia === null
    && gate.secuencia >= 0 && gate.secuencia < 2147483647 && datos.preparadaEn.getTime() >= gate.creadoEn.getTime());
  const siguiente = gate.secuencia + 1;
  const reserva = datos.clave ? await reservarUsoAeadEnT1(tx, datos.clave, datos.cantidad!) : {};
  if (reserva === null) return null;
  await tx.intentoEnsayoPgLocal.create({ data: { ...reserva, id: datos.id, correlacion: datos.correlacion,
    gateId: 1, epoch: datos.epoch, secuencia: siguiente, estado: 'PREPARADA', cierreDiario: !!datos.rollover, preparadaEn: datos.preparadaEn } });
  if (datos.rollover && 'instanciaReferencia' in datos.rollover) await tx.intervaloAuditoriaAuthGlobal.create({ data: { id: `${datos.id}_rollover`, tipo: 'ROLLOVER',
    instanciaReferencia: datos.rollover.instanciaReferencia, politicaReferencia: datos.rollover.politicaReferencia,
    inicioEn: datos.rollover.inicioEn, finEn: null, intencionReferencia: datos.id,
    transporteOrigen: '0', entrada: '0', contextoCsrf: '0', cuota: '0', capacidadAdmision: '0', dependenciaNoVerificable: '0' } });
  exigir((await tx.gateEnsayoPgLocal.updateMany({ where: { id: 1, propietario: datos.propietario, epoch: datos.epoch,
    secuencia: gate.secuencia, activaReferencia: null }, data: { activaReferencia: datos.id, secuencia: siguiente } })).count === 1);
  return siguiente;
}
export interface ClientePgLocal<Tx extends TxPgLocal = TxPgLocal> {
  $transaction<T>(trabajo: (tx: Tx) => Promise<T>, opciones: { isolationLevel: 'Serializable' }): Promise<T>;
}
/** Solo comprobacion estatica. No construye cliente/conexion. */
export function clientePgLocalCompatible(c: PrismaClient): ClientePgLocal { return c; }

export interface AprobacionPgLocal {
  protocolo: 'PG_UNICO_STORE_LOCAL_SINTETICO_V1';
  propuestaLocalAprobada: true;
  aprobacionReferencia: string;
  limitacionesAceptadas: 'SIN_PITR_REWIND_PERDIDA_HISTORIA_NI_FAILOVER';
  nonce: string;
  destino: { database: string; oid: number; systemId: string; port: number; appRole: string };
}
const ref = /^[A-Za-z0-9_-]{1,96}$/;
export function validarAprobacionPgLocal(a: AprobacionPgLocal) {
  exigir(a && Object.keys(a).sort().join('|') === 'aprobacionReferencia|destino|limitacionesAceptadas|nonce|propuestaLocalAprobada|protocolo');
  exigir(a.protocolo === 'PG_UNICO_STORE_LOCAL_SINTETICO_V1' && a.propuestaLocalAprobada === true
    && ref.test(a.aprobacionReferencia) && a.limitacionesAceptadas === 'SIN_PITR_REWIND_PERDIDA_HISTORIA_NI_FAILOVER'
    && /^[a-f0-9]{32}$/.test(a.nonce));
  const d = a.destino;
  exigir(d && Object.keys(d).sort().join('|') === 'appRole|database|oid|port|systemId');
  exigir(d.database === `samproject_g0_pg_${a.nonce}` && Number.isSafeInteger(d.oid) && d.oid > 0
    && /^\d+$/.test(d.systemId) && Number.isInteger(d.port) && d.port > 0 && d.port < 65536 && /^[a-z][a-z0-9_]{0,31}$/.test(d.appRole));
}

/** No Nest/provider/env/default ni implementacion de BarreraDurableSeguridadGlobal.
 * La identidad de propietario se genera PRIVADAMENTE por instancia: no se puede
 * importar del config ni retomar tras restart. La fila global NO se borra nunca.
 * RAM solo inhibe la instancia viva; la exclusividad/restart depende de la fila PG. */
export class NucleoProtocoloPgLocal<Tx extends TxPgLocal = TxPgLocal> implements ProtocoloPgLocalSintetico, ReservaDurableAeadGlobal {
  readonly #propietario = randomUUID();
  readonly #epoch = randomUUID();
  readonly #aprobacion: AprobacionPgLocal;
  #ocupada = false;
  #fallida = false;
  #preparada: { id: string; secuencia: number; permiso?: PermisoSelladoGlobal } | null = null;
  #permisoEnT2: PermisoSelladoGlobal | undefined;
  constructor(private readonly cliente: ClientePgLocal<Tx>, private readonly tiempo: TiempoBdSeguridadGlobal, aprobacion: AprobacionPgLocal) {
    validarAprobacionPgLocal(aprobacion);
    this.#aprobacion = { ...aprobacion, destino: { ...aprobacion.destino } };
  }
  private async ahora(tx: TxPgLocal) {
    const c = new ContextoTxSeguridadGlobal(tx, this.tiempo);
    try { return await c.ahora(); } finally { c.cerrar(); }
  }
  private async destino(tx: TxPgLocal) {
    const filas = await tx.$queryRaw<{ database: string; oid: number; systemId: string; port: number; host: string;
      login: string; role: string; recovery: boolean; fsync: string; sync: string; fpw: string; elevada: boolean; owner: boolean }[]>`
      SELECT current_database() AS database, (SELECT oid::int FROM pg_catalog.pg_database WHERE datname=current_database()) AS oid,
        (SELECT system_identifier::text FROM pg_catalog.pg_control_system()) AS "systemId",
        inet_server_port() AS port, inet_server_addr()::text AS host, session_user AS login, current_user AS role,
        pg_catalog.pg_is_in_recovery() AS recovery, current_setting('fsync') AS fsync,
        current_setting('synchronous_commit') AS sync, current_setting('full_page_writes') AS fpw,
        (SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls FROM pg_catalog.pg_roles WHERE rolname=current_user) AS elevada,
        (SELECT pg_catalog.pg_has_role(current_user, datdba, 'MEMBER') FROM pg_catalog.pg_database WHERE datname=current_database()) AS owner`;
    const f = filas[0], d = this.#aprobacion.destino;
    exigir(filas.length === 1 && f && f.database === d.database && f.oid === d.oid && f.systemId === d.systemId
      && f.port === d.port && f.host === '127.0.0.1' && f.login === d.appRole && f.role === d.appRole
      && f.recovery === false && f.fsync === 'on' && f.sync === 'on' && f.fpw === 'on' && f.elevada === false && f.owner === false);
  }
  private async lock(tx: TxPgLocal) {
    // Tagged, constante, sin SQL recibido del cliente. Una fila por BD, no por nonce.
    await tx.$queryRaw`SELECT "id" FROM "gate_ensayo_pg_local" WHERE "id" = 1 FOR UPDATE`;
    return tx.gateEnsayoPgLocal.findUnique({ where: { id: 1 } });
  }
  /** T0 del MISMO propietario/claim. Ninguna intención incierta por rechazo
   * conocido. Si su ACK es desconocido, la instancia termina y no se retoma el
   * claim desde otro proceso, aunque activaReferencia siga siendo null. */
  async conocida<T>(trabajo: (tx: TxPrismaSeguridadGlobal) => Promise<T>): Promise<T> {
    if (this.#ocupada || this.#fallida) throw new ErrorSeguridadGlobal(503);
    this.#ocupada = true;
    try {
      return await this.cliente.$transaction(async tx => {
        await this.destino(tx); let gate = await this.lock(tx);
        if (!gate) gate = await tx.gateEnsayoPgLocal.create({ data: { id: 1, propietario: this.#propietario,
          epoch: this.#epoch, secuencia: 0, activaReferencia: null, creadoEn: await this.ahora(tx) } });
        exigir(gate && gate.propietario === this.#propietario && gate.epoch === this.#epoch && gate.activaReferencia === null);
        return trabajo(tx);
      }, { isolationLevel: 'Serializable' });
    } catch { this.#fallida = true; throw new ErrorSeguridadGlobal(503); }
    finally { this.#ocupada = false; }
  }
  private async preparar(clave?: ClaveSelladoGlobal, cantidad?: number, permiso?: PermisoSelladoGlobal,
    rollover?: TransicionDiarioGlobal, provisionar?: (tx: Tx) => Promise<void>) {
    if (this.#ocupada || this.#fallida) throw new ErrorSeguridadGlobal(503);
    this.#ocupada = true;
    const id = randomUUID(), correlacion = randomUUID();
    try {
      const secuencia = await this.cliente.$transaction(async tx => {
        await this.destino(tx);
        const gate = await this.lock(tx);
        exigir(!gate || gate.propietario === this.#propietario && gate.epoch === this.#epoch && gate.activaReferencia === null);
        await provisionar?.(tx);
        const preparadaEn = await this.ahora(tx);
        const presupuesto = new ContextoTxSeguridadGlobal(tx, this.tiempo);
        try { if (!await presupuesto.verificarPresupuesto() && !rollover) return null; } finally { presupuesto.cerrar(); }
        return registrarPreparacionPgLocal(tx, gate, { propietario: this.#propietario, epoch: this.#epoch, id, correlacion,
          preparadaEn, clave, cantidad, rollover });
      }, { isolationLevel: 'Serializable' });
      // Mismo cierre entre reserva y T2: no confirmar/reabrir ni segunda T1.
      if (secuencia === null) { this.#ocupada = false; return false; }
      this.#preparada = { id, secuencia, permiso }; return true;
    } catch { this.#fallida = true; throw new ErrorSeguridadGlobal(503); }
  }
  async reservarConfirmada(clave: ClaveSelladoGlobal, cantidad: number, permiso?: PermisoSelladoGlobal): Promise<void> {
    exigir(permiso && permiso.clase === 'RESERVA_AEAD_CONFIRMADA');
    if (!await this.preparar(clave, cantidad, permiso)) throw new ErrorSeguridadGlobal(503);
  }
  /** Preparación sintética interna: MISMO gate/intención/ACK, no otro T1. */
  async reservarProvision(clave: ClaveSelladoGlobal, cantidad: number, permiso: PermisoSelladoGlobal,
    provisionar: (tx: Tx) => Promise<void>) {
    exigir(permiso.clase === 'RESERVA_AEAD_CONFIRMADA');
    if (!await this.preparar(clave, cantidad, permiso, undefined, provisionar)) throw new ErrorSeguridadGlobal(503);
  }
  permisoVigente(permiso: PermisoSelladoGlobal): boolean {
    // RAM solo restringe. El permiso NO es autoridad entre T1 y el lock/epoch de
    // T2: solo se consume dentro del callback con intención durable revalidada.
    return !this.#fallida && this.#ocupada && this.#permisoEnT2 === permiso;
  }
  async mantener(autoridad: AutoridadMantenimientoGlobal, acto: string, requestId: string) {
    const prueba = await autoridad.verificar(acto, requestId); exigir(prueba && prueba.actoReferencia === acto);
    return this.ejecutar(async tx => { exigir(tx.auditoria.purgarAutorizado);
      return tx.auditoria.purgarAutorizado(acto, requestId, autoridad); }, undefined, { actoMantenimiento: acto });
  }
  async ejecutar<T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>, permiso?: PermisoSelladoGlobal,
    rollover?: TransicionDiarioGlobal): Promise<T> {
    return this.ejecutarEnTx(trabajo, permiso, rollover);
  }
  /** Mismo núcleo de T2 para la fixture: repos y escritura sintética comparten tx.
   * No conecta ni concede autoridad operativa; las entradas públicas lo bloquean. */
  async ejecutarEnTx<T>(trabajo: (puertos: TransaccionSeguridadGlobal, tx: Tx) => Promise<T>, permiso?: PermisoSelladoGlobal,
    rollover?: TransicionDiarioGlobal): Promise<T> {
    // Un competidor normal se rechaza SIN envenenar el intento que ya trabaja.
    if (this.#fallida || this.#ocupada && !this.#preparada || this.#preparada && this.#preparada.permiso !== permiso
      || !this.#preparada && permiso) throw new ErrorSeguridadGlobal(503);
    try {
      if (!this.#preparada && !await this.preparar(undefined, undefined, undefined, rollover)) throw new RechazoAdmisionConocido(503);
      const { id, secuencia } = this.#preparada!;
       const permisoPreparado = this.#preparada!.permiso;
      this.#preparada = null; // Solo un consumidor del mismo T1, nunca callback retry.
      const comprobar = async (tx: TxPgLocal, estado: 'PREPARADA' | 'CONFIRMADA') => {
        await this.destino(tx);
        const gate = await this.lock(tx);
        exigir(gate && gate.propietario === this.#propietario && gate.epoch === this.#epoch && gate.secuencia === secuencia && gate.activaReferencia === id);
        const intento = await tx.intentoEnsayoPgLocal.findUnique({ where: { id } });
        exigir(intento && intento.gateId === 1 && intento.epoch === this.#epoch && intento.secuencia === secuencia && intento.estado === estado);
        return intento;
      };
      // T2: repos originales + recibo terminal comparten ESTE tx y su rollback.
      const resultado = await this.cliente.$transaction(async tx => {
        const intento = await comprobar(tx, 'PREPARADA');
        this.#permisoEnT2 = permisoPreparado;
        let r: Awaited<ReturnType<typeof ejecutarTrabajoSeguridad<T>>>;
        try { r = await ejecutarTrabajoSeguridad(tx, this.tiempo, puertos => trabajo(puertos, tx), id, !!rollover); }
        finally { this.#permisoEnT2 = undefined; }
        const confirmadaEn = await this.ahora(tx);
        exigir(confirmadaEn.getTime() >= intento.preparadaEn.getTime() && confirmadaEn.getTime() >= r.ultimoAhora.getTime());
        exigir((await tx.intentoEnsayoPgLocal.updateMany({ where: { id, epoch: this.#epoch, secuencia, estado: 'PREPARADA' },
          data: { estado: 'CONFIRMADA', confirmadaEn, auditoriaReferencia: r.recibo.auditoriaReferencia,
            actorReferencia: r.recibo.actorReferencia, ambitoReferencia: r.recibo.ambitoReferencia,
            resultadoReferencia: r.testigo?.referencia ?? null } })).count === 1);
        return r;
      }, { isolationLevel: 'Serializable' });
      // T3: no basta SELECT terminal. Se verifica diario, reloj y autoridad actual
      // antes de sellar; ninguna credencial/callback se repite. Gate no admite
      // revocaciones concurrentes de ESTA superficie hasta finalizar este fence.
      await this.cliente.$transaction(async tx => {
        const intento = await comprobar(tx, 'CONFIRMADA');
        exigir(intento.auditoriaReferencia === resultado.recibo.auditoriaReferencia);
        const evento = resultado.recibo.operacion === 'INTERVALO' ? null : await tx.eventoAuditoriaOperacionGlobal.findUnique({ where: { id: intento.auditoriaReferencia! } });
        if (resultado.recibo.operacion === 'INTERVALO') {
          const intervalo = await tx.intervaloAuditoriaAuthGlobal.findUnique({ where: { id: intento.auditoriaReferencia! } });
          exigir(intervalo && intervalo.intencionReferencia === id && intervalo.finEn !== null && intervalo.tipo !== 'ROLLOVER');
        } else {
        exigir(evento && evento.operacion === resultado.recibo.operacion && evento.codigo === resultado.recibo.codigo
          && evento.requestId === resultado.recibo.requestId
          && evento.capacidad === (resultado.recibo.capacidad === null ? null : capacidadesPrisma[resultado.recibo.capacidad])
          && (evento.operadorReferencia ?? evento.preauthReferenciaNoReversible) === resultado.recibo.actorReferencia);
        }
        const c = new ContextoTxSeguridadGlobal(tx, this.tiempo);
        try {
          const ahora = await c.ahora();
          exigir(intento.confirmadaEn && ahora.getTime() >= intento.confirmadaEn.getTime() && ahora.getTime() >= resultado.ultimoAhora.getTime());
          if (resultado.recibo.codigo < 400 && ['MFA', 'SESION', 'LECTURA'].includes(resultado.recibo.operacion)) {
            const t = resultado.testigo; exigir(t);
            const o = new PrismaOperadorGlobalRepository(c);
            await new PrismaSesionOperacionGlobalRepository(c, o, new PrismaAuditoriaOperacionGlobalRepository(c)).revalidarFinal(t.referencia, t.version);
            if (resultado.recibo.operacion === 'LECTURA') {
              const concesion = await o.obtenerConcesion(resultado.recibo.actorReferencia);
              exigir(resultado.recibo.capacidad && concesion && concesion.revocadaEn === null && concesion.capacidades.includes(resultado.recibo.capacidad));
            }
            if (t.pasoTotp !== undefined) exigir(Math.abs(t.pasoTotp - Math.floor((await c.ahora()).getTime() / 30000)) <= 1);
          }
          exigir((await tx.intentoEnsayoPgLocal.updateMany({ where: { id, epoch: this.#epoch, estado: 'CONFIRMADA' },
            data: { estado: 'SELLADA', selladaEn: await c.ahora() } })).count === 1);
          if (rollover && 'instanciaReferencia' in rollover) exigir((await tx.intervaloAuditoriaAuthGlobal.updateMany({ where: { id: `${id}_rollover`, tipo: 'ROLLOVER',
            intencionReferencia: id, finEn: null }, data: { finEn: await c.ahora() } })).count === 1);
          exigir((await tx.gateEnsayoPgLocal.updateMany({ where: { id: 1, propietario: this.#propietario, epoch: this.#epoch,
            secuencia, activaReferencia: id }, data: { activaReferencia: null } })).count === 1);
        } finally { c.cerrar(); }
      }, { isolationLevel: 'Serializable' });
      return resultado.valor; // Solo ACKs conocidos de T1+T2+T3.
    } catch (e) {
      // Incluye T3 aplicado con ACK perdido: fila puede parecer libre, pero el
      // claim no cambia y esta instancia queda terminal. Otra no conoce owner.
      if (!this.#ocupada && !this.#fallida && e instanceof RechazoAdmisionConocido) throw e; // Ninguna T1 creada.
      this.#fallida = true;
      throw new ErrorSeguridadGlobal(503);
    } finally { this.#ocupada = false; this.#permisoEnT2 = undefined; }
  }
}

/** Frontera operativa INCONDICIONAL. El núcleo compartido es preparación interna,
 * nunca un flag/config/env para levantar B1. Todas las entradas heredadas quedan
 * bloqueadas antes de cliente, claim, provisión, autoridad o callback. */
export class ProtocoloPgLocal extends NucleoProtocoloPgLocal {
  override async conocida<T>(trabajo: (tx: TxPrismaSeguridadGlobal) => Promise<T>): Promise<T> {
    exigirPersistenciaAuthB1(); return super.conocida(trabajo);
  }
  override async reservarConfirmada(...args: Parameters<NucleoProtocoloPgLocal['reservarConfirmada']>) {
    exigirPersistenciaAuthB1(); return super.reservarConfirmada(...args);
  }
  override async reservarProvision(...args: Parameters<NucleoProtocoloPgLocal['reservarProvision']>) {
    exigirPersistenciaAuthB1(); return super.reservarProvision(...args);
  }
  override async mantener(...args: Parameters<NucleoProtocoloPgLocal['mantener']>) {
    exigirPersistenciaAuthB1(); return super.mantener(...args);
  }
  override async ejecutar<T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>, permiso?: PermisoSelladoGlobal,
    rollover?: TransicionDiarioGlobal): Promise<T> {
    exigirPersistenciaAuthB1(); return super.ejecutar(trabajo, permiso, rollover);
  }
  override async ejecutarEnTx<T>(trabajo: (puertos: TransaccionSeguridadGlobal, tx: TxPgLocal) => Promise<T>, permiso?: PermisoSelladoGlobal,
    rollover?: TransicionDiarioGlobal): Promise<T> {
    exigirPersistenciaAuthB1(); return super.ejecutarEnTx(trabajo, permiso, rollover);
  }
}
