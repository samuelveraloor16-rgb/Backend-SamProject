import { Module, type DynamicModule, type INestApplication } from '@nestjs/common';
import { FRONTERA_HTTP_GLOBAL, FronteraHttpGlobal, type DependenciasHttpGlobal } from './frontera-http-global';
import { ContextoHttpGlobalGuard, PreauthHttpGlobalGuard, SesionHttpGlobalGuard } from './guards-http-global';
import { OperacionGlobalHttpController } from './operacion-global.controller';
import { FiltroHttpOperacionGlobal } from './errores-http-global';

/** No @Global, AppModule, env switch, JWT, PrismaService, listener o defaults.
 * Módulo vacío si se importa sin la factory explícita. NO composición operativa.
 */
@Module({})
export class OperacionGlobalHttpPreparadoModule {}

export function prepararHttpGlobalPrivado(d: DependenciasHttpGlobal): {
  modulo: DynamicModule; instalarTransporte(app: INestApplication): void;
} {
  const frontera = new FronteraHttpGlobal(d); // valida dependencias obligatorias antes de crear rutas
  return {
    modulo: { module: OperacionGlobalHttpPreparadoModule, controllers: [OperacionGlobalHttpController],
      providers: [{ provide: FRONTERA_HTTP_GLOBAL, useValue: frontera }, ContextoHttpGlobalGuard,
        PreauthHttpGlobalGuard, SesionHttpGlobalGuard, FiltroHttpOperacionGlobal] },
    instalarTransporte: app => frontera.instalar(app),
  };
}
