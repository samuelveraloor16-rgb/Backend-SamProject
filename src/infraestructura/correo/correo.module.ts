import { Module } from '@nestjs/common';
import { CorreoDispatcher } from '../../aplicacion/correo/correo-dispatcher';
import { SinEvidenciaCorreo } from '../../dominio/puertos/correo-eventos';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { CorreoPreparacion, CorreoScheduler } from './correo-scheduler';
import { PrismaCorreoDispatchRepository } from './prisma-correo-dispatch.repository';
import { PrismaCorreoVencimientos } from './prisma-correo-vencimientos';
import { Rf21Smtp } from './rf21-smtp';

@Module({
  imports: [PrismaModule],
  providers: [CorreoPreparacion, CorreoScheduler,
    { provide: PrismaCorreoVencimientos, useFactory: (db: PrismaService) => new PrismaCorreoVencimientos(db), inject: [PrismaService] },
    { provide: CorreoDispatcher, useFactory: (db: PrismaService) => new CorreoDispatcher(
      new PrismaCorreoDispatchRepository(db), new Rf21Smtp(), new SinEvidenciaCorreo()), inject: [PrismaService] },
  ],
})
export class CorreoModule {}
