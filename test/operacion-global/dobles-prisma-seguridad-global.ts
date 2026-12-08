/** SOLO DOBLES. Interpreta un subconjunto de filtros Prisma para verificar
 * consultas reales del adaptador; NO replica MVCC/locks/durabilidad PostgreSQL.
 * No import runtime del cliente, PrismaService, AppModule o configuracion/env.
 */
import type { OperadorGlobal, ConcesionGlobal, FactorTotpGlobal, SesionOperacionGlobal, ContextoTemporalGlobal, LimiteGlobal, AdmisionAuthGlobal, PlazaIpAuthGlobal, IntervaloAuditoriaAuthGlobal, Prisma } from '../../.artifacts/operacion-global-prisma/client';
import type { BarreraDurableSeguridadGlobal, ClientePrismaSeguridadGlobal, TiempoBdSeguridadGlobal, TxPrismaSeguridadGlobal } from '../../src/infraestructura/operacion-global/prisma-seguridad-global.types';
import { PrismaUnidadSeguridadGlobal } from '../../src/infraestructura/operacion-global/prisma-unidad-seguridad-global';
import { SeguridadOperacionGlobal, type CredencialSesionGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import { escenario } from './dobles-seguridad-global';
import type { TransporteControladoGlobal } from '../../src/aplicacion/operacion-global/entrega-controlada-global';

export interface EstadoPrismaDoble {
  operadores: OperadorGlobal[]; grants: ConcesionGlobal[]; factores: FactorTotpGlobal[];
  sesiones: SesionOperacionGlobal[]; contextos: ContextoTemporalGlobal[]; limites: LimiteGlobal[];
  diario: Prisma.EventoAuditoriaOperacionGlobalUncheckedCreateInput[];
  admision: AdmisionAuthGlobal[]; ips: PlazaIpAuthGlobal[];
  intervalos: IntervaloAuditoriaAuthGlobal[];
}
const copia = <T>(v: T): T => {
  const clon = structuredClone(v);
  // Node structuredClone crea Dates en otro realm del VM de Jest. Mantener
  // Dates genuinas con su slot interno, pero prototipo del realm del test.
  const normalizar = (dato: unknown): void => {
    if (!dato || typeof dato !== 'object') return;
    if (Object.prototype.toString.call(dato) === '[object Date]') { Object.setPrototypeOf(dato, Date.prototype); return; }
    for (const valor of Object.values(dato)) normalizar(valor);
  };
  normalizar(clon); return clon;
};
function record(v: unknown): v is Record<string, unknown> { return !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date); }
const campo = (v: object, k: string): unknown => Object.getOwnPropertyDescriptor(v, k)?.value;
const igual = (a: unknown, b: unknown) => a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
function comparar(a: unknown, b: unknown, op: string) {
  const x = a instanceof Date ? a.getTime() : a; const y = b instanceof Date ? b.getTime() : b;
  if (typeof x !== 'number' || typeof y !== 'number') throw new Error('Comparacion no implementada en doble');
  return op === 'gt' ? x > y : op === 'gte' ? x >= y : op === 'lt' ? x < y : x <= y;
}
export function coincide(fila: object, where: unknown): boolean {
  if (where === undefined) return true;
  if (!record(where)) throw new Error('Filtro inesperado');
  return Object.entries(where).every(([k, v]) => {
    if (k === 'OR') return Array.isArray(v) && v.some(w => coincide(fila, w));
    if (k === 'AND') return (Array.isArray(v) ? v : [v]).every(w => coincide(fila, w));
    if (k === 'NOT') return !(Array.isArray(v) ? v : [v]).some(w => coincide(fila, w));
    const valor = campo(fila, k);
    if (valor === undefined && k.includes('_') && record(v)) return coincide(fila, v); // clave compuesta
    if (!record(v)) return igual(valor, v);
    return Object.entries(v).every(([op, limite]) => {
      if (op === 'not') return !igual(valor, limite);
      if (op === 'equals') return igual(valor, limite);
      if (op === 'in') return Array.isArray(limite) && limite.some(i => igual(valor, i));
      if (op === 'has') return Array.isArray(valor) && valor.includes(limite);
      if (['gt', 'gte', 'lt', 'lte'].includes(op)) return comparar(valor, limite, op);
      throw new Error(`Operador de filtro no implementado: ${op}`);
    });
  });
}
function actualizar(filas: readonly object[], where: unknown, data: unknown) {
  if (!record(data)) throw new Error('Update inesperado');
  let count = 0;
  for (const fila of filas) if (coincide(fila, where)) {
    count++;
    for (const [k, v] of Object.entries(data)) {
      let nuevo: unknown = copia(v);
      if (record(v) && 'increment' in v) {
        const anterior = campo(fila, k); if (typeof anterior !== 'number' || typeof v.increment !== 'number') throw new Error('Incremento inesperado');
        nuevo = anterior + v.increment;
      } else if (record(v) && 'push' in v) {
        const anterior = campo(fila, k); if (!Array.isArray(anterior)) throw new Error('Array inesperado');
        nuevo = [...anterior, v.push];
      }
      Object.defineProperty(fila, k, { value: nuevo, configurable: true, enumerable: true, writable: true });
    }
  }
  return { count };
}
const date = (d: Date | string) => new Date(d);
const nullableDate = (d: Date | string | null | undefined) => d == null ? null : date(d);
function filaContexto(d: Prisma.ContextoTemporalGlobalUncheckedCreateInput): ContextoTemporalGlobal {
  return { referenciaInterna: d.referenciaInterna ?? 'id-contexto-doble', clase: d.clase, identificadorResumen: d.identificadorResumen ?? null,
    plazaIp: d.plazaIp ?? null, unidadActiva: d.unidadActiva, reservaSolicitud: d.reservaSolicitud ?? null,
    versionVinculoCsrf: d.versionVinculoCsrf, csrfSobreCifrado: d.csrfSobreCifrado ?? null, csrfFormatoVersion: d.csrfFormatoVersion ?? null,
    csrfClaveReferencia: d.csrfClaveReferencia ?? null, csrfClaveVersion: d.csrfClaveVersion ?? null,
    identificadorEsquemaVersion: d.identificadorEsquemaVersion ?? null, csrfResumen: d.csrfResumen ?? null, csrfEsquemaVersion: d.csrfEsquemaVersion ?? null,
    creadoEn: date(d.creadoEn), expiraEn: date(d.expiraEn), consumidoEn: nullableDate(d.consumidoEn), intentos: d.intentos,
    contextoReferencia: d.contextoReferencia ?? null, navegadorResumen: d.navegadorResumen ?? null, navegadorEsquemaVersion: d.navegadorEsquemaVersion ?? null,
    operadorReferencia: d.operadorReferencia ?? null, credencialVersion: d.credencialVersion ?? null, factorVersion: d.factorVersion ?? null,
    concesionReferencia: d.concesionReferencia ?? null, concesionVersion: d.concesionVersion ?? null };
}
function filaSesion(d: Prisma.SesionOperacionGlobalUncheckedCreateInput): SesionOperacionGlobal {
  return { referenciaInterna: d.referenciaInterna ?? 'id-sesion-doble', audiencia: d.audiencia, operadorReferencia: d.operadorReferencia,
    versionVinculoCsrf: d.versionVinculoCsrf,
    concesionReferencia: d.concesionReferencia, version: d.version, mfaVerificada: d.mfaVerificada, credencialVersion: d.credencialVersion,
    factorVersion: d.factorVersion, concesionVersion: d.concesionVersion, creadaEn: date(d.creadaEn), ultimaActividadValidaEn: date(d.ultimaActividadValidaEn),
    expiraAbsolutaEn: date(d.expiraAbsolutaEn), revocadaEn: nullableDate(d.revocadaEn), invalidadaEn: nullableDate(d.invalidadaEn),
    identificadorResumen: d.identificadorResumen ?? null, identificadorEsquemaVersion: d.identificadorEsquemaVersion ?? null,
    csrfResumen: d.csrfResumen ?? null, csrfEsquemaVersion: d.csrfEsquemaVersion ?? null, csrfSobreCifrado: d.csrfSobreCifrado ?? null,
    csrfFormatoVersion: d.csrfFormatoVersion ?? null, csrfClaveReferencia: d.csrfClaveReferencia ?? null, csrfClaveVersion: d.csrfClaveVersion ?? null };
}

