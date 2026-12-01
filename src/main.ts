import { NestFactory } from '@nestjs/core';
import { AppModule, configureApp } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}

bootstrap().catch((error) => {
  // Deja el motivo en el registro del servidor antes de salir.
  console.error('El servidor no pudo iniciar:', error);
  process.exit(1);
});
