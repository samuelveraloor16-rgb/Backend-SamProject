import { BadRequestException, Injectable } from '@nestjs/common';
import type { ConsultaMiDia, ItemMiDia, MiDiaPort, PaginaMiDia } from '../../dominio/puertos/mi-dia.port';
import { PrismaService } from '../prisma/prisma.service';
import { consultaMiDia } from './mi-dia.sql';

@Injectable()
export class PrismaMiDia implements MiDiaPort {
  constructor(private readonly prisma: PrismaService) {}
  leer(usuarioId: string, q: ConsultaMiDia): Promise<PaginaMiDia> {
    return this.prisma.$transaction(async tx => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const zonas = await tx.$queryRaw<{ name: string }[]>`SELECT name FROM pg_timezone_names WHERE name = ${q.zona}`;
      if (zonas.length !== 1) throw new BadRequestException('Zona IANA no disponible');
      const [r] = await tx.$queryRaw<{ corte: Date; hoy: Date; manana: Date; total: string; items: ItemMiDia[] }[]>(consultaMiDia(usuarioId, q));
      if (!r) throw new Error('Instantánea no disponible');
      const total = Number(r.total);
      if (!Number.isSafeInteger(total)) throw new Error('Total fuera de rango');
      return { zona: q.zona, corte: r.corte.toISOString(), inicioHoy: r.hoy.toISOString(), inicioManana: r.manana.toISOString(),
        grupo: q.grupo, items: r.items.map(t => ({ ...t, fechaLimite: t.fechaLimite === null ? null : new Date(t.fechaLimite).toISOString() })),
        meta: { page: q.page, pageSize: q.pageSize, total, totalPaginas: Math.ceil(total / q.pageSize), sinFechaEnProximas: true } };
    }, { isolationLevel: 'RepeatableRead' });
  }
}
