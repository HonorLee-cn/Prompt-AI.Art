import { describe, expect, it } from 'vitest';
import { takeSentMails } from '../src/lib/mailer';
import { cookieValue, createAdminUser, createAgent, extractToken, registerUser } from './helpers';

describe('auth: registration', () => {
  it('registers a user, sets cookies and returns the profile', async () => {
    const { response, agent } = await registerUser({ username: 'alice', nickname: 'Alice' });

    expect(response.status).toBe(201);
    expect(response.body.user.username).toBe('alice');
    expect(response.body.user.emailVerified).toBe(false);
    expect(response.body.user.role).toBe('user');
    expect(response.body.user).not.toHaveProperty('passwordHash');
    expect(cookieValue(response, 'pa_session')).toBeTruthy();
    expect(cookieValue(response, 'pa_csrf')).toBeTruthy();

    const me = await agent.get('/api/v1/auth/me').expect(200);
    expect(me.body.user.username).toBe('alice');
    expect(me.body.authKind).toBe('session');
  });

  it('rejects duplicate email and username', async () => {
    const { response } = await registerUser({ username: 'bob', email: 'bob@example.com' });

    const duplicateEmail = await createAgent()
      .post('/api/v1/auth/register')
      .send({ username: 'bob2', email: 'bob@example.com', password: 'Passw0rd!' })
      .expect(409);
    expect(duplicateEmail.body.error.code).toBe('DUPLICATE_CONTENT');
    expect(duplicateEmail.body.error.details.field).toBe('email');

    const duplicateUsername = await createAgent()
      .post('/api/v1/auth/register')
      .send({ username: 'bob', email: 'bob2@example.com', password: 'Passw0rd!' })
      .expect(409);
    expect(duplicateUsername.body.error.details.field).toBe('username');

    expect(response.status).toBe(201);
  });

  it('validates email format and password strength', async () => {
    await createAgent()
      .post('/api/v1/auth/register')
      .send({ username: 'carol', email: 'not-an-email', password: 'Passw0rd!' })
      .expect(422);

    const weak = await createAgent()
      .post('/api/v1/auth/register')
      .send({ username: 'carol2', email: 'carol2@example.com', password: 'short' })
      .expect(422);
    expect(weak.body.error.code).toBe('VALIDATION_FAILED');
  });

  it('rejects reserved usernames', async () => {
    const response = await createAgent()
      .post('/api/v1/auth/register')
      .send({ username: 'admin', email: 'admin2@example.com', password: 'Passw0rd!' })
      .expect(422);

    expect(response.body.error.details.field).toBe('username');
  });
});

describe('auth: login and session', () => {
  it('logs in by email and username', async () => {
    const { response } = await registerUser({ username: 'dave', email: 'dave@example.com' });
    expect(response.status).toBe(201);

    const byEmail = await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'dave@example.com', password: 'Passw0rd!' })
      .expect(200);
    expect(byEmail.body.user.username).toBe('dave');
    expect(cookieValue(byEmail, 'pa_session')).toBeTruthy();

    const byUsername = await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'DAVE', password: 'Passw0rd!' })
      .expect(200);
    expect(byUsername.body.user.username).toBe('dave');
  });

  it('rejects wrong credentials without leaking account existence', async () => {
    await registerUser({ username: 'erin', email: 'erin@example.com' });

    const wrongPassword = await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'erin', password: 'WrongPassw0rd!' })
      .expect(401);
    expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');

    const missing = await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'nobody', password: 'WrongPassw0rd!' })
      .expect(401);
    expect(missing.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('requires CSRF for session writes and revokes session on logout', async () => {
    const { agent, csrf } = await registerUser({ username: 'frank' });

    await agent.patch('/api/v1/me').send({ nickname: 'Frank' }).expect(403);

    const patched = await agent
      .patch('/api/v1/me')
      .set('x-csrf-token', csrf)
      .send({ nickname: 'Frank', website: '', locale: 'en' })
      .expect(200);
    expect(patched.body.user.nickname).toBe('Frank');
    expect(patched.body.user.website).toBeNull();
    expect(patched.body.user.locale).toBe('en');

    await agent.post('/api/v1/auth/logout').expect(403);
    await agent.post('/api/v1/auth/logout').set('x-csrf-token', csrf).expect(204);
    await agent.get('/api/v1/auth/me').expect(401);
  });
});

