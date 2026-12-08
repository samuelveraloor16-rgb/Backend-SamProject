import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import type { PersistenciaOperacion } from '../dominio/persistencia-operacion.port';
import { cargarClavesOperacion } from '../infraestructura/claves';
import { cargarConfiguracionOperacion } from '../infraestructura/configuracion';
import { aadCanonica, cifrarAead, descifrarAead, generarSecretoTotp, generarOpaco256, hash256, hmac256Hex, codigoTotp, pasosCoincidentes, compararConstante, uriOtpauth } from '../infraestructura/criptografia';
import { identificadorValido, passwordAltaValida } from '../dominio/validacion';
import { CAPACIDADES_OPERACION_MVP, type CapacidadOperacionMvp } from '../dominio/tipos';
import { ErrorOperacion } from '../dominio/errores';

/* eslint-disable @typescript-eslint/no-explicit-any */
export class AdministracionOperacion {
  private readonly claves = cargarClavesOperacion(cargarConfiguracionOperacion().directorioClaves);
  constructor(private readonly db: PersistenciaOperacion) {}
  private async evento(tx: any, id: string, evento: string, referencia?: string): Promise<void> {
    await tx.auditoriaOperacionMvp.create({ data: { id: randomUUID(), evento, operacion: 'ADMIN_CLI', categoria: 'ADMINISTRACION', resultado: evento.endsWith('RECHAZADO') ? 'RECHAZADO' : 'PERMITIDO', actorReferencia: hmac256Hex(this.claves.pseudonimo, `OPERADOR:${id}`), referenciaActor: referencia ? hmac256Hex(this.claves.pseudonimo, `AUTORIZACION_CLI:${referencia}`) : null, requestId: randomUUID() } });
  }
  private async lock(tx: any, id: string): Promise<Date> {
    await tx.$queryRawUnsafe('SELECT id FROM operadores_global_mvp WHERE id=$1 FOR UPDATE', id);
    return new Date(Number((await tx.$queryRawUnsafe('SELECT (extract(epoch FROM clock_timestamp())*1000)::bigint::text ms'))[0].ms));
  }
  private async invalidar(tx: any, id: string, ahora: Date, motivo: string): Promise<void> {
    await tx.sesionOperacionMvp.updateMany({ where: { operadorId: id, revocadaEn: null }, data: { revocadaEn: ahora, revocacionMotivo: motivo } });
    await tx.contextoDesafioMvp.updateMany({ where: { operadorId: id, consumidoEn: null }, data: { consumidoEn: ahora } });
    await tx.factorTotpMvp.updateMany({ where: { operadorId: id, revocadoEn: null }, data: { estado: 'REVOCADO', revocadoEn: ahora } });
  }

