import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { EtiquetaEntity, EtiquetaRepository } from '../../dominio/puertos/etiqueta.repository';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PrismaEtiquetaRepository implements EtiquetaRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listarPorEspacio(espacioId: string): Promise<EtiquetaEntity[]> {
    const filas = await this.prisma.etiqueta.findMany({
      where: { espacioId },
      orderBy: { nombre: 'asc' },
    });
    return filas.map((f) => ({ ...f }));
  }

  async crear(datos: {
    nombre: string;
    color: string | null;
    espacioId: string;
  }): Promise<EtiquetaEntity> {
    return this.prisma.$transaction(async (tx) => {
      // El unique SQL (nombre, espacioId) distingue mayúsculas. La comprobación
      // del servicio no basta ante dos altas simultáneas: serializar por espacio
      // y revalidar dentro de la misma transacción, sin migración ni locks globales.
      const espacios = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "espacios_de_trabajo" WHERE "id" = ${datos.espacioId} FOR UPDATE`;
      if (!espacios.length) throw new NotFoundException('Espacio no encontrado');
      const existente = await tx.etiqueta.findFirst({
        where: { espacioId: datos.espacioId, nombre: { equals: datos.nombre, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existente) throw new ConflictException('Ya existe una etiqueta con ese nombre en el espacio');
      const f = await tx.etiqueta.create({ data: datos });
      return { ...f };
    });
  }

  async buscarPorIdsEnEspacio(espacioId: string, ids: string[]): Promise<EtiquetaEntity[]> {
    if (ids.length === 0) return [];
    const filas = await this.prisma.etiqueta.findMany({
      where: { espacioId, id: { in: ids } },
    });
    return filas.map((f) => ({ ...f }));
  }

  async existeNombreEnEspacio(espacioId: string, nombre: string): Promise<boolean> {
    const f = await this.prisma.etiqueta.findFirst({
      where: { espacioId, nombre: { equals: nombre, mode: 'insensitive' } },
      select: { id: true },
    });
    return f !== null;
  }
}
