import { Module } from '@nestjs/common';

/**
 * G2.1: esqueleto deliberadamente desconectado de AppModule y módulos activos.
 * Sin controllers, guards, providers, persistencia o integración de auth.
 * Los futuros adaptadores dependerán de puertos propios del dominio; no se
 * declaran puertos sin consumidor ni se reutiliza autoridad de workspace.
 */
@Module({})
export class OperacionGlobalModule {}
