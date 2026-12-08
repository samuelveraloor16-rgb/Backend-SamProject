import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { VERSION_AVISO_GROQ } from './aviso-groq';
import type { TransaccionCuota17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { CuotaIndisponible17C } from '../../../dominio/puertos/cuota-asistente-17c.port';

export async function bloquearConsentimientoVigente(tx:TransaccionCuota17C,usuarioId:string):Promise<void> {
  const filas=await tx.$queryRaw<Array<{version:string}>>(Prisma.sql`SELECT version FROM consentimiento_groq WHERE "usuarioId"=${usuarioId} FOR SHARE`);
  if(filas.length!==1 || filas[0]?.version!==VERSION_AVISO_GROQ) throw new CuotaIndisponible17C();
}

export class ConsentimientoGroq {
  constructor(private readonly db: PrismaService) {}
  async vigente(usuarioId:string):Promise<boolean> {
    const rows = await this.db.$queryRaw<Array<{vigente:boolean}>>(Prisma.sql`SELECT EXISTS (
      SELECT 1 FROM consentimiento_groq WHERE "usuarioId"=${usuarioId} AND version=${VERSION_AVISO_GROQ}
    ) vigente`);
    if (rows.length !== 1 || typeof rows[0]?.vigente !== 'boolean') throw new Error('CONSENTIMIENTO_NO_VERIFICABLE');
    return rows[0].vigente;
  }
  async aceptar(usuarioId:string):Promise<void> {
    await this.db.$executeRaw(Prisma.sql`INSERT INTO consentimiento_groq ("usuarioId",version)
      VALUES (${usuarioId},${VERSION_AVISO_GROQ}) ON CONFLICT ("usuarioId") DO UPDATE SET version=EXCLUDED.version`);
  }
  async retirar(usuarioId:string):Promise<void> {
    await this.db.$executeRaw(Prisma.sql`DELETE FROM consentimiento_groq WHERE "usuarioId"=${usuarioId}`);
  }
}
