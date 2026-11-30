import type { FuentesRetenidas17A } from '../../aplicacion/asistente/captura-herramientas-17a';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaResumenRetenido17A } from './prisma-resumen-retenido-17a';
import { PrismaListarTareasAsistente } from './prisma-listar-tareas-asistente';
import { PrismaProximosVencimientosAsistente } from './prisma-proximos-vencimientos-asistente';
import { PrismaCargaPersonaRepository } from './prisma-carga-persona.repository';
import { PrismaEstimacionIndisponible } from './prisma-estimacion-indisponible';

export function fuentesRetenidas17A(prisma: PrismaService, proyectoId: string, usuarioId: string, espacioId: string): FuentesRetenidas17A {
  return {
    resumen: () => new PrismaResumenRetenido17A(prisma, proyectoId, usuarioId, espacioId),
    listar: () => new PrismaListarTareasAsistente(prisma),
    proximos: () => new PrismaProximosVencimientosAsistente(prisma),
    carga: () => new PrismaCargaPersonaRepository(prisma),
    estimacion: () => new PrismaEstimacionIndisponible(prisma),
  };
}
