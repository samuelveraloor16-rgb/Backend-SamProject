/** DOBLES EXCLUSIVOS DE TEST. No importar desde src ni registrar como providers.
 * Mutex/snapshots NO prueban locks/aislamiento/durabilidad de PostgreSQL.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { CAPACIDADES_OPERACION_GLOBAL } from '../../src/dominio/operacion-global/capacidad-operacion-global';
import type { RegistroConcesionGlobal, RegistroContextoTemporalGlobal, RegistroDesafioMfaGlobal, RegistroFactorTotp, RegistroLimiteGlobal, RegistroOperadorGlobal, RegistroSesionGlobal, ResumenSeguro, SecretoServidorCifrado } from '../../src/dominio/operacion-global/registros-internos';
import type { EventoAuditoriaOperacionGlobal } from '../../src/dominio/puertos/auditoria-operacion-global.repository';
import type { ClaveSelladoGlobal, DominioAeadGlobal, PermisoSelladoGlobal, PoliticaSeguridadOperacionGlobal, PrimitivasOperacionGlobal, PropositoResumenGlobal, ReservaDurableAeadGlobal, TransaccionSeguridadGlobal, UnidadSeguridadOperacionGlobal, VinculoCsrfGlobal } from '../../src/dominio/puertos/seguridad-operacion-global.port';
import { SeguridadOperacionGlobal, type ContextoSolicitudGlobal, type CredencialSesionGlobal, type DependenciasSeguridadGlobal } from '../../src/aplicacion/operacion-global/seguridad-operacion-global';
import type { TransporteControladoGlobal } from '../../src/aplicacion/operacion-global/entrega-controlada-global';

const copia = <T>(v: T): T => structuredClone(v);
const claveResumen = (r: ResumenSeguro) => `${r.esquemaVersion}:${r.resumen}`;
const mismo = (a: ResumenSeguro | null, b: ResumenSeguro) => a !== null && claveResumen(a) === claveResumen(b);
export const contextoPrueba = (): ContextoSolicitudGlobal => ({ requestId: randomBytes(16).toString('hex'), tlsVerificado: true, origen: 'https://operacion.invalid', fetchSite: 'same-origin', origenRedConfiable: 'origen-red-sintetico' });

export class PrimitivasDobles implements PrimitivasOperacionGlobal {
  // Sustituye al cifrado SOLO para probar la frontera. Sin seed TOTP/clave real.
  readonly almacenProtegido = new Map<string, string>();
  async generarOpaco256() { return randomBytes(32).toString('base64url'); }
  async resumir(v: string, p: PropositoResumenGlobal): Promise<ResumenSeguro> {
    return { esquemaVersion: `doble-${p}`, resumen: createHash('sha256').update(JSON.stringify([p, v])).digest('hex') };
  }
  async coincide(v: string, r: ResumenSeguro, p: PropositoResumenGlobal) {
    const esperado = await this.resumir(v, p);
    if (esperado.esquemaVersion !== r.esquemaVersion) return false;
    const a = Buffer.from(esperado.resumen); const b = Buffer.from(r.resumen);
    return a.length === b.length && timingSafeEqual(a, b);
  }
  async reservarSellados(_dominio: DominioAeadGlobal, _cantidad: number): Promise<PermisoSelladoGlobal> { return { clase: 'RESERVA_AEAD_CONFIRMADA' }; }
  async resumenesConocidos(v: string, p: PropositoResumenGlobal) { return [await this.resumir(v, p)]; }
  async protegerSincronizador(v: string, vinculo: VinculoCsrfGlobal): Promise<SecretoServidorCifrado> {
    const ref = await this.generarOpaco256();
    this.almacenProtegido.set(`${ref}/${JSON.stringify(vinculo)}`, v);
    return { sobreCifrado: ref, formatoVersion: 'DOBLE_NO_ES_CIFRADO', claveReferencia: 'sin-clave-real', claveVersion: 'test' };
  }
  async recuperarSincronizador(v: SecretoServidorCifrado, vinculo: VinculoCsrfGlobal) {
    const valor = this.almacenProtegido.get(`${v.sobreCifrado}/${JSON.stringify(vinculo)}`);
    if (!valor) throw new Error('Material de prueba ausente');
    return valor;
  }
}
/** Solo fixture offline: modela ACK/cota, NO almacén durable ni evidencia PG.
 * Reusar la misma instancia permite simular reinicio de crypto, no reinicio BD. */
