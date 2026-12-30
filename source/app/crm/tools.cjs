// The CRM actions Prodi offers to Spark, agents and apps connected over MCP (Claude Desktop, Claude Code, Cursor).
// They all use this one list and these handlers. Follow-ups are Prodi tasks, so those two actions live in the page.
const crypto = require('node:crypto');

const freeMail = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'icloud.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com', 'aol.com', 'gmx.com', 'yandex.com', 'mail.com']);

const contactFields = {
  first_name: { type: 'string' },
  last_name: { type: 'string' },
  email: { type: 'string' },
  phone: { type: 'string' },
  job_title: { type: 'string' },
  company: { type: 'string', description: 'Company name or website. Found if it exists, created if not.' },
  lifecycle_stage: { type: 'string', enum: ['subscriber', 'lead', 'mql', 'sql', 'opportunity', 'customer', 'evangelist', 'other', 'none'], description: 'none means a plain contact, not in a sales lifecycle' },
  relationship: { type: 'string', enum: ['prospect', 'customer', 'partner', 'investor', 'mentor', 'advisor', 'colleague', 'team', 'candidate', 'vendor', 'press', 'friend', 'family', 'other'], description: 'Who this person is to you' },
  lead_status: { type: 'string', enum: ['new', 'attempting', 'connected', 'open_deal', 'unqualified', 'bad_timing'] },
  source: { type: 'string', enum: ['website', 'referral', 'outbound', 'event', 'partner', 'social', 'conference', 'meetup', 'introduced', 'linkedin', 'whatsapp', 'cold_email', 'cold_call', 'work', 'school', 'community', 'content', 'customer', 'walk_in', 'friend', 'other'], description: 'Where you met them' },
  met_detail: { type: 'string', description: 'Where exactly, like the name of the event' },
  city: { type: 'string' },
  country: { type: 'string' },
  linkedin: { type: 'string' },
  owner: { type: 'string', description: 'Teammate name or email' },
};
const companyFields = {
  name: { type: 'string' },
  website: { type: 'string' },
  industry: { type: 'string' },
  company_type: { type: 'string', description: 'What kind of company: Prospect, Partner, Reseller, Vendor, Startup, Agency, Non-profit, or your own words' },
  size: { type: 'string', enum: ['1-10', '11-50', '51-200', '201-1000', '1001-5000', '5001-10000', '10001+'], description: 'Number of employees, as a range' },
  revenue: { type: 'string', enum: ['under-1m', '1m-10m', '10m-50m', '50m-100m', '100m-500m', '500m-1b', 'over-1b'], description: 'Annual revenue range' },
  founded: { type: 'number', description: 'Year founded, like 2015' },
  funding_stage: { type: 'string', enum: ['bootstrapped', 'pre_seed', 'seed', 'series_a', 'series_b', 'series_c_plus', 'private_equity', 'public', 'acquired', 'not_applicable'] },
  email: { type: 'string', description: 'The company general email' },
  phone: { type: 'string' },
  address: { type: 'string', description: 'Street address or headquarters' },
  city: { type: 'string' },
  country: { type: 'string' },
  linkedin: { type: 'string', description: 'LinkedIn company page: a link, company/name, or just the name' },
  x: { type: 'string', description: 'X (Twitter) link or handle' },
  instagram: { type: 'string', description: 'Instagram link or handle' },
  facebook: { type: 'string', description: 'Facebook page link or name' },
  about: { type: 'string' },
  lifecycle_stage: { type: 'string', enum: ['subscriber', 'lead', 'mql', 'sql', 'opportunity', 'customer', 'evangelist', 'other'] },
  owner: { type: 'string' },
};
const dealFields = {
  name: { type: 'string' },
  amount: { type: 'number' },
  currency: { type: 'string', description: 'Three letter code, like USD' },
  stage: { type: 'string', description: 'Stage name, see get_pipeline' },
  close_date: { type: 'string', description: 'YYYY-MM-DD' },
  company: { type: 'string', description: 'Company name or website' },
  priority: { type: 'string', enum: ['low', 'medium', 'high'] },
  owner: { type: 'string' },
};
const recordRef = { record_type: { type: 'string', enum: ['contact', 'company', 'deal'] }, record_id: { type: 'string' } };

