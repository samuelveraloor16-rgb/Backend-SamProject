import { Module } from '@nestjs/common';
import { MI_DIA } from '../../dominio/puertos/mi-dia.port';
import { MiDiaService } from '../../aplicacion/mi-dia/mi-dia.service';
import { MiDiaController } from '../../interfaces/http/mi-dia.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaMiDia } from './prisma-mi-dia';

@Module({ imports: [PrismaModule], controllers: [MiDiaController],
  providers: [MiDiaService, { provide: MI_DIA, useClass: PrismaMiDia }] })
export class MiDiaModule {}
