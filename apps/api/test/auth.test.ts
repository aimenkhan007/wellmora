import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../src/lib/seed';
import { auditCount, harness, shutdown, type Harness } from './helpers';

let h: Harness;
beforeAll(async () => {
  h = await harness();
});
afterAll(async () => {
  await h.close();
  await shutdown();
});

describe('auth', () => {
  it('every seeded demo account can log in and gets the right role', async () => {
    for (const a of DEMO_ACCOUNTS) {
      const res = await request(h.app).post('/auth/login').send({ email: a.email, password: DEMO_PASSWORD });
      expect(res.status, a.email).toBe(200);
      expect(res.body.user.role).toBe(a.role);
      expect(res.body.accessToken).toBeTypeOf('string');
      // refresh token goes in an httpOnly cookie, not the body (for web clients)
      expect(res.body.refreshToken).toBeUndefined();
      expect(String(res.headers['set-cookie'])).toMatch(/wm_refresh=.*HttpOnly/i);
    }
  });

  it('rejects a wrong password with 401 and the same message as an unknown email', async () => {
    const wrong = await request(h.app).post('/auth/login').send({ email: 'admin@wellmora.demo', password: 'nope' });
    const unknown = await request(h.app).post('/auth/login').send({ email: 'nobody@wellmora.demo', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('validates bodies with Zod', async () => {
    const res = await request(h.app).post('/auth/login').send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('rate limits repeated logins', async () => {
    const email = 'ratelimit@wellmora.demo';
    let last = 0;
    for (let i = 0; i < 31; i++) {
      last = (await request(h.app).post('/auth/login').send({ email, password: 'x' })).status;
    }
    expect(last).toBe(429);
  });

  it('registers a patient, then refresh rotates the token and the old one stops working', async () => {
    const agent = request(h.app);
    const reg = await agent
      .post('/auth/register')
      .set('x-client', 'mobile')
      .send({ email: 'new.patient@example.com', password: 'longenough', firstName: 'Test', lastName: 'Person', dob: '1990-05-01' });
    expect(reg.status).toBe(201);
    expect(reg.body.user.role).toBe('patient');
    expect(reg.body.user.patientId).toBeTruthy();
    const first = reg.body.refreshToken as string;

    const r1 = await agent.post('/auth/refresh').set('x-client', 'mobile').send({ refreshToken: first });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(first);

    const reuse = await agent.post('/auth/refresh').send({ refreshToken: first });
    expect(reuse.status).toBe(401);
  });

  it('writes an audit event on login', async () => {
    const before = await auditCount({ action: 'login' });
    await h.login('dr.abbas@wellmora.demo');
    expect(await auditCount({ action: 'login' })).toBe(before + 1);
  });

  it('rejects requests without a token', async () => {
    expect((await request(h.app).get('/patients')).status).toBe(401);
    expect((await request(h.app).get('/patients').set('authorization', 'Bearer garbage')).status).toBe(401);
  });
});