  /** El llamador local debe verificar autorización independiente; no bypass HTTP. */
  async preparar(identificador: string, password: string | null, capacidades: readonly CapacidadOperacionMvp[], referencia: string, recuperar = false): Promise<{ operadorId: string; contextoId: string; uri: string; expiraEn: Date }> {
    if (!identificadorValido(identificador) || referencia.length < 1 || referencia.length > 256 || (!recuperar && !passwordAltaValida(password)) || capacidades.some(c => !CAPACIDADES_OPERACION_MVP.includes(c))) throw ErrorOperacion.entrada();
    const passwordHash = password === null ? null : await bcrypt.hash(password, 12);
    const secreto = generarSecretoTotp();
    const resultado = await this.db.prisma.$transaction(async (tx: any) => {
      let operador = await tx.operadorGlobalMvp.findUnique({ where: { identificador } });
      if (recuperar) {
        if (!operador || operador.revocadoEn) throw ErrorOperacion.noAutenticado();
        const ahora = await this.lock(tx, operador.id);
        operador = await tx.operadorGlobalMvp.findUnique({ where: { id: operador.id } });
        if (operador.revocadoEn) throw ErrorOperacion.noAutenticado();
        await this.invalidar(tx, operador.id, ahora, 'RECUPERACION_CLI');
        operador = await tx.operadorGlobalMvp.update({ where: { id: operador.id }, data: { activo: false, credencialVersion: { increment: 1 }, autorizacionVersion: { increment: 1 } } });
      } else {
        if (operador || capacidades.length === 0) throw ErrorOperacion.entrada();
        operador = await tx.operadorGlobalMvp.create({ data: { id: randomUUID(), identificador, passwordHash, activo: false } });
        await this.lock(tx, operador.id);
        for (const capacidad of new Set(capacidades)) await tx.capacidadOperadorMvp.create({ data: { id: randomUUID(), operadorId: operador.id, capacidad, autorizacionReferencia: referencia } });
      }
      const ahora = new Date(Number((await tx.$queryRawUnsafe('SELECT (extract(epoch FROM clock_timestamp())*1000)::bigint::text ms'))[0].ms));
      const anterior = await tx.factorTotpMvp.findFirst({ where: { operadorId: operador.id }, orderBy: { version: 'desc' } });
      const version = (anterior?.version ?? 0) + 1;
      const factorId = randomUUID(), contextoId = randomUUID(), expiraEn = new Date(ahora.getTime() + 600000);
      const aad = aadCanonica(['TOTP', this.claves.keyIdTotp, operador.id, factorId, String(version)]);
      await tx.factorTotpMvp.create({ data: { id: factorId, operadorId: operador.id, version, sobreCifrado: cifrarAead(this.claves.totp, secreto.toString('base64url'), aad), claveId: this.claves.keyIdTotp, formatoVersion: 'mvp1', estado: 'PENDIENTE' } });
      const csrf = generarOpaco256();
      await tx.contextoDesafioMvp.create({ data: { id: contextoId, tokenHash: hash256(generarOpaco256()), clase: 'ENROLAMIENTO_CLI', operadorId: operador.id, factorId, factorVersion: version, credencialVersion: operador.credencialVersion, autorizacionVersion: operador.autorizacionVersion, csrfHash: hash256(csrf), csrfSobreCifrado: cifrarAead(this.claves.csrf, csrf, aadCanonica(['CSRF','ENROLAMIENTO_CLI',contextoId,'1',expiraEn.toISOString()])), csrfClaveId: this.claves.keyIdCsrf, csrfVersionVinculo: 1, creadoEn: ahora, expiraEn } });
      await this.evento(tx, operador.id, recuperar ? 'REENROLAMIENTO_PREPARADO' : 'OPERADOR_PREPARADO', referencia);
      return { operadorId: operador.id, contextoId, expiraEn };
    });
    return { ...resultado, uri: uriOtpauth(secreto, identificador) };
  }

  async confirmar(operadorId: string, contextoId: string, codigo: string): Promise<void> {
    const resultado = await this.db.prisma.$transaction(async (tx: any) => {
      const ahora = await this.lock(tx, operadorId);
      const operador = await tx.operadorGlobalMvp.findUnique({ where: { id: operadorId } });
      const ctx = await tx.contextoDesafioMvp.findUnique({ where: { id: contextoId } });
      if (!operador || operador.revocadoEn || !ctx || ctx.operadorId !== operadorId || ctx.clase !== 'ENROLAMIENTO_CLI' || ctx.consumidoEn || ctx.expiraEn <= ahora || ctx.intentos >= 5 || operador.credencialVersion !== ctx.credencialVersion) throw ErrorOperacion.noAutenticado();
      const factor = await tx.factorTotpMvp.findUnique({ where: { id: ctx.factorId } });
      if (!factor || factor.estado !== 'PENDIENTE' || factor.revocadoEn) throw ErrorOperacion.noAutenticado();
      const secreto = Buffer.from(descifrarAead(this.claves.totp, factor.sobreCifrado, aadCanonica(['TOTP',this.claves.keyIdTotp,operadorId,factor.id,String(factor.version)])), 'base64url');
      const paso = pasosCoincidentes(secreto, ahora.getTime()).find(p => compararConstante(codigoTotp(secreto, p), codigo));
      secreto.fill(0);
      if (paso === undefined) {
        await tx.contextoDesafioMvp.update({ where: { id: contextoId }, data: { intentos: { increment: 1 } } });
        await this.evento(tx, operadorId, 'ENROLAMIENTO_RECHAZADO');
        return false;
      }
      const r = await tx.factorTotpMvp.updateMany({ where: { id: factor.id, estado: 'PENDIENTE', ultimoPasoAceptado: null }, data: { estado: 'ACTIVO', ultimoPasoAceptado: paso, confirmadoEn: ahora } });
      if (r.count !== 1) throw ErrorOperacion.noAutenticado();
      await tx.contextoDesafioMvp.update({ where: { id: contextoId }, data: { consumidoEn: ahora } });
      await tx.operadorGlobalMvp.update({ where: { id: operadorId }, data: { activo: true } });
      await this.evento(tx, operadorId, 'ENROLAMIENTO_CONFIRMADO');
      return true;
    });
    if (!resultado) throw ErrorOperacion.noAutenticado();
  }

