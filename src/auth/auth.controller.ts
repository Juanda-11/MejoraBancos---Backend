import {
  Body,
  ConflictException,
  Controller,
  HttpCode,
  Inject,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { Database } from '../database.js';
import { parse } from '../validate.js';
import { AuthGuard, UserId } from './auth.guard.js';
import { hashPassword, sha256, verifyPassword } from './crypto.js';

const credentials = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('correo no válido')),
  password: z.string().min(8, 'mínimo 8 caracteres').max(128),
});
const registration = credentials.extend({ name: z.string().trim().min(1).max(60) });

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(JwtService) private readonly jwt: JwtService,
  ) {}

  @Post('register')
  async register(@Body() body: unknown) {
    const { email, password, name } = parse(registration, body);
    const [user] = await this.db.query(
      `insert into users (email, name, password_hash) values ($1,$2,$3)
       on conflict (email) do nothing returning id, name`,
      [email, name, await hashPassword(password)],
    );
    if (!user) throw new ConflictException('Ese correo ya está registrado');
    return this.session(user.id, user.name);
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown) {
    const { email, password } = parse(credentials, body);
    const [user] = await this.db.query('select * from users where email = $1', [email]);
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }
    return this.session(user.id, user.name);
  }

  /** Token que solo sirve para enviar notificaciones. Generar uno nuevo revoca el anterior. */
  @Post('capture-token')
  @UseGuards(AuthGuard)
  async captureToken(@UserId() userId: string) {
    const token = randomBytes(24).toString('base64url');
    await this.db.query('update users set capture_token_hash = $1 where id = $2', [sha256(token), userId]);
    return { token };
  }

  private async session(id: string, name: string) {
    return { token: await this.jwt.signAsync({ sub: id }), name };
  }
}
