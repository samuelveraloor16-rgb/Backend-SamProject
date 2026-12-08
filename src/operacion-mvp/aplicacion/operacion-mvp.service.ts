import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import * as bcrypt from 'bcrypt';
import { PERSISTENCIA_OPERACION, type PersistenciaOperacion } from '../dominio/persistencia-operacion.port';
import { cargarConfiguracionOperacion, type ConfiguracionOperacionMvp } from '../infraestructura/configuracion';
import { cargarClavesOperacion, type ClavesOperacionMvp } from '../infraestructura/claves';
import {
  aadCanonica,
  cifrarAead,
  codigoTotp,
  compararConstante,
  descifrarAead,
  generarOpaco256,
  hash256,
  hmac256Hex,
  pasosCoincidentes,
} from '../infraestructura/criptografia';
import { ConflictoMarcaOperacion, ErrorOperacion } from '../dominio/errores';
import { evaluarLimite, csrfValido, identificadorValido, mfaValido, passwordLoginValido, tokenCanonico } from '../dominio/validacion';
import {
  CAPACIDADES_OPERACION_MVP,
  type CapacidadOperacionMvp,
  type ContextoSolicitudOperacion,
  type SesionValidadaOperacion,
} from '../dominio/tipos';

/* eslint-disable @typescript-eslint/no-explicit-any */

export const COOKIE_PREAUTH_OPERACION = '__Host-samproject-preauth';
export const COOKIE_SESION_OPERACION = '__Host-samproject-operacion';

const CATEGORIA_AUTENTICACION = 'AUTENTICACION';
const CATEGORIA_AUTORIZACION = 'AUTORIZACION';
const CATEGORIA_SESION = 'SESION';
const CATEGORIA_ADMINISTRACION = 'ADMINISTRACION';

export type ResultadoBootstrap =
  | { readonly tipo: 'sesion'; readonly cuerpo: unknown; readonly expiraEn: Date }
  | { readonly tipo: 'preauth'; readonly preauth: string; readonly csrf: string; readonly expiraEn: Date }
  | { readonly tipo: 'sin-emision' };

export interface ResultadoInicio {
  readonly cuerpo: unknown;
  readonly csrf: string;
  readonly preauthExpiracion: Date;
}

export interface ResultadoMfa {
  readonly cuerpo: unknown;
  readonly sesion: string;
  readonly csrf: string;
  readonly expiraEn: Date;
}

export interface ActorAuditoria {
  readonly operadorId: string | null;
  readonly sesionId?: string | null;
}

@Injectable()
export class OperacionMvpService {
  readonly config: ConfiguracionOperacionMvp;
  private readonly claves: ClavesOperacionMvp;
  private dummyHash: string | null = null;
  private readonly unidad = new AsyncLocalStorage<{ tx: any; ahora: Date }>();

  constructor(@Inject(PERSISTENCIA_OPERACION) private readonly prismaSvc: PersistenciaOperacion) {
    this.config = cargarConfiguracionOperacion();
    this.claves = cargarClavesOperacion(this.config.directorioClaves);
  }

  private get prisma(): any {
    const tx = this.unidad.getStore()?.tx;
    if (!tx) return this.prismaSvc.prisma;
    return new Proxy(tx, { get: (target, key) => key === '$transaction'
      ? async (fn: (t: any) => Promise<any>) => {
        await target.$executeRawUnsafe('SAVEPOINT operacion_interna');
        try { const r = await fn(target); await target.$executeRawUnsafe('RELEASE SAVEPOINT operacion_interna'); return r; }
        catch (e) { await target.$executeRawUnsafe('ROLLBACK TO SAVEPOINT operacion_interna'); throw e; }
      } : target[key] });
  }

  private ahora(): Date { return this.unidad.getStore()!.ahora; }

  private async reloj(): Promise<Date> {
    const rows = await this.prisma.$queryRawUnsafe('SELECT (extract(epoch FROM clock_timestamp())*1000)::bigint::text AS ms');
    const ahora = new Date(Number(rows[0].ms));
    this.unidad.getStore()!.ahora = ahora;
    return ahora;
  }

  /** Orden HTTP: cuota global -> operador. CLI toma únicamente el mismo operador. */
  private async anclarOperador(id: string): Promise<void> {
    await this.prisma.$queryRawUnsafe('SELECT id FROM operadores_global_mvp WHERE id = $1 FOR UPDATE', id);
    await this.reloj();
  }

  private async cuota(clave: string, politica: string, maximo: number, ventanaMs: number): Promise<void> {
    const tx = this.prisma;
    const ahora = this.ahora();
    // Políticas técnicas se separan por dominio HMAC dentro del formato ya aplicado.
    // Dos segmentos finitos permiten120 sin exceder el CHECK64 existente.
    const segmentos: Array<{ id: string; fechas: Date[] }> = [];
    for (let i=0; i<Math.ceil(maximo/64); i++) {
      const tecnica = hmac256Hex(this.claves.pseudonimo, `${politica}:${clave}:${i}`);
      const fila = await tx.limiteIntentosMvp.upsert({ where: { claveTecnica_politica: { claveTecnica: tecnica, politica: 'AUTH_IP' } }, create: { id: randomUUID(), claveTecnica: tecnica, politica: 'AUTH_IP', ocurrencias: [] }, update: {} });
      await tx.$queryRawUnsafe('SELECT id FROM limites_intentos_mvp WHERE id=$1 FOR UPDATE',fila.id);
      const actual = await tx.limiteIntentosMvp.findUnique({ where: { id: fila.id } });
      segmentos.push({id:fila.id, fechas:actual.ocurrencias.filter((d:Date)=>d.getTime()>ahora.getTime()-ventanaMs)});
    }
    const todas=segmentos.flatMap(s=>s.fechas);
    if(todas.length>=maximo) throw ErrorOperacion.limite(Math.max(1,Math.ceil((Math.min(...todas.map(d=>d.getTime()))+ventanaMs-ahora.getTime())/1000)));
    const elegido=segmentos.find(s=>s.fechas.length<64)!;
    for(const s of segmentos) await tx.limiteIntentosMvp.update({where:{id:s.id},data:{ocurrencias:s===elegido?[...s.fechas,ahora]:s.fechas,actualizadoEn:ahora}});
  }

