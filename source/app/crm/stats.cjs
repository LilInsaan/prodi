// CRM numbers for the Statistics page: what happened in a period (people and companies added, interactions logged, deals
// created, won and lost, revenue, sales cycle) and how things stand now (pipeline, how recently each contact was touched,
// where people were met). Read only. Everything is counted in SQLite and sent as small arrays; the page never loads records
// to count them. The page sends the edges of its buckets as UTC timestamps, so day and month boundaries follow the
// reader's clock and daylight saving exactly.

module.exports = function insights(core) {
  const { all, one, getSetting, defaultPipeline } = core;

  const STAMP = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/;
  // SQLite's datetime() writes 'YYYY-MM-DD HH:MM:SS' in UTC; the edges are brought to the same shape.
  const normal = (value) => {
    const match = STAMP.exec(String(value || ''));
    return match ? match[1] + ' ' + match[2] : null;
  };
  const stamp = (days) => new Date(Date.now() - days * 864e5).toISOString().replace('T', ' ').slice(0, 19);

  // Counts and sums per bucket. `from` is the table with its alias, `at` the timestamp expression, `value` what to add up.
  // The edges were checked to be plain timestamps, so they are written into the statement.
  const series = (edges, { from, at, where, value, group }) => {
    const buckets = edges.length - 1;
    const pick = 'case ' + edges.slice(1).map((edge, index) => "when t < '" + edge + "' then " + index).join(' ') + ' end';
    const rows = all(
      `select b${group ? ', g' : ''}, count(*) as n, coalesce(sum(v), 0) as s from (
         select ${pick} as b, v${group ? ', g' : ''} from (
           select datetime(${at}) as t, ${value || '0'} as v${group ? ', ' + group + ' as g' : ''} from ${from} where ${where || '1 = 1'}
         ) where t >= '${edges[0]}' and t < '${edges[buckets]}'
       ) group by b${group ? ', g' : ''}`,
    );
    return rows;
  };
  const counts = (rows, buckets, field = 'n') => {
    const out = Array(buckets).fill(0);
    for (const row of rows) out[row.b] += row[field];
    return out;
  };
  const between = (a, b, { from, at, where, value }) =>
    one(`select count(*) as n, coalesce(sum(v), 0) as s from (select datetime(${at}) as t, ${value || '0'} as v from ${from} where ${where || '1 = 1'}) where t >= ? and t < ?`, a, b);

  const OPEN = "s.kind = 'open'";

  const stats = (options = {}) => {
    const edges = (Array.isArray(options.edges) ? options.edges : []).map(normal);
    const prev = (Array.isArray(options.prev) ? options.prev : []).map(normal);
    if (edges.length < 2 || edges.length > 400 || edges.some((edge, index) => !edge || (index && edge <= edges[index - 1])) || prev.length !== 2 || prev.some((edge) => !edge)) {
      throw new core.CrmError('The Statistics page asked for a period the CRM cannot read.');
    }
    const buckets = edges.length - 1;
    const currency = getSetting('currency', 'USD');
    const total = {
      contacts: one('select count(*) as n from contacts where archived_at is null').n,
      companies: one('select count(*) as n from companies where archived_at is null').n,
      deals: one('select count(*) as n from deals where archived_at is null').n,
    };
    const result = { currency, buckets, empty: !(total.contacts || total.companies || total.deals), total };
    if (result.empty) return result;

    // People and companies added.
    const people = (table, alias) => ({ from: table + ' ' + alias, at: alias + '.created_at', where: alias + '.archived_at is null' });
    result.added = {
      contacts: counts(series(edges, people('contacts', 'c')), buckets),
      companies: counts(series(edges, people('companies', 'c')), buckets),
      prevContacts: between(prev[0], prev[1], people('contacts', 'c')).n,
      prevCompanies: between(prev[0], prev[1], people('companies', 'c')).n,
    };

    // Interactions logged: calls, emails, meetings and notes, by when they happened.
    const activity = { from: 'activities a', at: 'coalesce(a.occurred_at, a.created_at)', where: "a.type != 'task'" };
    const byType = { call: Array(buckets).fill(0), email: Array(buckets).fill(0), meeting: Array(buckets).fill(0), note: Array(buckets).fill(0) };
    for (const row of series(edges, { ...activity, group: 'a.type' })) if (byType[row.g]) byType[row.g][row.b] += row.n;
    result.interactions = { byType, prev: between(prev[0], prev[1], activity).n };

    // Deals created, won and lost, and revenue won.
    const deal = (where, at) => ({ from: 'deals d join stages s on s.id = d.stage_id', at, where: 'd.archived_at is null and ' + where, value: 'coalesce(d.amount, 0)' });
    const created = deal('1 = 1', 'd.created_at');
    const won = deal("s.kind = 'won' and d.closed_at is not null", 'd.closed_at');
    const lost = deal("s.kind = 'lost' and d.closed_at is not null", 'd.closed_at');
    const wonRows = series(edges, won);
    const wonNow = between(edges[0], edges[buckets], won);
    const wonPrev = between(prev[0], prev[1], won);
    const cycle = (a, b) => {
      const row = one(
        `select avg(julianday(closed) - julianday(made)) as days from (select d.closed_at as closed, d.created_at as made, datetime(d.closed_at) as t from deals d join stages s on s.id = d.stage_id where d.archived_at is null and s.kind = 'won' and d.closed_at is not null) where t >= ? and t < ?`,
        a,
        b,
      );
      return row && row.days !== null && row.days !== undefined ? Math.max(0, Math.round(row.days)) : null;
    };
    result.deals = {
      created: { n: between(edges[0], edges[buckets], created).n, amount: between(edges[0], edges[buckets], created).s, prev: between(prev[0], prev[1], created).n },
      won: { n: wonNow.n, amount: wonNow.s, prev: wonPrev.n, prevAmount: wonPrev.s, byBucket: counts(wonRows, buckets, 's'), countByBucket: counts(wonRows, buckets) },
      lost: { n: between(edges[0], edges[buckets], lost).n, prev: between(prev[0], prev[1], lost).n },
      cycleDays: cycle(edges[0], edges[buckets]),
      prevCycleDays: cycle(prev[0], prev[1]),
    };

    // Where the pipeline stands now (the default pipeline, as the Overview shows it).
    const pipeline = defaultPipeline();
    result.pipeline = { name: pipeline ? pipeline.name : '', stages: [], count: 0, amount: 0, weighted: 0 };
    if (pipeline) {
      const stages = all(
        `select s.id, s.name, s.probability, count(d.id) as n, coalesce(sum(d.amount), 0) as amount
         from stages s left join deals d on d.stage_id = s.id and d.archived_at is null
         where s.pipeline_id = ? and ${OPEN} group by s.id order by s.position`,
        pipeline.id,
      ).map((stage) => ({ ...stage, weighted: (stage.amount * stage.probability) / 100 }));
      result.pipeline.stages = stages;
      for (const stage of stages) {
        result.pipeline.count += stage.n;
        result.pipeline.amount += stage.amount;
        result.pipeline.weighted += stage.weighted;
      }
    }

    // How recently each contact was touched (the later of the last logged activity and the day they were added).
    const touch = "datetime(case when coalesce(last_activity_at, '') > created_at then last_activity_at else created_at end)";
    const [d7, d30, d90] = [stamp(7), stamp(30), stamp(90)];
    const health = one(
      `select count(*) as total,
         coalesce(sum(t >= '${d7}'), 0) as week, coalesce(sum(t < '${d7}' and t >= '${d30}'), 0) as month,
         coalesce(sum(t < '${d30}' and t >= '${d90}'), 0) as quarter, coalesce(sum(t < '${d90}'), 0) as older
       from (select ${touch} as t from contacts where archived_at is null)`,
    );
    result.health = {
      total: health.total,
      week: health.week,
      month: health.month,
      quarter: health.quarter,
      older: health.older,
      quiet: all(
        `select id, first_name, last_name, email, lifecycle_stage as stage, company_name, t from (
           select c.id, c.first_name, c.last_name, c.email, c.lifecycle_stage, co.name as company_name, ${touch.replace(/last_activity_at/g, 'c.last_activity_at').replace(/created_at/g, 'c.created_at')} as t
           from contacts c left join companies co on co.id = c.company_id
           where c.archived_at is null and c.lifecycle_stage in ('customer', 'opportunity')
         ) where t < '${d30}' order by t asc limit 5`,
      ).map((row) => ({
        id: row.id,
        name: [row.first_name, row.last_name].filter(Boolean).join(' ') || row.email || '',
        company: row.company_name || null,
        stage: row.stage,
        days: Math.max(0, Math.floor((Date.now() - Date.parse(row.t.replace(' ', 'T') + 'Z')) / 864e5)),
      })),
    };

    // Where the people added in this period were met.
    result.sources = all(
      `select coalesce(source, '') as k, count(*) as n from (select source, datetime(created_at) as t from contacts where archived_at is null) where t >= ? and t < ? group by k order by n desc`,
      edges[0],
      edges[buckets],
    );
    return result;
  };

  // For Statistics: which company each linked record belongs to, so time and tasks can be added up per company.
  const statsRollup = (links) => {
    const wanted = { contact: new Set(), company: new Set(), deal: new Set() };
    for (const link of (Array.isArray(links) ? links : []).slice(0, 3000)) if (link && wanted[link.type] && typeof link.id === 'string') wanted[link.type].add(link.id);
    const out = {};
    const chunks = (set) => {
      const ids = [...set];
      return Array.from({ length: Math.ceil(ids.length / 400) }, (_, index) => ids.slice(index * 400, index * 400 + 400));
    };
    for (const ids of chunks(wanted.company)) {
      for (const row of all(`select id, name from companies where id in (${ids.map(() => '?').join(',')})`, ...ids)) out[row.id] = { type: 'company', name: row.name, company_id: row.id, company_name: row.name };
    }
    for (const ids of chunks(wanted.contact)) {
      for (const row of all(`select c.id, c.first_name, c.last_name, c.email, c.company_id, co.name as company_name from contacts c left join companies co on co.id = c.company_id where c.id in (${ids.map(() => '?').join(',')})`, ...ids)) {
        out[row.id] = { type: 'contact', name: [row.first_name, row.last_name].filter(Boolean).join(' ') || row.email || '', company_id: row.company_id || null, company_name: row.company_name || null };
      }
    }
    for (const ids of chunks(wanted.deal)) {
      for (const row of all(`select d.id, d.name, d.company_id, co.name as company_name from deals d left join companies co on co.id = d.company_id where d.id in (${ids.map(() => '?').join(',')})`, ...ids)) {
        out[row.id] = { type: 'deal', name: row.name, company_id: row.company_id || null, company_name: row.company_name || null };
      }
    }
    return out;
  };

  return { stats, statsRollup };
};
