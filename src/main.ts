import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './interfaces/http/http-exception.filter';
import { selectHttpHost } from './bootstrap/http-host';
import { instalarTransportePrivado17B2 } from './interfaces/http/asistente-17b2/transporte-17b2';

async function bootstrap(): Promise<void> {
  const host = selectHttpHost(process.env.HOST);
  const app = await NestFactory.create(AppModule);
  instalarTransportePrivado17B2(app);

  app.use(helmet());
  const corsOrigin = process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()) ?? true;
  app.enableCors({ origin: corsOrigin, exposedHeaders: ['Idempotency-Replayed', 'Retry-After', 'X-Sam-Request-Status'] });

  // Base URL de la API: /api/v1 (ver docs/orquestacion/CONTRATO_API.md)
  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, host);
  new Logger('Bootstrap').log(`SamProject API escuchando en http://${host === '::1' ? '[::1]' : host}:${port}/api/v1`);
}

void bootstrap();