  private async ejecutar<T>(ctx: ContextoSolicitudOperacion, operacion: string, fn: () => Promise<T>): Promise<T> {
    if (this.unidad.getStore()) return fn();
    const resultado = await this.prismaSvc.prisma.$transaction(async (tx: any) => {
      return this.unidad.run({ tx, ahora: new Date(0) }, async () => {
        await this.reloj();
        // Contador global es la primera ancla convencional; evita races entre cuotas finitas.
        await tx.$executeRawUnsafe("INSERT INTO limites_intentos_mvp(id,clave_tecnica,politica) VALUES ('ancla-tecnica-mvp','global','AUTH_IP') ON CONFLICT DO NOTHING");
        await tx.$queryRawUnsafe("SELECT id FROM limites_intentos_mvp WHERE id='ancla-tecnica-mvp' FOR UPDATE");
        await tx.$executeRawUnsafe("DELETE FROM limites_intentos_mvp WHERE id<>'ancla-tecnica-mvp' AND actualizado_en < clock_timestamp()-interval '15 minutes'");
        await this.reloj();
        try {
          await this.cuota('GLOBAL', 'TECNICA_GLOBAL', 120, 60000);
          await this.cuota(ctx.ip, 'TECNICA_IP', 30, 60000);
          const valor = await fn();
          await this.auditar(tx, 'SOLICITUD_TECNICA', operacion, CATEGORIA_AUTENTICACION, 'PERMITIDO', ctx.requestId, { operadorId: null });
          return { valor };
        } catch (e) {
          if (!(e instanceof ErrorOperacion) || e.statusCode >= 500) throw e;
          await this.auditar(tx, 'SOLICITUD_TECNICA', operacion, CATEGORIA_AUTENTICACION, 'RECHAZADO', ctx.requestId, { operadorId: null });
          return { error: e };
        }
      });
    }, { timeout: 15000 }).catch((e: unknown) => {
      if (e instanceof ErrorOperacion) throw e;
      throw ErrorOperacion.noDisponible();
    });
    if ('error' in resultado) throw resultado.error;
    return resultado.valor as T;
  }

  // -------------------------------------------------------------------------
  // Auditoría append-only
  // -------------------------------------------------------------------------
  /** Autoridad convencional compartida con CLI; el callback no sale antes del commit.
   * Las lecturas NO consumen cuota técnica ni renuevan actividad. */
  async conLectura<T>(ctx: ContextoSolicitudOperacion, token: string | undefined,
    capacidad: CapacidadOperacionMvp, ruta: string,
    leer: (v: {operadorReferencia: string; sesionReferencia: string}) => Promise<T>): Promise<T> {
    const resultado = await this.prismaSvc.prisma.$transaction(async (tx: any) =>
      this.unidad.run({tx, ahora: new Date(0)}, async () => {
        await this.reloj();
        let actor: ActorAuditoria = {operadorId: null};
        try {
          if (!tokenCanonico(token)) throw ErrorOperacion.noAutenticado();
          const s = await this.validarSesionCore(ctx, token);
          actor = {operadorId: s.operador.referencia, sesionId: s.sesionId};
          if (!s.operador.capacidades.includes(capacidad)) throw ErrorOperacion.prohibido();
          await this.cuota(s.operador.referencia, 'LECTURAS_OPERADOR', 50, 60000);
          const fila = await tx.sesionOperacionMvp.findUnique({where:{id:s.sesionId},select:{referenciaTecnica:true}});
          const valor = await leer({operadorReferencia:s.operador.referencia, sesionReferencia:fila.referenciaTecnica});
          // Se mantiene lock de operador hasta commit; relectura y reloj final.
          const final = await this.validarSesionCore(ctx, token);
          if (!final.operador.capacidades.includes(capacidad)) throw ErrorOperacion.prohibido();
          await this.auditar(tx, 'LECTURA', ruta, 'CONSULTA', 'PERMITIDO', ctx.requestId, actor, capacidad);
          return {valor};
        } catch(e) {
          if (!(e instanceof ErrorOperacion) || e.statusCode >= 500) throw e;
          await this.auditar(tx, 'LECTURA', ruta, 'CONSULTA', 'RECHAZADO', ctx.requestId, actor, capacidad);
          return {error:e};
        }
      }), {timeout:15000}).catch((e: unknown) => {
        if(e instanceof ErrorOperacion) throw e;
        throw ErrorOperacion.noDisponible();
      });
    if ('error' in resultado) throw resultado.error;
    return resultado.valor as T;
  }

  async auditar(
    tx: any,
    evento: string,
    operacion: string,
    categoria: string,
    resultado: 'PERMITIDO' | 'RECHAZADO' | 'FALLIDO',
    requestId: string,
    actor: ActorAuditoria,
    capacidad?: CapacidadOperacionMvp,
  ): Promise<void> {
    try {
      const actorReferencia = actor.operadorId
        ? hmac256Hex(this.claves.pseudonimo, `OPERADOR:${actor.operadorId}`)
        : null;
      const referenciaActor = actor.sesionId
        ? hmac256Hex(this.claves.pseudonimo, `SESION:${actor.sesionId}`)
        : null;
      await tx.auditoriaOperacionMvp.create({
        data: {
          id: randomUUID(),
          evento,
          operacion,
          capacidad: capacidad ?? null,
          categoria,
          resultado,
          actorReferencia,
          referenciaActor,
          requestId,
        },
      });
    } catch {
      throw ErrorOperacion.noDisponible();
    }
  }

