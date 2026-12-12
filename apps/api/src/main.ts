import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import compression from 'compression';
import * as path from 'node:path';
import * as fs from 'node:fs';
import type { NextFunction, Request, Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { AppModule } from './app.module';
import { getAccessSecret } from './common/secrets';

/** Origins allowed to call the API: CORS_ORIGIN list + localhost + private LAN (phones in the lab network). */
function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // same-origin requests, curl, mobile apps
  const configured = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  if (configured.includes(origin)) return true;
  try {
    const { hostname } = new URL(origin);
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      /^192\.168\./.test(hostname) ||
      /^10\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
    );
  } catch {
    return false;
  }
}

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.cookie;
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return undefined;
}

async function bootstrap() {
  getAccessSecret(); // fail fast if the JWT secret is missing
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
    origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
    credentials: true,
  });

  const uploadsPath = path.resolve(process.cwd(), 'uploads');
  fs.mkdirSync(uploadsPath, { recursive: true });
  // Patient photos / STL scans are only served to logged-in users. The web app keeps the
  // access token in a `dl_media` cookie (path=/uploads) so plain <img src> links keep working.
  const jwt = new JwtService();
  app.use('/uploads', async (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const token =
      (header?.startsWith('Bearer ') ? header.slice(7) : undefined) ||
      readCookie(req, 'dl_media') ||
      (typeof req.query.token === 'string' ? req.query.token : undefined);
    if (!token) return res.status(401).send('Unauthorized');
    try {
      await jwt.verifyAsync(token, { secret: getAccessSecret() });
      next();
    } catch {
      res.status(401).send('Unauthorized');
    }
  });
  app.useStaticAssets(uploadsPath, { prefix: '/uploads/' });

  app.setGlobalPrefix('api');

  const port = Number(process.env.API_PORT || 4000);
  await app.listen(port, '0.0.0.0');
  console.log(`🚀 DentalLab PRO API running on http://localhost:${port}/api`);
}

bootstrap();
