// HTTP calls to a Prodi server. Only https, except a server on this Mac (localhost) for development.
'use strict';

class ApiError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}

function checkServerUrl(url) {
  const u = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) throw new Error('the server address must start with https://');
  return u.origin;
}

class Api {
  constructor(baseUrl, { token = null, fetchImpl = globalThis.fetch, timeoutMs = 20000 } = {}) {
    this.base = checkServerUrl(baseUrl);
    this.token = token;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.onServerTime = () => {};
  }

  async request(method, path, body) {
    const res = await this.fetch(this.base + path, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(this.timeoutMs)
    });
    let data = {};
    try { data = await res.json(); } catch {}
    if (typeof data.serverTime === 'number') this.onServerTime(data.serverTime);
    if (!res.ok) throw new ApiError(res.status, data.error || 'http_error', data.message);
    return data;
  }

  wsUrl() { return this.base.replace(/^http/, 'ws') + '/v1/ws'; }
  register(email, password, name, device, invite) { return this.request('POST', '/v1/auth/register', { email, password, name, device, invite }); }
  login(email, password, device) { return this.request('POST', '/v1/auth/login', { email, password, device }); }
  logout() { return this.request('POST', '/v1/auth/logout'); }
  me() { return this.request('GET', '/v1/me'); }
  push(clientId, ops) { return this.request('POST', '/v1/sync/push', { clientId, ops }); }
  pull(org, since, limit = 500) { return this.request('GET', `/v1/sync/pull?org=${encodeURIComponent(org)}&since=${since}&limit=${limit}`); }
  snapshot(org) { return this.request('GET', `/v1/orgs/${encodeURIComponent(org)}/snapshot`); }
  entity(entity, id) { return this.request('GET', `/v1/entities/${encodeURIComponent(entity)}/${encodeURIComponent(id)}`); }
  directory(org) { return this.request('GET', `/v1/orgs/${encodeURIComponent(org)}/directory`); }
  notifications(unread = false) { return this.request('GET', `/v1/notifications${unread ? '?unread=1' : ''}`); }
  markRead(ids) { return this.request('POST', '/v1/notifications/read', ids === 'all' ? { all: true } : { ids }); }
  activity(type, id) { return this.request('GET', `/v1/activity?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`); }
  createOrg(name) { return this.request('POST', '/v1/orgs', { name }); }
  invite(org, email, role) { return this.request('POST', `/v1/orgs/${encodeURIComponent(org)}/invites`, { email, role }); }
  invites(org) { return this.request('GET', `/v1/orgs/${encodeURIComponent(org)}/invites`); }
  revokeInvite(org, id) { return this.request('DELETE', `/v1/orgs/${encodeURIComponent(org)}/invites/${encodeURIComponent(id)}`); }
  setRole(org, user, role) { return this.request('PATCH', `/v1/orgs/${encodeURIComponent(org)}/members/${encodeURIComponent(user)}`, { role }); }
  removeMember(org, user) { return this.request('DELETE', `/v1/orgs/${encodeURIComponent(org)}/members/${encodeURIComponent(user)}`); }
  acceptInvite(token) { return this.request('POST', '/v1/invites/accept', { token }); }
  usage(org) { return this.request('GET', `/v1/orgs/${encodeURIComponent(org)}/usage`); }
  grant(org, grant) { return this.request('PUT', `/v1/orgs/${encodeURIComponent(org)}/grants`, grant); }
}

module.exports = { Api, ApiError, checkServerUrl };
