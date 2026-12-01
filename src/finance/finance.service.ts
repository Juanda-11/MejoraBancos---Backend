import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../database.js';

export interface NewTransaction {
  accountId: string;
  type: 'income' | 'expense';
  amountCents: number;
  category: string;
  description: string;
  source: 'manual' | 'notification';
  occurredAt: Date;
  dedupeKey?: string;
}

/** Inicio del mes actual en Colombia (UTC-5, sin horario de verano). */
export function monthStart(now = new Date()): Date {
  const local = new Date(now.getTime() - 5 * 3_600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, 5));
}

export function budgetStatus(spent: number, limit: number) {
  return spent > limit ? 'exceeded' : spent >= limit * 0.8 ? 'warning' : 'ok';
}

@Injectable()
export class FinanceService {
  constructor(@Inject(Database) private readonly db: Database) {}

  async accountFor(userId: string, bank: string) {
    const [account] = await this.db.query('select id from accounts where user_id=$1 and bank=$2', [userId, bank]);
    return account as { id: string } | undefined;
  }

  async accounts(userId: string) {
    const rows = await this.db.query(
      `select a.id, a.bank, a.initial_balance_cents + coalesce(sum(
         case when t.type='income' then t.amount_cents else -t.amount_cents end), 0) as balance,
         greatest(a.balance_as_of, max(t.occurred_at)) as updated_at
       from accounts a
       left join transactions t on t.account_id = a.id and t.occurred_at >= a.balance_as_of
       where a.user_id = $1 group by a.id order by a.bank`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.id as string,
      bank: r.bank as string,
      balanceCents: Number(r.balance),
      updatedAt: r.updated_at,
    }));
  }

  /** Devuelve null si la cuenta no es del usuario o si el movimiento ya existía. */
  async addTransaction(userId: string, t: NewTransaction) {
    const [row] = await this.db.query(
      `insert into transactions
         (user_id, account_id, type, amount_cents, category, description, source, occurred_at, dedupe_key)
       select a.user_id, a.id, $3, $4, $5, $6, $7, $8, $9 from accounts a where a.id = $2 and a.user_id = $1
       on conflict (user_id, dedupe_key) do nothing returning id`,
      [
        userId, t.accountId, t.type, t.amountCents, t.category, t.description, t.source,
        t.occurredAt.toISOString(), t.dedupeKey ?? null,
      ],
    );
    return (row as { id: string } | undefined) ?? null;
  }

  /** Salida y entrada iguales entre cuentas propias, con menos de 10 minutos: es un traslado. */
  async matchTransfer(userId: string, id: string) {
    const [pair] = await this.db.query(
      `select o.id from transactions n join transactions o
         on o.user_id = n.user_id and o.account_id <> n.account_id and o.type <> n.type
         and o.amount_cents = n.amount_cents and not o.is_transfer
         and o.occurred_at between n.occurred_at - interval '10 minutes'
                               and n.occurred_at + interval '10 minutes'
       where n.id = $1 and n.user_id = $2 limit 1`,
      [id, userId],
    );
    if (pair) {
      await this.db.query('update transactions set is_transfer = true where id in ($1, $2)', [id, pair.id]);
    }
  }

  async transactions(userId: string) {
    const rows = await this.db.query(
      `select t.*, a.bank from transactions t join accounts a on a.id = t.account_id
       where t.user_id = $1 order by t.occurred_at desc limit 100`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.id,
      bank: r.bank,
      type: r.type,
      amountCents: Number(r.amount_cents),
      category: r.category,
      description: r.description,
      source: r.source,
      isTransfer: r.is_transfer,
      occurredAt: r.occurred_at,
    }));
  }

  async summary(userId: string) {
    const accounts = await this.accounts(userId);
    const totals = await this.db.query(
      `select type, category, sum(amount_cents) as total from transactions
       where user_id = $1 and occurred_at >= $2 and not is_transfer
       group by type, category order by total desc`,
      [userId, monthStart().toISOString()],
    );
    const sum = (type: string) =>
      totals.filter((r) => r.type === type).reduce((n, r) => n + Number(r.total), 0);
    const byCategory = totals
      .filter((r) => r.type === 'expense')
      .map((r) => ({ category: r.category as string, totalCents: Number(r.total) }));
    const limits = await this.db.query('select * from budgets where user_id = $1 order by category', [userId]);
    const budgets = limits.map((b) => {
      const spentCents = byCategory.find((c) => c.category === b.category)?.totalCents ?? 0;
      const limitCents = Number(b.month_limit_cents);
      return {
        category: b.category as string,
        limitCents,
        spentCents,
        status: budgetStatus(spentCents, limitCents),
      };
    });
    return {
      totalCents: accounts.reduce((n, a) => n + a.balanceCents, 0),
      incomeCents: sum('income'),
      expenseCents: sum('expense'),
      accounts,
      byCategory,
      budgets,
    };
  }
}