  async auditarAccesoRechazado(
    ctx: ContextoSolicitudOperacion,
    operadorId: string | null,
    statusCode: 401 | 403 = 401,
  ): Promise<never> {
    await this.prisma.$transaction(async (tx: any) => {
      await this.auditar(tx, 'ACCESO_GLOBAL_RECHAZADO', 'AUTORIZACION', CATEGORIA_AUTORIZACION, 'RECHAZADO', ctx.requestId, { operadorId });
    });
    throw statusCode === 403 ? ErrorOperacion.prohibido() : ErrorOperacion.noAutenticado();
  }

  // -------------------------------------------------------------------------
  // Helpers criptográficos ligados a fila/etapa
  // -------------------------------------------------------------------------
  private aadCsrf(
    proposito: 'PREAUTH' | 'DESAFIO' | 'SESION',
    id: string,
    versionVinculo: number,
    expiraEn: Date,
  ): string {
    return aadCanonica(['CSRF', proposito, id, String(versionVinculo), expiraEn.toISOString()]);
  }

  private aadTotp(operadorId: string, factorId: string, versionFactor: number): string {
    return aadCanonica(['TOTP', this.claves.keyIdTotp, operadorId, factorId, String(versionFactor)]);
  }

  private navegadorHash(ctx: ContextoSolicitudOperacion): string {
    return hmac256Hex(this.claves.pseudonimo, `NAVEGADOR:${ctx.ip}|${ctx.userAgent}`);
  }

  private async obtenerDummyHash(): Promise<string> {
    if (this.dummyHash === null) this.dummyHash = await bcrypt.hash(generarOpaco256(), 12);
    return this.dummyHash;
  }

  private capacidadesDeFilas(filas: Array<{ capacidad: string }>): CapacidadOperacionMvp[] {
    const set = new Set(filas.map((f) => f.capacidad));
    return CAPACIDADES_OPERACION_MVP.filter((c) => set.has(c));
  }

  // -------------------------------------------------------------------------
  // Límites persistentes
  // -------------------------------------------------------------------------
  private clavesLimite(identificador: string, ip: string): Array<{ clave: string; politica: 'AUTH_OPERADOR' | 'AUTH_IP' }> {
    return [
      { clave: hmac256Hex(this.claves.pseudonimo, `OPERADOR:${identificador}`), politica: 'AUTH_OPERADOR' },
      { clave: hmac256Hex(this.claves.pseudonimo, `IP:${ip}`), politica: 'AUTH_IP' },
    ];
  }

  private async evaluarLimites(tx: any, claves: Array<{ clave: string; politica: 'AUTH_OPERADOR' | 'AUTH_IP' }>, ahora: Date): Promise<void> {
    let retry = 0;
    for (const { clave, politica } of claves) {
      const fila = await tx.limiteIntentosMvp.findUnique({
        where: { claveTecnica_politica: { claveTecnica: clave, politica } },
      });
      if (!fila) continue;
      const ev = evaluarLimite(fila.ocurrencias, fila.noAntes, ahora, this.config.ventanaLimiteMs, this.config.maxFallos);
      if (ev.bloqueado) retry = Math.max(retry, ev.retryAfterSegundos);
    }
    if (retry > 0) throw ErrorOperacion.limite(retry);
  }

  private async registrarFallo(
    tx: any,
    claves: Array<{ clave: string; politica: 'AUTH_OPERADOR' | 'AUTH_IP' }>,
    ahora: Date,
  ): Promise<void> {
    for (const { clave, politica } of claves) {
      const fila = await tx.limiteIntentosMvp.findUnique({
        where: { claveTecnica_politica: { claveTecnica: clave, politica } },
      });
      const vigentes = (fila?.ocurrencias ?? []).filter(
        (f: Date) => f.getTime() > ahora.getTime() - this.config.ventanaLimiteMs,
      ) as Date[];
      const nuevas = [...vigentes, ahora].slice(-64);
      const indice = Math.min(nuevas.length - 1, this.config.atrasoSegundos.length - 1);
      const noAntes = new Date(ahora.getTime() + this.config.atrasoSegundos[indice]! * 1000);
      await tx.limiteIntentosMvp.upsert({
        where: { claveTecnica_politica: { claveTecnica: clave, politica } },
        create: { id: randomUUID(), claveTecnica: clave, politica, ocurrencias: nuevas, noAntes, actualizadoEn: ahora },
        update: { ocurrencias: nuevas, noAntes, actualizadoEn: ahora },
      });
    }
  }

  private async rechazarLogin(
    ctx: ContextoSolicitudOperacion,
    claves: Array<{ clave: string; politica: 'AUTH_OPERADOR' | 'AUTH_IP' }>,
    operadorId: string | null,
    ahora: Date,
  ): Promise<never> {
    await this.prisma.$transaction(async (tx: any) => {
      await this.registrarFallo(tx, claves, ahora);
      await this.auditar(tx, 'LOGIN_FALLIDO', 'AUTH_INICIAR', CATEGORIA_AUTENTICACION, 'FALLIDO', ctx.requestId, { operadorId });
    });
    throw ErrorOperacion.noAutenticado();
  }

  // -------------------------------------------------------------------------
  // GET /sesion
  // -------------------------------------------------------------------------
  async validarSesion(ctx: ContextoSolicitudOperacion, token: string): Promise<SesionValidadaOperacion> {
    return this.ejecutar(ctx, 'SESION', () => this.validarSesionCore(ctx, token));
  }