const definitions = [
  { name: 'crm_get_overview', readOnly: true, description: "The CRM at a glance: how many contacts, companies and open deals, deals closing this month, customers with no activity for 30 days. Follow-ups are in crm_list_follow_ups.", input: { type: 'object', properties: {} } },
  { name: 'crm_search', readOnly: true, description: 'Find contacts, companies and deals by name, email, website or phone. Use this before creating anything to avoid duplicates.', input: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } },
  { name: 'crm_get_record', readOnly: true, description: 'Everything about one contact, company or deal: its fields, related records, the activity timeline, open follow-ups, linked ClickUp and Prodi tasks, and recent changes.', input: { type: 'object', properties: recordRef, required: ['record_type', 'record_id'] } },
  {
    name: 'crm_list_contacts',
    readOnly: true,
    description: 'List contacts, newest activity first. Every filter is optional.',
    input: { type: 'object', properties: { query: { type: 'string' }, lifecycle_stage: contactFields.lifecycle_stage, relationship: contactFields.relationship, lead_status: contactFields.lead_status, owner: { type: 'string' }, limit: { type: 'number' } } },
  },
  { name: 'crm_list_companies', readOnly: true, description: 'List companies with their contact count and open deals.', input: { type: 'object', properties: { query: { type: 'string' }, limit: { type: 'number' } } } },
  { name: 'crm_list_deals', readOnly: true, description: 'List deals with stage, amount, close date, company and contacts. open_only leaves out won and lost deals.', input: { type: 'object', properties: { query: { type: 'string' }, stage: { type: 'string' }, open_only: { type: 'boolean' }, closing_before: { type: 'string', description: 'YYYY-MM-DD' }, owner: { type: 'string' }, limit: { type: 'number' } } } },
  { name: 'crm_get_pipeline', readOnly: true, description: 'The sales pipeline: each stage with its win probability, deal count and total amount.', input: { type: 'object', properties: {} } },
  {
    name: 'crm_create_contact',
    description: 'Add a person. If a contact with the same email exists, it is updated instead (only empty fields are filled) and you are told. The company is found by name or website, or created; with only a work email, the company comes from the email domain. note adds a note to the new contact.',
    input: { type: 'object', properties: { ...contactFields, note: { type: 'string' } } },
  },
  { name: 'crm_update_contact', description: 'Change a contact. Only the fields you give change. Use an empty string to clear a field.', input: { type: 'object', properties: { id: { type: 'string' }, ...contactFields }, required: ['id'] } },
  { name: 'crm_create_company', description: 'Add a company. If one with the same name or website exists, it is returned instead.', input: { type: 'object', properties: companyFields, required: ['name'] } },
  { name: 'crm_update_company', description: 'Change a company. Only the fields you give change.', input: { type: 'object', properties: { id: { type: 'string' }, ...companyFields }, required: ['id'] } },
  {
    name: 'crm_create_deal',
    description: 'Add a deal to the pipeline. contacts are emails or contact ids to attach to it. The first open stage is used when stage is not given.',
    input: { type: 'object', properties: { ...dealFields, contacts: { type: 'array', items: { type: 'string' } } }, required: ['name'] },
  },
  { name: 'crm_update_deal', description: 'Change a deal, including moving it to another stage by name. Only the fields you give change.', input: { type: 'object', properties: { id: { type: 'string' }, ...dealFields }, required: ['id'] } },
  { name: 'crm_add_contact_to_deal', description: 'Attach a contact to a deal, with an optional role like Decision maker, Champion or Billing.', input: { type: 'object', properties: { deal_id: { type: 'string' }, contact_id: { type: 'string' }, role: { type: 'string' } }, required: ['deal_id', 'contact_id'] } },
  {
    name: 'crm_log_activity',
    description: "Record something that happened on a contact, company or deal: a note, a call, an email or a meeting. occurred_at defaults to now. Logged on a contact it also shows on the contact's company.",
    input: { type: 'object', properties: { ...recordRef, type: { type: 'string', enum: ['note', 'call', 'email', 'meeting'] }, subject: { type: 'string' }, body: { type: 'string' }, occurred_at: { type: 'string' }, outcome: { type: 'string', enum: ['connected', 'left_voicemail', 'no_answer', 'busy', 'wrong_number'] } }, required: ['record_type', 'record_id', 'type'] },
  },
  { name: 'crm_link_task', description: 'Link a task from another app (a ClickUp task, found or created with the ClickUp tools) to a contact, company or deal, so it shows on that record. system is clickup or other.', input: { type: 'object', properties: { ...recordRef, system: { type: 'string', enum: ['clickup', 'other'] }, external_id: { type: 'string' }, title: { type: 'string' }, url: { type: 'string' }, status: { type: 'string' }, due_date: { type: 'string' } }, required: ['record_type', 'record_id', 'system', 'external_id', 'title'] } },
];

