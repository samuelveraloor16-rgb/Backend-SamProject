/** DOBLE de transacciones atomicas, no PG/MVCC/OS/red real. Reusa los repos reales
 * sobre el interprete de filtros existente. El store permanece al crear otra
 * instancia del protocolo: simula restart, NO prueba durabilidad entre procesos. */
import type { GateEnsayoPgLocal, IntentoEnsayoPgLocal, EventoAuditoriaOperacionGlobal, RaizAeadGlobal, UsoAeadGlobal } from '../../.artifacts/operacion-global-pg-local-prisma/client';
import type { AprobacionPgLocal, ClientePgLocal, TxPgLocal } from '../../src/infraestructura/operacion-global/pg-local/protocolo-pg-local';
import { coincide, PrismaSeguridadDoble } from './dobles-prisma-seguridad-global';

export function copiar<T>(dato: T): T {
  const clon = structuredClone(dato);
  const normal = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    if (Object.prototype.toString.call(v) === '[object Date]') { Object.setPrototypeOf(v, Date.prototype); return; }
    for (const x of Object.values(v)) normal(x);
  };
  normal(clon); return clon;
}
export const aprobacionPgDoble = (): AprobacionPgLocal => ({ protocolo: 'PG_UNICO_STORE_LOCAL_SINTETICO_V1', propuestaLocalAprobada: true,
  aprobacionReferencia: 'APROBACION_SOLO_DOBLE_NO_OPERATIVA', limitacionesAceptadas: 'SIN_PITR_REWIND_PERDIDA_HISTORIA_NI_FAILOVER',
  nonce: 'a'.repeat(32), destino: { database: `samproject_g0_pg_${'a'.repeat(32)}`, oid: 42, systemId: '1234567', port: 5432, appRole: 'app_sintetica' } });

