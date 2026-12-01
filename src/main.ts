import { NestFactory } from '@nestjs/core';
import { AppModule, configureApp } from './app.module.js';

const app = await NestFactory.create(AppModule);
configureApp(app);
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
