import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { AuthGuard, UserId } from '../auth/auth.guard.js';
import { BANKS } from '../capture/parser.js';
import { Database } from '../database.js';
import { parse } from '../validate.js';
import { FinanceService } from './finance.service.js';

const money = z.number().int().min(-1e15).max(1e15);
const category = z.string().trim().min(1).max(30);
const account = z.object({ bank: z.enum(BANKS), balanceCents: money });
const transaction = z.object({
  accountId: z.uuid(),
  type: z.enum(['income', 'expense']),
  amountCents: money.positive(),
  category,
  description: z.string().max(160).default(''),
});
const changes = z.object({ category: category.optional(), isTransfer: z.boolean().optional() });
const budget = z.object({ category, limitCents: money.positive() });

@Controller()
@UseGuards(AuthGuard)
export class FinanceController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(FinanceService) private readonly finance: FinanceService,
  ) {}

  @Get('summary')
  summary(@UserId() userId: string) {
    return this.finance.summary(userId);
  }

  /** Crea la cuenta o corrige su saldo: el valor enviado es el saldo real en este momento. */
  @Put('accounts')
  async saveAccount(@UserId() userId: string, @Body() body: unknown) {
    const { bank, balanceCents } = parse(account, body);
    await this.db.query(
      `insert into accounts (user_id, bank, initial_balance_cents, balance_as_of) values ($1,$2,$3,$4)
       on conflict (user_id, bank) do update set initial_balance_cents = $3, balance_as_of = $4`,
      [userId, bank, balanceCents, new Date().toISOString()],
    );
    return this.finance.accounts(userId);
  }

  @Get('transactions')
  transactions(@UserId() userId: string) {
    return this.finance.transactions(userId);
  }

  @Post('transactions')
  async addTransaction(@UserId() userId: string, @Body() body: unknown) {
    const input = parse(transaction, body);
    const created = await this.finance.addTransaction(userId, {
      ...input,
      source: 'manual',
      occurredAt: new Date(),
    });
    if (!created) throw new NotFoundException('Cuenta no encontrada');
    return created;
  }

  /** Permite corregir la categoría o la detección de traslados. */
  @Patch('transactions/:id')
  async editTransaction(@UserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    const input = parse(changes, body);
    const [row] = await this.db.query(
      `update transactions set category = coalesce($3, category), is_transfer = coalesce($4, is_transfer)
       where id = $1 and user_id = $2 returning id`,
      [parse(z.uuid(), id), userId, input.category ?? null, input.isTransfer ?? null],
    );
    if (!row) throw new NotFoundException();
    return row;
  }

  @Delete('transactions/:id')
  async deleteTransaction(@UserId() userId: string, @Param('id') id: string) {
    const [row] = await this.db.query(
      'delete from transactions where id=$1 and user_id=$2 returning id',
      [parse(z.uuid(), id), userId],
    );
    if (!row) throw new NotFoundException();
    return row;
  }

  @Put('budgets')
  async saveBudget(@UserId() userId: string, @Body() body: unknown) {
    const input = parse(budget, body);
    await this.db.query(
      `insert into budgets (user_id, category, month_limit_cents) values ($1,$2,$3)
       on conflict (user_id, category) do update set month_limit_cents = $3`,
      [userId, input.category, input.limitCents],
    );
    return (await this.finance.summary(userId)).budgets;
  }
}
