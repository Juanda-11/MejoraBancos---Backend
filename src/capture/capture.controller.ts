import { Body, Controller, Headers, HttpCode, Inject, Post, UnauthorizedException } from '@nestjs/common';
import { z } from 'zod';
import { sha256 } from '../auth/crypto.js';
import { Database } from '../database.js';
import { FinanceService } from '../finance/finance.service.js';
import { parse } from '../validate.js';
import { detectBank, parseNotification } from './parser.js';

const notification = z.object({
  app: z.string().min(1).max(120),
  title: z.string().max(200).default(''),
  text: z.string().min(1).max(1000),
  receivedAt: z.iso.datetime({ offset: true }).optional(),
});

@Controller('capture')
export class CaptureController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(FinanceService) private readonly finance: FinanceService,
  ) {}

  @Post()
  @HttpCode(200)
  async capture(@Headers('x-capture-token') token: string | undefined, @Body() body: unknown) {
    const [user] = token
      ? await this.db.query('select id from users where capture_token_hash = $1', [sha256(token)])
      : [];
    if (!user) throw new UnauthorizedException();

    const input = parse(notification, body);
    const bank = detectBank(input.app);
    if (!bank) return { status: 'ignored', reason: 'unknown_app' };
    const result = parseNotification(input.title, input.text);
    if (!result.ok) return { status: 'ignored', reason: result.reason };

    // Sin cuenta no se registra: el usuario decide qué bancos seguir.
    const account = await this.finance.accountFor(user.id, bank);
    if (!account) return { status: 'ignored', reason: 'bank_not_added' };

    const occurredAt = input.receivedAt ? new Date(input.receivedAt) : new Date();
    // La misma notificación en el mismo minuto cuenta una sola vez.
    const minute = Math.floor(occurredAt.getTime() / 60_000);
    const created = await this.finance.addTransaction(user.id, {
      ...result.movement,
      accountId: account.id,
      source: 'notification',
      occurredAt,
      dedupeKey: sha256(`${bank}|${input.title}|${input.text}|${minute}`),
    });
    if (!created) return { status: 'duplicate' };
    await this.finance.matchTransfer(user.id, created.id);
    const { budgets } = await this.finance.summary(user.id);
    const alert = budgets.find((b) => b.category === result.movement.category && b.status !== 'ok');
    return { status: 'saved', id: created.id, alert: alert ?? null };
  }
}