export class PgLocalDoble implements ClientePgLocal {
  estado: { gate: GateEnsayoPgLocal | null; intentos: IntentoEnsayoPgLocal[]; eventos: EventoAuditoriaOperacionGlobal[];
    raices: RaizAeadGlobal[]; usos: UsoAeadGlobal[] } = { gate: null, intentos: [], eventos: [], raices: [], usos: [] };
  calls = 0;
  readonly opciones: { isolationLevel: 'Serializable' }[] = [];
  readonly raw: string[] = [];
  fallos = new Map<number, 'ACK_PERDIDO_APLICADO' | 'ROLLBACK' | 'P2034'>();
  antes: ((numero: number) => Promise<void>) | null = null;
  destino = { database: aprobacionPgDoble().destino.database, oid: 42, systemId: '1234567', port: 5432, host: '127.0.0.1',
    login: 'app_sintetica', role: 'app_sintetica', recovery: false, fsync: 'on', sync: 'on', fpw: 'on', elevada: false, owner: false };
  falloLecturaDiario = false;
  private activa = false;
  constructor(readonly seguridad = new PrismaSeguridadDoble()) {}
  async $transaction<T>(trabajo: (tx: TxPgLocal) => Promise<T>, opciones: { isolationLevel: 'Serializable' }): Promise<T> {
    if (this.activa) throw Error('Contencion MODELADA sin espera PG');
    this.activa = true;
    const numero = ++this.calls; this.opciones.push(opciones);
    const draft = copiar(this.estado);
    try {
      await this.antes?.(numero);
      const r = await this.seguridad.$transaction(async base => {
        const patch = (filas: object[], where: unknown, data: unknown) => {
          let count = 0;
          for (const f of filas) if (coincide(f, where)) { Object.assign(f, copiar(data)); count++; }
          return { count };
        };
        const tx: TxPgLocal = {
          ...base,
          raizAeadGlobal: {
            findUnique: async args => copiar(draft.raices.find(f => coincide(f, args.where)) ?? null),
            create: async ({ data }) => {
              if (draft.raices.some(r => r.posicion === data.posicion)) throw Error('PK raiz doble');
              draft.raices.push({ ...data, retiradaEn: null }); return data;
            },
          },
          usoAeadGlobal: {
            createMany: async ({ data }) => { draft.usos.push(...copiar(data)); return { count: data.length }; },
            findUnique: async args => copiar(draft.usos.find(f => coincide(f, args.where)) ?? null),
            updateMany: async args => patch(draft.usos, args.where, args.data),
          },
          $queryRaw: async <R>(q: TemplateStringsArray | unknown) => {
            const texto = Array.isArray(q) ? q.join('?') : String(q); this.raw.push(texto);
            if (texto.includes('clock_timestamp()')) return [{ ahora: new Date(this.seguridad.reloj) }] as R;
            if (texto.includes('current_database()')) return [copiar(this.destino)] as R;
            if (texto.includes('FOR UPDATE')) return (draft.gate ? [{ id: 1 }] : []) as R;
            if (texto.includes('auth_b1_presupuesto_verificar')) return [copiar(this.seguridad.presupuesto)] as R;
            throw Error('SQL no implementado en doble');
          },
          gateEnsayoPgLocal: {
            findUnique: async args => draft.gate && coincide(draft.gate, args.where) ? copiar(draft.gate) : null,
            create: async args => {
              if (draft.gate) throw Error('PK gate');
              draft.gate = { ...args.data, activaReferencia: args.data.activaReferencia ?? null, creadoEn: new Date(args.data.creadoEn) };
              return copiar(draft.gate);
            },
            updateMany: async args => patch(draft.gate ? [draft.gate] : [], args.where, args.data),
          },
          intentoEnsayoPgLocal: {
            findUnique: async args => copiar(draft.intentos.find(f => coincide(f, args.where)) ?? null),
            create: async args => {
              const d = args.data;
              if (draft.intentos.some(i => i.id === d.id || i.epoch === d.epoch && i.secuencia === d.secuencia)) throw Error('Unique intento');
              const i: IntentoEnsayoPgLocal = { ...d, cierreDiario: d.cierreDiario ?? false, actorReferencia: d.actorReferencia ?? null, ambitoReferencia: d.ambitoReferencia ?? null,
                aeadRaizPosicion: d.aeadRaizPosicion ?? null, aeadDominio: d.aeadDominio ?? null, aeadCantidad: d.aeadCantidad ?? null,
                aeadDesde: d.aeadDesde ?? null, aeadHasta: d.aeadHasta ?? null,
                resultadoReferencia: d.resultadoReferencia ?? null, auditoriaReferencia: d.auditoriaReferencia ?? null,
                preparadaEn: new Date(d.preparadaEn), confirmadaEn: null, selladaEn: null };
              draft.intentos.push(i); return copiar(i);
            },
            updateMany: async args => patch(draft.intentos, args.where, args.data),
          },
          eventoAuditoriaOperacionGlobal: {
            create: async args => {
              const r = await base.eventoAuditoriaOperacionGlobal.create(args), d = args.data;
              draft.eventos.push({ ...d, id: r.id, operadorReferencia: d.operadorReferencia ?? null,
                preauthReferenciaNoReversible: d.preauthReferenciaNoReversible ?? null, capacidad: d.capacidad ?? null,
                ocurridoEn: new Date(d.ocurridoEn), ambitoReferenciaOpaca: d.ambitoReferenciaOpaca ?? null,
                actoCliReferencia: d.actoCliReferencia ?? null, actoCliAutorizacionReferencia: d.actoCliAutorizacionReferencia ?? null,
                actoCliEjecutorReferencia: d.actoCliEjecutorReferencia ?? null });
              return r;
            },
            findUnique: async args => {
              if (this.falloLecturaDiario) throw Error('Diario ilegible');
              return copiar(draft.eventos.find(f => coincide(f, args.where)) ?? null);
            },
          },
        };
        // El reloj doble existente reconoce el tx base por identidad de objeto.
        this.seguridad.txs.push(tx);
        const valor = await trabajo(tx);
        if (this.fallos.get(numero) === 'ROLLBACK' || this.fallos.get(numero) === 'P2034') throw Error('Rollback/SSI MODELADO');
        return valor;
      }, opciones);
      this.estado = draft;
      if (this.fallos.get(numero) === 'ACK_PERDIDO_APLICADO') throw Error('ACK MODELADO no red real');
      return r;
    } finally { this.activa = false; }
  }
}
