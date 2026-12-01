import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule, configureApp } from '../src/app.module.js';

describe('API', () => {
  let app: INestApplication;

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    delete process.env.GEMINI_API_KEY;
    process.env.PGLITE_DIR = 'memory://';
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.init();
  }, 60_000);
  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());
  async function user(email: string) {
    const res = await http()
      .post('/auth/register')
      .send({ name: 'Prueba', email, password: 'clave-de-prueba' })
      .expect(201);
    return { authorization: `Bearer ${res.body.token}` };
  }

  it('protege las rutas', async () => {
    await http().get('/summary').expect(401);
    await http().post('/capture').send({ app: 'Nu', text: 'x' }).expect(401);
  });

  it('captura, deduplica, detecta traslados y avisa del presupuesto', async () => {
    const auth = await user('a@example.test');
    for (const bank of ['nequi', 'nu']) {
      await http().put('/accounts').set(auth).send({ bank, balanceCents: 10_000_000 }).expect(200);
    }
    await http().put('/budgets').set(auth).send({ category: 'Comida', limitCents: 4_000_000 }).expect(200);
    const { body } = await http().post('/auth/capture-token').set(auth).expect(201);
    const receivedAt = new Date().toISOString();
    const send = (appName: string, text: string) =>
      http()
        .post('/capture')
        .set('x-capture-token', body.token)
        .send({ app: appName, text, receivedAt })
        .expect(200);

    const first = await send('Nequi', 'Compraste $35.000 en Rappi');
    expect(first.body).toMatchObject({ status: 'saved', alert: { status: 'warning' } });
    expect((await send('Nequi', 'Compraste $35.000 en Rappi')).body.status).toBe('duplicate');
    await send('Nequi', 'Enviaste $10.000');
    await send('Nu', 'Recibiste $10.000');
    expect((await send('Davivienda', 'Recibiste $10.000')).body.reason).toBe('bank_not_added');

    const summary = (await http().get('/summary').set(auth).expect(200)).body;
    expect(summary).toMatchObject({ totalCents: 16_500_000, expenseCents: 3_500_000, incomeCents: 0 });
  });

  it('aísla los datos entre usuarios', async () => {
    const a = await user('b@example.test');
    const b = await user('c@example.test');
    const accounts = await http().put('/accounts').set(a).send({ bank: 'nu', balanceCents: 0 });
    await http()
      .post('/transactions')
      .set(b)
      .send({ accountId: accounts.body[0].id, type: 'expense', amountCents: 100, category: 'Otros' })
      .expect(404);
    expect((await http().get('/transactions').set(b)).body).toEqual([]);
  });

  it('valida entradas y avisa si falta la IA', async () => {
    const auth = await user('d@example.test');
    await http().put('/accounts').set(auth).send({ bank: 'otro', balanceCents: 1.5 }).expect(400);
    await http().post('/insights').set(auth).expect(503);
  });
});
