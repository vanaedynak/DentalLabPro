import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import compression from 'compression';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(compression());
  app.enableCors({
    origin: true,
    credentials: true,
  });

  const uploadsPath = path.resolve(process.cwd(), 'uploads');
  fs.mkdirSync(uploadsPath, { recursive: true });
  app.useStaticAssets(uploadsPath, { prefix: '/uploads/' });

  app.getHttpAdapter().get('/api/health', (_req: any, res: any) => res.json({ ok: true }));
  app.setGlobalPrefix('api');

  // Render and similar hosts pass the port in PORT.
  const port = Number(process.env.PORT || process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`🚀 DentalLab PRO API running on http://localhost:${port}/api`);
}

bootstrap();
