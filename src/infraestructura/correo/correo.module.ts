import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { CorreoDispatcher } from '../../aplicacion/correo/correo-dispatcher';
import { SinEvidenciaCorreo } from '../../dominio/puertos/correo-eventos';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { CorreoPreparacion, CorreoScheduler } from './correo-scheduler';
import { PrismaCorreoDispatchRepository } from './prisma-correo-dispatch.repository';
import { PrismaCorreoVencimientos } from './prisma-correo-vencimientos';
import { Rf21Smtp } from './rf21-smtp';
import { smtpVariablesFrom } from './smtp-config';

@Module({
  imports: [PrismaModule, ConfigModule],
  providers: [CorreoPreparacion, CorreoScheduler,
    { provide: PrismaCorreoVencimientos, useFactory: (db: PrismaService) => new PrismaCorreoVencimientos(db), inject: [PrismaService] },
    { provide: CorreoDispatcher, useFactory: (db: PrismaService, config: ConfigService) => new CorreoDispatcher(
      new PrismaCorreoDispatchRepository(db), new Rf21Smtp(() => smtpVariablesFrom(k => config.get<string>(k))),
      new SinEvidenciaCorreo()), inject: [PrismaService, ConfigService] },
  ],
})
export class CorreoModule {}