/** Modelo de la OBLIGACION externa, no implementacion de la barrera durable. */
export class BarreraDurableDoble implements BarreraDurableSeguridadGlobal {
  cerrada = false; fallarConfirmacion = false; entradas = 0; confirmaciones = 0;
  async adquirir() {
    this.entradas++;
    if (this.cerrada) throw new Error('Gate cerrado');
    this.cerrada = true;
    return { confirmarCommit: async () => {
      this.confirmaciones++;
      if (this.fallarConfirmacion) throw new Error('No reabrir');
      this.cerrada = false;
    } };
  }
}
export class PrismaSeguridadDoble implements ClientePrismaSeguridadGlobal {
  estado: EstadoPrismaDoble = { operadores: [], grants: [], factores: [], sesiones: [], contextos: [], limites: [], diario: [],
    admision: [{ id: 1, version: 1, observadoEn: new Date('2026-12-03T12:00:00.000Z'), solicitudesEn: [], emisionesEn: [], operadores: ['operador-prueba'] }], ips: [], intervalos: [] };
  presupuesto = { verificable: true, margen: true };
  purgados = 0;
  readonly opciones: { isolationLevel: 'Serializable' }[] = [];
  txs: TxPrismaSeguridadGlobal[] = [];
  reloj = new Date('2026-12-03T12:00:00.000Z');
  fallarAuditoria = false; fallarSesion = false; auditoriaAvanzaMs = 0;
  commit: 'NORMAL' | 'INCIERTO_APLICADO' | 'INCIERTO_ABORTADO' | 'P2034' = 'NORMAL';
  antesUpdate: ((tabla: keyof EstadoPrismaDoble, estado: EstadoPrismaDoble) => void) | null = null;
  antesSesionCreate: ((estado: EstadoPrismaDoble) => void) | null = null;
  readonly tiempo: TiempoBdSeguridadGlobal = { ahora: async tx => {
    if (!this.txs.includes(tx)) throw new Error('Tiempo fuera de tx');
    return new Date(this.reloj);
  } };
  avanzar(ms: number) { this.reloj = new Date(this.reloj.getTime() + ms); }
  async $transaction<T>(trabajo: (tx: TxPrismaSeguridadGlobal) => Promise<T>, opciones: { isolationLevel: 'Serializable' }): Promise<T> {
    this.opciones.push(opciones);
    const s = copia(this.estado); const tx = this.transaccion(s); this.txs.push(tx);
    const valor = await trabajo(tx);
    if (this.commit === 'P2034') throw Object.assign(new Error('conflicto sintetico'), { code: 'P2034' });
    if (this.commit !== 'INCIERTO_ABORTADO') this.estado = s;
    if (this.commit !== 'NORMAL') throw new Error('resultado commit desconocido secreto NO publicar');
    return valor;
  }
  private transaccion(s: EstadoPrismaDoble): TxPrismaSeguridadGlobal {
    const update = (tabla: keyof EstadoPrismaDoble, where: unknown, data: unknown) => {
      this.antesUpdate?.(tabla, s);
      return actualizar(s[tabla], where, data);
    };
    return {
      $queryRaw: async <T>(q: TemplateStringsArray | unknown) => {
        const texto = Array.isArray(q) ? q.join('?') : String(q);
        if (texto.includes('auth_b1_presupuesto_verificar')) return [copia(this.presupuesto)] as T;
        if (texto.includes('auth_b1_purgar_autorizado')) return [{ registros: this.purgados }] as T;
        throw Error('SQL no modelado: no se simula PostgreSQL por defecto');
      },
      intervaloAuditoriaAuthGlobal: {
        findUnique: jest.fn(async args => copia(s.intervalos.find(f => coincide(f, args.where)) ?? null)),
        updateMany: jest.fn(async args => update('intervalos', args.where, args.data)),
        create: jest.fn(async args => {
          const d = args.data;
          if (s.intervalos.some(f => f.id === d.id || f.instanciaReferencia === d.instanciaReferencia && f.tipo === d.tipo && igual(f.inicioEn, date(d.inicioEn)))) throw Error('PK/unique intervalo');
          const f: IntervaloAuditoriaAuthGlobal = { ...d, inicioEn: date(d.inicioEn), finEn: nullableDate(d.finEn) };
          s.intervalos.push(f); return copia(f);
        }),
      },
      admisionAuthGlobal: {
        create: jest.fn(async ({ data: d }) => {
          if (s.admision.some(f => f.id === d.id)) throw Error('PK admision');
          const fechas = (v: unknown): Date[] => Array.isArray(v) ? v.map(date) : [];
          const f: AdmisionAuthGlobal = { id: d.id, version: d.version, observadoEn: date(d.observadoEn),
            solicitudesEn: fechas(d.solicitudesEn), emisionesEn: fechas(d.emisionesEn),
            operadores: Array.isArray(d.operadores) ? d.operadores : d.operadores?.set ?? [] };
          s.admision.push(f); return copia(f);
        }),
        findUnique: jest.fn(async args => copia(s.admision.find(f => coincide(f, args.where)) ?? null)),
        updateMany: jest.fn(async args => update('admision', args.where, args.data)),
      },
      plazaIpAuthGlobal: {
        findMany: jest.fn(async args => copia(s.ips.filter(f => coincide(f, args.where)).slice(0, args.take ?? s.ips.length))),
        updateMany: jest.fn(async args => update('ips', args.where, args.data)),
        create: jest.fn(async args => {
          const d = args.data;
          if (s.ips.some(f => f.posicion === d.posicion)) throw Error('PK plaza');
          const array = (v: Date[] | string[] | Prisma.PlazaIpAuthGlobalCreatesolicitudesEnInput | Prisma.PlazaIpAuthGlobalCreateemisionesEnInput | undefined) =>
            (Array.isArray(v) ? v : v?.set ?? []).map(date);
          const f: PlazaIpAuthGlobal = { posicion: d.posicion, version: d.version, observadoEn: date(d.observadoEn), retenidaHasta: date(d.retenidaHasta),
            aliasResumenes: Array.isArray(d.aliasResumenes) ? d.aliasResumenes : d.aliasResumenes?.set ?? [],
            solicitudesEn: array(d.solicitudesEn), emisionesEn: array(d.emisionesEn), enVuelo: d.enVuelo };
          s.ips.push(f); return copia(f);
        }),
      },
      operadorGlobal: {
        findUnique: jest.fn(async args => copia(s.operadores.find(f => coincide(f, args.where)) ?? null)),
        updateMany: jest.fn(async args => update('operadores', args.where, args.data)),
      },
      concesionGlobal: {
        findMany: jest.fn(async args => copia(s.grants.filter(f => coincide(f, args.where)).slice(0, args.take ?? s.grants.length))),
        updateMany: jest.fn(async args => update('grants', args.where, args.data)),
      },
      factorTotpGlobal: {
        findMany: jest.fn(async args => copia(s.factores.filter(f => coincide(f, args.where)).slice(0, args.take ?? s.factores.length))),
        updateMany: jest.fn(async args => update('factores', args.where, args.data)),
      },
      sesionOperacionGlobal: {
        findUnique: jest.fn(async args => copia(s.sesiones.find(f => coincide(f, args.where)) ?? null)),
        updateMany: jest.fn(async args => update('sesiones', args.where, args.data)),
        create: jest.fn(async args => {
          this.antesSesionCreate?.(s);
          if (this.fallarSesion) throw new Error('fallo create');
          const nueva = filaSesion(args.data);
          if (s.sesiones.some(f => f.referenciaInterna === nueva.referenciaInterna || f.identificadorResumen === nueva.identificadorResumen && f.identificadorEsquemaVersion === nueva.identificadorEsquemaVersion)) throw new Error('Unique');
          s.sesiones.push(nueva); return copia(nueva);
        }),
      },
      contextoTemporalGlobal: {
        findUnique: jest.fn(async args => copia(s.contextos.find(f => coincide(f, args.where)) ?? null)),
        findMany: jest.fn(async args => copia(s.contextos.filter(f => coincide(f, args.where)).slice(0, args.take ?? s.contextos.length))),
        updateMany: jest.fn(async args => update('contextos', args.where, args.data)),
        create: jest.fn(async args => {
          const nueva = filaContexto(args.data);
          if (s.contextos.some(f => f.referenciaInterna === nueva.referenciaInterna)) throw new Error('Unique');
          s.contextos.push(nueva); return copia(nueva);
        }),
      },
      limiteGlobal: {
        findUnique: jest.fn(async args => copia(s.limites.find(f => coincide(f, args.where)) ?? null)),
        updateMany: jest.fn(async args => update('limites', args.where, args.data)),
        createMany: jest.fn(async args => {
          const datos = Array.isArray(args.data) ? args.data : [args.data]; let count = 0;
          for (const d of datos) {
            if (s.limites.some(f => f.sujetoResumen === d.sujetoResumen && f.sujetoEsquemaVersion === d.sujetoEsquemaVersion && f.clase === d.clase)) continue;
            const eventos = Array.isArray(d.ocurrenciasEn) ? d.ocurrenciasEn : d.ocurrenciasEn?.set ?? [];
            s.limites.push({ sujetoResumen: d.sujetoResumen, sujetoEsquemaVersion: d.sujetoEsquemaVersion, clase: d.clase, version: d.version, observadoEn: date(d.observadoEn), ocurrenciasEn: eventos.map(date) }); count++;
          }
          return { count };
        }),
      },
      eventoAuditoriaOperacionGlobal: { create: jest.fn(async args => {
        if (this.fallarAuditoria) throw new Error('password codigo email@secret.invalid NO publicar');
        s.diario.push(copia(args.data)); this.avanzar(this.auditoriaAvanzaMs); return { id: `evento-${s.diario.length}` };
      }) },
    };
  }
}
export function escenarioPrisma() {
  const base = escenario(); const db = new PrismaSeguridadDoble(); const barrera = new BarreraDurableDoble();
  const o = base.unidad.estado.operadores.get('operador-prueba')!;
  const g = base.unidad.estado.concesiones.get(o.referencia)!; const f = base.unidad.estado.factores.get(o.referencia)!;
  db.estado.operadores.push(copia(o));
  db.estado.grants.push({ operadorReferencia: o.referencia, concesionReferencia: g.concesionReferencia, version: g.version,
    capacidades: ['RESUMEN_LEER', 'USUARIOS_LEER_MASCARADO', 'ESPACIOS_LEER_ESTRUCTURA', 'PROYECTOS_LEER_ESTRUCTURA', 'SALUD_LEER'],
    concedidaEn: g.concedidaEn, revisadaEn: g.revisadaEn, revocadaEn: null });
  db.estado.factores.push({ operadorReferencia: o.referencia, version: f.version, secretoSobreCifrado: f.secreto!.sobreCifrado,
    secretoFormatoVersion: f.secreto!.formatoVersion, secretoClaveReferencia: f.secreto!.claveReferencia, secretoClaveVersion: f.secreto!.claveVersion,
    creadoEn: f.creadoEn, confirmadoEn: f.confirmadoEn, revocadoEn: null, ultimoPasoAceptado: null });
  const unidad = new PrismaUnidadSeguridadGlobal(db, db.tiempo, barrera);
  const deps = { ...base.deps, unidad, totp: { pasosCoincidentes: jest.fn(async ({ codigo }: { codigo: string }) => codigo === '123456' ? [Math.floor(db.reloj.getTime() / 30000)] : []) } };
  const casos = new SeguridadOperacionGlobal(deps); const c = base.c;
  async function preauth() {
    const entrega = await casos.prepararPreauth(c); let material!: TransporteControladoGlobal;
    entrega.consumirTransporte(m => { material = m; });
    return { preauth: material.preauth!, csrf: material.csrf! };
  }
  async function desafio() {
    const p = await preauth();
    const inicio = await casos.iniciarPassword(c, p.preauth, p.csrf, { identificador: o.identificadorInterno, contrasena: 'password-sintetico' });
    let csrf!: string; inicio.consumirTransporte(m => { csrf = m.csrf!; });
    return { ...p, desafioId: inicio.respuesta.desafioId, csrfMfa: csrf };
  }
  async function mfa(d: Awaited<ReturnType<typeof desafio>>, anterior?: CredencialSesionGlobal) {
    return casos.verificarMfa(c, d.preauth, d.csrfMfa, { desafioId: d.desafioId, respuestaMfa: '123456' }, anterior);
  }
  async function login(anterior?: CredencialSesionGlobal) {
    const d = await desafio(); const entrega = await mfa(d, anterior); let identificador!: string;
    entrega.consumirTransporte(m => { identificador = m.sesion!; });
    const credencial: CredencialSesionGlobal = { clase: 'SESION_OPACA_OPERACION', identificador };
    const s = await casos.validarSesion(c, credencial);
    return { credencial, csrfSesion: s.csrfToken, entrega };
  }
  return { ...base, db, barrera, unidad, deps, casos, preauth, desafio, mfa, login };
}
