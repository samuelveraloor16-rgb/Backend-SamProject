import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { USUARIO_REPOSITORY, type UsuarioRepository } from '../../../dominio/puertos/usuario.repository';
import { PrismaModule } from '../../../infraestructura/prisma/prisma.module';
import { PrismaService } from '../../../infraestructura/prisma/prisma.service';
import { PrismaUsuarioRepository } from '../../../infraestructura/repositorios/prisma-usuario.repository';
import { PrismaAccesoResumenProyecto } from '../../../infraestructura/repositorios/prisma-acceso-resumen-proyecto';
import { PrismaCuotaAsistente17C } from '../../../infraestructura/repositorios/prisma-cuota-asistente-17c';
import { PrismaCuotaReservas } from '../../../infraestructura/repositorios/prisma-cuota-reservas';
import { PrismaConsultaDurable } from '../../../infraestructura/repositorios/prisma-consulta-durable';
import { huellaAccesoProyecto } from '../../../infraestructura/repositorios/huella-acceso-proyecto';
import { componerAsistente17A } from '../../../infraestructura/repositorios/componer-asistente-17a';
import { JwtIdentidadAsistente } from '../../../infraestructura/seguridad/jwt-identidad-asistente';
import { ProveedorNoConfigurado17B2 } from '../../../infraestructura/seguridad/proveedor-no-configurado-17b2';
import { JwtStrategy } from '../jwt.strategy';
import { Asistente17B2Controller } from './asistente-17b2.controller';
import { FRONTERA_17B2, FronteraAsistente17B2 } from './frontera-17b2';
import { Jwt17B2Guard } from './jwt-17b2.guard';
import { CONSUMO_LOCAL, ConsumoLocalController } from './consumo-local.controller';
import { PrismaPresupuestoLocal } from '../../../infraestructura/repositorios/prisma-presupuesto-local';
import { LIMITES_FREE_LOCALES } from '../../../aplicacion/asistente/politica-local-consumo';

// Barrera de autorización de B1, NO configuración. Cambiarla exige autorización posterior.
const ACTIVACION_PRODUCTIVA_AUTORIZADA_B1: boolean = false;

@Module({})
class AsistenteB1Module {}

/** Única entrada de registro productivo preparada. Ni true ni env pueden abrir B1.
 * AppModule/main NO la invocan. OFF no importa módulos ni construye dependencias.
 */
export function registroProductivoAsistenteB1(configuracion: unknown = false): DynamicModule {
  if (!ACTIVACION_PRODUCTIVA_AUTORIZADA_B1) return { module: AsistenteB1Module };
  return prepararModuloInternoAsistenteB1(configuracion);
}

/** Preparación explícita para composición INTERNA, nunca leer env ni llamar desde bootstrap.
 * true booleano prepara metadatos; no arranca servidor ni instala transporte.
 * El llamador aislado debe aportar config JWT servidor y transporte17B2 antes de init.
 */
export function prepararModuloInternoAsistenteB1(habilitado: unknown = false): DynamicModule {
  if (habilitado !== true) return { module: AsistenteB1Module };
  return {
    module: AsistenteB1Module,
    imports: [ConfigModule, PrismaModule, PassportModule.register({ defaultStrategy: 'jwt' }),
      JwtModule.registerAsync({ imports: [ConfigModule], inject: [ConfigService],
        useFactory: (config: ConfigService) => ({ secret: config.get<string>('JWT_SECRET') }) })],
    controllers: [Asistente17B2Controller, ConsumoLocalController],
    providers: [
      JwtStrategy, Jwt17B2Guard, PrismaUsuarioRepository,
      { provide: USUARIO_REPOSITORY, useExisting: PrismaUsuarioRepository },
      ProveedorNoConfigurado17B2,
      { provide: CONSUMO_LOCAL, inject: [PrismaService, JwtService, USUARIO_REPOSITORY],
        useFactory: (prisma: PrismaService, jwt: JwtService, usuarios: UsuarioRepository) => ({
          verificar: async (token: string, usuarioId: string) =>
            (await new JwtIdentidadAsistente(jwt, usuarios, () => token).verificarActual())?.usuarioId === usuarioId,
          leer: (usuarioId: string) => new PrismaPresupuestoLocal(prisma, LIMITES_FREE_LOCALES).consumo(usuarioId),
        }) },
      { provide: PrismaAccesoResumenProyecto, inject: [PrismaService],
        useFactory: (prisma: PrismaService) => new PrismaAccesoResumenProyecto(prisma) },
      { provide: PrismaCuotaAsistente17C, inject: [PrismaService],
        useFactory: (prisma: PrismaService) => new PrismaCuotaAsistente17C(prisma) },
      { provide: FRONTERA_17B2,
        inject: [PrismaService, JwtService, USUARIO_REPOSITORY, PrismaAccesoResumenProyecto,
          PrismaCuotaAsistente17C, ProveedorNoConfigurado17B2],
        useFactory: (prisma: PrismaService, jwt: JwtService, usuarios: UsuarioRepository,
          acceso: PrismaAccesoResumenProyecto, cuota: PrismaCuotaAsistente17C,
          proveedor: ProveedorNoConfigurado17B2) => new FronteraAsistente17B2({
          identidad: token => new JwtIdentidadAsistente(jwt, usuarios, () => token), acceso, cuota, reservaLocal: new PrismaCuotaReservas(prisma),
          durable: new PrismaConsultaDurable(prisma),
          huellaAcceso:(p,u,e)=>huellaAccesoProyecto(prisma,p,u,e),
          verificarConsentimiento: async () => undefined, // Proveedor OFF, sin egreso ni aceptación automática.
          crear: (identidad, contexto, deadlineTotalMs) => componerAsistente17A(prisma, identidad,
            acceso, contexto, proveedor, { maxIteraciones: 3, deadlineTotalMs }),
        }) },
    ],
  };
}