// Follow-ups are Prodi tasks linked to a record, so the page runs these two; they are listed here so Spark and
// connected apps see one CRM tool list.
const pageDefinitions = [
  { name: 'crm_create_follow_up', description: 'Set a follow-up on a contact, company or deal. It becomes a Prodi task on that day, linked to the record, so it shows in Today and on the record.', input: { type: 'object', properties: { ...recordRef, title: { type: 'string' }, due_date: { type: 'string', description: 'YYYY-MM-DD, today or tomorrow' }, notes: { type: 'string' }, priority: { type: 'string', enum: ['high', 'medium', 'low', 'none'] } }, required: ['record_type', 'record_id', 'title', 'due_date'] } },
  { name: 'crm_list_follow_ups', readOnly: true, description: 'Open follow-ups (Prodi tasks linked to CRM records), soonest first, with the record each is for. overdue_only shows only those past due.', input: { type: 'object', properties: { overdue_only: { type: 'boolean' } } } },
];

const readOnlyNames = new Set([...definitions, ...pageDefinitions].filter((tool) => tool.readOnly).map((tool) => tool.name));

function createTools(crm) {
  const day = (value) => {
    const text = String(value || '').trim().toLowerCase();
    if (text === 'today') return crm.dayText(0);
    if (text === 'tomorrow') return crm.dayText(1);
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    return match ? match[0] : null;
  };
  const short = (record) => {
    if (!record) return null;
    const keep = {};
    for (const [key, value] of Object.entries(record)) if (value !== null && value !== undefined && value !== '' && !['created_by', 'props'].includes(key)) keep[key] = value;
    return keep;
  };
  const ownerId = (name) => {
    if (!name) return undefined;
    const user = crm.users().find((item) => item.id === name || item.name.toLowerCase() === String(name).toLowerCase() || (item.email || '').toLowerCase() === String(name).toLowerCase());
    if (!user) throw new crm.CrmError('No teammate called "' + name + '".');
    return user.id;
  };
  const companyFor = (text, email, ctx) => {
    if (text) {
      const found = crm.findCompany(text);
      if (found) return found.id;
      const looksLikeSite = /\.[a-z]{2,}$/i.test(String(text).trim()) && !/\s/.test(String(text).trim());
      return crm.create('companies', looksLikeSite ? { name: String(text).replace(/^https?:\/\//, '').replace(/^www\./, '').split('.')[0].replace(/^./, (c) => c.toUpperCase()), domain: text } : { name: text }, ctx).id;
    }
    const domain = email && String(email).split('@')[1];
    if (domain && !freeMail.has(domain.toLowerCase())) {
      const found = crm.findCompany(domain);
      if (found) return found.id;
    }
    return undefined;
  };
  const contactInput = (args) => {
    const input = {};
    for (const key of ['first_name', 'last_name', 'email', 'phone', 'job_title', 'lifecycle_stage', 'relationship', 'met_detail', 'lead_status', 'source', 'city', 'country', 'linkedin']) if (key in args) input[key] = args[key];
    if ('owner' in args) input.owner_id = ownerId(args.owner);
    return input;
  };
  const companyInput = (args) => {
    const input = {};
    for (const key of ['name', 'industry', 'company_type', 'size', 'revenue', 'founded', 'funding_stage', 'email', 'phone', 'address', 'city', 'country', 'linkedin', 'instagram', 'facebook', 'lifecycle_stage']) if (key in args) input[key] = args[key];
    if ('x' in args) input.x_url = args.x;
    if ('website' in args) input.domain = args.website;
    if ('about' in args) input.description = args.about;
    if ('owner' in args) input.owner_id = ownerId(args.owner);
    return input;
  };
  const dealInput = (args, ctx) => {
    const input = {};
    for (const key of ['name', 'amount', 'currency', 'close_date', 'priority']) if (key in args) input[key] = key === 'close_date' ? day(args[key]) || args[key] : args[key];
    if ('stage' in args) input.stage_id = args.stage;
    if ('company' in args) input.company_id = args.company ? companyFor(args.company, null, ctx) : '';
    if ('owner' in args) input.owner_id = ownerId(args.owner);
    return input;
  };
  const contactRef = (value) => {
    const byEmail = crm.findContactByEmail(value);
    if (byEmail) return byEmail.id;
    try {
      return crm.get('contacts', value, { light: true }).id;
    } catch {
      throw new crm.CrmError('No contact with the email or id "' + value + '".');
    }
  };
  const summarize = (record) => {
    const result = short({ ...record });
    if (result.activities) result.activities = record.activities.slice(0, 25).map((activity) => short({ id: activity.id, type: activity.type, subject: activity.subject, body: activity.body && activity.body.slice(0, 600), occurred_at: activity.occurred_at, due_at: activity.due_at, done: !!activity.done_at, outcome: activity.outcome, by: activity.owner_name, from: activity.source }));
    if (result.history) result.history = record.history.filter((change) => !change.field.startsWith('_')).slice(0, 15).map((change) => change.label + ': ' + (change.before || 'empty') + ' to ' + (change.after || 'empty') + ' (' + change.source + ', ' + change.at.slice(0, 10) + ')');
    if (result.links) result.links = record.links.map((link) => short({ system: link.system, title: link.title, status: link.status, url: link.url, due: link.due_at }));
    delete result.stages;
    return result;
  };

  const handlers = {
    crm_get_overview: () => crm.overview(),
    crm_search: ({ query }) => {
      const found = crm.search(query, 8);
      return found.length ? found : 'Nothing in the CRM matches "' + query + '".';
    },
    crm_get_record: ({ record_type, record_id }) => summarize(crm.get(record_type, record_id)),
    crm_list_contacts: (args) => {
      const filters = [];
      if (args.lifecycle_stage) filters.push({ field: 'lifecycle_stage', op: 'is', value: [args.lifecycle_stage] });
      if (args.lead_status) filters.push({ field: 'lead_status', op: 'is', value: [args.lead_status] });
      if (args.relationship) filters.push({ field: 'relationship', op: 'is', value: [args.relationship] });
      const { rows, total } = crm.list('contacts', { query: args.query, filters, owner_id: ownerId(args.owner), limit: args.limit || 50, sort: { key: 'last_activity_at' } });
      return { total, contacts: rows.map((row) => short({ id: row.id, name: crm.nameOf('contacts', row), email: row.email, job_title: row.job_title, company: row.company_name, lifecycle_stage: row.lifecycle_stage, lead_status: row.lead_status, last_activity: row.last_activity_at, next_follow_up: row.next_follow_up, owner: row.owner_name })) };
    },
    crm_list_companies: (args) => {
      const { rows, total } = crm.list('companies', { query: args.query, limit: args.limit || 50 });
      return { total, companies: rows.map((row) => short({ id: row.id, name: row.name, website: row.domain, type: row.company_type, industry: row.industry, employees: row.size, linkedin: row.linkedin, contacts: row.contact_count, open_deals: row.open_deals, open_amount: row.open_amount, lifecycle_stage: row.lifecycle_stage })) };
    },
    crm_list_deals: (args) => {
      const filters = [];
      if (args.stage) {
        const stage = crm.findStage(args.stage);
        if (!stage) throw new crm.CrmError('No stage called "' + args.stage + '".');
        // The same name in another pipeline counts too, unless one stage was asked for by its id.
        const alike = crm.pipelines().flatMap((pipeline) => pipeline.stages).filter((item) => item.name.toLowerCase() === stage.name.toLowerCase());
        filters.push({ field: 'stage_id', op: 'is', value: stage.id === args.stage ? [stage.id] : alike.map((item) => item.id) });
      }
      if (args.closing_before) filters.push({ field: 'close_date', op: 'before', value: [day(args.closing_before) || args.closing_before] });
      const { rows, total } = crm.list('deals', { query: args.query, filters, open_only: !!args.open_only, owner_id: ownerId(args.owner), limit: args.limit || 50, sort: { key: 'close_date', direction: 'asc' } });
      return { total, deals: rows.map((row) => short({ id: row.id, name: row.name, amount: row.amount, currency: row.currency, stage: row.stage_name, probability: row.probability, close_date: row.close_date, company: row.company_name, contacts: row.contact_names, owner: row.owner_name })) };
    },
    crm_get_pipeline: () => crm.pipelineSummary(),
    crm_create_contact: (args, ctx) => {
      const input = contactInput(args);
      const existing = crm.findContactByEmail(args.email);
      if (existing) {
        const fill = {};
        for (const [key, value] of Object.entries(input)) if (value && !existing[key]) fill[key] = value;
        if (args.company && !existing.company_id) fill.company_id = companyFor(args.company, args.email, ctx);
        const record = Object.keys(fill).length ? crm.update('contacts', existing.id, fill, ctx) : crm.get('contacts', existing.id, { light: true });
        if (args.note) crm.addActivity({ type: 'note', record_type: 'contact', record_id: existing.id, body: args.note }, ctx);
        return { already_existed: true, filled: Object.keys(fill), contact: short({ id: record.id, name: record.display_name, email: record.email, company: record.company_name }) };
      }
      const companyId = companyFor(args.company, args.email, ctx);
      if (companyId) input.company_id = companyId;
      const record = crm.create('contacts', input, ctx);
      if (args.note) crm.addActivity({ type: 'note', record_type: 'contact', record_id: record.id, body: args.note }, ctx);
      return { created: true, contact: short({ id: record.id, name: record.display_name, email: record.email, company: record.company_name, lifecycle_stage: record.lifecycle_stage }) };
    },
    crm_update_contact: (args, ctx) => {
      const input = contactInput(args);
      if ('company' in args) input.company_id = args.company ? companyFor(args.company, null, ctx) : '';
      const record = crm.update('contacts', args.id, input, ctx);
      return { updated: true, contact: short({ id: record.id, name: record.display_name, email: record.email, company: record.company_name, lifecycle_stage: record.lifecycle_stage, lead_status: record.lead_status }) };
    },
    crm_create_company: (args, ctx) => {
      const existing = crm.findCompany(args.website || args.name) || crm.findCompany(args.name);
      if (existing) return { already_existed: true, company: short({ id: existing.id, name: existing.name, website: existing.domain }) };
      const record = crm.create('companies', companyInput(args), ctx);
      return { created: true, company: short({ id: record.id, name: record.name, website: record.domain }) };
    },
    crm_update_company: (args, ctx) => {
      const record = crm.update('companies', args.id, companyInput(args), ctx);
      return { updated: true, company: short({ id: record.id, name: record.name, website: record.domain, lifecycle_stage: record.lifecycle_stage }) };
    },
    crm_create_deal: (args, ctx) => {
      const record = crm.create('deals', dealInput(args, ctx), ctx);
      const attached = [];
      for (const value of Array.isArray(args.contacts) ? args.contacts : []) {
        const contactId = contactRef(value);
        crm.associate(record.id, contactId, null, ctx);
        attached.push(contactId);
      }
      const fresh = crm.get('deals', record.id, { light: true });
      return { created: true, deal: short({ id: fresh.id, name: fresh.name, amount: fresh.amount, currency: fresh.currency, stage: fresh.stage_name, close_date: fresh.close_date, company: fresh.company_name, contacts: fresh.contact_names }) };
    },
    crm_update_deal: (args, ctx) => {
      const record = crm.update('deals', args.id, dealInput(args, ctx), ctx);
      return { updated: true, deal: short({ id: record.id, name: record.name, amount: record.amount, stage: record.stage_name, close_date: record.close_date }) };
    },
    crm_add_contact_to_deal: (args, ctx) => {
      crm.associate(args.deal_id, contactRef(args.contact_id), args.role, ctx);
      return { attached: true };
    },
    crm_log_activity: (args, ctx) => {
      const activity = crm.addActivity({ type: args.type, record_type: args.record_type, record_id: args.record_id, subject: args.subject, body: args.body, occurred_at: args.occurred_at, outcome: args.outcome }, ctx);
      return { logged: true, id: activity.id };
    },
    crm_link_task: (args, ctx) => {
      const link = crm.addLink({ record_type: args.record_type, record_id: args.record_id, system: args.system, external_id: args.external_id, title: args.title, url: args.url, status: args.status, due_at: day(args.due_date) }, ctx);
      return { linked: true, id: link.id };
    },
  };

  // The one gateway: access level, input check, the source of the change, a readable answer.
  const call = (name, args, ctx = {}) => {
    const tool = definitions.find((item) => item.name === name);
    if (!tool) return { ok: false, text: 'Unknown action.' };
    if (!tool.readOnly && ctx.access === 'read') return { ok: false, text: 'Prodi only allows reading for this app. The person can allow changes in Prodi, Settings, Connections.' };
    try {
      // One call is one step: it happens whole or not at all, and one Undo takes all of it back.
      const work = () => handlers[name](args && typeof args === 'object' ? args : {}, { source: ctx.source || 'mcp', actor: ctx.actor, batch: ctx.batch || crypto.randomUUID() });
      const result = tool.readOnly ? work() : crm.transaction(work);
      return { ok: true, text: typeof result === 'string' ? result : JSON.stringify(result), changed: !tool.readOnly };
    } catch (error) {
      return { ok: false, text: error instanceof crm.CrmError ? error.message : 'The CRM could not do that: ' + (error && error.message ? error.message : 'unknown error') };
    }
  };

  return { definitions, readOnlyNames, call };
}

module.exports = { createTools, definitions, pageDefinitions, readOnlyNames };