  private async validarSesionCore(ctx: ContextoSolicitudOperacion, token: string): Promise<SesionValidadaOperacion> {
    if (!tokenCanonico(token)) throw ErrorOperacion.noAutenticado();
    const sesion = await this.prisma.sesionOperacionMvp.findUnique({
      where: { tokenHash: hash256(token) },
      include: { operador: true, factor: true },
    });
    if (!sesion) throw ErrorOperacion.noAutenticado();
    await this.anclarOperador(sesion.operadorId);
    const fresca = await this.prisma.sesionOperacionMvp.findUnique({ where: { id: sesion.id }, include: { operador: true, factor: true } });
    Object.assign(sesion, fresca);
    const ahora = this.ahora();
    const expiracionEfectiva = new Date(Math.min(
      sesion.expiraAbsolutaEn.getTime(),
      sesion.ultimaActividadEn.getTime() + this.config.inactividadSesionMs,
    ));
    if (
      sesion.revocadaEn !== null
      || ahora.getTime() >= expiracionEfectiva.getTime()
      || ahora.getTime() >= sesion.expiraAbsolutaEn.getTime()
    ) {
      throw ErrorOperacion.noAutenticado();
    }
    const operador = sesion.operador;
    const factor = sesion.factor;
    if (
      !operador || operador.revocadoEn !== null || !operador.activo
      || operador.credencialVersion !== sesion.credencialVersion
      || operador.autorizacionVersion !== sesion.autorizacionVersion
      || !factor || factor.revocadoEn !== null || factor.estado !== 'ACTIVO'
      || factor.version !== sesion.factorVersion
    ) {
      throw ErrorOperacion.noAutenticado();
    }
    const filas = await this.prisma.capacidadOperadorMvp.findMany({
      where: { operadorId: sesion.operadorId, revocadaEn: null },
      select: { capacidad: true },
    });
    const capacidades = this.capacidadesDeFilas(filas);
    const aad = this.aadCsrf('SESION', sesion.id, sesion.csrfVersionVinculo, sesion.expiraAbsolutaEn);
    const csrfToken = descifrarAead(this.claves.csrf, sesion.csrfSobreCifrado, aad);
    if (!compararConstante(hash256(csrfToken), sesion.csrfHash)) throw ErrorOperacion.noDisponible();
    if ((await this.reloj()).getTime() >= expiracionEfectiva.getTime()) throw ErrorOperacion.noAutenticado();
    await this.auditar(this.prisma, 'SESION_VALIDADA', 'SESION', CATEGORIA_SESION, 'PERMITIDO', ctx.requestId, { operadorId: operador.id, sesionId: sesion.id });
    return {
      sesionId: sesion.id,
      operador: { referencia: operador.id, capacidades },
      csrfToken,
      expiraEn: expiracionEfectiva,
      ultimaActividadEn: sesion.ultimaActividadEn,
    };
  }

  async bootstrap(
    ctx: ContextoSolicitudOperacion, tokenSesion: string | undefined, tokenPreauth: string | undefined,
  ): Promise<ResultadoBootstrap> {
    return this.ejecutar(ctx, 'BOOTSTRAP', () => this.bootstrapCore(ctx, tokenSesion, tokenPreauth));
  }

  async sesionIdentificada(ctx: ContextoSolicitudOperacion, token: string | undefined) {
    return this.conLectura(ctx, token, 'plataforma:sesion:leer-identificador-v2', '/api/v1/operacion/sesion?version=2', async () => {
      const s = await this.validarSesionCore(ctx, token!);
      const op = await this.prisma.operadorGlobalMvp.findUnique({where:{id:s.operador.referencia},select:{identificador:true}});
      if (!op) throw ErrorOperacion.noAutenticado();
      return {operador:{...s.operador,identificador:op.identificador},expiraEn:s.expiraEn.toISOString(),mfaVerificada:true,csrfToken:s.csrfToken,definicionVersion:'sesion-v2'};
    });
  }

  /** Única acción de actividad aceptada; GET/polling no ejecutan este camino. */
  async renovarInactividad(ctx: ContextoSolicitudOperacion, token: string | undefined, csrf: string) {
    return this.ejecutar(ctx, 'SESION_RENOVAR', async () => {
      if (!tokenCanonico(token)) throw ErrorOperacion.noAutenticado();
      const s = await this.validarSesionCore(ctx, token);
      if (!s.operador.capacidades.includes('plataforma:sesion:renovar-inactividad')) throw ErrorOperacion.prohibido();
      if (!csrfValido(csrf) || !compararConstante(hash256(csrf),hash256(s.csrfToken))) throw ErrorOperacion.prohibido();
      const ahora = await this.reloj();
      // Verificación inmediatamente anterior al UPDATE: jamás resucitar idle vencida.
      if (ahora >= s.expiraEn) throw ErrorOperacion.noAutenticado();
      const fila = await this.prisma.sesionOperacionMvp.findUnique({where:{id:s.sesionId},select:{expiraAbsolutaEn:true}});
      const expiraEn = new Date(Math.min(fila.expiraAbsolutaEn.getTime(),ahora.getTime()+this.config.inactividadSesionMs));
      await this.prisma.sesionOperacionMvp.update({where:{id:s.sesionId},data:{ultimaActividadEn:ahora}});
      await this.auditar(this.prisma,'INACTIVIDAD_RENOVADA','SESION_RENOVAR',CATEGORIA_SESION,'PERMITIDO',ctx.requestId,
        {operadorId:s.operador.referencia,sesionId:s.sesionId},'plataforma:sesion:renovar-inactividad');
      return {expiraEn:expiraEn.toISOString()};
    });
  }