export class ReservaAeadDoble implements ReservaDurableAeadGlobal {
  constructor(private readonly gateAbierto: () => boolean = () => true) {}
  readonly contadores = new Map<string, number>();
  readonly raices = new Set<string>(); // Tombstones SOLO del modelo de test.
  incierta = false;
  perderAck = false;
  private readonly permisos = new WeakSet<PermisoSelladoGlobal>();
  permisoVigente(permiso: PermisoSelladoGlobal) { return !this.incierta && this.gateAbierto() && this.permisos.has(permiso); }
  async reservarConfirmada(clave: ClaveSelladoGlobal, cantidad: number, permiso?: PermisoSelladoGlobal) {
    if (this.incierta || !this.gateAbierto()) throw Error('GATE_DOBLE_CERRADO');
    const raiz = JSON.stringify([clave.claveReferencia, clave.claveVersion]);
    if (!this.raices.has(raiz) && this.raices.size >= 8) throw Error('RAICES_DOBLE_AGOTADAS');
    const id = JSON.stringify([clave.claveReferencia, clave.claveVersion, clave.dominio]);
    const previo = this.contadores.get(id) ?? 0;
    if (!this.contadores.has(id) && this.contadores.size >= 32 || previo + cantidad > 65536) throw Error('CUPO_DOBLE');
    this.contadores.set(id, previo + cantidad);
    this.raices.add(raiz);
    if (this.perderAck) { this.incierta = true; throw Error('ACK_DESCONOCIDO_DOBLE'); }
    if (permiso) this.permisos.add(permiso);
  }
}
interface EstadoMemoria {
  operadores: Map<string, RegistroOperadorGlobal>;
  concesiones: Map<string, RegistroConcesionGlobal>;
  factores: Map<string, RegistroFactorTotp>;
  contextos: Map<string, RegistroContextoTemporalGlobal>;
  desafios: Map<string, RegistroDesafioMfaGlobal>;
  sesiones: Map<string, RegistroSesionGlobal>;
  limites: Map<string, RegistroLimiteGlobal>;
  diario: EventoAuditoriaOperacionGlobal[];
}
interface Quema { desafio: string; contexto: string; operador: string; factor: number; paso: number }
export class UnidadMemoriaGlobal implements UnidadSeguridadOperacionGlobal {
  ahora = new Date('2026-12-03T12:00:00.000Z');
  fallarAuditoria = false;
  fallarReloj = false;
  fallarCommit = false;
  fallarCasActividad = false;
  fallarCasLimite = false;
  fallarCasIntento = false;
  bloqueada = false;
  antesConfirmar: (() => void) | null = null;
  estado: EstadoMemoria = {
    operadores: new Map(), concesiones: new Map(), factores: new Map(), contextos: new Map(), desafios: new Map(), sesiones: new Map(), limites: new Map(), diario: [],
  };
  private cola = Promise.resolve();
  avanzar(ms: number) { this.ahora = new Date(this.ahora.getTime() + ms); }
  poblarOperador() {
    const fecha = new Date(this.ahora.getTime() - 86400000);
    this.estado.operadores.set('operador-prueba', { referencia: 'operador-prueba', identificadorInterno: 'operador@sintetico.invalid', passwordHash: '$2b$12$hash-sintetico-no-valido-en-bcrypt', credencialVersion: 1, creadoEn: fecha, revocadoEn: null });
    this.estado.concesiones.set('operador-prueba', { referencia: 'operador-prueba', concesionReferencia: 'grant-prueba', version: 1, capacidades: [...CAPACIDADES_OPERACION_GLOBAL], concedidaEn: fecha, revisadaEn: fecha, revocadaEn: null });
    this.estado.factores.set('operador-prueba', { operadorReferencia: 'operador-prueba', version: 1, secreto: { sobreCifrado: 'doble-sin-semilla', formatoVersion: 'NO_CRIPTOGRAFIA', claveReferencia: 'ninguna', claveVersion: 'test' }, creadoEn: fecha, confirmadoEn: fecha, revocadoEn: null, ultimoPasoAceptado: null });
  }
  async ejecutar<T>(trabajo: (tx: TransaccionSeguridadGlobal) => Promise<T>): Promise<T> {
    if (this.bloqueada) throw Error('GATE_DOBLE_CERRADO');
    const anterior = this.cola;
    let liberar!: () => void;
    this.cola = new Promise<void>(resolve => { liberar = resolve; });
    await anterior;
    const original = copia(this.estado);
    const quemas: Quema[] = [];
    try {
      const respuesta = await trabajo(this.transaccion(quemas));
      if (this.fallarCommit) throw new Error('Commit incierto: dato secreto de proveedor NO debe salir');
      return respuesta;
    } catch (e) {
      this.estado = original;
      // T2 rollback revierte también marca/diario. Gate simulado no permite
      // reintento; nunca fingir una quema durable fuera de la transacción.
      this.bloqueada = true;
      throw e;
    } finally { liberar(); }
  }
  private quemar(q: Quema) {
    const f = this.estado.factores.get(q.operador);
    if (f?.version === q.factor && (f.ultimoPasoAceptado === null || q.paso > f.ultimoPasoAceptado)) this.estado.factores.set(q.operador, { ...f, ultimoPasoAceptado: q.paso });
    const d = this.estado.desafios.get(q.desafio);
    if (d) this.estado.desafios.set(q.desafio, { ...d, consumidoEn: copia(this.ahora), identificadorResumen: null, csrfResumen: null });
    const c = this.estado.contextos.get(q.contexto);
    if (c) this.estado.contextos.set(q.contexto, { ...c, consumidoEn: copia(this.ahora), identificadorResumen: null, csrfResumen: null });
  }
  private invalidarSesion(ref: string) {
    const s = this.estado.sesiones.get(ref);
    if (s) this.estado.sesiones.set(ref, { ...s, version: s.version + 1, revocadaEn: copia(this.ahora), invalidadaEn: copia(this.ahora), identificadorResumen: null, csrfResumen: null, csrfProtegido: null });
  }
  private transaccion(quemas: Quema[]): TransaccionSeguridadGlobal {
    const anexar = async (evento: EventoAuditoriaOperacionGlobal) => {
      if (this.fallarAuditoria) throw new Error('Fallo de diario password/cookie/seed@secret.invalid NO reflejar');
      this.estado.diario.push(copia(evento));
    };
    return {
      reloj: { ahora: async () => { if (this.fallarReloj) throw new Error('Reloj no fiable'); return new Date(this.ahora.getTime()); } },
      operadores: {
        buscarPorReferencia: async ref => copia(this.estado.operadores.get(ref) ?? null),
        buscarPorIdentificador: async id => copia([...this.estado.operadores.values()].find(o => o.identificadorInterno === id) ?? null),
        obtenerConcesion: async ref => copia(this.estado.concesiones.get(ref) ?? null),
        obtenerFactor: async ref => copia(this.estado.factores.get(ref) ?? null),
      },
      auditoria: { anexar },
      sesiones: {
        buscarPorResumen: async r => copia([...this.estado.sesiones.values()].find(s => mismo(s.identificadorResumen, r)) ?? null),
        obtenerContexto: async r => copia([...this.estado.contextos.values()].find(c => mismo(c.identificadorResumen, r)) ?? null),
        obtenerDesafio: async r => copia([...this.estado.desafios.values()].find(d => mismo(d.identificadorResumen, r)) ?? null),
        obtenerDesafioDeContexto: async ref => copia([...this.estado.desafios.values()].find(d => d.contextoReferencia === ref) ?? null),
        guardarPreauth: async c => { this.estado.contextos.set(c.referenciaInterna, copia(c)); },
        iniciarDesafioAtomico: async (ref, d) => {
          const c = this.estado.contextos.get(ref);
          if (!c || c.consumidoEn || this.ahora >= c.expiraEn) return false;
           this.estado.contextos.set(ref, { ...c, consumidoEn: copia(this.ahora), csrfResumen: null, csrfProtegido: null });
          this.estado.desafios.set(d.referenciaInterna, copia(d));
          return true;
        },
        registrarIntentoDesafioAtomico: async (ref, esperados) => {
          const d = this.estado.desafios.get(ref);
          if (this.fallarCasIntento || !d || d.consumidoEn || d.intentos !== esperados || esperados >= 5 || this.ahora >= d.expiraEn) return false;
           this.estado.desafios.set(ref, { ...d, intentos: esperados + 1, ...(esperados === 4 ? { consumidoEn: copia(this.ahora), identificadorResumen: null, csrfResumen: null, csrfProtegido: null } : {}) });
          return true;
        },
        obtenerLimite: async (r, clase) => copia(this.estado.limites.get(`${clase}:${claveResumen(r)}`) ?? null),
        registrarLimiteAtomico: async (r, version) => {
          const key = `${r.clase}:${claveResumen(r.sujetoResumen)}`;
          const previo = this.estado.limites.get(key);
          if (this.fallarCasLimite || (previo?.version ?? null) !== version) return false;
          this.estado.limites.set(key, copia(r)); return true;
        },
        confirmarMfaYRotarAtomico: async datos => {
          this.antesConfirmar?.();
          const d = this.estado.desafios.get(datos.desafioReferencia);
          const c = this.estado.contextos.get(datos.contextoReferencia);
          const s = datos.nuevaSesion;
          const o = this.estado.operadores.get(s.operadorReferencia);
          const g = this.estado.concesiones.get(s.operadorReferencia);
          const f = this.estado.factores.get(s.operadorReferencia);
          if (f && f.ultimoPasoAceptado !== datos.marcaAnterior) throw Error('CAS_MARCA_DOBLE_PERDIDO');
          const pasoActual = Math.floor(this.ahora.getTime() / 30000);
          if (!d || !c || !o || !g || !f || d.consumidoEn || !c.consumidoEn || !d.identificadorResumen || !d.csrfResumen || !c.identificadorResumen
            || d.contextoReferencia !== c.referenciaInterna || d.operadorReferencia !== o.referencia || d.intentos > 5 || this.ahora >= d.expiraEn || this.ahora >= new Date(d.creadoEn.getTime() + 300000)
            || s.audiencia !== 'samproject-operacion' || s.mfaVerificada !== true || o.revocadoEn || g.revocadaEn || f.revocadoEn || !f.confirmadoEn || !f.secreto
            || s.credencialVersion !== o.credencialVersion || s.factorVersion !== f.version || s.concesionVersion !== g.version || s.concesionReferencia !== g.concesionReferencia
            || d.credencialVersion !== o.credencialVersion || d.factorVersion !== f.version || d.concesionVersion !== g.version || d.concesionReferencia !== g.concesionReferencia
             || !Number.isSafeInteger(datos.pasoTotpVerificado) || Math.abs(datos.pasoTotpVerificado - pasoActual) > 1 || f.ultimoPasoAceptado !== datos.marcaAnterior
             || f.ultimoPasoAceptado !== null && datos.pasoTotpVerificado <= f.ultimoPasoAceptado
            || this.ahora >= s.expiraAbsolutaEn || this.ahora.getTime() >= s.ultimaActividadValidaEn.getTime() + 900000) return 'RECHAZADA';
          const quema: Quema = { desafio: d.referenciaInterna, contexto: c.referenciaInterna, operador: o.referencia, factor: f.version, paso: datos.pasoTotpVerificado };
          quemas.push(quema); this.quemar(quema);
          await anexar(datos.auditoria);
          if (datos.sesionAnteriorReferencia) this.invalidarSesion(datos.sesionAnteriorReferencia);
          this.estado.sesiones.set(s.referenciaInterna, copia(s));
          return 'CONFIRMADA';
        },
        registrarActividadValidaAtomica: async (ref, version) => {
          const s = this.estado.sesiones.get(ref);
          const o = s && this.estado.operadores.get(s.operadorReferencia);
          const g = s && this.estado.concesiones.get(s.operadorReferencia);
          const f = s && this.estado.factores.get(s.operadorReferencia);
          if (this.fallarCasActividad || !s || !o || !g || !f || s.version !== version || s.revocadaEn || s.invalidadaEn || !s.mfaVerificada
            || o.revocadoEn || g.revocadaEn || f.revocadoEn || !f.confirmadoEn || !f.secreto || s.credencialVersion !== o.credencialVersion || s.factorVersion !== f.version || s.concesionVersion !== g.version
            || this.ahora >= s.expiraAbsolutaEn || this.ahora.getTime() >= s.creadaEn.getTime() + 3600000 || this.ahora.getTime() >= s.ultimaActividadValidaEn.getTime() + 900000) return false;
          this.estado.sesiones.set(ref, { ...s, version: s.version + 1, ultimaActividadValidaEn: copia(this.ahora) }); return true;
        },
        invalidarAtomico: async (ambito, _requestId, auditoria) => {
          await anexar(auditoria);
          if ('sesionReferencia' in ambito) this.invalidarSesion(ambito.sesionReferencia);
          else {
            const g = this.estado.concesiones.get(ambito.operadorReferencia);
            if (g) this.estado.concesiones.set(g.referencia, { ...g, version: g.version + 1, revocadaEn: copia(this.ahora) });
            for (const s of this.estado.sesiones.values()) if (s.operadorReferencia === ambito.operadorReferencia) this.invalidarSesion(s.referenciaInterna);
            for (const d of this.estado.desafios.values()) if (d.operadorReferencia === ambito.operadorReferencia) {
              this.estado.desafios.set(d.referenciaInterna, { ...d, consumidoEn: copia(this.ahora), identificadorResumen: null, csrfResumen: null });
              const c = this.estado.contextos.get(d.contextoReferencia);
              if (c) this.estado.contextos.set(c.referenciaInterna, { ...c, consumidoEn: copia(this.ahora), identificadorResumen: null, csrfResumen: null });
            }
          }
        },
      },
    };
  }
}

