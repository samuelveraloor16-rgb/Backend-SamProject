import { Injectable } from '@nestjs/common';
import type { VerificacionCorreoRepository } from '../../dominio/puertos/verificacion-correo.port';
import type { EvidenciaCorreoVerificado } from '../../dominio/puertos/correo-eventos';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PrismaVerificacionCorreoRepository implements VerificacionCorreoRepository, EvidenciaCorreoVerificado {
  constructor(private readonly prisma: PrismaService) {}

  async estado(usuarioId: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId }, select: { email: true, evidenciaCorreo: true },
    });
    if (!usuario) return null;
    const valida = usuario.evidenciaCorreo?.email === usuario.email;
    return { email: usuario.email, verificado: valida, verificadoEn: valida ? usuario.evidenciaCorreo!.verificadoEn : null };
  }

  async acredita(usuarioId: string, direccionActual: string): Promise<boolean> {
    const evidencia = await this.prisma.evidenciaCorreo.findUnique({ where: { usuarioId } });
    return evidencia?.email === direccionActual;
  }

  async reemplazarToken(usuarioId: string, tokenHash: string, ttlMinutos: number) {
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "usuarios" WHERE "id" = ${usuarioId} FOR UPDATE`;
      const usuario = await tx.usuario.findUnique({ where: { id: usuarioId }, select: { email: true, nombre: true } });
      if (!usuario) return null;
      await tx.$executeRaw`INSERT INTO "tokens_verificacion_correo"
        ("usuarioId", "tokenHash", "email", "expiraEn", "creadoEn")
        VALUES (${usuarioId}, ${tokenHash}, ${usuario.email},
          clock_timestamp() + (${ttlMinutos} * interval '1 minute'), clock_timestamp())
        ON CONFLICT ("usuarioId") DO UPDATE SET "tokenHash" = EXCLUDED."tokenHash",
          "email" = EXCLUDED."email", "expiraEn" = EXCLUDED."expiraEn", "creadoEn" = EXCLUDED."creadoEn"`;
      return usuario;
    });
  }

  async consumir(tokenHash: string): Promise<boolean> {
    return this.prisma.$transaction(async tx => {
      const localizada = await tx.tokenVerificacionCorreo.findUnique({ where: { tokenHash }, select: { usuarioId: true } });
      if (!localizada) return false;
      await tx.$queryRaw`SELECT "id" FROM "usuarios" WHERE "id" = ${localizada.usuarioId} FOR UPDATE`;
      const filas = await tx.$queryRaw<{ usuarioId: string; email: string }[]>`SELECT "usuarioId", "email"
        FROM "tokens_verificacion_correo" WHERE "usuarioId" = ${localizada.usuarioId}
          AND "tokenHash" = ${tokenHash} AND "expiraEn" >= clock_timestamp() FOR UPDATE`;
      const token = filas[0];
      if (!token) return false;
      const usuario = await tx.usuario.findUnique({ where: { id: token.usuarioId }, select: { email: true } });
      if (!usuario || usuario.email !== token.email) return false;
      await tx.$executeRaw`INSERT INTO "evidencias_correo" ("usuarioId", "email", "verificadoEn")
        VALUES (${token.usuarioId}, ${token.email}, clock_timestamp())
        ON CONFLICT ("usuarioId") DO UPDATE SET "email" = EXCLUDED."email",
          "verificadoEn" = EXCLUDED."verificadoEn"`;
      await tx.tokenVerificacionCorreo.delete({ where: { usuarioId: token.usuarioId } });
      return true;
    }, { timeout: 10000, maxWait: 5000 });
  }

  async cambiarCorreoYRevocar(usuarioId: string, email: string): Promise<void> {
    await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "usuarios" WHERE "id" = ${usuarioId} FOR UPDATE`;
      await tx.evidenciaCorreo.deleteMany({ where: { usuarioId } });
      await tx.tokenVerificacionCorreo.deleteMany({ where: { usuarioId } });
      await tx.usuario.update({ where: { id: usuarioId }, data: { email } });
    });
  }
}
