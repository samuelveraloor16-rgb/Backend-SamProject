import { CAPACIDADES_OPERACION_GLOBAL, type CapacidadOperacionGlobal } from '../../dominio/operacion-global/capacidad-operacion-global';
import type { OperadorGlobal } from '../../dominio/operacion-global/operador-global';
import type { RegistroConcesionGlobal, RegistroContextoTemporalGlobal, RegistroDesafioMfaGlobal, RegistroFactorTotp, RegistroLimiteGlobal, RegistroOperadorGlobal, RegistroSesionGlobal, ResumenSeguro } from '../../dominio/operacion-global/registros-internos';
import type { EventoAuditoriaOperacionGlobal } from '../../dominio/puertos/auditoria-operacion-global.repository';
import type { PasswordHasher } from '../../dominio/puertos/password-hasher.port';
import type { VinculoLecturaGlobal } from '../../dominio/puertos/consultas-operacion-global.port';
import type { ActividadExplicitaGlobal, AdmisionAuthGlobal, AutoridadRevocacionGlobal, DominioAeadGlobal, PermisoSelladoGlobal, PoliticaSeguridadOperacionGlobal, PrimitivasOperacionGlobal, PropositoResumenGlobal, TransaccionSeguridadGlobal, UnidadSeguridadOperacionGlobal, VerificadorTotpGlobal, VinculoCsrfGlobal } from '../../dominio/puertos/seguridad-operacion-global.port';
import { csrfGlobalValido, identificadorGlobalValido, mfaGlobalValido, passwordGlobalValido, tokenGlobalCanonico } from '../../dominio/operacion-global/entradas-auth-global';
import { entregaControlada } from './entrega-controlada-global';
import { ErrorSeguridadGlobal } from './error-seguridad-global';

/** SOLO contexto creado por futuro adaptador confiable. No DTO ni headers crudos:
 * tls/IP/requestId proceden de conexión/proxy explícitamente aprobados.
 */
export interface ContextoSolicitudGlobal {
  readonly requestId: string;
  readonly tlsVerificado: boolean;
  readonly origen: string | null;
  readonly fetchSite: string | null;
  readonly origenRedConfiable: string;
  /** Evidencia interna del adaptador: GET fetch con Metadata, TLS y autoridad
   * comprobados. Nunca copiar de headers/body. Solo habilita preauth SIN autoridad;
   * no sustituye Origin en iniciar/MFA/salir ni autentica ninguna lectura. */
  readonly origenGetVerificado?: string;
}
export interface CredencialSesionGlobal {
  readonly clase: 'SESION_OPACA_OPERACION';
  readonly identificador: string;
}
export interface DependenciasSeguridadGlobal {
  readonly unidad: UnidadSeguridadOperacionGlobal;
  readonly primitivas: PrimitivasOperacionGlobal;
  readonly password: Pick<PasswordHasher, 'comparar'>;
  readonly totp: VerificadorTotpGlobal;
  readonly politica: PoliticaSeguridadOperacionGlobal;
  readonly autoridadRevocacion: AutoridadRevocacionGlobal;
  readonly actividad: ActividadExplicitaGlobal;
  readonly admision?: AdmisionAuthGlobal;
  /** Hash dummy bcrypt12 ya custodiado por servidor; no se provisiona aquí. */
  readonly dummyPasswordHash?: string;
}
type Identidad = { operador: RegistroOperadorGlobal; concesion: RegistroConcesionGlobal; factor: RegistroFactorTotp };
type EstadoDiario = {
  actor: EventoAuditoriaOperacionGlobal['actor'];
  actoCli: EventoAuditoriaOperacionGlobal['actoCli'];
};
type Operacion = EventoAuditoriaOperacionGlobal['operacion'];
type Resultado<T> = { ok: true; valor: T } | { ok: false; error: ErrorSeguridadGlobal };

/** Cálculo puro compartido por cuotas: no reserva/persistencia, no reloj host.
 * Un rechazo conserva timestamps; el adaptador solo persiste si retry=null. */
export function evaluarCuotaGlobal(eventos: readonly Date[], ahora: Date, periodoMs: number, maximo: number) {
  const t = ahora.getTime();
  if (!Number.isSafeInteger(t) || t < 0 || !Number.isSafeInteger(periodoMs) || periodoMs < 1 || !Number.isSafeInteger(maximo) || maximo < 1
    || eventos.some(e => !Number.isSafeInteger(e.getTime()) || e.getTime() < 0 || e.getTime() > t)) throw new ErrorSeguridadGlobal(503);
  const vigentes = eventos.filter(e => e.getTime() > t - periodoMs);
  return { vigentes, retryAfter: vigentes.length < maximo ? null : Math.max(1, Math.ceil((Math.min(...vigentes.map(e => e.getTime())) + periodoMs - t) / 1000)) };
}

/** Casos de uso puros respecto a Nest/HTTP/BD: ninguna composición ni provider.
 * Reglas ejecutables + contratos transaccionales; NO seguridad real acreditada.
 */
