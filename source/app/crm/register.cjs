// The CRM in Prodi's main process: contacts, companies, deals and their history live in crm.sqlite next to
// Prodi's own data. The page reaches it through two messages, crm:call for its own screens and crm:tool for
// Spark, agents and connected apps (after Prodi's gateway has allowed the call). Every message is checked by
// start.js, so only Prodi's own page can send them.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { open } = require('./db.cjs');
const { createCrm } = require('./crm.cjs');
const { createTools } = require('./tools.cjs');

function registerCrm({ ipcMain, getWindow, userData }) {
  let db;
  try {
    db = open(userData);
  } catch (error) {
    // A damaged or locked file is never replaced. The CRM pages and Spark get a sentence they can show.
    const message = 'The CRM file could not be opened, so nothing was changed. Quit Prodi and open it again. Daily copies are in the Backups folder.';
    ipcMain.handle('crm:call', async () => ({ ok: false, error: message }));
    ipcMain.handle('crm:tool', async () => ({ ok: false, text: message }));
    throw error;
  }
  let closed = false;
  const crm = createCrm(db);
  const tools = createTools(crm);
  crm.ensureOwner(require('node:os').userInfo().username);
  // The owner's full name, when macOS knows it, replaces the account name once.
  if (process.platform === 'darwin') execFile('/usr/bin/id', ['-F'], { timeout: 2000 }, (error, stdout) => {
    if (closed) return;
    const name = String(stdout || '').trim();
    const owner = crm.users().find((user) => user.id === crm.me());
    if (!error && name && owner && owner.name === require('node:os').userInfo().username) crm.updateUser(owner.id, { name });
  });

  let pending = new Set();
  let timer = null;
  crm.onChange((types) => {
    types.forEach((type) => pending.add(type));
    clearTimeout(timer);
    timer = setTimeout(() => {
      const window = getWindow();
      if (window && !window.isDestroyed()) window.webContents.send('crm:changed', [...pending]);
      pending = new Set();
    }, 30);
  });

  const fromPage = { source: 'you' };
  const methods = {
    tools: () => [...tools.definitions, ...require('./tools.cjs').pageDefinitions],
    state: () => ({ me: crm.me(), users: crm.users(), fields: { contacts: crm.fieldsOf('contacts'), companies: crm.fieldsOf('companies'), deals: crm.fieldsOf('deals') }, pipelines: crm.pipelines(), currency: crm.getSetting('currency', 'USD'), stale_days: crm.staleDays() }),
    list: (object, options) => crm.list(object, options),
    search: (query) => crm.search(query, 6),
    get: (object, recordId) => crm.get(object, recordId),
    create: (object, input) => crm.create(object, input, fromPage),
    update: (object, recordId, input) => {
      const batch = crypto.randomUUID();
      crm.update(object, recordId, input, { ...fromPage, batch });
      return { batch };
    },
    purge: (object, recordId) => crm.purge(object, recordId),
    setProfile: (name, email) => {
      const me = crm.me();
      if (me && (name || email)) crm.updateUser(me, { ...(name ? { name: String(name).slice(0, 80) } : {}), ...(email ? { email: String(email).slice(0, 120) } : {}) });
      return true;
    },
    archive: (object, recordId) => crm.archive(object, recordId, fromPage),
    restore: (object, recordId) => crm.archive(object, recordId, fromPage, true),
    undo: (batch) => crm.undo(batch, fromPage),
    addActivity: (input) => crm.addActivity(input, fromPage),
    updateActivity: (activityId, input) => crm.updateActivity(activityId, input, fromPage),
    deleteActivity: (activityId) => crm.deleteActivity(activityId),
    restoreActivity: (removed) => crm.restoreActivity(removed),
    associate: (dealId, contactId, label) => crm.associate(dealId, contactId, label, fromPage),
    dissociate: (dealId, contactId) => crm.dissociate(dealId, contactId, fromPage),
    removeLink: (linkId) => crm.removeLink(linkId),
    pipelineSummary: (pipelineId) => crm.pipelineSummary(pipelineId),
    overview: () => crm.overview(),
    addUser: (input) => crm.addUser(input),
    updateUser: (userId, input) => crm.updateUser(userId, input),
    removeUser: (userId, replacement) => crm.removeUser(userId, replacement),
    savePipeline: (input) => crm.savePipeline(input),
    removePipeline: (pipelineId) => crm.removePipeline(pipelineId),
    saveProperty: (input) => crm.saveProperty(input),
    removeProperty: (propertyId) => crm.removeProperty(propertyId),
    bulkUpdate: (object, ids, patch) => crm.bulkUpdate(object, ids, patch, fromPage),
    bulkArchive: (object, ids) => crm.bulkArchive(object, ids, fromPage),
    columns: (object) => crm.columnCatalogue(object),
    exportCsv: (object, options) => crm.exportCsv(object, options),
    importPreview: (object, text) => crm.importPreview(object, text),
    importRun: (object, text, mapping, options) => crm.importRun(object, text, mapping, options, fromPage),
    duplicates: (object) => crm.duplicates(object),
    merge: (object, keepId, otherId) => crm.merge(object, keepId, otherId, fromPage),
    dashboard: (options) => crm.dashboard(options || {}),
    stats: (options) => crm.stats(options || {}),
    statsRollup: (links) => crm.statsRollup(links),
    forecast: (options) => crm.forecast(options || {}),
    views: (object) => crm.views(object),
    saveView: (input) => crm.saveView(input),
    removeView: (viewId) => crm.removeView(viewId),
    setStaleDays: (days) => crm.setStaleDays(days),
    updateQuota: (userId, quota) => crm.updateUser(userId, { quota }),
    setCurrency: (code) => crm.setCurrency(code),
    addOption: (key, label) => crm.addOption(key, label),
    removeOption: (key, value) => crm.removeOption(key, value),
  };
  const answer = async (work) => {
    try {
      return { ok: true, value: await work() };
    } catch (error) {
      return { ok: false, error: error instanceof crm.CrmError ? error.message : 'The CRM could not do that: ' + (error && error.message ? error.message : 'unknown error') };
    }
  };
  ipcMain.handle('crm:call', (_event, method, ...args) =>
    answer(() => {
      if (!Object.prototype.hasOwnProperty.call(methods, method)) throw new Error('Unknown request');
      return methods[method](...args);
    }),
  );
  // ctx.source is spark, agent or app; ctx.access is read or full for connected apps.
  ipcMain.handle('crm:tool', (_event, name, args, ctx) => {
    const safe = ctx && typeof ctx === 'object' ? ctx : {};
    const source = ['spark', 'agent', 'app'].includes(safe.source) ? safe.source : 'spark';
    return tools.call(String(name), args, { source, access: safe.access === 'read' ? 'read' : 'full', batch: typeof safe.batch === 'string' ? safe.batch.slice(0, 64) : undefined });
  });

  // A copy of the CRM once a day in Prodi's Backups folder, the last 14 kept.
  const backup = () => {
    if (closed) return;
    try {
      const folder = path.join(userData, 'Backups');
      fs.mkdirSync(folder, { recursive: true });
      const day = new Date();
      const name = 'Prodi CRM ' + day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0') + '.sqlite';
      const file = path.join(folder, name);
      if (!fs.existsSync(file)) db.exec("vacuum into '" + file.replace(/'/g, "''") + "'");
      const old = fs.readdirSync(folder).filter((item) => /^Prodi CRM \d{4}-\d{2}-\d{2}\.sqlite$/.test(item)).sort();
      for (const item of old.slice(0, Math.max(0, old.length - 14))) fs.rmSync(path.join(folder, item), { force: true });
    } catch (error) {
      console.error('CRM backup failed', error && error.message);
    }
  };
  try {
    crm.purgeOld();
  } catch (error) {
    console.error('CRM cleanup failed', error && error.message);
  }
  setTimeout(backup, 20000);
  setInterval(backup, 6 * 3600 * 1000).unref();

  return { crm, tools, close: () => { closed = true; db.close(); } };
}

module.exports = { registerCrm };