  private async bootstrapCore(
    ctx: ContextoSolicitudOperacion,
    tokenSesion: string | undefined,
    tokenPreauth: string | undefined,
  ): Promise<ResultadoBootstrap> {
    if (tokenSesion !== undefined) {
      try {
        const s = await this.validarSesion(ctx, tokenSesion);
        return {
          tipo: 'sesion',
          cuerpo: {
            // Clientes v1 validan el catálogo histórico cerrado. Autoridad interna
            // conserva todos los grants; exposición ampliada requiere sesión v2.
            operador: {referencia:s.operador.referencia,capacidades:s.operador.capacidades.filter(c => CAPACIDADES_OPERACION_MVP.slice(0,5).includes(c))},
            expiraEn: s.expiraEn.toISOString(),
            mfaVerificada: true,
            csrfToken: s.csrfToken,
          },
          expiraEn: s.expiraEn,
        };
      } catch (e) {
        if (!(e instanceof ErrorOperacion) || e.statusCode !== 401) throw e;
      }
    }

    const ahora = this.ahora();
    let contextoVerificado: string | undefined;
    if (tokenPreauth !== undefined && tokenCanonico(tokenPreauth)) {
      const padre = await this.prisma.contextoDesafioMvp.findUnique({ where: { tokenHash: hash256(tokenPreauth) } });
      if (padre && padre.clase === 'PREAUTH') {
        if (padre.navegadorHash === this.navegadorHash(ctx)) contextoVerificado = padre.id;
        if (padre.consumidoEn !== null) {
          const hijo = await this.prisma.contextoDesafioMvp.findFirst({
            where: { padreHash: hash256(tokenPreauth), clase: 'DESAFIO', consumidoEn: null, expiraEn: { gt: ahora } },
            select: { id: true },
          });
          if (hijo) return { tipo: 'sin-emision' };
        } else if (
          ahora.getTime() < padre.expiraEn.getTime()
          && padre.navegadorHash === this.navegadorHash(ctx)
        ) {
          const aad = this.aadCsrf('PREAUTH', padre.id, padre.csrfVersionVinculo, padre.expiraEn);
          const csrf = descifrarAead(this.claves.csrf, padre.csrfSobreCifrado, aad);
          if (!compararConstante(hash256(csrf), padre.csrfHash)) throw ErrorOperacion.noDisponible();
          return { tipo: 'preauth', preauth: tokenPreauth, csrf, expiraEn: padre.expiraEn };
        }
      }
    }

    const preauth = generarOpaco256();
    const csrf = generarOpaco256();
    const id = randomUUID();
    const expiraEn = new Date(ahora.getTime() + this.config.duracionPreauthMs);
    const navegadorHash = this.navegadorHash(ctx);
    const aad = this.aadCsrf('PREAUTH', id, 1, expiraEn);
    await this.cuota('GLOBAL', 'PREAUTH_GLOBAL', 60, 60000);
    await this.cuota(ctx.ip, 'PREAUTH_IP', 10, 300000);
    if (contextoVerificado) await this.cuota(contextoVerificado, 'PREAUTH_CONTEXTO', 5, 300000);
    const ipHash = hmac256Hex(this.claves.pseudonimo, `IP:${ctx.ip}`);
    const [vivosFila] = await this.prisma.$queryRawUnsafe(`SELECT count(*)::int total, count(*) FILTER (WHERE p.padre_hash=$1)::int ip FROM contextos_desafio_mvp p WHERE p.clase='PREAUTH' AND ((p.consumido_en IS NULL AND p.expira_en>clock_timestamp()) OR EXISTS (SELECT 1 FROM contextos_desafio_mvp h WHERE h.padre_hash=p.token_hash AND h.clase='DESAFIO' AND h.consumido_en IS NULL AND h.expira_en>clock_timestamp()))`, ipHash);
    const vivos = vivosFila.total, vivosIp = vivosFila.ip;
    if (vivos >= 300 || vivosIp >= 10) throw ErrorOperacion.limite(300);
    try {
      await this.prisma.contextoDesafioMvp.create({
        data: {
          id,
          tokenHash: hash256(preauth),
          clase: 'PREAUTH',
          navegadorHash,
          padreHash: ipHash,
          csrfHash: hash256(csrf),
          csrfSobreCifrado: cifrarAead(this.claves.csrf, csrf, aad),
          csrfClaveId: this.claves.keyIdCsrf,
          csrfVersionVinculo: 1,
          creadoEn: ahora,
          expiraEn,
        },
      });
    } catch {
      throw ErrorOperacion.noDisponible();
    }
    return { tipo: 'preauth', preauth, csrf, expiraEn };
  }

  // -------------------------------------------------------------------------
  // POST /auth/iniciar
  // -------------------------------------------------------------------------
  async iniciar(
    ctx: ContextoSolicitudOperacion, tokenPreauth: string | undefined, csrf: string,
    dto: { identificador: string; contrasena: string },
  ): Promise<ResultadoInicio> {
    return this.ejecutar(ctx, 'AUTH_INICIAR', () => this.iniciarCore(ctx, tokenPreauth, csrf, dto));
  }

