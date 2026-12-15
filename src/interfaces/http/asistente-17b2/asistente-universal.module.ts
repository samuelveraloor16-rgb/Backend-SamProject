import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { PrismaModule } from '../../../infraestructura/prisma/prisma.module';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaUsuarioRepository } from '../../../infraestructura/repositorios/prisma-usuario.repository';
import { USUARIO_REPOSITORY } from '../../../dominio/puertos/usuario.repository';
import { JwtStrategy } from '../jwt.strategy';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { AsistenteUniversalController, CONSULTA_UNIVERSAL } from './asistente-universal.controller';
import { AsistenteUniversalService } from '../../../aplicacion/asistente/asistente-universal.service';
import { PrismaAutoridadUniversal } from '../../../infraestructura/repositorios/prisma-autoridad-universal';
import { PrismaConsultaDurable } from '../../../infraestructura/repositorios/prisma-consulta-durable';
import { MotorUniversalLocal } from '../../../infraestructura/repositorios/motor-universal-local';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';

@Module({
  imports:[ConfigModule,PrismaModule,PassportModule.register({defaultStrategy:'jwt'}),JwtModule.registerAsync({imports:[ConfigModule],inject:[ConfigService],useFactory:(c:ConfigService)=>({secret:c.get<string>('JWT_SECRET')})})],
  controllers:[AsistenteUniversalController],providers:[JwtStrategy,Jwt17B2Guard,PrismaUsuarioRepository,
    {provide:USUARIO_REPOSITORY,useExisting:PrismaUsuarioRepository},
    {provide:CONSULTA_UNIVERSAL,inject:[PrismaService,JwtService,PrismaUsuarioRepository],useFactory:(db:PrismaService,jwt:JwtService,usuarios:PrismaUsuarioRepository)=>
      new AsistenteUniversalService(t=>new JwtIdentidadAsistente(jwt,usuarios,()=>t),new PrismaAutoridadUniversal(db),new PrismaConsultaDurable(db),new MotorUniversalLocal(db))}]
})
export class AsistenteUniversalModule {}