export class SeguridadOperacionGlobal {
  constructor(private readonly d: DependenciasSeguridadGlobal) {
    // No candidato de topología implícito ni defaults para parámetros propuestos.
    try {
      const p = d.politica;
      for (const [puerto, metodos] of [
        [d.unidad, ['ejecutar']], [d.primitivas, ['generarOpaco256', 'resumir', 'coincide', 'reservarSellados', 'resumenesConocidos', 'protegerSincronizador', 'recuperarSincronizador']],
        [d.password, ['comparar']], [d.totp, ['pasosCoincidentes']], [d.autoridadRevocacion, ['verificar']], [d.actividad, ['verificar']],
      ] as const) {
        if (!puerto || metodos.some(m => typeof (puerto as unknown as Record<string, unknown>)[m] !== 'function')) throw new Error();
      }
      const url = new URL(p.origenExactoHttps);
      if (url.protocol !== 'https:' || url.origin !== p.origenExactoHttps || url.username || url.password) throw new Error();
      if (!p.referencia || !Number.isInteger(p.maxLongitudCsrf) || p.maxLongitudCsrf < 32 || p.maxLongitudCsrf > 4096
        || !Number.isInteger(p.maxLongitudEntrada) || p.maxLongitudEntrada < 32 || p.maxLongitudEntrada > 16384
        || p.agregacionFallos !== 'COMPARTIDA' || p.intentoDesafio !== 'SOLO_FALLO'
        || !Number.isSafeInteger(p.bootstrap.porOrigen) || p.bootstrap.porOrigen < 1
        || !Number.isSafeInteger(p.bootstrap.porContexto) || p.bootstrap.porContexto < 1
        || !Number.isSafeInteger(p.bootstrap.periodoMs) || p.bootstrap.periodoMs < 1
        || typeof p.eventosEnVentana !== 'function' || typeof p.seleccionarPaso !== 'function') throw new Error();
      let anterior = 0;
      for (let i = 1; i <= 5; i++) {
        const atraso = p.atrasoFalloMs(i);
        if (!Number.isFinite(atraso) || atraso !== 1000 * 2 ** (i - 1) || atraso < anterior) throw new Error();
        anterior = atraso;
      }
    } catch { throw new ErrorSeguridadGlobal(503); }
  }

  /** Representa bootstrap ratificado; NO ruta/cookie emitida ni sesión/grant. */
  prepararPreauth(c: ContextoSolicitudGlobal, contextoAnterior?: string) {
    return this.operar('PREAUTH', c, 401, null, async (tx, _diario, permiso) => {
      this.exigirNavegador(c, true);
      const ahora = await this.ahora(tx);
      if (contextoAnterior !== undefined) {
        if (!tokenGlobalCanonico(contextoAnterior)) throw new ErrorSeguridadGlobal(401, undefined, true);
        const coincidencias: RegistroContextoTemporalGlobal[] = [];
        for (const r of await this.d.primitivas.resumenesConocidos(contextoAnterior, 'PREAUTH')) {
          const fila = await tx.sesiones.obtenerContexto(r);
          if (fila && !coincidencias.some(c => c.referenciaInterna === fila.referenciaInterna)) coincidencias.push(fila);
        }
        if (coincidencias.length > 1) throw new ErrorSeguridadGlobal(503);
        const fila = coincidencias[0];
        if (!fila || fila.clase !== 'PREAUTH') throw new ErrorSeguridadGlobal(401, undefined, true);
        if (fila.consumidoEn !== null) {
          if (!tx.sesiones.obtenerDesafioDeContexto) throw new ErrorSeguridadGlobal(503);
          const hijo = await tx.sesiones.obtenerDesafioDeContexto(fila.referenciaInterna);
          const vivo = hijo && hijo.consumidoEn === null && hijo.intentos < 5 && hijo.creadoEn <= ahora && ahora < hijo.expiraEn;
          throw new ErrorSeguridadGlobal(401, undefined, !vivo);
        }
        try { this.exigirTemporal(fila, ahora); } catch { throw new ErrorSeguridadGlobal(401, undefined, true); }
        if (!fila.csrfProtegido) throw new ErrorSeguridadGlobal(503);
        const csrf = await this.d.primitivas.recuperarSincronizador(fila.csrfProtegido, this.vinculoTemporal(fila));
        if (!fila.csrfResumen || !await this.d.primitivas.coincide(csrf, fila.csrfResumen, 'CSRF')) throw new ErrorSeguridadGlobal(503);
        this.exigirTemporal(fila, await this.ahora(tx));
        return { valor: entregaControlada({ autenticada: false as const, expiraEn: fila.expiraEn.toISOString() }, { preauth: contextoAnterior, csrf }) };
      }
      const preauth = await this.opaco();
      const csrf = await this.opaco();
      const referenciaInterna = this.d.admision?.referenciaEmision?.(c) ?? await this.opaco();
      await this.d.admision!.reservarEmision(tx, referenciaInterna, c.origenRedConfiable);
      const tiempos = this.d.admision?.tiemposEmision?.(c);
      const registro: RegistroContextoTemporalGlobal = {
        referenciaInterna, clase: 'PREAUTH', versionVinculoCsrf: 1,
        identificadorResumen: await this.resumen(preauth, 'PREAUTH'), csrfResumen: await this.resumen(csrf, 'CSRF'),
        creadoEn: tiempos?.creadoEn ?? ahora, expiraEn: tiempos?.expiraEn ?? new Date(ahora.getTime() + 300000), consumidoEn: null, intentos: 0,
      };
      await tx.sesiones.guardarPreauth({ ...registro, csrfProtegido: await this.d.primitivas.protegerSincronizador(csrf, this.vinculoTemporal(registro), permiso!) });
      return { valor: entregaControlada({ autenticada: false as const, expiraEn: registro.expiraEn.toISOString() }, { preauth, csrf }) };
    }, contextoAnterior === undefined ? 'PREAUTH' : undefined);
  }