  private async iniciarCore(
    ctx: ContextoSolicitudOperacion,
    tokenPreauth: string | undefined,
    csrf: string,
    dto: { identificador: string; contrasena: string },
  ): Promise<ResultadoInicio> {
    if (!identificadorValido(dto.identificador) || !passwordLoginValido(dto.contrasena)) {
      throw ErrorOperacion.entrada();
    }
    if (!tokenCanonico(tokenPreauth)) throw ErrorOperacion.noAutenticado();
    if (!csrfValido(csrf)) throw ErrorOperacion.prohibido();

    const ahora = this.ahora();
    const padre = await this.prisma.contextoDesafioMvp.findUnique({
      where: { tokenHash: hash256(tokenPreauth) },
    });
    if (
      !padre || padre.clase !== 'PREAUTH' || padre.consumidoEn !== null
      || ahora.getTime() >= padre.expiraEn.getTime()
      || padre.navegadorHash !== this.navegadorHash(ctx)
    ) {
      throw ErrorOperacion.noAutenticado();
    }
    if (!compararConstante(hash256(csrf), padre.csrfHash)) throw ErrorOperacion.prohibido();

    const conocido = await this.prisma.operadorGlobalMvp.findUnique({ where: { identificador: dto.identificador }, select: { id: true } });
    if (conocido) await this.anclarOperador(conocido.id);
    const claves = this.clavesLimite(conocido ? dto.identificador : 'DESCONOCIDOS', ctx.ip);
    try {
      await this.evaluarLimites(this.prisma, claves, ahora);
    } catch (e) {
      if (e instanceof ErrorOperacion && e.statusCode === 429) {
        await this.prisma.$transaction(async (tx: any) => {
          await this.auditar(tx, 'LOGIN_RECHAZADO', 'AUTH_INICIAR', CATEGORIA_AUTENTICACION, 'RECHAZADO', ctx.requestId, { operadorId: null });
        });
      }
      throw e;
    }

    const operador = await this.prisma.operadorGlobalMvp.findUnique({
      where: { identificador: dto.identificador },
    });
    const hashValido = operador?.passwordHash && /^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(operador.passwordHash);
    const hash = hashValido
      ? operador.passwordHash
      : await this.obtenerDummyHash();
    const coincide = await bcrypt.compare(dto.contrasena, hash);
    if (!operador || !hashValido || !coincide || !operador.activo || operador.revocadoEn !== null) {
      await this.rechazarLogin(ctx, claves, operador?.id ?? null, ahora);
    }

    const factor = await this.prisma.factorTotpMvp.findFirst({
      where: { operadorId: operador.id, estado: 'ACTIVO', revocadoEn: null },
      orderBy: { version: 'desc' },
    });
    const capsFilas = await this.prisma.capacidadOperadorMvp.findMany({
      where: { operadorId: operador.id, revocadaEn: null },
      select: { capacidad: true },
    });
    if (!factor || this.capacidadesDeFilas(capsFilas).length === 0) {
      await this.prisma.$transaction(async (tx: any) => {
        await this.registrarFallo(tx, claves, this.ahora());
        await this.auditar(tx, 'LOGIN_FALLIDO', 'AUTH_INICIAR', CATEGORIA_AUTENTICACION, 'FALLIDO', ctx.requestId, { operadorId: operador.id });
      });
      throw ErrorOperacion.noAutenticado();
    }

    const desafio = generarOpaco256();
    const csrfDesafio = generarOpaco256();
    const desafioId = randomUUID();
    const expiraEn = new Date(ahora.getTime() + this.config.duracionDesafioMs);
    const aadCsrf = this.aadCsrf('DESAFIO', desafioId, 1, expiraEn);
    const sobreCsrf = cifrarAead(this.claves.csrf, csrfDesafio, aadCsrf);
    // Padre consumido: sólo vínculo de navegador, nunca vuelve a ser preauth utilizable.
    const expiracionPreauth = expiraEn;

    try {
      await this.prisma.$transaction(async (tx: any) => {
        const consumido = await tx.contextoDesafioMvp.updateMany({
          where: { id: padre.id, consumidoEn: null, expiraEn: { gt: await this.reloj() } },
          data: { consumidoEn: ahora },
        });
        if (consumido.count !== 1) throw new ConflictoMarcaOperacion();
        await tx.contextoDesafioMvp.create({
          data: {
            id: desafioId,
            tokenHash: hash256(desafio),
            clase: 'DESAFIO',
            padreHash: hash256(tokenPreauth),
            navegadorHash: this.navegadorHash(ctx),
            operadorId: operador.id,
            credencialVersion: operador.credencialVersion,
            factorId: factor.id,
            factorVersion: factor.version,
            autorizacionVersion: operador.autorizacionVersion,
            csrfHash: hash256(csrfDesafio),
            csrfSobreCifrado: sobreCsrf,
            csrfClaveId: this.claves.keyIdCsrf,
            csrfVersionVinculo: 1,
            creadoEn: ahora,
            expiraEn,
          },
        });
        await this.auditar(tx, 'LOGIN_CORRECTO', 'AUTH_INICIAR', CATEGORIA_AUTENTICACION, 'PERMITIDO', ctx.requestId, { operadorId: operador.id });
      });
    } catch (e) {
      if (e instanceof ConflictoMarcaOperacion) throw ErrorOperacion.noAutenticado();
      throw e;
    }

    return {
      cuerpo: {
        desafioId: desafio,
        expiraEn: expiraEn.toISOString(),
        metodoMfa: 'TOTP',
        opcionesMfa: {},
      },
      csrf: csrfDesafio,
      preauthExpiracion: expiracionPreauth,
    };
  }

  // -------------------------------------------------------------------------
  // POST /auth/verificar-mfa
  // -------------------------------------------------------------------------
  async verificarMfa(
    ctx: ContextoSolicitudOperacion, tokenPreauth: string | undefined, csrf: string,
    dto: { desafioId: string; respuestaMfa: string },
  ): Promise<ResultadoMfa> {
    return this.ejecutar(ctx, 'AUTH_VERIFICAR_MFA', () => this.verificarMfaCore(ctx, tokenPreauth, csrf, dto));
  }