/** Política sintética EXPLÍCITA, no ratificación/configuración de producción. */
export const politicaPrueba = (): PoliticaSeguridadOperacionGlobal => ({
  referencia: 'politica-exclusiva-jest-no-ratificada', origenExactoHttps: 'https://operacion.invalid', maxLongitudCsrf: 256, maxLongitudEntrada: 512,
  bootstrap: { porOrigen: 10, porContexto: 5, periodoMs: 300000 }, agregacionFallos: 'COMPARTIDA', intentoDesafio: 'SOLO_FALLO',
  eventosEnVentana: (eventos, ahora, periodoMs) => eventos.filter(f => f.getTime() > ahora.getTime() - periodoMs),
  atrasoFalloMs: n => Math.min(30000, 1000 * 2 ** (n - 1)),
  seleccionarPaso: pasos => pasos.length ? Math.max(...pasos) : null,
});
export function escenario(politica = politicaPrueba()) {
  const unidad = new UnidadMemoriaGlobal(); unidad.poblarOperador();
  const primitivas = new PrimitivasDobles();
  const password = { comparar: jest.fn(async (plano: string, _hash: string) => plano === 'password-sintetico') };
  const totp = { pasosCoincidentes: jest.fn(async (datos: { codigo: string }) => datos.codigo === '123456' ? [Math.floor(unidad.ahora.getTime() / 30000)] : []) };
  const autoridadRevocacion = { verificar: jest.fn(async (acto: string, _op: string, _req: string) => acto === 'acto-administrativo-verificado'
    ? { actoReferencia: acto, autorizacionReferencia: 'autorizacion-independiente-prueba', ejecutorReferencia: 'ejecutor-prueba' } : null) };
  const actividad = { verificar: jest.fn(async (_ref: string, _req: string) => false) };
  const admision = { admitirSolicitud: jest.fn(async () => {}), reservarEmision: jest.fn(async () => {}),
    transicionarDesafio: async (tx: TransaccionSeguridadGlobal, padre: string, hijo: RegistroDesafioMfaGlobal) => tx.sesiones.iniciarDesafioAtomico(padre, hijo) };
  const deps: DependenciasSeguridadGlobal = { unidad, primitivas, password, totp, politica, autoridadRevocacion, actividad, admision,
    dummyPasswordHash: '$2b$12$hash-dummy-sintetico-no-valido-en-bcrypt' };
  const casos = new SeguridadOperacionGlobal(deps);
  const c = contextoPrueba();
  async function preauth() {
    const entrega = await casos.prepararPreauth(c);
    let transporte!: TransporteControladoGlobal;
    entrega.consumirTransporte(m => { transporte = m; });
    return { preauth: transporte.preauth!, csrf: transporte.csrf!, entrega };
  }
  async function desafio() {
    const p = await preauth();
    const entrega = await casos.iniciarPassword(c, p.preauth, p.csrf, { identificador: 'operador@sintetico.invalid', contrasena: 'password-sintetico' });
    let csrf!: string;
    entrega.consumirTransporte(m => { csrf = m.csrf!; });
    return { ...p, desafioId: entrega.respuesta.desafioId, csrfMfa: csrf, inicio: entrega };
  }
  async function login(anterior?: CredencialSesionGlobal) {
    const d = await desafio();
    const entrega = await casos.verificarMfa(c, d.preauth, d.csrfMfa, { desafioId: d.desafioId, respuestaMfa: '123456' }, anterior);
    let identificador!: string;
    entrega.consumirTransporte(m => { identificador = m.sesion!; });
    const credencial: CredencialSesionGlobal = { clase: 'SESION_OPACA_OPERACION', identificador };
    const sesion = await casos.validarSesion(c, credencial);
    return { ...d, entrega, credencial, csrfSesion: sesion.csrfToken };
  }
  return { unidad, primitivas, password, totp, autoridadRevocacion, actividad, deps, casos, c, preauth, desafio, login };
}
