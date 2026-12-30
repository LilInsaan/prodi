// Every CRM read and change goes through here: Prodi's CRM pages, Spark, agents and apps connected over MCP.
// It validates input, writes field history with who changed what and from where, and can undo a batch.
const { id, now } = require('./db.cjs');
const schema = require('./schema.cjs');

const tables = { contacts: 'contacts', companies: 'companies', deals: 'deals' };
const singular = { contacts: 'contact', companies: 'company', deals: 'deal', contact: 'contact', company: 'company', deal: 'deal' };
const plural = { contact: 'contacts', company: 'companies', deal: 'deals', contacts: 'contacts', companies: 'companies', deals: 'deals' };
const activityTypes = ['note', 'call', 'email', 'meeting', 'task'];
const sources = ['you', 'spark', 'agent', 'app', 'automatic'];

class CrmError extends Error {}

// A profile address or a handle, whatever way it was typed, kept as one clean https address. "linkedin.com/company/acme",
// "https://www.linkedin.com/company/acme/", "company/acme" and (for a company) "acme" all become the same thing.
const socialSites = {
  linkedin: { hosts: /(^|\.)linkedin\.com$/i, base: 'https://www.linkedin.com/' },
  x: { hosts: /^(www\.|mobile\.)?(x|twitter)\.com$/i, base: 'https://x.com/', handle: /^[A-Za-z0-9_]{1,30}$/ },
  instagram: { hosts: /(^|\.)instagram\.com$/i, base: 'https://www.instagram.com/', handle: /^[A-Za-z0-9._]{1,30}$/ },
  facebook: { hosts: /(^|\.)(facebook\.com|fb\.com|fb\.me)$/i, base: 'https://www.facebook.com/', handle: /^[A-Za-z0-9.\-]{1,100}$/ },
};
const socialNames = { linkedin: 'LinkedIn', x: 'X', instagram: 'Instagram', facebook: 'Facebook' };
function normalizeSocial(field, object, raw) {
  const site = socialSites[field.network];
  const text = String(raw).trim();
  const bad = () => fail('"' + text + '" is not a valid ' + socialNames[field.network] + ' address or handle.');
  if (!site || /\s/.test(text)) return bad();
  const found = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?((?:\/[^?#]*)?)/i.exec(text);
  let path = '';
  if (found && site.hosts.test(found[1])) path = found[2];
  else if (found && !/^[@\/]/.test(text) && !/^(in|company|school|showcase|pub)\//i.test(text) && /\.[a-z]{2,}$/i.test(found[1]) && /\//.test(text)) return bad();
  else path = '/' + text.replace(/^@/, '');
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) return bad();
  if (field.network === 'linkedin') {
    const known = ['in', 'company', 'school', 'showcase', 'pub'];
    if (known.includes(parts[0].toLowerCase()) && parts[1]) return site.base + parts[0].toLowerCase() + '/' + parts[1];
    if (parts.length === 1 && /^[A-Za-z0-9\u00C0-\u024F%._-]{2,100}$/.test(parts[0])) return site.base + (singular[object] === 'company' ? 'company/' : 'in/') + parts[0];
    return bad();
  }
  let handle = parts[0];
  if (field.network === 'facebook' && ['pages', 'people'].includes(handle.toLowerCase()) && parts[1]) handle = handle + '/' + parts[1] + (parts[2] ? '/' + parts[2] : '');
  if (!site.handle.test(handle.split('/')[0]) || handle.startsWith('@')) return bad();
  return site.base + handle;
}
const fail = (message) => {
  throw new CrmError(message);
};

// A number the way people write it: "AED 5,000", "1.234,56", "٥٬٠٠٠ د.إ", "(500)". Anything unclear ("50k", "10-20", "soon")
// is NaN, so it is refused with a message and never saved as 0 or as a smaller number.
const manyWords = /^\s*(k|m|b|mm|mn|bn|tn|thousand|million|billion|mil|millones|bin|milyon|milyar|ألف|الف|آلاف|مليون|ملايين|مليار)(?!\p{L})/iu;
function readNumber(value) {
  if (typeof value === 'number') return value;
  const text = String(value)
    .replace(/[\u0660-\u0669]/g, (digit) => digit.charCodeAt(0) - 0x660)
    .replace(/[\u06f0-\u06f9]/g, (digit) => digit.charCodeAt(0) - 0x6f0)
    .replace(/\u066b/g, '.')
    .replace(/\u066c/g, ',')
    .replace(/\u2212/g, '-')
    .replace(/[\u200e\u200f\u061c]/g, '');
  const found = [...text.matchAll(/\d[\d.,\s'\u2019]*/g)];
  if (found.length !== 1) return NaN;
  const before = text.slice(0, found[0].index);
  const after = text.slice(found[0].index + found[0][0].length);
  if (manyWords.test(after) || /^-/.test(after)) return NaN;
  let digits = found[0][0].replace(/[.,\s'\u2019]+$/, '');
  if (/(^|[\s-])\.$/.test(before)) digits = '0.' + digits;
  if (/[\s'\u2019]/.test(digits)) {
    if (!/^\d{1,3}([\s'\u2019]\d{3})+([.,]\d+)?$/.test(digits)) return NaN;
    digits = digits.replace(/[\s'\u2019]/g, '').replace(',', '.');
  } else {
    const [dots, commas] = [digits.split('.').length - 1, digits.split(',').length - 1];
    let decimal = '';
    if (dots && commas) decimal = digits.lastIndexOf('.') > digits.lastIndexOf(',') ? '.' : ',';
    else if (dots === 1) decimal = '.';
    else if (commas === 1 && !/^[1-9]\d{0,2},\d{3}$/.test(digits)) decimal = ',';
    const parts = decimal ? digits.split(decimal) : [digits, ''];
    if (parts.length !== 2) return NaN;
    if (/[.,]/.test(parts[0]) && !/^\d{1,3}([.,]\d{2,3})*[.,]\d{3}$/.test(parts[0])) return NaN;
    if (/[.,]/.test(parts[1])) return NaN;
    digits = parts[0].replace(/[.,]/g, '') + (parts[1] ? '.' + parts[1] : '');
  }
  const negative = /^\s*-/.test(before) || /-\p{Sc}?\.?$/u.test(before) || (/^\s*\(/.test(before) && /\)\s*$/.test(after));
  return negative ? -Number(digits) : Number(digits);
}
// True for a day that is on the calendar: 2026-02-31 is not.
const realDay = (text) => {
  const date = new Date(text + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
};
// When something happened, as one UTC timestamp. A day without a time counts as noon here.
function readMoment(value) {
  const text = String(value).trim();
  const day = /^\d{4}-\d{2}-\d{2}/.exec(text);
  const date = day && realDay(day[0]) ? new Date(text.length === 10 ? text + 'T12:00:00' : text) : null;
  if (!date || Number.isNaN(date.getTime())) fail('That needs a date like 2026-12-01, with or without a time.');
  return date.toISOString();
}
// Upper and lower case for every alphabet. SQLite only knows A to Z.
const fold = (text) => (text === null || text === undefined ? null : String(text).normalize('NFC').toLowerCase().replace(/\u0307/g, ''));
const beyondAscii = (text) => /[^\x00-\x7f]/.test(text);
const ownLetters = (text) => text.replace(/[\x00-\x7f]/g, '');

function createCrm(db) {
  const listeners = new Set();
  const emit = (types) => listeners.forEach((listener) => listener(types));
  const all = (sql, ...params) => db.prepare(sql).all(...params);
  const one = (sql, ...params) => db.prepare(sql).get(...params);
  const run = (sql, ...params) => db.prepare(sql).run(...params);
  db.function('prodi_fold', { deterministic: true }, fold);
  // One inside another works: the inner one can fail and be taken back on its own, the outer one decides about everything.
  let depth = 0;
  const transaction = (work) => {
    const point = 'step' + depth;
    db.exec(depth ? 'savepoint ' + point : 'begin immediate');
    depth += 1;
    try {
      const result = work();
      db.exec(depth > 1 ? 'release ' + point : 'commit');
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec(depth > 1 ? 'rollback to ' + point + '; release ' + point : 'rollback');
      throw error;
    } finally {
      depth -= 1;
    }
  };

  // Settings and people

  const getSetting = (key, fallback = null) => {
    const row = one('select value from settings where key = ?', key);
    if (!row) return fallback;
    try {
      return JSON.parse(row.value);
    } catch {
      return fallback;
    }
  };
  const setSetting = (key, value) => {
    run('insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value', key, JSON.stringify(value));
  };
  const me = () => getSetting('me');
  const users = () => all('select id, name, email, role, quota from users order by name collate nocase');
  const ensureOwner = (name) => {
    if (me() && one('select id from users where id = ?', me())) return me();
    const userId = id();
    run('insert into users (id, name, email, role, created_at) values (?, ?, ?, ?, ?)', userId, name || 'Me', null, 'admin', now());
    setSetting('me', userId);
    return userId;
  };

  // Field definitions, built in and custom

  const customProperties = (object) => all('select * from properties where object = ? order by position, created_at', object).map((row) => ({ ...row, options: JSON.parse(row.options || '[]') }));
  const extraOptions = (key) => (getSetting('options_' + key, []) || []).filter((item) => item && item.value && item.label);
  const builtIn = (object) => schema.fields[object].map((field) => (object === 'contacts' && (field.key === 'source' || field.key === 'relationship') ? { ...field, options: [...field.options, ...extraOptions(field.key)] } : field));
  const fieldsOf = (object) => [...builtIn(object), ...customProperties(object).map((property) => ({ key: property.key, label: property.label, type: property.type, options: property.options.map((value) => ({ value, label: value })), custom: true, id: property.id }))];
  const fieldOf = (object, key) => fieldsOf(object).find((field) => field.key === key);

  const pipelines = () => {
    const rows = all('select * from pipelines order by position, name');
    const stages = all('select * from stages order by position');
    return rows.map((pipeline) => ({ ...pipeline, stages: stages.filter((stage) => stage.pipeline_id === pipeline.id) }));
  };
  const stageById = (stageId) => one('select * from stages where id = ?', stageId);
  const defaultPipeline = () => one('select * from pipelines order by position, name limit 1');
  const findStage = (value, pipelineId) => {
    if (!value) return null;
    const direct = stageById(value);
    if (direct) return direct;
    const pipeline = pipelineId || (defaultPipeline() || {}).id;
    return one('select * from stages where pipeline_id = ? and lower(name) = lower(?)', pipeline, String(value).trim()) || one('select * from stages where lower(name) = lower(?)', String(value).trim());
  };

  // Values

  const cleanValue = (object, field, value) => {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    switch (field.type) {
      case 'number':
      case 'money': {
        let number = readNumber(value);
        if (!Number.isFinite(number)) fail(field.label + ' needs a number.');
        if (field.integer) number = Math.round(number);
        if ((field.min !== undefined && number < field.min) || (field.max !== undefined && number > field.max)) fail(field.label + ' needs a number from ' + field.min + ' to ' + field.max + '.');
        return number;
      }
      case 'social':
        return normalizeSocial(field, object, value);
      case 'checkbox':
        return /^(true|1|yes|y|x|on)$/i.test(String(value).trim()) ? 1 : 0;
      case 'date': {
        const text = String(value).trim();
        const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
        if (!match || !realDay(match[0])) fail(field.label + ' needs a date like 2026-12-01.');
        return match[0];
      }
      case 'email': {
        const text = String(value).trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) fail('"' + value + '" is not an email address.');
        return text;
      }
      case 'photo': {
        const text = String(value);
        if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(text) || text.length > 160000) fail('That photo is not a picture Prodi can keep.');
        return text;
      }
      case 'domain':
        return String(value).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '') || null;
      case 'select': {
        const options = field.options || [];
        if (field.key === 'size' && String(value).trim() === '1000+') value = '1001-5000';
        const match = options.find((item) => item.value === value) || options.find((item) => String(item.label).toLowerCase() === String(value).toLowerCase().trim());
        if (!match) fail(field.label + ' can be ' + options.map((item) => item.label).join(', ') + '.');
        return match.value;
      }
      case 'user': {
        const user = one('select id from users where id = ? or lower(name) = lower(?) or lower(email) = lower(?)', value, String(value), String(value));
        if (!user) fail('No teammate called "' + value + '". Add them in Settings, Team.');
        return user.id;
      }
      case 'company': {
        const company = one('select id from companies where id = ? and archived_at is null', value);
        if (!company) fail('That company was not found.');
        return company.id;
      }
      case 'stage': {
        const stage = findStage(value);
        if (!stage) fail('No stage called "' + value + '".');
        return stage.id;
      }
      default:
        return String(value).trim().slice(0, field.type === 'long_text' ? 20000 : 500) || null;
    }
  };

  const display = (object, field, value) => {
    if (value === null || value === undefined || value === '') return '';
    if (field.type === 'select') return ((field.options || []).find((item) => item.value === value) || {}).label || String(value);
    if (field.type === 'user') return (one('select name from users where id = ?', value) || {}).name || '';
    if (field.type === 'company') return (one('select name from companies where id = ?', value) || {}).name || '';
    if (field.type === 'stage') return (stageById(value) || {}).name || '';
    if (field.type === 'checkbox') return value ? 'Yes' : 'No';
    return String(value);
  };

  const parseRow = (object, row) => {
    if (!row) return null;
    const props = JSON.parse(row.props || '{}');
    const result = { ...row, ...props, type: singular[object] };
    delete result.props;
    return result;
  };

  const nameOf = (object, record) => {
    if (!record) return '';
    if (singular[object] === 'contact') return [record.first_name, record.last_name].filter(Boolean).join(' ') || record.email || 'Unnamed contact';
    return record.name;
  };

  // History

  const log = (ctx, recordType, recordId, field, before, after) => {
    run('insert into changes (batch, record_type, record_id, field, before, after, actor, source, at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)', ctx.batch, singular[recordType], recordId, field, before === undefined || before === null ? null : JSON.stringify(before), after === undefined || after === null ? null : JSON.stringify(after), ctx.actor || me(), ctx.source, now());
  };
  const context = (ctx = {}) => ({ source: sources.includes(ctx.source) ? ctx.source : 'you', actor: ctx.actor || me(), batch: ctx.batch || id(), client: ctx.client || '' });

  // Records

  const getRaw = (object, recordId) => one('select * from ' + tables[plural[object]] + ' where id = ?', recordId);

  const writeFields = (object, recordId, input, ctx, creating) => {
    object = plural[object];
    const row = creating ? null : getRaw(object, recordId);
    if (!creating && !row) fail('That ' + singular[object] + ' was not found.');
    const builtIn = schema.fields[object].map((field) => field.key);
    const props = row ? JSON.parse(row.props || '{}') : {};
    const columns = {};
    let propsChanged = false;
    const changed = [];
    for (const [key, raw] of Object.entries(input || {})) {
      const field = fieldOf(object, key);
      if (!field) continue;
      // A stage named in words is looked for in the deal's own pipeline first.
      const own = field.type === 'stage' && row && raw ? findStage(raw, row.pipeline_id) : null;
      const value = cleanValue(object, field, own ? own.id : raw);
      if (value === undefined) continue;
      const before = builtIn.includes(key) ? (row ? row[key] : null) : props[key] ?? null;
      if (!creating && (before ?? null) === (value ?? null)) continue;
      if (builtIn.includes(key)) columns[key] = value;
      else {
        props[key] = value;
        propsChanged = true;
      }
      changed.push({ key, before, after: value });
    }
    if (propsChanged) columns.props = JSON.stringify(props);
    return { columns, changed, row };
  };

  const create = (object, input, rawCtx) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const ctx = context(rawCtx);
    return transaction(() => {
      const recordId = id();
      const { columns, changed } = writeFields(object, recordId, input, ctx, true);
      if (object === 'contacts' && !columns.first_name && !columns.last_name && !columns.email) fail('A contact needs a name or an email.');
      if (object === 'contacts' && columns.email) {
        const twin = findContactByEmail(columns.email);
        if (twin) fail(nameOf('contacts', twin) + ' already has the email ' + columns.email + '. Open that contact instead.');
      }
      if (object === 'companies' && columns.domain) {
        const twin = one('select * from companies where domain = ? and archived_at is null', columns.domain);
        if (twin) fail(twin.name + ' already has the website ' + columns.domain + '. Open that company instead.');
      }
      if (object !== 'contacts' && !columns.name) fail('A ' + singular[object] + ' needs a name.');
      if (object === 'deals') {
        if (!columns.stage_id) {
          const pipeline = defaultPipeline();
          const first = pipeline && one("select id from stages where pipeline_id = ? and kind = 'open' order by position limit 1", pipeline.id);
          if (first) columns.stage_id = first.id;
        }
        const stage = stageById(columns.stage_id);
        if (stage) {
          columns.pipeline_id = stage.pipeline_id;
          columns.stage_changed_at = now();
          if (stage.kind !== 'open') columns.closed_at = now();
        }
        if (!columns.currency) columns.currency = getSetting('currency', 'USD');
      }
      if (object === 'contacts' && !columns.lifecycle_stage) columns.lifecycle_stage = ['friend', 'family', 'mentor', 'advisor', 'colleague', 'team', 'press', 'investor'].includes(columns.relationship) ? 'none' : 'lead';
      if (!columns.owner_id) columns.owner_id = me();
      if (!columns.props) columns.props = '{}';
      const stamp = now();
      Object.assign(columns, { id: recordId, created_at: stamp, updated_at: stamp, created_by: ctx.actor });
      const keys = Object.keys(columns);
      run('insert into ' + tables[object] + ' (' + keys.join(', ') + ') values (' + keys.map(() => '?').join(', ') + ')', ...keys.map((key) => columns[key]));
      log(ctx, object, recordId, '_created', null, nameOf(object, columns));
      for (const change of changed) if (change.after !== null) log(ctx, object, recordId, change.key, null, change.after);
      afterChange(object, recordId, changed, ctx);
      emit([object]);
      return get(object, recordId, { light: true });
    });
  };

  const update = (object, recordId, input, rawCtx) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const ctx = context(rawCtx);
    return transaction(() => {
      const { columns, changed, row } = writeFields(object, recordId, input, ctx, false);
      if (row.archived_at) fail('That ' + singular[object] + ' is archived. Restore it first.');
      if (!changed.length) return get(object, recordId, { light: true });
      if (object === 'deals' && columns.stage_id) {
        const stage = stageById(columns.stage_id);
        columns.pipeline_id = stage.pipeline_id;
        columns.stage_changed_at = now();
        columns.closed_at = stage.kind === 'open' ? null : now();
      }
      if (object !== 'contacts' && 'name' in columns && !columns.name) fail('A ' + singular[object] + ' needs a name.');
      columns.updated_at = now();
      const keys = Object.keys(columns);
      run('update ' + tables[object] + ' set ' + keys.map((key) => key + ' = ?').join(', ') + ' where id = ?', ...keys.map((key) => columns[key]), recordId);
      for (const change of changed) log(ctx, object, recordId, change.key, change.before, change.after);
      afterChange(object, recordId, changed, ctx);
      emit([object]);
      return get(object, recordId, { light: true });
    });
  };

  // Lifecycle moves forward on its own, as in HubSpot: a deal makes its contacts opportunities, a won deal makes them customers.
  const raiseLifecycle = (recordType, recordId, target, ctx) => {
    const row = getRaw(recordType, recordId);
    if (!row) return;
    const current = schema.lifecycleOrder.indexOf(row.lifecycle_stage || 'subscriber');
    const wanted = schema.lifecycleOrder.indexOf(target);
    if (current >= wanted || row.lifecycle_stage === 'other' || row.lifecycle_stage === 'none') return;
    run('update ' + tables[plural[recordType]] + ' set lifecycle_stage = ?, updated_at = ? where id = ?', target, now(), recordId);
    log({ ...ctx, source: 'automatic' }, recordType, recordId, 'lifecycle_stage', row.lifecycle_stage, target);
  };
  const afterChange = (object, recordId, changed, ctx) => {
    if (object !== 'deals') return;
    const deal = getRaw('deals', recordId);
    const stage = stageById(deal.stage_id);
    const target = stage && stage.kind === 'won' ? 'customer' : stage && stage.kind === 'open' ? 'opportunity' : null;
    if (!target || !changed.some((change) => change.key === 'stage_id' || change.key === 'company_id')) return;
    for (const contact of all("select b_id from associations where a_type = 'deal' and a_id = ? and b_type = 'contact'", recordId)) raiseLifecycle('contacts', contact.b_id, target, ctx);
    if (deal.company_id) raiseLifecycle('companies', deal.company_id, target, ctx);
  };

  const archive = (object, recordId, rawCtx, restore = false) => {
    object = plural[object];
    const ctx = context(rawCtx);
    const row = getRaw(object, recordId);
    if (!row) fail('That ' + singular[object] + ' was not found.');
    run('update ' + tables[object] + ' set archived_at = ?, updated_at = ? where id = ?', restore ? null : now(), now(), recordId);
    log(ctx, object, recordId, restore ? '_restored' : '_archived', null, nameOf(object, row));
    emit([object]);
    return { ok: true, batch: ctx.batch };
  };


  // Delete for good. A deleted record stays in "Recently deleted" for 30 days (Restore brings it back), then goes by itself.
  const purge = (object, recordId) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const row = getRaw(object, recordId);
    if (!row) fail('That ' + singular[object] + ' was not found.');
    const type = singular[object];
    transaction(() => {
      if (object === 'contacts') run("delete from associations where b_type = 'contact' and b_id = ?", recordId);
      else if (object === 'deals') run("delete from associations where a_type = 'deal' and a_id = ?", recordId);
      else {
        run('update contacts set company_id = null where company_id = ?', recordId);
        run('update deals set company_id = null where company_id = ?', recordId);
      }
      run('delete from activity_links where record_type = ? and record_id = ?', type, recordId);
      run('delete from links where record_type = ? and record_id = ?', type, recordId);
      run('delete from changes where record_type = ? and record_id = ?', type, recordId);
      run('delete from ' + tables[object] + ' where id = ?', recordId);
      run('delete from activities where id not in (select activity_id from activity_links)');
    });
    emit([object, 'activities']);
    return { ok: true };
  };
  const purgeOld = () => {
    const cutoff = new Date(Date.now() - 30 * 864e5).toISOString();
    for (const object of ['contacts', 'companies', 'deals']) for (const row of all('select id from ' + tables[object] + ' where archived_at is not null and archived_at < ?', cutoff)) purge(object, row.id);
  };

  // Lists

  const lastTouchSql = "max(coalesce(c.last_activity_at, ''), coalesce(c.stage_changed_at, ''), c.created_at)";
  const listColumns = {
    contacts: `c.*, co.name as company_name, u.name as owner_name,
      (select min(a.due_at) from activities a join activity_links l on l.activity_id = a.id where l.record_type = 'contact' and l.record_id = c.id and a.type = 'task' and a.done_at is null) as next_follow_up`,
    companies: `c.*, u.name as owner_name,
      (select count(*) from contacts x where x.company_id = c.id and x.archived_at is null) as contact_count,
      (select count(*) from deals d join stages s on s.id = d.stage_id where d.company_id = c.id and s.kind = 'open' and d.archived_at is null) as open_deals,
      (select sum(d.amount) from deals d join stages s on s.id = d.stage_id where d.company_id = c.id and s.kind = 'open' and d.archived_at is null) as open_amount`,
    deals: `c.*, s.name as stage_name, s.kind as stage_kind, s.probability, co.name as company_name, u.name as owner_name, p.name as pipeline_name,
      ${lastTouchSql} as last_touch, c.amount * s.probability / 100.0 as weighted,
      (select group_concat(coalesce(nullif(trim(coalesce(x.first_name, '') || ' ' || coalesce(x.last_name, '')), ''), x.email), ', ') from associations a join contacts x on x.id = a.b_id where a.a_type = 'deal' and a.a_id = c.id and a.b_type = 'contact' and x.archived_at is null) as contact_names`,
  };
  const listJoins = {
    contacts: 'left join companies co on co.id = c.company_id left join users u on u.id = c.owner_id',
    companies: 'left join users u on u.id = c.owner_id',
    deals: 'left join stages s on s.id = c.stage_id left join companies co on co.id = c.company_id left join users u on u.id = c.owner_id left join pipelines p on p.id = c.pipeline_id',
  };

  const systemFields = { created_at: { type: 'datetime' }, updated_at: { type: 'datetime' }, last_activity_at: { type: 'datetime' } };
  const sortAliases = { contacts: ['company_name', 'owner_name', 'next_follow_up'], companies: ['owner_name', 'contact_count', 'open_deals', 'open_amount'], deals: ['company_name', 'owner_name', 'stage_name', 'weighted', 'probability', 'last_touch', 'contact_names', 'pipeline_name'] };
  // Days follow the clock on this Mac. In Dubai the UTC day is still yesterday until 04:00.
  const dayText = (offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  };
  // "Contains", with % and _ as plain characters.
  const contains = (text) => {
    const wide = beyondAscii(text);
    return { sql: (column) => (wide ? 'prodi_fold(' + column + ')' : column) + " like ? escape '\\'", param: '%' + (wide ? fold(text) : text).replace(/[\\%_]/g, '\\$&') + '%' };
  };
  const safeKey = (key) => String(key).replace(/[^a-z0-9_]/gi, '');

  // One condition of a filter: { field, op, value }. Returns SQL and its parameters, or null when it does not apply.
  const filterClause = (object, filter) => {
    if (!filter || typeof filter !== 'object') return null;
    const key = String(filter.field || '');
    let column;
    let field;
    if (object === 'deals' && key === 'stage_kind') {
      column = 's.kind';
      field = { type: 'select' };
    } else if (object === 'deals' && key === 'last_touch') {
      column = lastTouchSql;
      field = { type: 'datetime' };
    } else if (key === 'id') {
      column = 'c.id';
      field = { type: 'text' };
    } else if (systemFields[key]) {
      column = 'c.' + key;
      field = systemFields[key];
    } else {
      field = fieldOf(object, key);
      if (!field) return null;
      column = field.custom ? "json_extract(c.props, '$." + safeKey(key) + "')" : 'c.' + key;
    }
    const raw = Array.isArray(filter.value) ? filter.value : [filter.value];
    const values = raw.filter((value) => value !== undefined && value !== null && value !== '').map((value) => (value === 'me' ? me() : field.type === 'checkbox' ? (value === true || value === 'true' || value === 1 ? 1 : 0) : field.type === 'number' || field.type === 'money' ? Number(value) : key === 'size' && value === '1000+' ? '1001-5000' : value));
    const first = values[0];
    const days = Math.max(0, Math.round(Number(first)));
    const dateOf = field.type === 'datetime' ? 'date(' + column + ", 'localtime')" : '(case when ' + column + " is null then null else substr(" + column + ', 1, 10) end)';
    switch (filter.op) {
      case 'is':
        return values.length ? { sql: column + ' in (' + values.map(() => '?').join(', ') + ')', params: values } : null;
      case 'is_not':
        return values.length ? { sql: '(' + column + ' is null or ' + column + ' not in (' + values.map(() => '?').join(', ') + '))', params: values } : null;
      case 'empty':
        return { sql: '(' + column + " is null or " + column + " = '')", params: [] };
      case 'not_empty':
        return { sql: '(' + column + " is not null and " + column + " != '')", params: [] };
      case 'contains':
        return first === undefined ? null : { sql: contains(String(first)).sql(column), params: [contains(String(first)).param] };
      case 'not_contains':
        return first === undefined ? null : { sql: '(' + column + ' is null or not ' + contains(String(first)).sql(column) + ')', params: [contains(String(first)).param] };
      case 'lt':
        return first === undefined ? null : { sql: column + ' < ?', params: [Number(first)] };
      case 'gt':
        return first === undefined ? null : { sql: column + ' > ?', params: [Number(first)] };
      case 'before':
        return first === undefined ? null : { sql: dateOf + ' < ?', params: [String(first).slice(0, 10)] };
      case 'after':
        return first === undefined ? null : { sql: dateOf + ' > ?', params: [String(first).slice(0, 10)] };
      case 'in_last_days':
        return first === undefined ? null : { sql: dateOf + ' >= ? and ' + dateOf + ' <= ?', params: [dayText(-days), dayText(0)] };
      case 'in_next_days':
        return first === undefined ? null : { sql: dateOf + ' >= ? and ' + dateOf + ' <= ?', params: [dayText(0), dayText(days)] };
      case 'older_than_days': {
        if (first === undefined) return null;
        const expression = key === 'last_activity_at' ? "date(coalesce(c.last_activity_at, c.created_at), 'localtime')" : dateOf;
        return { sql: expression + ' < ?', params: [dayText(-days)] };
      }
      default:
        return null;
    }
  };

  const sortExpression = (object, key) => {
    const fallback = 'c.updated_at';
    if (!key) return fallback;
    if ((sortAliases[object] || []).includes(key)) return key;
    if (['name', 'first_name', 'last_name'].includes(key) && fieldOf(object, key)) return "nullif(trim(c." + key + "), '')";
    if (systemFields[key]) return 'c.' + key;
    const field = fieldOf(object, key);
    if (!field) return fallback;
    return field.custom ? "json_extract(c.props, '$." + safeKey(key) + "')" : 'c.' + key;
  };

  const list = (object, options = {}) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const where = [options.archived ? 'c.archived_at is not null' : 'c.archived_at is null'];
    const params = [];
    const query = String(options.query || '').trim();
    if (query) {
      const { sql, param: like } = contains(query);
      const any = (columns) => '(' + columns.map(sql).join(' or ') + ')';
      if (object === 'contacts') {
        where.push(any(["(c.first_name || ' ' || coalesce(c.last_name, ''))", 'c.last_name', 'c.email', 'c.phone', 'co.name']));
        params.push(like, like, like, like, like);
      } else if (object === 'companies') {
        where.push(any(['c.name', 'c.domain', 'c.industry', 'c.company_type', 'c.email', 'c.city', 'c.country', 'c.linkedin', 'c.x_url', 'c.instagram']));
        params.push(like, like, like, like, like, like, like, like, like, like);
      } else {
        where.push(any(['c.name', 'co.name']));
        params.push(like, like);
      }
    }
    const clauses = [];
    for (const filter of Array.isArray(options.filters) ? options.filters : []) {
      const clause = filterClause(object, filter);
      if (!clause) continue;
      clauses.push(clause.sql);
      params.push(...clause.params);
    }
    if (clauses.length) where.push('(' + clauses.join(options.match === 'any' ? ' or ' : ' and ') + ')');
    if (object === 'deals' && options.pipeline_id) {
      where.push('c.pipeline_id = ?');
      params.push(options.pipeline_id);
    }
    if (object === 'deals' && options.open_only) where.push("s.kind = 'open'");
    if (options.owner_id) {
      where.push('c.owner_id = ?');
      params.push(options.owner_id);
    }
    const sortColumn = sortExpression(object, options.sort && options.sort.key);
    const direction = options.sort && options.sort.direction === 'asc' ? 'asc' : 'desc';
    const limit = Math.min(Math.max(Number(options.limit) || 500, 1), options.all ? 50000 : 2000);
    const rows = all('select ' + listColumns[object] + ' from ' + tables[object] + ' c ' + listJoins[object] + ' where ' + where.join(' and ') + ' order by ' + sortColumn + ' is null, ' + sortColumn + ' collate nocase ' + direction + (object === 'contacts' ? ', trim(c.first_name) collate nocase, trim(c.last_name) collate nocase' : '') + ' limit ' + limit, ...params);
    const total = one('select count(*) as n from ' + tables[object] + ' c ' + listJoins[object] + ' where ' + where.join(' and '), ...params).n;
    return { rows: rows.map((row) => parseRow(object, row)), total };
  };

  const search = (query, limit = 6) => {
    const text = String(query || '').trim();
    if (!text) return [];
    const results = [];
    for (const object of ['contacts', 'companies', 'deals']) {
      for (const row of list(object, { query: text, limit, sort: { key: 'last_activity_at' } }).rows) {
        results.push({ type: singular[object], id: row.id, name: nameOf(object, row), detail: object === 'contacts' ? [row.job_title, row.company_name || row.email].filter(Boolean).join(', ') : object === 'companies' ? row.domain || row.industry || '' : [row.stage_name, row.company_name].filter(Boolean).join(', ') });
      }
    }
    return results;
  };

  // One record with everything around it

  const get = (object, recordId, options = {}) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const row = one('select ' + listColumns[object] + ' from ' + tables[object] + ' c ' + listJoins[object] + ' where c.id = ?', recordId);
    if (!row) fail('That ' + singular[object] + ' was not found.');
    const record = parseRow(object, row);
    record.display_name = nameOf(object, record);
    if (options.light) return record;
    const type = singular[object];
    if (object === 'contacts') {
      record.deals = all("select d.id, d.name, d.amount, d.currency, d.close_date, s.name as stage_name, s.kind as stage_kind, a.label from associations a join deals d on d.id = a.a_id left join stages s on s.id = d.stage_id where a.a_type = 'deal' and a.b_type = 'contact' and a.b_id = ? and d.archived_at is null order by d.updated_at desc", recordId);
      record.company = record.company_id ? one('select id, name, domain, industry from companies where id = ?', record.company_id) : null;
      record.colleagues = record.company_id ? all("select id, first_name, last_name, email, job_title from contacts where company_id = ? and id != ? and archived_at is null order by updated_at desc limit 20", record.company_id, recordId) : [];
    }
    if (object === 'companies') {
      record.contacts = all('select id, first_name, last_name, email, job_title, lifecycle_stage from contacts where company_id = ? and archived_at is null order by updated_at desc', recordId);
      record.deals = all('select d.id, d.name, d.amount, d.currency, d.close_date, s.name as stage_name, s.kind as stage_kind from deals d left join stages s on s.id = d.stage_id where d.company_id = ? and d.archived_at is null order by d.updated_at desc', recordId);
    }
    if (object === 'deals') {
      record.contacts = all("select x.id, x.first_name, x.last_name, x.email, x.job_title, a.label from associations a join contacts x on x.id = a.b_id where a.a_type = 'deal' and a.a_id = ? and a.b_type = 'contact' and x.archived_at is null order by x.first_name", recordId);
      record.company = record.company_id ? one('select id, name, domain, industry from companies where id = ?', record.company_id) : null;
      record.stages = all('select * from stages where pipeline_id = ? order by position', record.pipeline_id);
    }
    record.activities = activitiesFor(type, recordId);
    record.links = all('select * from links where record_type = ? and record_id = ? order by created_at desc', type, recordId);
    record.history = history(type, recordId, 60);
    return record;
  };

  const history = (recordType, recordId, limit = 60) => {
    const rows = all('select c.*, u.name as actor_name from changes c left join users u on u.id = c.actor where c.record_type = ? and c.record_id = ? order by c.id desc limit ?', singular[recordType], recordId, limit);
    const fields = fieldsOf(plural[recordType]);
    return rows.map((row) => {
      const field = fields.find((item) => item.key === row.field);
      const before = row.before === null ? null : JSON.parse(row.before);
      const after = row.after === null ? null : JSON.parse(row.after);
      return { id: row.id, batch: row.batch, field: row.field, label: field ? field.label : row.field, before: field ? display(plural[recordType], field, before) : before, after: field ? display(plural[recordType], field, after) : after, actor: row.actor_name || '', source: row.source, at: row.at, undone: !!row.undone };
    });
  };

  // Activities: notes, calls, emails, meetings and follow-ups (tasks)

  const activitiesFor = (recordType, recordId) =>
    all('select a.*, u.name as owner_name from activities a join activity_links l on l.activity_id = a.id left join users u on u.id = a.owner_id where l.record_type = ? and l.record_id = ? order by coalesce(a.done_at, a.occurred_at, a.due_at, a.created_at) desc limit 300', singular[recordType], recordId).map((activity) => ({ ...activity, records: linkedRecords(activity.id) }));

  const linkedRecords = (activityId) =>
    all('select record_type, record_id from activity_links where activity_id = ?', activityId).map((link) => {
      const raw = getRaw(link.record_type, link.record_id);
      return { type: link.record_type, id: link.record_id, name: nameOf(link.record_type, raw) };
    });

  const touch = (recordType, recordId, at) => {
    run('update ' + tables[plural[recordType]] + ' set last_activity_at = max(coalesce(last_activity_at, \'\'), ?) where id = ?', at, recordId);
  };

  // After an activity goes away or moves, "last activity" is worked out again from what is left.
  const retouch = (recordType, recordId) => {
    run('update ' + tables[plural[recordType]] + " set last_activity_at = (select max(case when a.type = 'task' then a.done_at else a.occurred_at end) from activities a join activity_links l on l.activity_id = a.id where l.record_type = ? and l.record_id = ?) where id = ?", singular[recordType], recordId, recordId);
  };
  const dropActivity = (activityId) => {
    const links = all('select record_type, record_id from activity_links where activity_id = ?', activityId);
    run('delete from activity_links where activity_id = ?', activityId);
    run('delete from activities where id = ?', activityId);
    for (const link of links) retouch(link.record_type, link.record_id);
  };

  const addActivity = (input, rawCtx) => {
    const ctx = context(rawCtx);
    const type = String(input.type || 'note');
    if (!activityTypes.includes(type)) fail('An activity is a note, call, email, meeting or task.');
    const recordType = singular[input.record_type];
    if (!recordType) fail('Say which contact, company or deal this belongs to.');
    const target = getRaw(recordType, input.record_id);
    if (!target) fail('That ' + recordType + ' was not found.');
    const body = String(input.body || '').trim().slice(0, 20000);
    const subject = String(input.subject || '').trim().slice(0, 300);
    if (!body && !subject) fail(type === 'task' ? 'A follow-up needs a title.' : 'Write something first.');
    const due = input.due_at ? String(input.due_at).slice(0, 25) : null;
    if (type === 'task' && !due) fail('A follow-up needs a due date.');
    const happened = type !== 'task' && input.occurred_at ? readMoment(input.occurred_at) : null;
    return transaction(() => {
      const activityId = id();
      const stamp = now();
      const occurred = type === 'task' ? null : happened || stamp;
      run('insert into activities (id, type, subject, body, occurred_at, due_at, done_at, outcome, direction, duration_min, owner_id, created_by, source, created_at, updated_at) values (?, ?, ?, ?, ?, ?, null, ?, ?, ?, ?, ?, ?, ?, ?)', activityId, type, subject || null, body || null, occurred, due, input.outcome || null, input.direction || null, Number.isFinite(Number(input.duration_min)) && input.duration_min ? Math.round(Number(input.duration_min)) : null, input.owner_id || me(), ctx.actor, ctx.source, stamp, stamp);
      // Logged on a contact, it also shows on their company; on a deal, on its company and its contacts. As in HubSpot.
      const targets = [[recordType, input.record_id]];
      if (recordType === 'contact' && target.company_id) targets.push(['company', target.company_id]);
      if (recordType === 'deal') {
        if (target.company_id) targets.push(['company', target.company_id]);
        for (const contact of all("select b_id from associations where a_type = 'deal' and a_id = ? and b_type = 'contact'", input.record_id)) targets.push(['contact', contact.b_id]);
      }
      for (const [linkType, linkId] of targets) {
        run('insert or ignore into activity_links (activity_id, record_type, record_id) values (?, ?, ?)', activityId, linkType, linkId);
        if (occurred) touch(linkType, linkId, occurred);
      }
      log(ctx, recordType, input.record_id, '_activity', null, { id: activityId, type, subject: subject || body.slice(0, 80) });
      emit(['activities', plural[recordType]]);
      return one('select * from activities where id = ?', activityId);
    });
  };

  const updateActivity = (activityId, input, rawCtx) => {
    const ctx = context(rawCtx);
    const activity = one('select * from activities where id = ?', activityId);
    if (!activity) fail('That activity was not found.');
    const patch = {};
    if ('subject' in input) patch.subject = String(input.subject || '').trim().slice(0, 300) || null;
    if ('body' in input) patch.body = String(input.body || '').trim().slice(0, 20000) || null;
    if ('due_at' in input) patch.due_at = input.due_at || null;
    if ('done' in input) patch.done_at = input.done ? now() : null;
    if ('outcome' in input) patch.outcome = input.outcome || null;
    if ('pinned' in input) patch.pinned = input.pinned ? 1 : 0;
    if (!Object.keys(patch).length) return activity;
    patch.updated_at = now();
    const keys = Object.keys(patch);
    run('update activities set ' + keys.map((key) => key + ' = ?').join(', ') + ' where id = ?', ...keys.map((key) => patch[key]), activityId);
    const first = one('select record_type, record_id from activity_links where activity_id = ? limit 1', activityId);
    if (first && 'done' in input) {
      log(ctx, first.record_type, first.record_id, '_task_done', activity.done_at ? 1 : 0, input.done ? 1 : 0);
      for (const link of all('select * from activity_links where activity_id = ?', activityId)) {
        if (input.done) touch(link.record_type, link.record_id, patch.done_at);
        else retouch(link.record_type, link.record_id);
      }
    }
    emit(['activities']);
    return one('select * from activities where id = ?', activityId);
  };

  const deleteActivity = (activityId) => {
    const row = one('select * from activities where id = ?', activityId);
    const links = all('select record_type, record_id from activity_links where activity_id = ?', activityId);
    transaction(() => dropActivity(activityId));
    emit(['activities']);
    return { ok: true, removed: row ? { row, links } : null };
  };
  // Undo for a removed activity: the same one again, on every record it was on, with its time, pin and who wrote it.
  const restoreActivity = (removed) => {
    const row = removed && removed.row;
    if (!row || !activityTypes.includes(row.type)) fail('That activity was not found.');
    const keys = ['id', 'type', 'subject', 'body', 'occurred_at', 'due_at', 'done_at', 'outcome', 'direction', 'duration_min', 'owner_id', 'created_by', 'source', 'created_at', 'updated_at', 'pinned'];
    transaction(() => {
      run('insert or ignore into activities (' + keys.join(', ') + ') values (' + keys.map(() => '?').join(', ') + ')', ...keys.map((key) => row[key] ?? null));
      for (const link of removed.links || []) {
        if (!singular[link.record_type] || !getRaw(link.record_type, link.record_id)) continue;
        run('insert or ignore into activity_links (activity_id, record_type, record_id) values (?, ?, ?)', row.id, singular[link.record_type], link.record_id);
        retouch(link.record_type, link.record_id);
      }
    });
    emit(['activities']);
    return { ok: true };
  };

  const followUps = (options = {}) => {
    const where = ["a.type = 'task'"];
    const params = [];
    if (options.status === 'done') where.push('a.done_at is not null');
    else where.push('a.done_at is null');
    if (options.owner_id) {
      where.push('a.owner_id = ?');
      params.push(options.owner_id);
    }
    if (options.before) {
      where.push('a.due_at < ?');
      params.push(options.before);
    }
    const rows = all('select a.*, u.name as owner_name from activities a left join users u on u.id = a.owner_id where ' + where.join(' and ') + ' order by ' + (options.status === 'done' ? 'a.done_at desc' : 'a.due_at asc') + ' limit 500', ...params);
    return rows.map((row) => ({ ...row, records: linkedRecords(row.id) }));
  };

  // Associations between contacts and deals

  const associate = (dealId, contactId, label, rawCtx) => {
    const ctx = context(rawCtx);
    if (!getRaw('deals', dealId)) fail('That deal was not found.');
    if (!getRaw('contacts', contactId)) fail('That contact was not found.');
    const before = one("select label from associations where a_type = 'deal' and a_id = ? and b_type = 'contact' and b_id = ?", dealId, contactId);
    run("insert into associations (id, a_type, a_id, b_type, b_id, label, created_at) values (?, 'deal', ?, 'contact', ?, ?, ?) on conflict (a_type, a_id, b_type, b_id) do update set label = excluded.label", id(), dealId, contactId, label || null, now());
    log(ctx, 'deals', dealId, '_associated', before ? { contact: contactId, label: before.label } : null, { contact: contactId, label: label || null });
    const stage = stageById(getRaw('deals', dealId).stage_id);
    if (stage && stage.kind !== 'lost') raiseLifecycle('contacts', contactId, stage.kind === 'won' ? 'customer' : 'opportunity', ctx);
    emit(['deals', 'contacts']);
    return { ok: true, batch: ctx.batch };
  };
  const dissociate = (dealId, contactId, rawCtx) => {
    const ctx = context(rawCtx);
    const before = one("select label, created_at from associations where a_type = 'deal' and a_id = ? and b_type = 'contact' and b_id = ?", dealId, contactId);
    if (!before) return { ok: true };
    run("delete from associations where a_type = 'deal' and a_id = ? and b_type = 'contact' and b_id = ?", dealId, contactId);
    log(ctx, 'deals', dealId, '_dissociated', { contact: contactId, label: before.label, created_at: before.created_at }, null);
    emit(['deals', 'contacts']);
    return { ok: true, batch: ctx.batch };
  };

  // Links to work in other apps (ClickUp tasks, Prodi tasks)

  const addLink = (input, rawCtx) => {
    const ctx = context(rawCtx);
    const recordType = singular[input.record_type];
    if (!recordType || !getRaw(recordType, input.record_id)) fail('That record was not found.');
    if (!['clickup', 'other'].includes(input.system)) fail('Links go to ClickUp or another app.');
    const linkId = id();
    run('insert into links (id, record_type, record_id, system, external_id, title, url, status, status_color, due_at, synced_at, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) on conflict (record_type, record_id, system, external_id) do update set title = excluded.title, url = excluded.url, status = excluded.status, status_color = excluded.status_color, due_at = excluded.due_at, synced_at = excluded.synced_at', linkId, recordType, input.record_id, input.system, String(input.external_id), input.title || null, input.url || null, input.status || null, input.status_color || null, input.due_at || null, now(), now());
    log(ctx, recordType, input.record_id, '_link', null, { system: input.system, title: input.title || input.external_id });
    emit(['links']);
    return one('select * from links where record_type = ? and record_id = ? and system = ? and external_id = ?', recordType, input.record_id, input.system, String(input.external_id));
  };
  const updateLinkStatus = (linkId, status) => {
    run('update links set status = ?, status_color = ?, title = coalesce(?, title), due_at = ?, synced_at = ? where id = ?', status.status || null, status.status_color || null, status.title || null, status.due_at || null, now(), linkId);
  };
  const removeLink = (linkId) => {
    run('delete from links where id = ?', linkId);
    emit(['links']);
    return { ok: true };
  };

  // Undo one batch of changes (one action in the interface, or one Spark tool call)

  const undoHandlers = {};
  const undo = (batch, rawCtx) => {
    const ctx = context({ ...rawCtx, batch: id() });
    const rows = all('select * from changes where batch = ? and undone = 0 order by id desc', batch);
    if (!rows.length) fail('Nothing to undo.');
    // A record created in this batch is archived as a whole; its field values stay as they were.
    const created = new Set(rows.filter((row) => row.field === '_created').map((row) => row.record_type + row.record_id));
    transaction(() => {
      for (const row of rows) {
        const object = plural[row.record_type];
        if (!row.field.startsWith('_') && created.has(row.record_type + row.record_id)) {
          run('update changes set undone = 1 where id = ?', row.id);
          continue;
        }
        const before = row.before === null ? null : JSON.parse(row.before);
        const after = row.after === null ? null : JSON.parse(row.after);
        if (row.field === '_created') run('update ' + tables[object] + ' set archived_at = ? where id = ?', now(), row.record_id);
        else if (row.field === '_archived') run('update ' + tables[object] + ' set archived_at = null where id = ?', row.record_id);
        else if (row.field === '_restored') run('update ' + tables[object] + ' set archived_at = ? where id = ?', now(), row.record_id);
        else if (row.field === '_activity' && after && after.id) dropActivity(after.id);
        else if (row.field === '_associated' && after && before) run("update associations set label = ? where a_type = 'deal' and a_id = ? and b_type = 'contact' and b_id = ?", before.label, row.record_id, after.contact);
        else if (row.field === '_dissociated' && before) {
          if (getRaw('contacts', before.contact)) run("insert or ignore into associations (id, a_type, a_id, b_type, b_id, label, created_at) values (?, 'deal', ?, 'contact', ?, ?, ?)", id(), row.record_id, before.contact, before.label || null, before.created_at || now());
        } else if (row.field === '_associated' && after) run("delete from associations where a_type = 'deal' and a_id = ? and b_type = 'contact' and b_id = ?", row.record_id, after.contact);
        else if (undoHandlers[row.field]) undoHandlers[row.field](row, before, after);
        else if (row.field === '_link' && after) run('delete from links where record_type = ? and record_id = ? and system = ? and title = ?', row.record_type, row.record_id, after.system, after.title);
        else if (!row.field.startsWith('_')) {
          const field = fieldOf(object, row.field);
          if (!field) continue;
          if (field.custom) {
            const raw = getRaw(object, row.record_id);
            const props = JSON.parse(raw.props || '{}');
            if (before === null) delete props[row.field];
            else props[row.field] = before;
            run('update ' + tables[object] + ' set props = ? where id = ?', JSON.stringify(props), row.record_id);
          } else run('update ' + tables[object] + ' set ' + row.field + ' = ? where id = ?', before, row.record_id);
          if (object === 'deals' && row.field === 'stage_id' && before) {
            const stage = stageById(before);
            // The deal goes back to the day it reached that stage, so a win stays in the month it was won.
            const since = (one("select at from changes where record_type = 'deal' and record_id = ? and field in ('stage_id', '_created') and undone = 0 and id < ? order by id desc limit 1", row.record_id, row.id) || {}).at || now();
            if (stage) run('update deals set pipeline_id = ?, closed_at = ?, stage_changed_at = ? where id = ?', stage.pipeline_id, stage.kind === 'open' ? null : since, since, row.record_id);
          }
        }
        run('update changes set undone = 1 where id = ?', row.id);
      }
      log(ctx, rows[0].record_type, rows[0].record_id, '_undo', null, batch);
    });
    emit(['contacts', 'companies', 'deals', 'activities', 'links']);
    return { ok: true };
  };

  // Settings pages: team, pipelines, properties

  const addUser = (input) => {
    const name = String(input.name || '').trim();
    if (!name) fail('A teammate needs a name.');
    const email = input.email ? String(input.email).trim().toLowerCase() : null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('That email address is not valid.');
    const userId = id();
    run('insert into users (id, name, email, role, quota, created_at) values (?, ?, ?, ?, ?, ?)', userId, name, email, input.role === 'admin' ? 'admin' : 'member', Number(input.quota) > 0 ? Number(input.quota) : null, now());
    emit(['users']);
    return userId;
  };
  const updateUser = (userId, input) => {
    const user = one('select * from users where id = ?', userId);
    if (!user) fail('That teammate was not found.');
    const name = 'name' in input ? String(input.name || '').trim() : user.name;
    if (!name) fail('A teammate needs a name.');
    run('update users set name = ?, email = ?, role = ?, quota = ? where id = ?', name, 'email' in input ? input.email || null : user.email, input.role === 'admin' || input.role === 'member' ? input.role : user.role, 'quota' in input ? (Number(input.quota) > 0 ? Number(input.quota) : null) : user.quota, userId);
    emit(['users']);
    return { ok: true };
  };
  const removeUser = (userId, replacementId) => {
    if (userId === me()) fail('You can not remove yourself.');
    const replacement = replacementId || me();
    for (const table of Object.values(tables)) run('update ' + table + ' set owner_id = ? where owner_id = ?', replacement, userId);
    run('update activities set owner_id = ? where owner_id = ?', replacement, userId);
    run('delete from users where id = ?', userId);
    emit(['users', 'contacts', 'companies', 'deals']);
    return { ok: true };
  };

  // Deals in "Recently deleted" move to a stage of the same kind before theirs goes, so Restore still finds them a place.
  const rehome = (stageId, pipelineId) => {
    const old = stageById(stageId);
    const next = one('select * from stages where pipeline_id = ? and id != ? order by kind = ? desc, position limit 1', pipelineId, stageId, old.kind);
    if (next) run('update deals set stage_id = ?, pipeline_id = ? where stage_id = ?', next.id, next.pipeline_id, stageId);
  };
  const savePipeline = (input) => {
    const name = String(input.name || '').trim();
    if (!name) fail('A pipeline needs a name.');
    const stages = Array.isArray(input.stages) ? input.stages.filter((stage) => String(stage.name || '').trim()) : [];
    if (!stages.some((stage) => stage.kind === 'open')) fail('A pipeline needs at least one open stage.');
    if (!stages.some((stage) => stage.kind === 'won') || !stages.some((stage) => stage.kind === 'lost')) fail('A pipeline needs a won stage and a lost stage.');
    return transaction(() => {
      const pipelineId = input.id || id();
      if (input.id) run('update pipelines set name = ? where id = ?', name, pipelineId);
      else run('insert into pipelines (id, name, position) values (?, ?, (select coalesce(max(position), 0) + 1 from pipelines))', pipelineId, name);
      const keep = [];
      stages.forEach((stage, index) => {
        const probability = Math.max(0, Math.min(100, Math.round(Number(stage.probability) || 0)));
        const kind = ['open', 'won', 'lost'].includes(stage.kind) ? stage.kind : 'open';
        if (stage.id && one('select id from stages where id = ? and pipeline_id = ?', stage.id, pipelineId)) {
          run('update stages set name = ?, position = ?, probability = ?, kind = ? where id = ?', String(stage.name).trim(), index, probability, kind, stage.id);
          run("update deals set closed_at = case when ? = 'open' then null else coalesce(closed_at, stage_changed_at, ?) end where stage_id = ?", kind, now(), stage.id);
          keep.push(stage.id);
        } else {
          const stageId = id();
          run('insert into stages (id, pipeline_id, name, position, probability, kind) values (?, ?, ?, ?, ?, ?)', stageId, pipelineId, String(stage.name).trim(), index, probability, kind);
          keep.push(stageId);
        }
      });
      for (const old of all('select id from stages where pipeline_id = ?', pipelineId)) {
        if (keep.includes(old.id)) continue;
        const used = one('select count(*) as n from deals where stage_id = ? and archived_at is null', old.id).n;
        if (used) fail('A stage you removed still has ' + used + (used === 1 ? ' deal' : ' deals') + '. Move them first.');
        rehome(old.id, pipelineId);
        run('delete from stages where id = ?', old.id);
      }
      emit(['pipelines', 'deals']);
      return pipelineId;
    });
  };
  const removePipeline = (pipelineId) => {
    const used = one('select count(*) as n from deals where pipeline_id = ? and archived_at is null', pipelineId).n;
    if (used) fail('This pipeline still has ' + used + (used === 1 ? ' deal' : ' deals') + '. Move them first.');
    if (one('select count(*) as n from pipelines').n <= 1) fail('The CRM needs one pipeline.');
    transaction(() => {
      const next = one('select id from pipelines where id != ? order by position, name limit 1', pipelineId);
      for (const stage of all('select id from stages where pipeline_id = ?', pipelineId)) rehome(stage.id, next.id);
      run('delete from stages where pipeline_id = ?', pipelineId);
      run('delete from pipelines where id = ?', pipelineId);
    });
    emit(['pipelines']);
    return { ok: true };
  };

  const saveProperty = (input) => {
    const object = plural[input.object];
    if (!tables[object]) fail('Choose contacts, companies or deals.');
    const label = String(input.label || '').trim();
    if (!label) fail('A property needs a name.');
    if (!schema.customTypes.includes(input.type)) fail('Choose a type for the property.');
    const options = input.type === 'select' ? [...new Set((input.options || []).map((item) => String(item).trim()).filter(Boolean))] : [];
    if (input.type === 'select' && !options.length) fail('A choice property needs at least one choice.');
    if (input.id) {
      run('update properties set label = ?, options = ? where id = ?', label, JSON.stringify(options), input.id);
    } else {
      const base = 'p_' + label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
      let key = base;
      let count = 2;
      while (one('select id from properties where object = ? and key = ?', object, key) || schema.fields[object].some((field) => field.key === key)) key = base + '_' + count++;
      run('insert into properties (id, object, key, label, type, options, position, created_at) values (?, ?, ?, ?, ?, ?, (select coalesce(max(position), 0) + 1 from properties where object = ?), ?)', id(), object, key, label, input.type, JSON.stringify(options), object, now());
    }
    emit(['properties']);
    return { ok: true };
  };
  const removeProperty = (propertyId) => {
    run('delete from properties where id = ?', propertyId);
    emit(['properties']);
    return { ok: true };
  };

  // Saved views (the tabs above each list)

  const splitFilters = (text) => {
    let parsed = [];
    try {
      parsed = JSON.parse(text || '[]');
    } catch {}
    return Array.isArray(parsed) ? { filters: parsed, match: 'all' } : { filters: parsed.list || [], match: parsed.match === 'any' ? 'any' : 'all' };
  };
  const joinFilters = (input) => JSON.stringify({ list: input.filters || [], match: input.match === 'any' ? 'any' : 'all' });
  const views = (object) => all('select * from views where object = ? order by position, name', plural[object]).map((view) => ({ ...view, ...splitFilters(view.filters), sort: view.sort ? JSON.parse(view.sort) : null, columns: view.columns ? JSON.parse(view.columns) : null }));
  const saveView = (input) => {
    const object = plural[input.object];
    const name = String(input.name || '').trim();
    if (!tables[object] || !name) fail('A view needs a name.');
    const viewId = input.id || id();
    if (input.id) run('update views set name = ?, filters = ?, sort = ?, columns = ? where id = ?', name, joinFilters(input), input.sort ? JSON.stringify(input.sort) : null, Array.isArray(input.columns) ? JSON.stringify(input.columns) : null, viewId);
    else run('insert into views (id, object, name, filters, sort, columns, position) values (?, ?, ?, ?, ?, ?, (select coalesce(max(position), 0) + 1 from views where object = ?))', viewId, object, name, joinFilters(input), input.sort ? JSON.stringify(input.sort) : null, Array.isArray(input.columns) ? JSON.stringify(input.columns) : null, object);
    emit(['views']);
    return viewId;
  };
  const removeView = (viewId) => {
    run('delete from views where id = ?', viewId);
    emit(['views']);
    return { ok: true };
  };

  // Pipeline summary for the board and for Spark

  const pipelineSummary = (pipelineId) => {
    const pipeline = pipelineId ? one('select * from pipelines where id = ?', pipelineId) : defaultPipeline();
    if (!pipeline) return null;
    const stages = all(`select s.*, count(d.id) as deal_count, coalesce(sum(d.amount), 0) as amount
      from stages s left join deals d on d.stage_id = s.id and d.archived_at is null
      where s.pipeline_id = ? group by s.id order by s.position`, pipeline.id);
    return { ...pipeline, stages };
  };

  // Duplicates: same email for contacts, same website for companies

  // Emails are always kept in lower case (cleanValue), so the index on email answers this at once.
  const findContactByEmail = (email) => (email ? one('select * from contacts where email = ? and archived_at is null', String(email).trim().toLowerCase()) : null);
  const findCompany = (nameOrDomain) => {
    const text = String(nameOrDomain || '').trim();
    if (!text) return null;
    const domain = text.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
    const found = one('select * from companies where archived_at is null and (lower(name) = lower(?) or (domain is not null and domain = ?))', text, domain);
    // Names with letters like É or Ş, which SQLite's lower() leaves alone.
    return found || (ownLetters(text).toLowerCase() !== ownLetters(text).toUpperCase() ? one('select * from companies where archived_at is null and prodi_fold(name) = ?', fold(text)) : undefined);
  };

  const overview = () => {
    const today = dayText(0);
    return {
      contacts: one('select count(*) as n from contacts where archived_at is null').n,
      companies: one('select count(*) as n from companies where archived_at is null').n,
      open_deals: one("select count(*) as n from deals d join stages s on s.id = d.stage_id where s.kind = 'open' and d.archived_at is null").n,
      open_amount: one("select coalesce(sum(d.amount), 0) as n from deals d join stages s on s.id = d.stage_id where s.kind = 'open' and d.archived_at is null").n,
      closing_this_month: one("select count(*) as n from deals d join stages s on s.id = d.stage_id where s.kind = 'open' and d.archived_at is null and substr(d.close_date, 1, 7) = ?", today.slice(0, 7)).n,
      quiet_customers: one("select count(*) as n from contacts where archived_at is null and lifecycle_stage = 'customer' and (last_activity_at is null or last_activity_at < ?)", new Date(Date.now() - 30 * 864e5).toISOString()).n,
      currency: getSetting('currency', 'USD'),
    };
  };

  const core = { all, one, run, transaction, context, log, getRaw, fieldsOf, fieldOf, display, list, create, update, archive, get, nameOf, getSetting, setSetting, me, users, stageById, findStage, pipelines, defaultPipeline, findCompany, findContactByEmail, emit, singular, plural, tables, schema, undoHandlers, CrmError, fail, cleanValue, lifecycleOrder: schema.lifecycleOrder, linkedRecords, touch, retouch, dayText, id, now, associate };
  const more = require('./more.cjs')(core);
  const insights = require('./stats.cjs')(core);

  return {
    ...more,
    ...insights,
    transaction,
    dayText,
    onChange: (listener) => listeners.add(listener),
    CrmError,
    getSetting,
    setSetting,
    me,
    users,
    ensureOwner,
    addUser,
    updateUser,
    removeUser,
    fieldsOf,
    pipelines,
    pipelineSummary,
    savePipeline,
    removePipeline,
    findStage,
    saveProperty,
    removeProperty,
    views,
    saveView,
    removeView,
    list,
    search,
    get,
    create,
    update,
    archive,
    history,
    addActivity,
    updateActivity,
    deleteActivity,
    restoreActivity,
    followUps,
    associate,
    dissociate,
    addLink,
    updateLinkStatus,
    removeLink,
    undo,
    findContactByEmail,
    findCompany,
    nameOf,
    purge,
    purgeOld,
    overview,
    links: (system) => all('select * from links where system = ?', system),
  };
}

module.exports = { createCrm, CrmError };