  iniciarPassword(c: ContextoSolicitudGlobal, preauth: string, csrf: string, entrada: { identificador: string; contrasena: string }) {
    return this.operar('INICIO', c, 202, null, async (tx, diario, permiso) => {
      this.exigirNavegador(c);
      const ahora = await this.ahora(tx);
      const contexto = await this.preauth(tx, preauth, ahora);
      await this.exigirCsrf(csrf, contexto.csrfResumen);
      this.clavesExactas(entrada, ['identificador', 'contrasena']);
      if (!identificadorGlobalValido(entrada.identificador) || !passwordGlobalValido(entrada.contrasena)) throw new ErrorSeguridadGlobal(400);
      const operador = await tx.operadores.buscarPorIdentificador(entrada.identificador);
      const claves = await this.clavesFallos(operador?.referencia ?? null, c);
      await this.verificarPresupuestos(tx, claves, ahora);
      const hashOperadorValido = operador && /^\$2[aby]\$12\$/.test(operador.passwordHash);
      const hash = hashOperadorValido ? operador.passwordHash : this.d.dummyPasswordHash;
      if (!hash || !/^\$2[aby]\$12\$/.test(hash)) throw new ErrorSeguridadGlobal(503);
      // No se afirma eliminar diferencias de timing/enumeración 202/401.
      const coincidePassword = await this.d.password.comparar(entrada.contrasena, hash);
      const passwordCorrecto = operador && hashOperadorValido && coincidePassword;
      let identidad: Identidad | null = null;
      if (passwordCorrecto) identidad = await this.identidadElegible(tx, operador.referencia, ahora);
      if (!identidad) {
        await this.registrarFallos(tx, claves, await this.ahora(tx));
        throw new ErrorSeguridadGlobal(401);
      }
      // Relectura tras comparación asíncrona: una revocación/versionado no se hereda.
      const final = await this.ahora(tx);
      const vigente = await this.identidadElegible(tx, identidad.operador.referencia, final);
      if (!vigente || vigente.operador.credencialVersion !== operador!.credencialVersion) throw new ErrorSeguridadGlobal(401);
      this.exigirTemporal(contexto, final);
      const desafioId = await this.opaco();
      const sincronizador = await this.opaco();
      const desafio: RegistroDesafioMfaGlobal = {
        referenciaInterna: await this.opaco(), clase: 'DESAFIO_MFA', versionVinculoCsrf: 1, contextoReferencia: contexto.referenciaInterna,
        navegadorResumen: contexto.identificadorResumen!, operadorReferencia: vigente.operador.referencia,
        credencialVersion: vigente.operador.credencialVersion, factorVersion: vigente.factor.version,
        concesionReferencia: vigente.concesion.concesionReferencia, concesionVersion: vigente.concesion.version,
        identificadorResumen: await this.resumen(desafioId, 'DESAFIO'), csrfResumen: await this.resumen(sincronizador, 'CSRF'),
        creadoEn: final, expiraEn: new Date(final.getTime() + 300000), consumidoEn: null, intentos: 0,
      };
      const protegido = { ...desafio, csrfProtegido: await this.d.primitivas.protegerSincronizador(sincronizador, this.vinculoTemporal(desafio), permiso!) };
      if (!await this.d.admision!.transicionarDesafio(tx, contexto.referenciaInterna, protegido)) throw new ErrorSeguridadGlobal(401);
      diario.actor = { operadorReferencia: vigente.operador.referencia };
      return { valor: entregaControlada({ desafioId, expiraEn: desafio.expiraEn.toISOString(), metodoMfa: 'TOTP' as const, opcionesMfa: {} }, { csrf: sincronizador }) };
    }, 'DESAFIO_MFA');
  }