  /** Unión explícita, nunca reemplazo. No toca contraseña ni factores TOTP. */
  async agregarCapacidades(identificador: string, capacidades: readonly CapacidadOperacionMvp[], referencia: string): Promise<void> {
    if (!identificadorValido(identificador) || !referencia || referencia.length > 256 || !capacidades.length
      || capacidades.some(c => !CAPACIDADES_OPERACION_MVP.includes(c))) throw ErrorOperacion.entrada();
    await this.db.prisma.$transaction(async (tx: any) => {
      const op = await tx.operadorGlobalMvp.findUnique({ where: { identificador } });
      if (!op) throw ErrorOperacion.entrada();
      const ahora = await this.lock(tx, op.id);
      const actual = await tx.operadorGlobalMvp.findUnique({ where: { id: op.id } });
      if (!actual.activo || actual.revocadoEn) throw ErrorOperacion.noAutenticado();
      let cambios = false;
      for (const capacidad of new Set(capacidades)) {
        const fila = await tx.capacidadOperadorMvp.findUnique({ where: { operadorId_capacidad: { operadorId: op.id, capacidad } } });
        if (fila && !fila.revocadaEn) continue;
        await tx.capacidadOperadorMvp.upsert({ where: { operadorId_capacidad: { operadorId: op.id, capacidad } },
          create: { id: randomUUID(), operadorId: op.id, capacidad, autorizacionReferencia: referencia },
          update: { revocadaEn: null, concedidaEn: ahora, autorizacionReferencia: referencia } });
        await this.evento(tx, op.id, 'CAPACIDAD_AGREGADA:' + capacidad, referencia);
        cambios = true;
      }
      if (cambios) {
        await tx.operadorGlobalMvp.update({ where: { id: op.id }, data: { autorizacionVersion: { increment: 1 } } });
        await tx.sesionOperacionMvp.updateMany({ where: { operadorId: op.id, revocadaEn: null }, data: { revocadaEn: ahora, revocacionMotivo: 'CAPACIDADES_CLI' } });
        await tx.contextoDesafioMvp.updateMany({ where: { operadorId: op.id, consumidoEn: null }, data: { consumidoEn: ahora } });
      }
      await this.evento(tx, op.id, cambios ? 'CAPACIDADES_ACTUALIZADAS' : 'CAPACIDADES_SIN_CAMBIOS', referencia);
    });
  }

  async revocar(identificador: string, referencia: string): Promise<void> {
    if (!referencia || referencia.length > 256) throw ErrorOperacion.entrada();
    await this.db.prisma.$transaction(async (tx: any) => {
      const op = await tx.operadorGlobalMvp.findUnique({ where: { identificador } });
      if (!op) throw ErrorOperacion.entrada();
      const ahora = await this.lock(tx, op.id);
      await this.invalidar(tx, op.id, ahora, 'REVOCACION_CLI');
      await tx.capacidadOperadorMvp.updateMany({ where: { operadorId: op.id, revocadaEn: null }, data: { revocadaEn: ahora } });
      await tx.operadorGlobalMvp.update({ where: { id: op.id }, data: { activo: false, revocadoEn: ahora, credencialVersion: { increment: 1 }, autorizacionVersion: { increment: 1 } } });
      await this.evento(tx, op.id, 'OPERADOR_REVOCADO', referencia);
    });
  }
}
