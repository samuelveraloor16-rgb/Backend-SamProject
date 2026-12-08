import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import path from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { cargarConfiguracionOperacion, raizProyectoDesde } from './configuracion';
import type { ClienteOperacion, PersistenciaOperacion } from '../dominio/persistencia-operacion.port';


/**
 * Cliente Prisma AISLADO del esquema operacion-mvp. No importa el cliente
 * del sandbox móvil. Las proyecciones de negocio se usan exclusivamente en SELECT.
 */
@Injectable()
export class PrismaOperacionService implements PersistenciaOperacion, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('PrismaOperacionMvp');
  private readonly cliente: ClienteOperacion;

  constructor() {
    const config = cargarConfiguracionOperacion();
    const raiz = raizProyectoDesde(__dirname);
    const rutaCliente = path.join(raiz, 'prisma', 'generated', 'operacion-mvp');
    // Carga dinámica: evita que tsc arrastre el cliente generado al programa y
    // mantiene intacto el cliente Prisma del artefacto móvil.
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- cliente aislado generado fuera del programa TS
    const generado = require(rutaCliente) as {
      PrismaClient: new (opciones: Record<string, unknown>) => ClienteOperacion;
    };
    this.cliente = new generado.PrismaClient({
      adapter: new PrismaPg({ connectionString: config.databaseUrl, options: '-c timezone=UTC' }),
      log: [],
    });
  }

  get prisma(): ClienteOperacion {
    return this.cliente;
  }

  async onModuleInit(): Promise<void> {
    await this.cliente.$connect();
    const [id] = await this.cliente.$queryRawUnsafe("SELECT host(inet_server_addr()) host,inet_server_port() port,current_database() db,(SELECT oid::int FROM pg_database WHERE datname=current_database()) oid,(SELECT system_identifier::text FROM pg_control_system()) system_id");
    if (id.host !== '127.0.0.1' || id.port !== 55432 || id.db !== 'samproject_expo' || id.oid !== 24577 || id.system_id !== '7714437010241724400') {
      await this.cliente.$disconnect();
      throw new Error('DESTINO_OPERACION_NO_AUTORIZADO');
    }
    this.logger.log('Prisma operación MVP conectado');
  }

  async onModuleDestroy(): Promise<void> {
    await this.cliente.$disconnect();
  }
}
