// Password reset, password change and the admin view of the mail queue. Registered by app.cjs with the pieces it owns.
'use strict';
const { render, pickLang } = require('./mailtemplates.cjs');

const RESET_MINUTES = 30;
const MIN_PASSWORD = 10;

function registerAccountMail({ route, db, auth, mailer, limiter, cfg, HttpError, bad, requireRole, dropSockets, audit }) {
  const now = () => new Date().toISOString();
  const langOf = (req, body) => pickLang(body && body.lang, req && req.headers && req.headers['accept-language']);
  const server = () => cfg.publicUrl.replace(/^https?:\/\//, '');

  const checkPassword = (password) => {
    if (typeof password !== 'string' || password.length < MIN_PASSWORD || password.length > 200) throw bad('weak_password', `use at least ${MIN_PASSWORD} characters`);
  };

  function sendChanged(user, lang) {
    mailer.send({ to: user.email, kind: 'changed', ...render('changed', lang, { server: server() }) });
  }

  // Always answers the same, whether the address has an account or not. At most one mail a minute per account.
  route('POST', '/v1/auth/forgot', ({ req, body, ip }) => {
    const email = auth.normalEmail(body.email);
    const user = auth.validEmail(email) && db.prepare('select id, email from users where email = ? and disabled_at is null').get(email);
    if (user) {
      audit.record({ event: 'password.forgot', actor: user.id, ip });
      const recent = db.prepare('select 1 from password_resets where user_id = ? and created_at > ?').get(user.id, new Date(Date.now() - 60000).toISOString());
      if (!recent) {
        const token = auth.newToken();
        db.prepare('update password_resets set used_at = ? where user_id = ? and used_at is null').run(now(), user.id);
        db.prepare('insert into password_resets (token_hash, user_id, created_at, expires_at) values (?, ?, ?, ?)')
          .run(auth.hashToken(token), user.id, now(), new Date(Date.now() + RESET_MINUTES * 60000).toISOString());
        mailer.send({ to: user.email, kind: 'reset', ...render('reset', langOf(req, body), { link: `${cfg.publicUrl}/reset#${token}`, minutes: RESET_MINUTES, server: server() }) });
      }
    }
    return { status: 202, body: { ok: true } };
  }, { public: true, authLimited: true, emailLimit: 'requests' });

  // The token works once. A new password ends every session of the account.
  route('POST', '/v1/auth/reset', async ({ req, body, ip }) => {
    checkPassword(body.password);
    const row = typeof body.token === 'string' && body.token.length <= 200 ? db.prepare('select * from password_resets where token_hash = ?').get(auth.hashToken(body.token)) : null;
    if (!row || row.used_at || Date.parse(row.expires_at) < Date.now()) {
      audit.record({ event: 'password.reset', ip, outcome: 'fail' });
      throw bad('reset_invalid', 'this link is no longer valid');
    }
    const user = db.prepare('select id, email from users where id = ? and disabled_at is null').get(row.user_id);
    if (!user) throw bad('reset_invalid', 'this link is no longer valid');
    const hash = await auth.hashPasswordAsync(body.password); // before the link is used up: a busy server refuses here and the link still works
    const claimed = db.prepare('update password_resets set used_at = ? where token_hash = ? and used_at is null').run(now(), row.token_hash);
    if (!claimed.changes) throw bad('reset_invalid', 'this link is no longer valid');
    db.prepare('update users set password_hash = ? where id = ?').run(hash, user.id);
    db.prepare('update sessions set revoked_at = ? where user_id = ? and revoked_at is null').run(now(), user.id);
    audit.record({ event: 'password.reset', actor: user.id, ip });
    db.prepare('update password_resets set used_at = ? where user_id = ? and used_at is null').run(now(), user.id);
    db.prepare('update magic_links set used_at = ? where email = ? and used_at is null').run(now(), user.email);
    dropSockets(user.id);
    sendChanged(user, langOf(req, body));
    return { body: { ok: true } };
  }, { public: true, authLimited: true });

  route('POST', '/v1/auth/password', async ({ req, user, body, ip }) => {
    if (!limiter.hit(`pwchange:${user.id}`, 5).ok) throw new HttpError(429, 'rate_limited', 'too many attempts, wait a minute');
    const row = db.prepare('select password_hash from users where id = ?').get(user.id);
    if (!row || !row.password_hash) throw bad('no_password', 'this account has no password yet: use Forgot password to set one');
    if (typeof body.current !== 'string' || !await auth.verifyPasswordAsync(body.current, row.password_hash)) {
      audit.record({ event: 'password.change', actor: user, ip, outcome: 'fail' });
      throw new HttpError(403, 'wrong_password', 'the current password is wrong');
    }
    checkPassword(body.password);
    const hash = await auth.hashPasswordAsync(body.password);
    // Not over a password that was reset while this one was checked.
    if (!db.prepare('update users set password_hash = ? where id = ? and password_hash = ?').run(hash, user.id, row.password_hash).changes) throw new HttpError(403, 'wrong_password', 'the current password is wrong');
    audit.record({ event: 'password.change', actor: user, ip });
    db.prepare('update sessions set revoked_at = ? where user_id = ? and id != ? and revoked_at is null').run(now(), user.id, user.sessionId);
    db.prepare('update password_resets set used_at = ? where user_id = ? and used_at is null').run(now(), user.id);
    db.prepare('update magic_links set used_at = ? where email = ? and used_at is null').run(now(), user.email);
    dropSockets(user.id);
    sendChanged(user, langOf(req, body));
    return { body: { ok: true } };
  });

  // Recent mail for an organisation (invites): who, kind, status, attempts, a short error. No subject, body or link.
  route('GET', '/v1/orgs/:org/outbox', ({ user, params, query }) => {
    requireRole(params.org, user.id, ['owner', 'admin']);
    return { body: { mode: mailer.mode, messages: mailer.recent(params.org, query.get('limit')) } };
  });
}

module.exports = { registerAccountMail, RESET_MINUTES };
