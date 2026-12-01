import { randomBytes } from 'node:crypto';
import { Controller, Get, INestApplication, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { CaptureController } from './capture/capture.controller.js';
import { Database } from './database.js';
import { FinanceController } from './finance/finance.controller.js';
import { FinanceService } from './finance/finance.service.js';
import { InsightsController } from './insights/insights.controller.js';

function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres en producción');
  }
  // En desarrollo las sesiones se invalidan al reiniciar el servidor.
  return randomBytes(32).toString('hex');
}

@Controller('health')
class HealthController {
  @Get()
  check() {
    return { ok: true };
  }
}

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({ secret: jwtSecret(), signOptions: { expiresIn: '7d' } }),
    }),
  ],
  controllers: [HealthController, AuthController, FinanceController, CaptureController, InsightsController],
  providers: [Database, FinanceService, AuthGuard],
})
export class AppModule {}

export function configureApp(app: INestApplication) {
  const origins = (process.env.CORS_ORIGINS ?? 'http://localhost:8081').split(',');
  app.enableCors({ origin: origins });
}