  verificarMfa(c: ContextoSolicitudGlobal, navegador: string, csrf: string, entrada: { desafioId: string; respuestaMfa: string }, sesionAnterior?: CredencialSesionGlobal) {
    return this.operar('MFA', c, 200, null, async (tx, diario, permiso) => {
      this.exigirNavegador(c);
      this.clavesExactas(entrada, ['desafioId', 'respuestaMfa']);
      if (!tokenGlobalCanonico(entrada.desafioId)) throw new ErrorSeguridadGlobal(400);
      if (!tokenGlobalCanonico(navegador)) throw new ErrorSeguridadGlobal(403);
      const ahora = await this.ahora(tx);
      const desafio = await this.resolverOpaco(entrada.desafioId, 'DESAFIO', r => tx.sesiones.obtenerDesafio(r));
      if (!desafio) throw new ErrorSeguridadGlobal(401);
      this.exigirTemporal(desafio, ahora);
      if (desafio.clase !== 'DESAFIO_MFA' || !await this.d.primitivas.coincide(navegador, desafio.navegadorResumen, 'PREAUTH')) throw new ErrorSeguridadGlobal(403);
      await this.exigirCsrf(csrf, desafio.csrfResumen);
      if (!mfaGlobalValido(entrada.respuestaMfa)) throw new ErrorSeguridadGlobal(400);
      if (desafio.intentos >= 5) throw new ErrorSeguridadGlobal(401);
      const identidad = await this.identidadElegible(tx, desafio.operadorReferencia, ahora);
      if (!identidad || !this.versionesDesafio(desafio, identidad)) throw new ErrorSeguridadGlobal(401);
      const claves = await this.clavesFallos(identidad.operador.referencia, c);
      await this.verificarPresupuestos(tx, claves, ahora);
      diario.actor = { operadorReferencia: identidad.operador.referencia };
      const candidatos = await this.d.totp.pasosCoincidentes({ factor: identidad.factor, codigo: entrada.respuestaMfa, ahora, digitos: 6, pasoSegundos: 30, ventanaPasos: 1 });
      const pasoActual = Math.floor(ahora.getTime() / 30000);
      const marca = identidad.factor.ultimoPasoAceptado;
      const admisibles = candidatos.filter(p => Number.isSafeInteger(p) && p >= 0 && Math.abs(p - pasoActual) <= 1 && (marca === null || p > marca));
      const paso = admisibles.length ? Math.max(...admisibles) : null;
      if (paso === null) {
        await this.contarIntento(tx, desafio);
        await this.registrarFallos(tx, claves, await this.ahora(tx));
        throw new ErrorSeguridadGlobal(401);
      }
      const final = await this.ahora(tx);
      this.exigirTemporal(desafio, final);
      if (Math.abs(paso - Math.floor(final.getTime() / 30000)) > 1) throw new ErrorSeguridadGlobal(401);
      const vigente = await this.identidadElegible(tx, desafio.operadorReferencia, final);
      if (!vigente || !this.versionesDesafio(desafio, vigente) || vigente.factor.ultimoPasoAceptado !== marca) throw new ErrorSeguridadGlobal(401);
      // Rotación SOLO desde credencial opaca del canal, nunca referencia enviada.
      let anterior: string | null = null;
      if (sesionAnterior) {
        this.exigirCredencial(sesionAnterior);
        const registro = await this.resolverOpaco(sesionAnterior.identificador, 'SESION', r => tx.sesiones.buscarPorResumen(r));
        if (!registro || registro.audiencia !== 'samproject-operacion' || registro.operadorReferencia !== vigente.operador.referencia
          || registro.revocadaEn || registro.invalidadaEn) throw new ErrorSeguridadGlobal(401);
        anterior = registro.referenciaInterna;
      }
      const identificador = await this.opaco();
      const sincronizador = await this.opaco();
      const referenciaSesion = await this.opaco();
      const vinculo: VinculoCsrfGlobal = { clase: 'SESION', referenciaInterna: referenciaSesion, versionEstado: 1, creadoMs: final.getTime(), expiraMs: final.getTime() + 3600000 };
      const sesion: RegistroSesionGlobal = {
        audiencia: 'samproject-operacion', referenciaInterna: referenciaSesion, versionVinculoCsrf: 1, operadorReferencia: vigente.operador.referencia,
        concesionReferencia: vigente.concesion.concesionReferencia, version: 1, mfaVerificada: true,
        credencialVersion: vigente.operador.credencialVersion, factorVersion: vigente.factor.version, concesionVersion: vigente.concesion.version,
        creadaEn: final, ultimaActividadValidaEn: final, expiraAbsolutaEn: new Date(final.getTime() + 3600000),
        revocadaEn: null, invalidadaEn: null, identificadorResumen: await this.resumen(identificador, 'SESION'),
        csrfResumen: await this.resumen(sincronizador, 'CSRF'), csrfProtegido: await this.d.primitivas.protegerSincronizador(sincronizador, vinculo, permiso!),
      };
      const auditoria = this.evento('MFA', diario, c, final, 200, null);
      const confirmado = await tx.sesiones.confirmarMfaYRotarAtomico({ contextoReferencia: desafio.contextoReferencia, desafioReferencia: desafio.referenciaInterna,
        pasoTotpVerificado: paso, marcaAnterior: marca, nuevaSesion: sesion, sesionAnteriorReferencia: anterior, requestId: c.requestId, auditoria });
      if (confirmado !== 'CONFIRMADA') throw new ErrorSeguridadGlobal(401);
      return { auditada: true, valor: entregaControlada({ operador: this.proyeccion(vigente), expiraEn: this.expiracion(sesion).toISOString() }, { sesion: identificador }) };
    }, 'SESION');
  }

  validarSesion(c: ContextoSolicitudGlobal, credencial: CredencialSesionGlobal) {
    return this.operar('SESION', c, 200, null, async (tx, diario) => {
      const { sesion, identidad } = await this.sesionVigente(tx, credencial);
      diario.actor = { operadorReferencia: identidad.operador.referencia };
      if (!sesion.csrfProtegido) throw new ErrorSeguridadGlobal(503);
      if (!sesion.versionVinculoCsrf) throw new ErrorSeguridadGlobal(503);
      const csrfToken = await this.d.primitivas.recuperarSincronizador(sesion.csrfProtegido, { clase: 'SESION', referenciaInterna: sesion.referenciaInterna,
        versionEstado: sesion.versionVinculoCsrf, creadoMs: sesion.creadaEn.getTime(), expiraMs: sesion.expiraAbsolutaEn.getTime() });
      if (!sesion.csrfResumen || !await this.d.primitivas.coincide(csrfToken, sesion.csrfResumen, 'CSRF')) throw new ErrorSeguridadGlobal(503);
      await this.sesionVigente(tx, credencial); // reloj/autoridad tras descifrado, sin refresh
      return { valor: { operador: this.proyeccion(identidad), expiraEn: this.expiracion(sesion).toISOString(), mfaVerificada: true as const, csrfToken },
        antesDeEntrega: async () => { await this.sesionVigente(tx, credencial); } };
    });
  }

