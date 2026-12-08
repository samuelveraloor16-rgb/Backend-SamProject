import { Module } from '@nestjs/common';
import { OperacionMvpController } from './interfaces/operacion-mvp.controller';
import { OperacionMvpService } from './aplicacion/operacion-mvp.service';
import { PrismaOperacionService } from './infraestructura/prisma-operacion.service';
import { CookieOperacion } from './interfaces/cookie-operacion';
import { ConsultasMvpController } from './interfaces/consultas-mvp.controller';
import { ConsultasMvpService } from './aplicacion/consultas-mvp.service';
import { PERSISTENCIA_OPERACION } from './dominio/persistencia-operacion.port';

/** Sin AppModule, scheduler, workers, JWT móvil ni composición del laboratorio. */
@Module({
  controllers: [OperacionMvpController, ConsultasMvpController],
  providers: [OperacionMvpService, ConsultasMvpService, PrismaOperacionService, CookieOperacion, { provide: PERSISTENCIA_OPERACION, useExisting: PrismaOperacionService }],
})
export class OperacionMvpModule {}
