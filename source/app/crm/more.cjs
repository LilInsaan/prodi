// CRM 1.2: what a team needs once there are more than a few records. Bulk changes, CSV import and export, duplicates and
// merge (with undo), the numbers behind the Overview and the forecast. It uses the same field rules, history and undo
// as everything else in crm.cjs; nothing here writes to the database without going through create, update or archive.

module.exports = function more(core) {
  const { all, one, run, transaction, context, log, getRaw, fieldsOf, display, list, create, update, archive, nameOf, getSetting, setSetting, me, users, stageById, defaultPipeline, findCompany, findContactByEmail, fieldOf, cleanValue, emit, retouch, dayText, singular, plural, tables, schema, undoHandlers, CrmError, fail, id, now, associate } = core;

  const today = () => dayText(0);
  const daysAgo = (days) => new Date(Date.now() - days * 864e5).toISOString();

  // ---------------------------------------------------------------------------------------------------- Settings

  const staleDays = () => Math.max(1, Math.min(365, Number(getSetting('stale_days', 14)) || 14));
  const setStaleDays = (value) => {
    const days = Math.round(Number(value));
    if (!Number.isFinite(days) || days < 1 || days > 365) fail('Choose a number of days between 1 and 365.');
    setSetting('stale_days', days);
    emit(['settings']);
    return days;
  };

  const setCurrency = (value) => {
    const code = String(value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3) || 'USD';
    setSetting('currency', code);
    emit(['settings', 'deals']);
    return code;
  };

  // Your own choices for "Where we met" and "Who they are", added to the built-in ones.
  const addOption = (key, label) => {
    if (!['source', 'relationship'].includes(key)) fail('Choose where you met people or who they are.');
    const text = String(label || '').trim().slice(0, 40);
    if (!text) fail('Write a name for the choice.');
    const list = getSetting('options_' + key, []) || [];
    const all = [...schema.fields.contacts.find((field) => field.key === key).options, ...list];
    if (all.some((item) => String(item.label).toLowerCase() === text.toLowerCase())) fail('That choice is already there.');
    const value = 'c_' + text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) + '_' + Math.random().toString(36).slice(2, 5);
    setSetting('options_' + key, [...list, { value, label: text }]);
    emit(['properties']);
    return value;
  };
  const removeOption = (key, value) => {
    const list = getSetting('options_' + key, []) || [];
    const used = one('select count(*) as n from contacts where ' + (key === 'source' ? 'source' : 'relationship') + ' = ? and archived_at is null', value).n;
    if (used) fail(used + (used === 1 ? ' contact uses' : ' contacts use') + ' this choice. Change them first.');
    setSetting('options_' + key, list.filter((item) => item.value !== value));
    emit(['properties']);
    return { ok: true };
  };

  // ---------------------------------------------------------------------------------------------------- Bulk

  // One batch for the whole change, so one Undo brings every record back.
  const bulkUpdate = (object, ids, patch, rawCtx) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const list_ = [...new Set(Array.isArray(ids) ? ids.map(String) : [])].slice(0, 1000);
    if (!list_.length) fail('Choose at least one record.');
    if (!patch || !Object.keys(patch).length) fail('Choose what to change.');
    const ctx = context(rawCtx);
    let updated = 0;
    const failed = [];
    for (const recordId of list_) {
      try {
        update(object, recordId, patch, ctx);
        updated += 1;
      } catch (error) {
        failed.push({ id: recordId, message: error.message });
      }
    }
    return { updated, failed, batch: ctx.batch };
  };
  const bulkArchive = (object, ids, rawCtx) => {
    object = plural[object];
    const list_ = [...new Set(Array.isArray(ids) ? ids.map(String) : [])].slice(0, 1000);
    if (!list_.length) fail('Choose at least one record.');
    const ctx = context(rawCtx);
    let archived = 0;
    for (const recordId of list_) {
      if (getRaw(object, recordId) && !getRaw(object, recordId).archived_at) {
        archive(object, recordId, ctx);
        archived += 1;
      }
    }
    return { archived, batch: ctx.batch };
  };

  // ---------------------------------------------------------------------------------------------------- CSV

  const parseCsv = (input) => {
    // LinkedIn's Connections.csv puts a "Notes:" paragraph and a blank line above the headings.
    let text = String(input || '').replace(/^\uFEFF/, '').replace(/^Notes:[^\n]*\n[\s\S]*?\n\r?\n/, '');
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let quoted = false;
    for (const char of firstLine) {
      if (char === '"') quoted = !quoted;
      else if (!quoted && counts[char] !== undefined) counts[char] += 1;
    }
    const delimiter = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (inQuotes) {
        if (char === '"') {
          if (text[index + 1] === '"') {
            cell += '"';
            index += 1;
          } else inQuotes = false;
        } else cell += char;
      } else if (char === '"' && cell === '') inQuotes = true;
      else if (char === delimiter) {
        row.push(cell);
        cell = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[index + 1] === '\n') index += 1;
        row.push(cell);
        cell = '';
        if (row.some((value) => String(value).trim() !== '')) rows.push(row);
        row = [];
      } else cell += char;
    }
    row.push(cell);
    if (row.some((value) => String(value).trim() !== '')) rows.push(row);
    return rows;
  };
  const csvCell = (value) => {
    let text = value === null || value === undefined ? '' : String(value);
    // A leading = + - @ would run as a formula in a spreadsheet.
    if (/^[=+@]/.test(text) || (/^-/.test(text) && !/^-?\d+(\.\d+)?$/.test(text))) text = "'" + text;
    return /[",\r\n;]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };

  // The columns a person can pick for a list, and for export. Built in fields, your own fields, and what the list adds.
  const extraColumns = {
    contacts: [
      { key: 'company_name', label: 'Company', type: 'text', sort: 'company_name' },
      { key: 'owner_name', label: 'Owner', type: 'text', sort: 'owner_name' },
      { key: 'last_activity_at', label: 'Last activity', type: 'datetime', sort: 'last_activity_at' },
      { key: 'next_follow_up', label: 'Next follow-up', type: 'datetime', sort: 'next_follow_up' },
      { key: 'created_at', label: 'Created', type: 'datetime', sort: 'created_at' },
    ],
    companies: [
      { key: 'owner_name', label: 'Owner', type: 'text', sort: 'owner_name' },
      { key: 'contact_count', label: 'Contacts', type: 'number', sort: 'contact_count' },
      { key: 'open_deals', label: 'Open deals', type: 'number', sort: 'open_deals' },
      { key: 'open_amount', label: 'Open deal value', type: 'money', sort: 'open_amount' },
      { key: 'last_activity_at', label: 'Last activity', type: 'datetime', sort: 'last_activity_at' },
      { key: 'created_at', label: 'Created', type: 'datetime', sort: 'created_at' },
    ],
    deals: [
      { key: 'stage_name', label: 'Stage', type: 'text', sort: 'stage_name' },
      { key: 'company_name', label: 'Company', type: 'text', sort: 'company_name' },
      { key: 'owner_name', label: 'Owner', type: 'text', sort: 'owner_name' },
      { key: 'contact_names', label: 'Contacts', type: 'text', sort: 'contact_names' },
      { key: 'weighted', label: 'Weighted amount', type: 'money', sort: 'weighted' },
      { key: 'last_touch', label: 'Last touched', type: 'datetime', sort: 'last_touch' },
      { key: 'last_activity_at', label: 'Last activity', type: 'datetime', sort: 'last_activity_at' },
      { key: 'created_at', label: 'Created', type: 'datetime', sort: 'created_at' },
    ],
  };
  const columnCatalogue = (object) => {
    object = plural[object];
    const fields = fieldsOf(object).filter((field) => !(object === 'deals' && field.key === 'stage_id') && !['company_id', 'owner_id', 'photo'].includes(field.key));
    return [...fields.map((field) => ({ key: field.key, label: field.label, type: field.type, custom: !!field.custom, sort: field.key })), ...extraColumns[object]];
  };

  const exportCsv = (object, options = {}) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const catalogue = columnCatalogue(object);
    const wanted = Array.isArray(options.columns) && options.columns.length ? options.columns : catalogue.map((column) => column.key);
    const columns = wanted.map((key) => catalogue.find((column) => column.key === key)).filter(Boolean);
    let rows;
    if (Array.isArray(options.ids) && options.ids.length) rows = options.ids.slice(0, 50000).map((recordId) => list(object, { filters: [{ field: 'id', op: 'is', value: [recordId] }], limit: 1 }).rows[0]).filter(Boolean);
    else rows = list(object, { ...options, all: true, limit: 50000 }).rows;
    const fieldList = fieldsOf(object);
    const head = columns.map((column) => csvCell(column.label)).join(',');
    const body = rows.map((row) =>
      columns
        .map((column) => {
          const field = fieldList.find((item) => item.key === column.key);
          let value = row[column.key];
          if (field && value !== null && value !== undefined && value !== '') value = display(object, field, value);
          if (column.key === 'stage_name' || column.key === 'weighted') value = row[column.key];
          if (['last_activity_at', 'created_at', 'last_touch', 'next_follow_up'].includes(column.key) && value) value = String(value).slice(0, 10);
          return csvCell(value);
        })
        .join(','),
    );
    return { text: '﻿' + [head, ...body].join('\r\n') + '\r\n', count: rows.length };
  };

  // What each CSV heading probably means. HubSpot, Salesforce and Google export their own names; the common ones are known.
  const aliases = {
    first_name: ['first name', 'firstname', 'given name', 'first'],
    last_name: ['last name', 'lastname', 'surname', 'family name', 'last'],
    email: ['email', 'email address', 'e-mail', 'e mail', 'work email', 'primary email', 'company email', 'general email', 'info email'],
    phone: ['phone', 'phone number', 'mobile', 'mobile phone', 'telephone', 'tel', 'work phone', 'mobile phone number'],
    job_title: ['job title', 'title', 'position', 'role'],
    company_name: ['company', 'company name', 'organization', 'organisation', 'account', 'account name', 'employer'],
    lifecycle_stage: ['lifecycle stage', 'lifecycle', 'stage'],
    lead_status: ['lead status', 'status'],
    source: ['source', 'lead source', 'original source', 'where we met', 'where met'],
    relationship: ['relationship', 'who they are', 'type', 'contact type', 'category'],
    met_detail: ['met at', 'met where', 'event', 'how we met', 'meeting place'],
    city: ['city', 'town'],
    country: ['country', 'country/region', 'country region'],
    linkedin: ['url', 'profile url', 'linkedin', 'linkedin url', 'linkedin profile', 'linkedin company page', 'linkedin company url', 'company linkedin', 'linkedin page'],
    company_type: ['type', 'company type', 'account type', 'business type'],
    x_url: ['x', 'x url', 'x handle', 'twitter', 'twitter url', 'twitter handle'],
    instagram: ['instagram', 'instagram url', 'instagram handle'],
    facebook: ['facebook', 'facebook url', 'facebook page'],
    address: ['address', 'street address', 'headquarters', 'hq', 'hq address', 'headquarters address'],
    revenue: ['annual revenue', 'revenue range', 'company revenue', 'yearly revenue'],
    founded: ['founded', 'year founded', 'founded year', 'founding year'],
    funding_stage: ['funding stage', 'funding', 'last funding type', 'funding round'],
    owner_id: ['owner', 'contact owner', 'company owner', 'deal owner', 'assigned to', 'record owner'],
    name: ['name', 'company name', 'deal name', 'full name', 'account name', 'opportunity name'],
    domain: ['website', 'website url', 'domain', 'domain name', 'company domain name', 'web', 'url'],
    industry: ['industry', 'sector'],
    size: ['size', 'company size', 'employees', 'number of employees'],
    description: ['about', 'description', 'about us'],
    amount: ['amount', 'deal amount', 'value', 'deal value', 'revenue'],
    currency: ['currency', 'deal currency code'],
    stage_id: ['stage', 'deal stage', 'pipeline stage', 'stage name'],
    close_date: ['close date', 'expected close date', 'closing date', 'close'],
    priority: ['priority'],
  };
  const normal = (text) => String(text || '').toLowerCase().replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();

  // The fields an import can fill for each kind of record, in the order they are offered.
  const importFields = (object) => {
    object = plural[object];
    const fields = fieldsOf(object).filter((field) => !(object === 'contacts' && field.key === 'company_id') && !(object === 'deals' && field.key === 'company_id') && field.key !== 'photo');
    const result = fields.map((field) => ({ key: field.key, label: field.label, type: field.type }));
    if (object === 'contacts' || object === 'deals') result.splice(object === 'contacts' ? 5 : 1, 0, { key: 'company_name', label: 'Company', type: 'text' });
    if (object === 'deals') result.push({ key: 'contact_email', label: 'Contact email', type: 'email' });
    return result;
  };
  const suggestMapping = (object, headers) => {
    const offered = importFields(object);
    const used = new Set();
    return headers.map((heading) => {
      const wanted = normal(heading);
      if (!wanted) return null;
      const byLabel = offered.find((field) => !used.has(field.key) && normal(field.label) === wanted);
      const byAlias = offered.find((field) => !used.has(field.key) && (aliases[field.key] || []).includes(wanted));
      const match = byLabel || byAlias;
      if (!match) return null;
      used.add(match.key);
      return match.key;
    });
  };

  const importPreview = (object, text) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const rows = parseCsv(text);
    if (rows.length < 2) fail('The file needs a heading row and at least one row of data.');
    const headers = rows[0].map((heading) => String(heading).trim());
    const data = rows.slice(1);
    if (data.length > 20000) fail('Import up to 20,000 rows at a time. This file has ' + data.length + '.');
    return { headers, total: data.length, sample: data.slice(0, 4), mapping: suggestMapping(object, headers), fields: importFields(object) };
  };

  const importRun = (object, text, mapping, options = {}, rawCtx) => {
    object = plural[object];
    if (!tables[object]) fail('Unknown record type.');
    const rows = parseCsv(text);
    if (rows.length < 2) fail('The file needs a heading row and at least one row of data.');
    const data = rows.slice(1, 20001);
    const offered = importFields(object);
    const chosen = (Array.isArray(mapping) ? mapping : []).map((key) => (key && offered.some((field) => field.key === key) ? key : null));
    if (!chosen.some(Boolean)) fail('Match at least one column to a field.');
    if (object === 'contacts' && !chosen.some((key) => ['email', 'first_name', 'last_name'].includes(key))) fail('Match a column to Email, First name or Last name, so each row has someone to add.');
    if (object !== 'contacts' && !chosen.includes('name')) fail('Match a column to Name.');
    const existing = ['skip', 'fill', 'update'].includes(options.existing) ? options.existing : 'fill';
    const ctx = context(rawCtx);
    const result = { created: 0, updated: 0, skipped: 0, failed: [], batch: ctx.batch, companies_added: 0 };
    const companyFor = (name) => {
      const found = findCompany(name);
      if (found) return found.id;
      const looksLikeSite = /\.[a-z]{2,}$/i.test(String(name).trim()) && !/\s/.test(String(name).trim());
      const added = create('companies', looksLikeSite ? { name: String(name).replace(/^https?:\/\//, '').replace(/^www\./, '').split('.')[0].replace(/^./, (c) => c.toUpperCase()), domain: name } : { name }, ctx);
      result.companies_added += 1;
      return added.id;
    };
    // People are also known by their LinkedIn address: most rows of a LinkedIn export have no email.
    const profile = (value) => String(value || '').toLowerCase();
    const byProfile = new Map();
    if (object === 'contacts') for (const row of all('select id, linkedin from contacts where archived_at is null and linkedin is not null')) byProfile.set(profile(row.linkedin), row.id);
    const importRow = (cells) => {
      const input = {};
      let companyName = '';
      let contactEmail = '';
      chosen.forEach((key, column) => {
        if (!key) return;
        // The ' that an export puts before = + - @ (see csvCell) is not part of the value.
        const value = String(cells[column] === undefined ? '' : cells[column]).trim().replace(/^'(?=[=+@-])/, '');
        if (value === '') return;
        if (key === 'company_name') companyName = value;
        else if (key === 'contact_email') contactEmail = value;
        else input[key] = value;
      });
      if (!Object.keys(input).length && !companyName) {
        result.skipped += 1;
        return;
      }
      let match = null;
      if (object === 'contacts' && input.email) match = findContactByEmail(input.email);
      let address = '';
      if (object === 'contacts' && input.linkedin) {
        address = profile(cleanValue(object, fieldOf(object, 'linkedin'), input.linkedin));
        if (!match && byProfile.has(address)) match = getRaw(object, byProfile.get(address));
      }
      if (object === 'companies') match = findCompany(input.domain || '') || findCompany(input.name || '');
      if (object === 'deals' && input.name) {
        const companyId = companyName ? (findCompany(companyName) || {}).id : null;
        match = one('select * from deals where archived_at is null and lower(name) = lower(?) and coalesce(company_id, \'\') = coalesce(?, \'\')', input.name, companyId || '');
      }
      if (match) {
        if (existing === 'skip') {
          result.skipped += 1;
          return;
        }
        const patch = {};
        const raw = getRaw(object, match.id);
        const props = JSON.parse(raw.props || '{}');
        for (const [key, value] of Object.entries(input)) {
          const current = key in raw ? raw[key] : props[key];
          if (existing === 'update' || current === null || current === undefined || current === '') patch[key] = value;
        }
        if (companyName && object !== 'companies' && (existing === 'update' || !raw.company_id)) patch.company_id = companyFor(companyName);
        if (Object.keys(patch).length) {
          update(object, match.id, patch, ctx);
          result.updated += 1;
        } else result.skipped += 1;
        return;
      }
      if (companyName && object !== 'companies') input.company_id = companyFor(companyName);
      // Being in a file does not make someone a lead: without a stage, a status or who they are, they are just a contact.
      if (object === 'contacts' && !input.lifecycle_stage && !input.lead_status && !input.relationship) input.lifecycle_stage = 'none';
      const made = create(object, input, ctx);
      if (address) byProfile.set(address, made.id);
      if (object === 'deals' && contactEmail) {
        const person = findContactByEmail(contactEmail);
        if (person) associate(made.id, person.id, null, ctx);
      }
      result.created += 1;
    };
    // One transaction for the file (thousands of rows take seconds), one inside it for each row: a row that fails leaves nothing.
    let failedCount = 0;
    transaction(() => {
      data.forEach((cells, index) => {
        const companies = result.companies_added;
        try {
          transaction(() => importRow(cells));
        } catch (error) {
          result.companies_added = companies;
          failedCount += 1;
          if (result.failed.length < 50) result.failed.push({ line: index + 2, message: error.message });
        }
      });
    });
    result.failed_count = failedCount;
    return result;
  };

  // ---------------------------------------------------------------------------------------------------- Duplicates and merge

  const brief = (object, row) => ({ id: row.id, name: nameOf(object, row), email: row.email || null, domain: row.domain || null, phone: row.phone || null, company: row.company_name || null, created_at: row.created_at, last_activity_at: row.last_activity_at || null });

  const duplicates = (object) => {
    object = plural[object];
    const groups = [];
    const seen = new Set();
    const push = (reason, rows) => {
      const key = rows.map((row) => row.id).sort().join('|');
      if (rows.length < 2 || seen.has(key)) return;
      seen.add(key);
      groups.push({ reason, records: rows.map((row) => brief(object, row)) });
    };
    if (object === 'contacts') {
      const rows = list('contacts', { limit: 50000, all: true }).rows;
      const byKey = (keyOf, reason) => {
        const map = new Map();
        for (const row of rows) {
          const key = keyOf(row);
          if (!key) continue;
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(row);
        }
        for (const group of map.values()) push(reason, group);
      };
      byKey((row) => (row.email || '').toLowerCase(), 'Same email');
      byKey((row) => normal(row.phone).replace(/[^0-9]/g, '').slice(-9) && normal(row.phone).replace(/[^0-9]/g, '').length >= 7 ? normal(row.phone).replace(/[^0-9]/g, '').slice(-9) : '', 'Same phone number');
      byKey((row) => (row.first_name && row.last_name ? normal(row.first_name + ' ' + row.last_name) : ''), 'Same name');
    } else if (object === 'companies') {
      const rows = list('companies', { limit: 50000, all: true }).rows;
      const byKey = (keyOf, reason) => {
        const map = new Map();
        for (const row of rows) {
          const key = keyOf(row);
          if (!key) continue;
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(row);
        }
        for (const group of map.values()) push(reason, group);
      };
      byKey((row) => row.domain || '', 'Same website');
      byKey((row) => normal(row.name).replace(/\b(inc|llc|ltd|limited|co|corp|corporation|gmbh|fze|fzco|company)\b\.?/g, '').trim(), 'Same name');
    } else fail('Duplicates can be found for contacts and companies.');
    return groups;
  };

  // Merge folds one record into another. Empty fields on the one you keep are filled; its timeline, links and deals move
  // over. The other record is archived, and Undo puts every piece back.
  const merge = (object, keepId, otherId, rawCtx) => {
    object = plural[object];
    if (object !== 'contacts' && object !== 'companies') fail('Contacts and companies can be merged.');
    if (keepId === otherId) fail('Choose two different records.');
    const keep = getRaw(object, keepId);
    const other = getRaw(object, otherId);
    if (!keep || !other) fail('That record was not found.');
    if (keep.archived_at || other.archived_at) fail('Restore archived records before merging them.');
    const ctx = context(rawCtx);
    const type = singular[object];
    return transaction(() => {
      const moved = { contacts: [], deals: [], activities_added: [], activities_all: [], assoc_moved: [], assoc_deleted: [], links: [] };
      const keepProps = JSON.parse(keep.props || '{}');
      const otherProps = JSON.parse(other.props || '{}');
      const columns = {};
      const changes = [];
      for (const field of schema.fields[object]) {
        if (field.key === 'lifecycle_stage') {
          const a = schema.lifecycleOrder.indexOf(keep.lifecycle_stage || 'subscriber');
          const b = schema.lifecycleOrder.indexOf(other.lifecycle_stage || 'subscriber');
          if (other.lifecycle_stage && b > a && other.lifecycle_stage !== 'other' && other.lifecycle_stage !== 'none') {
            columns.lifecycle_stage = other.lifecycle_stage;
            changes.push([field.key, keep.lifecycle_stage, other.lifecycle_stage]);
          }
          continue;
        }
        const have = keep[field.key];
        const get = other[field.key];
        if ((have === null || have === undefined || have === '') && get !== null && get !== undefined && get !== '') {
          columns[field.key] = get;
          changes.push([field.key, have, get]);
        }
      }
      let propsChanged = false;
      for (const [key, value] of Object.entries(otherProps)) {
        if ((keepProps[key] === undefined || keepProps[key] === null || keepProps[key] === '') && value !== null && value !== '') {
          changes.push([key, keepProps[key] ?? null, value]);
          keepProps[key] = value;
          propsChanged = true;
        }
      }
      if (propsChanged) columns.props = JSON.stringify(keepProps);
      const lastActivity = [keep.last_activity_at, other.last_activity_at].filter(Boolean).sort().pop();
      if (lastActivity) columns.last_activity_at = lastActivity;
      columns.updated_at = now();
      const keys = Object.keys(columns);
      run('update ' + tables[object] + ' set ' + keys.map((key) => key + ' = ?').join(', ') + ' where id = ?', ...keys.map((key) => columns[key]), keepId);
      for (const [key, before, after] of changes) log(ctx, object, keepId, key, before, after);

      // Timeline
      for (const link of all('select activity_id from activity_links where record_type = ? and record_id = ?', type, otherId)) {
        moved.activities_all.push(link.activity_id);
        const already = one('select 1 as n from activity_links where activity_id = ? and record_type = ? and record_id = ?', link.activity_id, type, keepId);
        if (!already) {
          run('insert into activity_links (activity_id, record_type, record_id) values (?, ?, ?)', link.activity_id, type, keepId);
          moved.activities_added.push(link.activity_id);
        }
      }
      run('delete from activity_links where record_type = ? and record_id = ?', type, otherId);
      // Links to ClickUp and other apps
      for (const row of all('select id from links where record_type = ? and record_id = ?', type, otherId)) {
        run('update or ignore links set record_id = ? where id = ?', keepId, row.id);
        if (one('select 1 as n from links where id = ? and record_id = ?', row.id, keepId)) moved.links.push(row.id);
      }
      if (object === 'contacts') {
        for (const row of all("select * from associations where b_type = 'contact' and b_id = ?", otherId)) {
          if (one("select 1 as n from associations where a_type = ? and a_id = ? and b_type = 'contact' and b_id = ?", row.a_type, row.a_id, keepId)) {
            moved.assoc_deleted.push(row);
            run('delete from associations where id = ?', row.id);
          } else {
            run('update associations set b_id = ? where id = ?', keepId, row.id);
            moved.assoc_moved.push(row.id);
          }
        }
      } else {
        for (const row of all('select id from contacts where company_id = ?', otherId)) {
          run('update contacts set company_id = ? where id = ?', keepId, row.id);
          moved.contacts.push(row.id);
        }
        for (const row of all('select id from deals where company_id = ?', otherId)) {
          run('update deals set company_id = ? where id = ?', keepId, row.id);
          moved.deals.push(row.id);
        }
      }
      run('update ' + tables[object] + ' set archived_at = ?, updated_at = ? where id = ?', now(), now(), otherId);
      log(ctx, object, otherId, '_archived', null, nameOf(object, other));
      log(ctx, object, keepId, '_merged', null, { other: otherId, name: nameOf(object, other), moved });
      emit(['contacts', 'companies', 'deals', 'activities', 'links']);
      return { ok: true, batch: ctx.batch };
    });
  };
  undoHandlers._merged = (row, before, after) => {
    if (!after || !after.moved) return;
    const moved = after.moved;
    const type = row.record_type;
    for (const activityId of moved.activities_added || []) run('delete from activity_links where activity_id = ? and record_type = ? and record_id = ?', activityId, type, row.record_id);
    for (const activityId of moved.activities_all || []) run('insert or ignore into activity_links (activity_id, record_type, record_id) values (?, ?, ?)', activityId, type, after.other);
    for (const linkId of moved.links || []) run('update links set record_id = ? where id = ?', after.other, linkId);
    for (const assocId of moved.assoc_moved || []) run('update associations set b_id = ? where id = ?', after.other, assocId);
    for (const old of moved.assoc_deleted || []) run('insert or ignore into associations (id, a_type, a_id, b_type, b_id, label, created_at) values (?, ?, ?, ?, ?, ?, ?)', old.id, old.a_type, old.a_id, old.b_type, old.b_id, old.label, old.created_at);
    for (const contactId of moved.contacts || []) run('update contacts set company_id = ? where id = ?', after.other, contactId);
    for (const dealId of moved.deals || []) run('update deals set company_id = ? where id = ?', after.other, dealId);
    retouch(type, row.record_id);
    retouch(type, after.other);
  };

  // ---------------------------------------------------------------------------------------------------- The Overview

  const ownerClause = (owner, alias = 'd') => (owner ? [' and ' + alias + '.owner_id = ?', [owner]] : ['', []]);

  const dashboard = (options = {}) => {
    const pipeline = options.pipeline_id ? one('select * from pipelines where id = ?', options.pipeline_id) : defaultPipeline();
    const owner = options.owner_id === 'me' ? me() : options.owner_id || null;
    const [ownerSql, ownerParams] = ownerClause(owner);
    const stale = staleDays();
    const month = today().slice(0, 7);
    const monthEnd = month + '-31';
    const result = { currency: getSetting('currency', 'USD'), stale_days: stale, pipeline: null, open: { count: 0, amount: 0, weighted: 0 }, won_month: { count: 0, amount: 0 }, quota: null, closing: { total: 0, amount: 0, deals: [] }, stale: { total: 0, deals: [] }, win_rate: null, cycle_days: null, recent: [], new_contacts: 0, no_close_date: 0 };
    if (pipeline) {
      const stages = all(
        `select s.id, s.name, s.kind, s.probability, count(d.id) as deal_count, coalesce(sum(d.amount), 0) as amount
         from stages s left join deals d on d.stage_id = s.id and d.archived_at is null${ownerSql}
         where s.pipeline_id = ? group by s.id order by s.position`,
        ...ownerParams,
        pipeline.id,
      ).map((stage) => ({ ...stage, weighted: (stage.amount * stage.probability) / 100 }));
      result.pipeline = { id: pipeline.id, name: pipeline.name, stages };
      for (const stage of stages) {
        if (stage.kind !== 'open') continue;
        result.open.count += stage.deal_count;
        result.open.amount += stage.amount;
        result.open.weighted += stage.weighted;
      }
    }
    const pipelineSql = pipeline ? ' and d.pipeline_id = ?' : '';
    const pipelineParams = pipeline ? [pipeline.id] : [];
    const won = one(`select count(*) as n, coalesce(sum(d.amount), 0) as amount from deals d join stages s on s.id = d.stage_id where s.kind = 'won' and d.archived_at is null and strftime('%Y-%m', d.closed_at, 'localtime') = ?${ownerSql}`, month, ...ownerParams);
    result.won_month = { count: won.n, amount: won.amount };
    const quota = owner ? (one('select quota from users where id = ?', owner) || {}).quota : one('select sum(quota) as q from users').q;
    result.quota = quota > 0 ? quota : null;
    result.closing.total = one(`select count(*) as n from deals d join stages s on s.id = d.stage_id where s.kind = 'open' and d.archived_at is null and d.close_date is not null and d.close_date <= ?${pipelineSql}${ownerSql}`, monthEnd, ...pipelineParams, ...ownerParams).n;
    result.closing.amount = one(`select coalesce(sum(d.amount), 0) as n from deals d join stages s on s.id = d.stage_id where s.kind = 'open' and d.archived_at is null and d.close_date is not null and d.close_date <= ?${pipelineSql}${ownerSql}`, monthEnd, ...pipelineParams, ...ownerParams).n;
    result.closing.deals = all(
      `select d.id, d.name, d.amount, d.currency, d.close_date, s.name as stage_name, co.name as company_name from deals d join stages s on s.id = d.stage_id left join companies co on co.id = d.company_id
       where s.kind = 'open' and d.archived_at is null and d.close_date is not null and d.close_date <= ?${pipelineSql}${ownerSql} order by d.close_date asc limit 6`,
      monthEnd,
      ...pipelineParams,
      ...ownerParams,
    );
    const touch = "max(coalesce(d.last_activity_at, ''), coalesce(d.stage_changed_at, ''), d.created_at)";
    const cutoff = daysAgo(stale);
    result.stale.total = one(`select count(*) as n from deals d join stages s on s.id = d.stage_id where s.kind = 'open' and d.archived_at is null and ${touch} < ?${pipelineSql}${ownerSql}`, cutoff, ...pipelineParams, ...ownerParams).n;
    result.stale.deals = all(
      `select d.id, d.name, d.amount, d.currency, s.name as stage_name, co.name as company_name, ${touch} as last_touch from deals d join stages s on s.id = d.stage_id left join companies co on co.id = d.company_id
       where s.kind = 'open' and d.archived_at is null and ${touch} < ?${pipelineSql}${ownerSql} order by last_touch asc limit 6`,
      cutoff,
      ...pipelineParams,
      ...ownerParams,
    );
    result.no_close_date = one(`select count(*) as n from deals d join stages s on s.id = d.stage_id where s.kind = 'open' and d.archived_at is null and d.close_date is null${pipelineSql}${ownerSql}`, ...pipelineParams, ...ownerParams).n;
    const closed = all(`select s.kind as kind, count(*) as n from deals d join stages s on s.id = d.stage_id where s.kind in ('won', 'lost') and d.archived_at is null and d.closed_at >= ?${pipelineSql}${ownerSql} group by s.kind`, daysAgo(90), ...pipelineParams, ...ownerParams);
    const wonCount = (closed.find((row) => row.kind === 'won') || { n: 0 }).n;
    const lostCount = (closed.find((row) => row.kind === 'lost') || { n: 0 }).n;
    if (wonCount + lostCount > 0) result.win_rate = { won: wonCount, lost: lostCount, rate: wonCount / (wonCount + lostCount) };
    const cycle = one(`select avg(julianday(d.closed_at) - julianday(d.created_at)) as days from deals d join stages s on s.id = d.stage_id where s.kind = 'won' and d.archived_at is null and d.closed_at >= ?${pipelineSql}${ownerSql}`, daysAgo(180), ...pipelineParams, ...ownerParams);
    if (cycle && cycle.days !== null && cycle.days !== undefined) result.cycle_days = Math.max(0, Math.round(cycle.days));
    result.recent = all(
      `select a.id, a.type, a.subject, a.body, coalesce(a.occurred_at, a.created_at) as at, a.source, u.name as owner_name from activities a left join users u on u.id = a.owner_id
       where a.type != 'task' order by at desc limit 10`,
    ).map((row) => {
      const first = core.linkedRecords(row.id).filter((item) => item.name)[0];
      return { ...row, body: row.body ? row.body.slice(0, 160) : null, record: first || null };
    });
    const count = (column) => all('select coalesce(' + column + ", '') as k, count(*) as n from contacts where archived_at is null" + (owner ? ' and owner_id = ?' : '') + ' group by k order by n desc', ...(owner ? [owner] : []));
    result.people = { total: one('select count(*) as n from contacts where archived_at is null' + (owner ? ' and owner_id = ?' : ''), ...(owner ? [owner] : [])).n, lifecycle: count('lifecycle_stage'), source: count('source'), relationship: count('relationship') };
    result.trend = [];
    for (let back = 5; back >= 0; back -= 1) {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - back);
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      const row = one("select count(*) as n, coalesce(sum(d.amount), 0) as amount from deals d join stages s on s.id = d.stage_id where s.kind = 'won' and d.archived_at is null and strftime('%Y-%m', d.closed_at, 'localtime') = ?" + ownerSql, key, ...ownerParams);
      const added = one("select count(*) as n from contacts where archived_at is null and strftime('%Y-%m', created_at, 'localtime') = ?" + (owner ? ' and owner_id = ?' : ''), key, ...(owner ? [owner] : [])).n;
      result.trend.push({ month: key, won: row.n, amount: row.amount, contacts: added });
    }
    result.new_contacts = one("select count(*) as n from contacts where archived_at is null and created_at >= ?" + (owner ? ' and owner_id = ?' : ''), daysAgo(7), ...(owner ? [owner] : [])).n;
    return result;
  };

  // Open deals by the month they are due to close, with the chance-weighted amount, as Salesforce's forecast shows.
  const forecast = (options = {}) => {
    const pipeline = options.pipeline_id ? one('select * from pipelines where id = ?', options.pipeline_id) : defaultPipeline();
    const owner = options.owner_id === 'me' ? me() : options.owner_id || null;
    const [ownerSql, ownerParams] = ownerClause(owner);
    if (!pipeline) return { months: [], total: { count: 0, amount: 0, weighted: 0 }, currency: getSetting('currency', 'USD') };
    const rows = all(
      `select d.id, d.name, d.amount, d.currency, d.close_date, s.name as stage_name, s.probability, co.name as company_name, u.name as owner_name
       from deals d join stages s on s.id = d.stage_id left join companies co on co.id = d.company_id left join users u on u.id = d.owner_id
       where s.kind = 'open' and d.archived_at is null and d.pipeline_id = ?${ownerSql} order by d.close_date is null, d.close_date, d.amount desc`,
      pipeline.id,
      ...ownerParams,
    );
    const thisMonth = today().slice(0, 7);
    const buckets = new Map();
    for (const row of rows) {
      const key = !row.close_date ? 'none' : row.close_date.slice(0, 7) < thisMonth ? 'overdue' : row.close_date.slice(0, 7);
      if (!buckets.has(key)) buckets.set(key, { key, count: 0, amount: 0, weighted: 0, deals: [] });
      const bucket = buckets.get(key);
      const amount = Number(row.amount) || 0;
      bucket.count += 1;
      bucket.amount += amount;
      bucket.weighted += (amount * row.probability) / 100;
      bucket.deals.push({ ...row, weighted: (amount * row.probability) / 100 });
    }
    const order = (key) => (key === 'overdue' ? '0' : key === 'none' ? '9' : '1' + key);
    const months = [...buckets.values()].sort((a, b) => order(a.key).localeCompare(order(b.key)));
    const total = months.reduce((sum, bucket) => ({ count: sum.count + bucket.count, amount: sum.amount + bucket.amount, weighted: sum.weighted + bucket.weighted }), { count: 0, amount: 0, weighted: 0 });
    return { pipeline: { id: pipeline.id, name: pipeline.name }, months, total, currency: getSetting('currency', 'USD') };
  };

  return { addOption, removeOption, setCurrency, staleDays, setStaleDays, bulkUpdate, bulkArchive, parseCsv, columnCatalogue, exportCsv, importPreview, importRun, duplicates, merge, dashboard, forecast };
};