  private async verificarMfaCore(
    ctx: ContextoSolicitudOperacion,
    tokenPreauth: string | undefined,
    csrf: string,
    dto: { desafioId: string; respuestaMfa: string },
  ): Promise<ResultadoMfa> {
    if (!tokenCanonico(dto.desafioId) || !mfaValido(dto.respuestaMfa) || !csrfValido(csrf)) {
      throw ErrorOperacion.entrada();
    }
    if (!tokenCanonico(tokenPreauth)) throw ErrorOperacion.noAutenticado();

    let ahora = this.ahora();
    const padre = await this.prisma.contextoDesafioMvp.findUnique({ where: { tokenHash: hash256(tokenPreauth) } });
    if (
      !padre || padre.clase !== 'PREAUTH' || padre.consumidoEn === null
      || padre.navegadorHash !== this.navegadorHash(ctx)
    ) {
      throw ErrorOperacion.noAutenticado();
    }
    const desafio = await this.prisma.contextoDesafioMvp.findUnique({
      where: { tokenHash: hash256(dto.desafioId) },
    });
    if (
      !desafio || desafio.clase !== 'DESAFIO' || desafio.consumidoEn !== null
      || desafio.padreHash !== hash256(tokenPreauth)
      || desafio.navegadorHash !== this.navegadorHash(ctx)
      || !desafio.operadorId || !desafio.factorId || desafio.factorVersion === null
      || ahora.getTime() >= desafio.expiraEn.getTime()
      || desafio.intentos >= 5
    ) {
      throw ErrorOperacion.noAutenticado();
    }
    if (!compararConstante(hash256(csrf), desafio.csrfHash)) throw ErrorOperacion.prohibido();

    await this.anclarOperador(desafio.operadorId);
    ahora = this.ahora();

    const operador = await this.prisma.operadorGlobalMvp.findUnique({ where: { id: desafio.operadorId } });
    if (!operador || !operador.activo || operador.revocadoEn !== null) throw ErrorOperacion.noAutenticado();
    const factor = await this.prisma.factorTotpMvp.findUnique({ where: { id: desafio.factorId } });
    if (
      !factor || factor.estado !== 'ACTIVO' || factor.revocadoEn !== null
      || factor.version !== desafio.factorVersion
      || operador.credencialVersion !== desafio.credencialVersion
      || operador.autorizacionVersion !== desafio.autorizacionVersion
    ) {
      throw ErrorOperacion.noAutenticado();
    }
    const capsFilas = await this.prisma.capacidadOperadorMvp.findMany({
      where: { operadorId: operador.id, revocadaEn: null },
      select: { capacidad: true },
    });
    const capacidades = this.capacidadesDeFilas(capsFilas);
    if (capacidades.length === 0) throw ErrorOperacion.prohibido();

    const claves = this.clavesLimite(operador.identificador, ctx.ip);
    try {
      await this.evaluarLimites(this.prisma, claves, ahora);
    } catch (e) {
      if (e instanceof ErrorOperacion && e.statusCode === 429) {
        await this.prisma.$transaction(async (tx: any) => {
          await this.auditar(tx, 'MFA_RECHAZADO', 'AUTH_VERIFICAR_MFA', CATEGORIA_AUTENTICACION, 'RECHAZADO', ctx.requestId, { operadorId: operador.id });
        });
      }
      throw e;
    }

    let secreto: Buffer;
    try {
      const texto = descifrarAead(
        this.claves.totp,
        factor.sobreCifrado,
        this.aadTotp(operador.id, factor.id, factor.version),
      );
      secreto = Buffer.from(texto, 'base64url');
      if (secreto.length !== 20) throw ErrorOperacion.noDisponible();
    } catch {
      throw ErrorOperacion.noDisponible();
    }

    const marca = factor.ultimoPasoAceptado ?? -1;
    const admisibles = pasosCoincidentes(secreto, ahora.getTime())
      .filter((paso) => paso > marca)
      .filter((paso) => compararConstante(codigoTotp(secreto, paso), dto.respuestaMfa));
    if (admisibles.length === 0) {
      await this.prisma.$transaction(async (tx: any) => {
        await tx.contextoDesafioMvp.updateMany({
          where: { id: desafio.id, consumidoEn: null, intentos: { lt: 5 } },
          data: { intentos: { increment: 1 } },
        });
        await this.registrarFallo(tx, claves, ahora);
        await this.auditar(tx, 'MFA_FALLIDO', 'AUTH_VERIFICAR_MFA', CATEGORIA_AUTENTICACION, 'FALLIDO', ctx.requestId, { operadorId: operador.id });
      });
      throw ErrorOperacion.noAutenticado();
    }
    const paso = admisibles[0]!;
    const sesionToken = generarOpaco256();
    const csrfSesion = generarOpaco256();
    const sesionId = randomUUID();
    const expiraAbsoluta = new Date(ahora.getTime() + this.config.duracionSesionAbsolutaMs);
    const aadSesion = this.aadCsrf('SESION', sesionId, 1, expiraAbsoluta);
    const sobreCsrf = cifrarAead(this.claves.csrf, csrfSesion, aadSesion);

    try {
      await this.prisma.$transaction(async (tx: any) => {
        const marcaCas = await tx.factorTotpMvp.updateMany({
          where: {
            id: factor.id,
            estado: 'ACTIVO',
            revocadoEn: null,
            ultimoPasoAceptado: factor.ultimoPasoAceptado,
          },
          data: { ultimoPasoAceptado: paso },
        });
        if (marcaCas.count !== 1) throw new ConflictoMarcaOperacion();

        const operadorTx = await tx.operadorGlobalMvp.findUnique({ where: { id: operador.id } });
        const factorTx = await tx.factorTotpMvp.findUnique({ where: { id: factor.id } });
        if (
          !operadorTx || !operadorTx.activo || operadorTx.revocadoEn !== null
          || operadorTx.credencialVersion !== desafio.credencialVersion
          || operadorTx.autorizacionVersion !== desafio.autorizacionVersion
          || !factorTx || factorTx.estado !== 'ACTIVO' || factorTx.revocadoEn !== null
          || factorTx.version !== desafio.factorVersion
        ) {
          throw new ConflictoMarcaOperacion();
        }
        const capsTx = await tx.capacidadOperadorMvp.findMany({
          where: { operadorId: operador.id, revocadaEn: null },
          select: { capacidad: true },
        });
        const capsVigentes = this.capacidadesDeFilas(capsTx);
        if (capsVigentes.length === 0) throw new ConflictoMarcaOperacion();

        const consumo = await tx.contextoDesafioMvp.updateMany({
          where: { id: desafio.id, consumidoEn: null, intentos: { lt: 5 }, expiraEn: { gt: ahora } },
          data: { consumidoEn: ahora },
        });
        if (consumo.count !== 1) throw new ConflictoMarcaOperacion();

        const anteriores = await tx.sesionOperacionMvp.findMany({
          where: { operadorId: operador.id, revocadaEn: null },
          select: { id: true },
        });
        if (anteriores.length > 0) {
          await tx.sesionOperacionMvp.updateMany({
            where: { operadorId: operador.id, revocadaEn: null },
            data: { revocadaEn: ahora, revocacionMotivo: 'NUEVA_SESION' },
          });
          for (const anterior of anteriores) {
            await this.auditar(tx, 'SESION_REVOCADA', 'AUTH_VERIFICAR_MFA', CATEGORIA_SESION, 'PERMITIDO', ctx.requestId, {
              operadorId: operador.id,
              sesionId: anterior.id,
            });
          }
        }

        await tx.sesionOperacionMvp.create({
          data: {
            id: sesionId,
            tokenHash: hash256(sesionToken),
            referenciaTecnica: randomUUID(),
            operadorId: operador.id,
            factorId: factor.id,
            factorVersion: factor.version,
            credencialVersion: operador.credencialVersion,
            autorizacionVersion: operador.autorizacionVersion,
            csrfHash: hash256(csrfSesion),
            csrfSobreCifrado: sobreCsrf,
            csrfClaveId: this.claves.keyIdCsrf,
            csrfVersionVinculo: 1,
            creadaEn: ahora,
            ultimaActividadEn: ahora,
            expiraAbsolutaEn: expiraAbsoluta,
          },
        });
        await this.auditar(tx, 'MFA_CORRECTO', 'AUTH_VERIFICAR_MFA', CATEGORIA_AUTENTICACION, 'PERMITIDO', ctx.requestId, { operadorId: operador.id });
        await this.auditar(tx, 'SESION_EMITIDA', 'AUTH_VERIFICAR_MFA', CATEGORIA_SESION, 'PERMITIDO', ctx.requestId, {
          operadorId: operador.id,
          sesionId,
        });
      });
    } catch (e) {
      if (e instanceof ConflictoMarcaOperacion) throw ErrorOperacion.noAutenticado();
      throw e;
    }

    return {
      cuerpo: {
        operador: { referencia: operador.id, capacidades: capacidades.filter(c => CAPACIDADES_OPERACION_MVP.slice(0,5).includes(c)) },
        expiraEn: new Date(Math.min(expiraAbsoluta.getTime(), ahora.getTime() + this.config.inactividadSesionMs)).toISOString(),
        mfaVerificada: true,
        csrfToken: csrfSesion,
      },
      sesion: sesionToken,
      csrf: csrfSesion,
      expiraEn: new Date(Math.min(expiraAbsoluta.getTime(), ahora.getTime() + this.config.inactividadSesionMs)),
    };
  }