describe('auth: password flows', () => {
  it('changes password, revokes other sessions and API keys', async () => {
    const { agent, csrf } = await registerUser({
      username: 'grace',
      email: 'grace@example.com',
    });

    const other = createAgent();
    const login = await other
      .post('/api/v1/auth/login')
      .send({ identifier: 'grace', password: 'Passw0rd!' })
      .expect(200);
    expect(cookieValue(login, 'pa_csrf')).toBeTruthy();
    await other.get('/api/v1/auth/me').expect(200);

    const keyResponse = await agent
      .post('/api/v1/me/api-keys')
      .set('x-csrf-token', csrf)
      .send({ name: 'test-key' })
      .expect(201);
    const apiKey = keyResponse.body.key as string;

    await agent
      .post('/api/v1/me/password')
      .set('x-csrf-token', csrf)
      .send({ currentPassword: 'Passw0rd!', newPassword: 'NewPassw0rd!' })
      .expect(204);

    await other.get('/api/v1/auth/me').expect(401);
    await createAgent().get('/api/v1/auth/me').set('Authorization', `Bearer ${apiKey}`).expect(401);
    await agent.get('/api/v1/auth/me').expect(200);

    await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'grace', password: 'NewPassw0rd!' })
      .expect(200);
  });

  it('resets password by email token', async () => {
    await registerUser({ username: 'heidi', email: 'heidi@example.com' });

    await createAgent()
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'heidi@example.com' })
      .expect(202);

    const mails = takeSentMails();
    expect(mails.length).toBe(1);
    const token = extractToken(mails[0]?.text ?? '', 'token');

    await createAgent()
      .post('/api/v1/auth/password/reset')
      .send({ token, password: 'ResetPassw0rd!' })
      .expect(204);

    await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'heidi', password: 'Passw0rd!' })
      .expect(401);

    await createAgent()
      .post('/api/v1/auth/login')
      .send({ identifier: 'heidi', password: 'ResetPassw0rd!' })
      .expect(200);

    await createAgent()
      .post('/api/v1/auth/password/reset')
      .send({ token, password: 'AnotherPassw0rd!' })
      .expect(422);
  });
});

describe('auth: email verification', () => {
  it('requests and consumes a verification token', async () => {
    const { agent, csrf } = await registerUser({ username: 'ivan' });

    const requested = await agent
      .post('/api/v1/auth/email/verify/request')
      .set('x-csrf-token', csrf)
      .expect(202);
    expect(requested.body.ok).toBe(true);

    const mails = takeSentMails();
    const token = extractToken(mails[0]?.text ?? '', 'token');

    await agent.post('/api/v1/auth/email/verify').send({ token }).expect(200);

    const me = await agent.get('/api/v1/auth/me').expect(200);
    expect(me.body.user.emailVerified).toBe(true);
  });
});

describe('auth: RBAC', () => {
  it('allows admin sessions only', async () => {
    await createAdminUser('admin@test.local', 'Admin12345!');

    const adminAgent = createAgent();
    const adminLogin = await adminAgent
      .post('/api/v1/auth/login')
      .send({ identifier: 'admin@test.local', password: 'Admin12345!' })
      .expect(200);
    const adminCsrf = cookieValue(adminLogin, 'pa_csrf');
    expect(adminCsrf).toBeTruthy();

    await adminAgent.get('/api/v1/admin/ping').expect(200);

    const user = await registerUser({ username: 'judy' });
    await user.agent.get('/api/v1/admin/ping').expect(403);

    const keyResponse = await adminAgent
      .post('/api/v1/me/api-keys')
      .set('x-csrf-token', adminCsrf as string)
      .send({ name: 'admin-key' })
      .expect(201);

    await createAgent()
      .get('/api/v1/admin/ping')
      .set('Authorization', `Bearer ${keyResponse.body.key}`)
      .expect(403);
  });
});
