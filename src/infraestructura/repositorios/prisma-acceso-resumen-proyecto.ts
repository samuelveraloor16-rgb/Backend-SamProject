import type { AccesoResumenProyecto } from '../../dominio/puertos/resumen-proyecto-asistente.port';
import { PrismaService } from '../prisma/prisma.service';
import { errorLecturaAsistente } from './error-lectura-asistente';

/** No usa tx de métricas ni resultados previamente autorizados. Sin escrituras. */
export class PrismaAccesoResumenProyecto implements AccesoResumenProyecto {
  constructor(private readonly prisma: PrismaService) {}

  async leerActual(proyectoId: string, usuarioId: string) {
    try {
      const proyecto = await this.prisma.proyecto.findFirst({
        where: { id: proyectoId, eliminadoEn: null, espacio: { membresias: { some: { usuarioId } } } },
        select: { espacioId: true, espacio: { select: { asistenteActivo: true } } },
      });
      return proyecto ? { espacioId: proyecto.espacioId, asistenteActivo: proyecto.espacio.asistenteActivo } : null;
    } catch (error) { errorLecturaAsistente(error); }
  }
}