  /** Autoriza y revalida antes de devolver CADA página. El callback es un puerto
   * servidor confiable de SOLO lectura/minimización, NO código enviado por cliente.
   * No devuelve un grant cacheable ni puede entregar datos desde dentro del callback.
   */
  autorizarLectura<T>(c: ContextoSolicitudGlobal, credencial: CredencialSesionGlobal, capacidad: CapacidadOperacionGlobal,
    leer: (operador: OperadorGlobal, vinculo: VinculoLecturaGlobal) => Promise<T>, referenciaAccionServidor: string | null = null): Promise<T> {
    return this.operar('LECTURA', c, 200, capacidad, async (tx, diario) => {
      const inicial = await this.sesionVigente(tx, credencial);
      diario.actor = { operadorReferencia: inicial.identidad.operador.referencia };
      this.exigirCapacidad(inicial.identidad, capacidad);
      await this.consumirCuota(tx, await this.resumen(inicial.identidad.operador.referencia, 'LECTURAS'), 'LECTURAS_OPERADOR', 50, 60000, await this.ahora(tx));
      const valor = await leer(this.proyeccion(inicial.identidad), Object.freeze({
        operadorReferencia: inicial.identidad.operador.referencia, sesionReferencia: inicial.sesion.referenciaInterna,
      }));
      const final = await this.sesionVigente(tx, credencial);
      this.exigirCapacidad(final.identidad, capacidad);
      // Evidencia de actividad jamás inferida de que sea GET o un header cliente.
      if (referenciaAccionServidor !== null && await this.d.actividad.verificar(referenciaAccionServidor, c.requestId)) {
        await this.sesionVigente(tx, credencial);
        if (!await tx.sesiones.registrarActividadValidaAtomica(final.sesion.referenciaInterna, final.sesion.version)) throw new ErrorSeguridadGlobal(503);
      }
      return { valor, antesDeEntrega: async () => {
        const entrega = await this.sesionVigente(tx, credencial);
        this.exigirCapacidad(entrega.identidad, capacidad);
      } };
    });
  }

  salir(c: ContextoSolicitudGlobal, credencial: CredencialSesionGlobal, csrf: string): Promise<void> {
    return this.operar('LOGOUT', c, 204, null, async (tx, diario) => {
      this.exigirNavegador(c);
      const { sesion, identidad } = await this.sesionVigente(tx, credencial);
      diario.actor = { operadorReferencia: identidad.operador.referencia };
      await this.exigirCsrf(csrf, sesion.csrfResumen);
      await this.sesionVigente(tx, credencial);
      await tx.sesiones.invalidarAtomico({ sesionReferencia: sesion.referenciaInterna }, c.requestId, this.evento('LOGOUT', diario, c, await this.ahora(tx), 204, null));
      return { auditada: true, valor: undefined };
    });
  }

  /** Solo acto administrativo inyectado independiente; no recuperación/CLI/HTTP. */
  revocar(c: ContextoSolicitudGlobal, actoReferencia: string, operadorReferencia: string): Promise<void> {
    return this.operar('REVOCACION', c, 204, null, async (tx, diario) => {
      this.textoAcotado(actoReferencia);
      this.textoAcotado(operadorReferencia);
      const autoridad = await this.d.autoridadRevocacion.verificar(actoReferencia, operadorReferencia, c.requestId);
      if (!autoridad) throw new ErrorSeguridadGlobal(403);
      diario.actoCli = { actoReferencia: autoridad.actoReferencia, autorizacionReferencia: autoridad.autorizacionReferencia, ejecutorReferencia: autoridad.ejecutorReferencia };
      await tx.sesiones.invalidarAtomico({ operadorReferencia }, c.requestId, this.evento('REVOCACION', diario, c, await this.ahora(tx), 204, null));
      return { auditada: true, valor: undefined };
    });
  }

  private async operar<T>(operacion: Operacion, c: ContextoSolicitudGlobal, exito: EventoAuditoriaOperacionGlobal['codigo'], capacidad: CapacidadOperacionGlobal | null,
    trabajo: (tx: TransaccionSeguridadGlobal, diario: EstadoDiario, permiso?: PermisoSelladoGlobal) => Promise<{ valor: T; auditada?: boolean; antesDeEntrega?: () => Promise<void> }>, dominio?: DominioAeadGlobal): Promise<T> {
    try {
      // Contexto técnico del servidor, nunca copiar requestId arbitrario de cliente.
      if (!c || !/^[A-Za-z0-9_-]{1,96}$/.test(c.requestId) || !c.origenRedConfiable || c.origenRedConfiable.length > 256) throw new ErrorSeguridadGlobal(503);
      if (!this.d.admision) throw new ErrorSeguridadGlobal(503);
      await this.d.admision.admitirSolicitud(c.requestId, c.origenRedConfiable, operacion === 'LECTURA', c);
      await this.d.admision.prepararOperacion?.(c, dominio);
      // Reserva confirmada fuera de T2; se quema aunque validación/T2 aborte.
      const permiso = dominio ? await this.d.primitivas.reservarSellados(dominio, 1) : undefined;
      const estado: EstadoDiario = { actor: { preauthReferenciaNoReversible: await this.opaco() }, actoCli: null };
      const resultado = await this.d.unidad.ejecutar<Resultado<T>>(async tx => {
        try {
          if (c.tlsVerificado !== true) throw new ErrorSeguridadGlobal(403);
          const respuesta = await trabajo(tx, estado, permiso);
          if (!respuesta.auditada) await tx.auditoria.anexar(this.evento(operacion, estado, c, await this.ahora(tx), exito, capacidad));
          await respuesta.antesDeEntrega?.();
          return { ok: true, valor: respuesta.valor };
        } catch (error) {
          // Rechazos se confirman con contadores/diario. Fallos de dependencia
          // abortan la unidad; nunca convertir excepción de proveedor en autoridad.
          if (!(error instanceof ErrorSeguridadGlobal) || error.codigo === 503) throw error;
          await tx.auditoria.anexar(this.evento(operacion, estado, c, await this.ahora(tx), error.codigo, capacidad));
          return { ok: false, error };
        }
      }, permiso);
      if (!resultado.ok) throw resultado.error;
      return resultado.valor;
    } catch (error) {
      if (error instanceof ErrorSeguridadGlobal && error.codigo !== 503) throw error;
      // No segunda TX/error-write por503. El gate incierto pertenece a la UOW;
      // cobertura pre-core y agregado NO se sustituyen con este catch.
      throw new ErrorSeguridadGlobal(503);
    } finally {
      // Una referencia servidor puede entrar de nuevo por el fallback de /sesion:
      // libera vuelo, no su idempotencia ni su ocurrencia durable de solicitud.
      if (c) await this.d.admision?.finalizarSolicitud?.(c);
    }
  }

