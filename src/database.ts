import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { mkdirSync } from 'node:fs';
import pg from 'pg';

type Row = Record<string, any>;

const SCHEMA = [
  `create table if not exists users (
    id uuid primary key default gen_random_uuid(),
    email text not null unique,
    name text not null,
    password_hash text not null,
    capture_token_hash text unique,
    created_at timestamptz not null default now()
  )`,
  `create table if not exists accounts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    bank text not null,
    initial_balance_cents bigint not null,
    balance_as_of timestamptz not null default now(),
    unique (user_id, bank)
  )`,
  `create table if not exists transactions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    account_id uuid not null references accounts(id) on delete cascade,
    type text not null check (type in ('income','expense')),
    amount_cents bigint not null check (amount_cents > 0),
    category text not null,
    description text not null default '',
    source text not null check (source in ('manual','notification')),
    is_transfer boolean not null default false,
    dedupe_key text,
    occurred_at timestamptz not null default now(),
    unique (user_id, dedupe_key)
  )`,
  `create index if not exists transactions_user_date on transactions (user_id, occurred_at desc)`,
  `create table if not exists budgets (
    user_id uuid not null references users(id) on delete cascade,
    category text not null,
    month_limit_cents bigint not null check (month_limit_cents > 0),
    primary key (user_id, category)
  )`,
];

/** PostgreSQL si hay DATABASE_URL; si no, PGlite (Postgres embebido) para desarrollo y pruebas. */
@Injectable()
export class Database implements OnModuleInit, OnModuleDestroy {
  private run!: (sql: string, params: unknown[]) => Promise<Row[]>;
  private close!: () => Promise<void>;

  async onModuleInit() {
    const url = process.env.DATABASE_URL;
    if (url) {
      const pool = new pg.Pool({ connectionString: url });
      this.run = async (sql, params) => (await pool.query(sql, params)).rows;
      this.close = () => pool.end();
    } else {
      if (process.env.NODE_ENV === 'production') {
        throw new Error('DATABASE_URL es obligatorio en producción');
      }
      const { PGlite } = await import('@electric-sql/pglite');
      const dir = process.env.PGLITE_DIR ?? '.data/db';
      if (!dir.startsWith('memory://')) mkdirSync(dir, { recursive: true });
      const lite = new PGlite(dir);
      this.run = async (sql, params) => (await lite.query<Row>(sql, params)).rows;
      this.close = () => lite.close();
    }
    for (const statement of SCHEMA) await this.run(statement, []);
  }

  async onModuleDestroy() {
    await this.close();
  }

  query(sql: string, params: unknown[] = []) {
    return this.run(sql, params);
  }
}