  // -------------------------------------------------------------------------
  // POST /auth/salir
  // -------------------------------------------------------------------------
  async salir(ctx: ContextoSolicitudOperacion, tokenSesion: string | undefined, csrf: string): Promise<void> {
    return this.ejecutar(ctx, 'AUTH_SALIR', () => this.salirCore(ctx, tokenSesion, csrf));
  }

  private async salirCore(ctx: ContextoSolicitudOperacion, tokenSesion: string | undefined, csrf: string): Promise<void> {
    if (!tokenCanonico(tokenSesion)) throw ErrorOperacion.noAutenticado();
    if (!csrfValido(csrf)) throw ErrorOperacion.prohibido();
    const sesion = await this.validarSesion(ctx, tokenSesion);
    if (!compararConstante(hash256(csrf), hash256(sesion.csrfToken))) throw ErrorOperacion.prohibido();
    await this.prisma.$transaction(async (tx: any) => {
      const revocada = await tx.sesionOperacionMvp.updateMany({
        where: { id: sesion.sesionId, revocadaEn: null },
        data: { revocadaEn: this.ahora(), revocacionMotivo: 'LOGOUT' },
      });
      if (revocada.count !== 1) throw new ConflictoMarcaOperacion();
      await this.auditar(tx, 'LOGOUT', 'AUTH_SALIR', CATEGORIA_SESION, 'PERMITIDO', ctx.requestId, {
        operadorId: sesion.operador.referencia,
        sesionId: sesion.sesionId,
      });
    }).catch((e: unknown) => {
      if (e instanceof ConflictoMarcaOperacion) throw ErrorOperacion.noAutenticado();
      throw e;
    });
  }

  // -------------------------------------------------------------------------
  // Auditoría de administración (CLI)
  // -------------------------------------------------------------------------
  async auditarAdministracion(
    evento: string,
    operadorId: string,
    requestId: string,
    capacidad?: CapacidadOperacionMvp,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx: any) => {
      await this.auditar(tx, evento, 'ADMIN_CLI', CATEGORIA_ADMINISTRACION, 'PERMITIDO', requestId, { operadorId }, capacidad);
    });
  }
}

/* eslint-enable @typescript-eslint/no-explicit-any */