  private evento(operacion: Operacion, d: EstadoDiario, c: ContextoSolicitudGlobal, ahora: Date, codigo: EventoAuditoriaOperacionGlobal['codigo'], capacidad: CapacidadOperacionGlobal | null): EventoAuditoriaOperacionGlobal {
    // Capacidad ajena nunca se copia al diario, aunque se manipule TS en runtime.
    const permitida = CAPACIDADES_OPERACION_GLOBAL.includes(capacidad as CapacidadOperacionGlobal) ? capacidad : null;
    return { actor: d.actor, operacion, capacidad: permitida, ocurridoEn: ahora,
      ambito: { categoria: operacion !== 'LECTURA' ? 'AUTENTICACION' : capacidad === 'plataforma:salud:leer' ? 'SISTEMA'
        : capacidad === 'plataforma:usuarios:leer-mascarado' ? 'USUARIO' : capacidad === 'plataforma:espacios:leer-estructura' ? 'ESPACIO'
        : capacidad === 'plataforma:proyectos:leer-estructura' ? 'PROYECTO' : 'PLATAFORMA', referenciaOpaca: null },
      resultado: codigo < 400 ? 'ACEPTADO' : codigo === 503 ? 'NO_VERIFICABLE' : 'RECHAZADO', codigo, requestId: c.requestId, actoCli: d.actoCli };
  }
  private exigirNavegador(c: ContextoSolicitudGlobal, admitirGetVerificado = false) {
    if (admitirGetVerificado && c.origen === null && c.fetchSite === 'same-origin'
      && c.origenGetVerificado === this.d.politica.origenExactoHttps) return;
    if (c.origen !== this.d.politica.origenExactoHttps || c.fetchSite !== 'same-origin') throw new ErrorSeguridadGlobal(403);
  }
  private textoAcotado(valor: unknown): asserts valor is string {
    if (typeof valor !== 'string' || !valor.length || valor.length > this.d.politica.maxLongitudEntrada) throw new ErrorSeguridadGlobal(400);
  }
  private clavesExactas(valor: unknown, permitidas: readonly string[]) {
    if (!valor || typeof valor !== 'object' || Array.isArray(valor) || Object.getPrototypeOf(valor) !== Object.prototype
      || Reflect.ownKeys(valor).length !== permitidas.length || Reflect.ownKeys(valor).some(k => typeof k !== 'string' || !permitidas.includes(k))) throw new ErrorSeguridadGlobal(400);
  }
  private async opaco() {
    const valor = await this.d.primitivas.generarOpaco256();
    if (!tokenGlobalCanonico(valor)) throw new ErrorSeguridadGlobal(503);
    return valor;
  }
  private resumen(valor: string, proposito: PropositoResumenGlobal) { return this.d.primitivas.resumir(valor, proposito); }
  private async resolverOpaco<T extends { readonly referenciaInterna: string }>(valor: string, proposito: PropositoResumenGlobal, buscar: (r: ResumenSeguro) => Promise<T | null>): Promise<T | null> {
    const resumenes = await this.d.primitivas.resumenesConocidos(valor, proposito);
    if (resumenes.length < 1 || resumenes.length > 8) throw new ErrorSeguridadGlobal(503);
    let fila: T | null = null;
    for (const r of resumenes) {
      const encontrada = await buscar(r);
      if (encontrada && fila && encontrada.referenciaInterna !== fila.referenciaInterna) throw new ErrorSeguridadGlobal(503);
      if (encontrada) fila = encontrada;
    }
    return fila;
  }
  private async ahora(tx: TransaccionSeguridadGlobal) {
    const ahora = await tx.reloj.ahora();
    if (!(ahora instanceof Date) || !Number.isFinite(ahora.getTime()) || ahora.getTime() < 0) throw new ErrorSeguridadGlobal(503);
    return ahora;
  }
  private exigirTemporal(contexto: RegistroContextoTemporalGlobal, ahora: Date) {
    const t = ahora.getTime();
    if (contexto.consumidoEn !== null || !contexto.identificadorResumen || !contexto.csrfResumen || !Number.isFinite(contexto.creadoEn.getTime()) || !Number.isFinite(contexto.expiraEn.getTime())
      || !Number.isSafeInteger(contexto.intentos) || contexto.intentos < 0 || contexto.expiraEn <= contexto.creadoEn
      || t < contexto.creadoEn.getTime() || t >= Math.min(contexto.expiraEn.getTime(), contexto.creadoEn.getTime() + 300000)) throw new ErrorSeguridadGlobal(401);
  }
  private async preauth(tx: TransaccionSeguridadGlobal, valor: string, ahora: Date) {
    if (!tokenGlobalCanonico(valor)) throw new ErrorSeguridadGlobal(403);
    const encontrados: RegistroContextoTemporalGlobal[] = [];
    for (const r of await this.d.primitivas.resumenesConocidos(valor, 'PREAUTH')) {
      const fila = await tx.sesiones.obtenerContexto(r);
      if (fila && !encontrados.some(c => c.referenciaInterna === fila.referenciaInterna)) encontrados.push(fila);
    }
    if (encontrados.length > 1) throw new ErrorSeguridadGlobal(503);
    const contexto = encontrados[0];
    if (!contexto || contexto.clase !== 'PREAUTH') throw new ErrorSeguridadGlobal(403);
    try { this.exigirTemporal(contexto, ahora); } catch { throw new ErrorSeguridadGlobal(403); }
    return contexto;
  }
  private async exigirCsrf(valor: string, resumen: ResumenSeguro | null) {
    if (!csrfGlobalValido(valor) || !resumen || !await this.d.primitivas.coincide(valor, resumen, 'CSRF')) throw new ErrorSeguridadGlobal(403);
  }
  private vinculoTemporal(c: RegistroContextoTemporalGlobal): VinculoCsrfGlobal {
    if (c.clase === 'ENROLAMIENTO_CLI' || !Number.isSafeInteger(c.versionVinculoCsrf) || !c.versionVinculoCsrf) throw new ErrorSeguridadGlobal(503);
    return { clase: c.clase, referenciaInterna: c.referenciaInterna, versionEstado: c.versionVinculoCsrf, creadoMs: c.creadoEn.getTime(), expiraMs: c.expiraEn.getTime() };
  }
  private async identidadElegible(tx: TransaccionSeguridadGlobal, referencia: string, ahora: Date): Promise<Identidad | null> {
    const operador = await tx.operadores.buscarPorReferencia(referencia);
    const concesion = await tx.operadores.obtenerConcesion(referencia);
    const factor = await tx.operadores.obtenerFactor(referencia);
    if (factor && !(factor.ultimoPasoAceptado === null || Number.isSafeInteger(factor.ultimoPasoAceptado) && factor.ultimoPasoAceptado >= 0)) throw new ErrorSeguridadGlobal(503);
    if (!operador || !concesion || !factor || operador.revocadoEn !== null || concesion.revocadaEn !== null || factor.revocadoEn !== null || !factor.confirmadoEn || !factor.secreto
      || operador.referencia !== referencia || concesion.referencia !== referencia || factor.operadorReferencia !== referencia
      || !this.fechaVigente(operador.creadoEn, ahora) || !this.fechaVigente(concesion.concedidaEn, ahora)
      || !this.fechaVigente(concesion.revisadaEn, ahora) || !this.fechaVigente(factor.creadoEn, ahora) || !this.fechaVigente(factor.confirmadoEn, ahora)
      || !Number.isSafeInteger(operador.credencialVersion) || operador.credencialVersion < 1
      || !Number.isSafeInteger(concesion.version) || concesion.version < 1 || !Number.isSafeInteger(factor.version) || factor.version < 1
      || typeof concesion.concesionReferencia !== 'string' || !concesion.concesionReferencia
      || !(factor.ultimoPasoAceptado === null || Number.isSafeInteger(factor.ultimoPasoAceptado) && factor.ultimoPasoAceptado >= 0)
      || !Array.isArray(concesion.capacidades) || !concesion.capacidades.length || concesion.capacidades.some(c => !CAPACIDADES_OPERACION_GLOBAL.includes(c))) return null;
    return { operador, concesion, factor };
  }
  private versionesDesafio(d: RegistroDesafioMfaGlobal, i: Identidad) {
    return d.credencialVersion === i.operador.credencialVersion && d.factorVersion === i.factor.version && d.concesionReferencia === i.concesion.concesionReferencia && d.concesionVersion === i.concesion.version;
  }
  private proyeccion(i: Identidad): OperadorGlobal { return { referencia: i.operador.referencia, capacidades: [...i.concesion.capacidades] }; }
  private exigirCredencial(c: CredencialSesionGlobal) {
    if (!c || c.clase !== 'SESION_OPACA_OPERACION' || !tokenGlobalCanonico(c.identificador)
      || Object.keys(c).some(k => k !== 'clase' && k !== 'identificador')) throw new ErrorSeguridadGlobal(401);
  }
  private expiracion(s: RegistroSesionGlobal) { return new Date(Math.min(s.expiraAbsolutaEn.getTime(), s.creadaEn.getTime() + 3600000, s.ultimaActividadValidaEn.getTime() + 900000)); }
  private fechaVigente(fecha: Date, ahora: Date) { return Number.isFinite(fecha?.getTime()) && fecha.getTime() >= 0 && fecha <= ahora; }
  private async sesionVigente(tx: TransaccionSeguridadGlobal, credencial: CredencialSesionGlobal) {
    this.exigirCredencial(credencial);
    const sesion = await this.resolverOpaco(credencial.identificador, 'SESION', r => tx.sesiones.buscarPorResumen(r));
    const ahora = await this.ahora(tx);
    if (!sesion || sesion.audiencia !== 'samproject-operacion' || sesion.mfaVerificada !== true || sesion.revocadaEn !== null || sesion.invalidadaEn !== null || !sesion.identificadorResumen || !sesion.csrfResumen
      || !Number.isSafeInteger(sesion.version) || sesion.version < 1 || !this.fechaVigente(sesion.creadaEn, ahora) || !this.fechaVigente(sesion.ultimaActividadValidaEn, ahora)
      || sesion.ultimaActividadValidaEn < sesion.creadaEn || sesion.expiraAbsolutaEn <= sesion.creadaEn
      || !Number.isFinite(this.expiracion(sesion).getTime()) || ahora < sesion.creadaEn || ahora < sesion.ultimaActividadValidaEn || ahora.getTime() >= this.expiracion(sesion).getTime()) throw new ErrorSeguridadGlobal(401);
    const identidad = await this.identidadElegible(tx, sesion.operadorReferencia, ahora);
    if (!identidad || sesion.credencialVersion !== identidad.operador.credencialVersion || sesion.factorVersion !== identidad.factor.version || sesion.concesionVersion !== identidad.concesion.version || sesion.concesionReferencia !== identidad.concesion.concesionReferencia) throw new ErrorSeguridadGlobal(401);
    return { sesion, identidad };
  }
  private exigirCapacidad(i: Identidad, capacidad: CapacidadOperacionGlobal) {
    if (!CAPACIDADES_OPERACION_GLOBAL.includes(capacidad) || !i.concesion.capacidades.includes(capacidad)) throw new ErrorSeguridadGlobal(403);
  }
  private async clavesFallos(operadorReferencia: string | null, c: ContextoSolicitudGlobal) {
    const identificador = await this.d.primitivas.resumenesConocidos(JSON.stringify(['COMPARTIDA', operadorReferencia === null ? ['DESCONOCIDO'] : ['OPERADOR', operadorReferencia]]), 'IDENTIFICADOR');
    const origen = await this.d.primitivas.resumenesConocidos(JSON.stringify(['COMPARTIDA', c.origenRedConfiable]), 'ORIGEN_RED');
    if ([identificador, origen].some(r => r.length < 1 || r.length > 8)) throw new ErrorSeguridadGlobal(503);
    return [
      ...identificador.map(resumen => ({ resumen, clase: 'IDENTIFICADOR' as const })),
      ...origen.map(resumen => ({ resumen, clase: 'ORIGEN_RED' as const })),
    ];
  }
  private ventana(r: RegistroLimiteGlobal | null, ahora: Date, periodoMs: number): readonly Date[] {
    return evaluarCuotaGlobal(r?.ocurrenciasEn ?? [], ahora, periodoMs, Number.MAX_SAFE_INTEGER).vigentes;
  }
  private async verificarPresupuestos(tx: TransaccionSeguridadGlobal, claves: readonly { resumen: ResumenSeguro; clase: RegistroLimiteGlobal['clase'] }[], ahora: Date) {
    for (const clave of claves) {
      const r = await tx.sesiones.obtenerLimite(clave.resumen, clave.clase);
      const eventos = this.ventana(r, ahora, 900000);
      const ultimo = eventos.length ? Math.max(...eventos.map(e => e.getTime())) : null;
      const atraso = eventos.length ? this.d.politica.atrasoFalloMs(Math.min(5, eventos.length)) : 0;
      const desbloqueo = eventos.length >= 5 ? Math.min(...eventos.map(e => e.getTime())) + 900000 : ultimo === null ? 0 : ultimo + atraso;
      if (ahora.getTime() < desbloqueo || eventos.length >= 5) throw new ErrorSeguridadGlobal(429, Math.max(1, Math.ceil((desbloqueo - ahora.getTime()) / 1000)));
    }
  }
  private async registrarFallos(tx: TransaccionSeguridadGlobal, claves: readonly { resumen: ResumenSeguro; clase: RegistroLimiteGlobal['clase'] }[], ahora: Date) {
    for (const clave of claves) {
      const r = await tx.sesiones.obtenerLimite(clave.resumen, clave.clase);
      const registro: RegistroLimiteGlobal = { sujetoResumen: clave.resumen, clase: clave.clase, ocurrenciasEn: [...this.ventana(r, ahora, 900000), ahora], version: (r?.version ?? 0) + 1 };
      if (!await tx.sesiones.registrarLimiteAtomico(registro, r?.version ?? null)) throw new ErrorSeguridadGlobal(503);
    }
  }
  private async consumirCuota(tx: TransaccionSeguridadGlobal, resumen: ResumenSeguro, clase: RegistroLimiteGlobal['clase'], maximo: number, periodoMs: number, ahora: Date) {
    const r = await tx.sesiones.obtenerLimite(resumen, clase);
    const eventos = this.ventana(r, ahora, periodoMs);
    if (eventos.length >= maximo) throw new ErrorSeguridadGlobal(429, Math.max(1, Math.ceil((Math.min(...eventos.map(f => f.getTime())) + periodoMs - ahora.getTime()) / 1000)));
    if (!await tx.sesiones.registrarLimiteAtomico({ sujetoResumen: resumen, clase, ocurrenciasEn: [...eventos, ahora], version: (r?.version ?? 0) + 1 }, r?.version ?? null)) throw new ErrorSeguridadGlobal(503);
  }
  private async contarIntento(tx: TransaccionSeguridadGlobal, desafio: RegistroDesafioMfaGlobal) {
    if (!await tx.sesiones.registrarIntentoDesafioAtomico(desafio.referenciaInterna, desafio.intentos)) throw new ErrorSeguridadGlobal(503);
  }
}
