// Seeds the throwaway CRM with history so the Statistics CRM section has shape: companies, contacts, deals (open, won, lost,
// spread over a year), activities over the last 90 days, follow-up tasks (done on time, done late, overdue now) and focus
// sessions on tasks linked to companies. Usage: PORT=9346 PROFILE=stats node seed-stats.mjs [bigContacts]
import { DatabaseSync } from 'node:sqlite';
import { ev, close, sleep } from './drive.mjs';
const profile = (process.env.TMPDIR || '/tmp') + '/prodi-test/' + (process.env.PROFILE || 'stats');
const c = (m, ...a) => `window.prodiBridge.crmCall(${JSON.stringify(m)}, ...${JSON.stringify(a)})`;
const val = async (m, ...a) => { const r = await ev(c(m, ...a)); if (!r || !r.ok) throw new Error(m + ' ' + JSON.stringify(r)); return r.value; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(rnd() * list.length)];
const dayMs = 864e5;
const ago = (days, hour = 10) => new Date(Date.now() - days * dayMs - (new Date().getHours() - hour) * 36e5).toISOString();

const names = ['Lina Haddad','Omar Saleh','Sara Khan','Yusuf Demir','Noor Aziz','Karim Nasser','Dana Cohen','Ali Rahman','Maya Silva','Tariq Mansour','Elif Kaya','Jon Park','Rania Farouk','Diego Ruiz','Hana Sato','Ivan Petrov','Leila Amin','Marco Rossi','Nadia Bell','Omid Zand','Priya Nair','Qasim Ali','Rosa Mena','Sami Haddad','Tala Idris','Uma Rao','Vik Shah','Wael Karam','Xenia Roy','Yara Fadel','Zane Cole','Amir Latif','Bella Cruz','Cem Aydin','Dalia Hosny','Emre Sahin','Farah Nouri','Gus Moran','Huda Salem','Iris Chen'];
const cos = ['Northwind','Acme','Zed Co','Globex','Initech','Umbrella','Hooli','Stark Labs','Wayne Retail','Soylent'];
const sources = ['website','referral','event','conference','linkedin','meetup','cold_email','introduced'];
const lifecycle = ['subscriber','lead','lead','mql','opportunity','customer','customer'];

if (!(await val('state')).pipelines.length) throw new Error('no pipeline');
const state = await val('state');
const stages = state.pipelines[0].stages;
const stage = (kind, i = 0) => { const list = stages.filter((s) => s.kind === kind); return list[i % list.length]; };
const companies = [];
for (const name of cos) companies.push(await val('create', 'companies', { name, domain: name.toLowerCase().replace(/ /g, '') + '.io', industry: 'Software' }));
const contacts = [];
for (let i = 0; i < names.length; i++) {
  const [f, l] = names[i].split(' ');
  contacts.push(await val('create', 'contacts', { first_name: f, last_name: l, email: f.toLowerCase() + '.' + l.toLowerCase() + '@' + companies[i % 10].domain, company_id: companies[i % 10].id, job_title: i % 2 ? 'CTO' : 'Head of ops', source: sources[i % sources.length], lifecycle_stage: pick(lifecycle) }));
}
const deals = [];
for (let i = 0; i < 30; i++) {
  const kind = i < 12 ? 'won' : i < 18 ? 'lost' : 'open';
  const s = kind === 'open' ? stage('open', i) : stage(kind);
  deals.push({ kind, row: await val('create', 'deals', { name: 'Deal ' + (i + 1) + ' ' + companies[i % 10].name, amount: (1 + (i % 7)) * 3500 + Math.round(rnd() * 2000), company_id: companies[i % 10].id, stage_id: s.id, close_date: kind === 'open' ? new Date(Date.now() + (i - 18) * 6 * dayMs).toISOString().slice(0, 10) : null }) });
}
await sleep(300);

const db = new DatabaseSync(profile + '/crm.sqlite');
db.exec('pragma busy_timeout = 5000');
const setC = db.prepare('update contacts set created_at = ?, last_activity_at = ? where id = ?');
contacts.forEach((row, i) => { const created = ago(2 + Math.floor(rnd() * 330)); setC.run(created, null, row.id); });
// Spread the people added: more recently than long ago.
contacts.forEach((row, i) => { if (i < 14) setC.run(ago(Math.floor(rnd() * 28)), null, row.id); });
const setCo = db.prepare('update companies set created_at = ? where id = ?');
companies.forEach((row, i) => setCo.run(ago(i < 4 ? 3 + i * 5 : 40 + i * 25), row.id));
const setD = db.prepare('update deals set created_at = ?, closed_at = ?, stage_changed_at = ? where id = ?');
deals.forEach(({ kind, row }, i) => {
  if (kind === 'open') { const created = ago(3 + Math.floor(rnd() * 80)); setD.run(created, null, created, row.id); return; }
  const closed = Math.floor(rnd() * 330); const cycle = 8 + Math.floor(rnd() * 50);
  setD.run(ago(closed + cycle), ago(closed), ago(closed), row.id);
});
// Activities: heavier in the last weeks, light before. Contacts that got none go quiet.
const addA = db.prepare('insert into activities (id, type, subject, body, occurred_at, owner_id, created_by, source, created_at, updated_at) values (?, ?, ?, ?, ?, null, null, ?, ?, ?)');
const link = db.prepare('insert or ignore into activity_links (activity_id, record_type, record_id) values (?, ?, ?)');
const touch = db.prepare("update contacts set last_activity_at = max(coalesce(last_activity_at, ''), ?) where id = ?");
let n = 0;
const types = ['call', 'email', 'email', 'meeting', 'note', 'note'];
for (let d = 0; d < 360; d++) {
  const perDay = d < 30 ? 3 : d < 90 ? 1.2 : 0.35;
  for (let k = 0; k < perDay; k++) {
    if (rnd() > perDay - k && k > 0) continue;
    const who = contacts[Math.floor(Math.pow(rnd(), 1.6) * contacts.length)];
    const at = ago(d + rnd() * 0.5, 9 + Math.floor(rnd() * 8));
    const id = 'seed-a' + n++;
    addA.run(id, pick(types), 'Seed activity ' + n, '', at, 'you', at, at);
    link.run(id, 'contact', who.id);
    touch.run(at, who.id);
  }
}
db.close();

// A big CRM for the speed check: node scripts/seed-stats.mjs 5000 adds that many contacts and some activities.
const big = Number(process.argv[2] || 0);
if (big) {
  const db2 = new DatabaseSync(profile + '/crm.sqlite');
  db2.exec('pragma busy_timeout = 5000; begin');
  const ins = db2.prepare('insert into contacts (id, first_name, last_name, email, company_id, lifecycle_stage, source, created_at, updated_at, last_activity_at) values (?,?,?,?,?,?,?,?,?,?)');
  const act = db2.prepare('insert into activities (id, type, subject, occurred_at, source, created_at, updated_at) values (?,?,?,?,?,?,?)');
  const lnk = db2.prepare('insert into activity_links (activity_id, record_type, record_id) values (?,?,?)');
  for (let i = 0; i < big; i++) {
    const at = ago(Math.floor(rnd() * 360));
    ins.run('big' + i, 'First' + i, 'Last' + i, 'person' + i + '@big.test', pick(companies).id, pick(lifecycle), pick(sources), at, at, rnd() > 0.4 ? ago(Math.floor(rnd() * 200)) : null);
    for (let k = 0; k < 4; k++) { const a = ago(Math.floor(rnd() * 360)); act.run('big' + i + '-' + k, pick(types), 's', a, 'you', a, a); lnk.run('big' + i + '-' + k, 'contact', 'big' + i); }
  }
  db2.exec('commit'); db2.close();
}

// Follow-up tasks and focus sessions live in the document.
const doc = await ev(`(async()=>{const d=await window.prodiBridge.load();
 const co=${JSON.stringify(companies.map((r) => ({ id: r.id, name: r.name })))}; const ct=${JSON.stringify(contacts.slice(0, 20).map((r) => ({ id: r.id, name: r.display_name || (r.first_name + ' ' + r.last_name), company: r.company_id })))};
 const day=(n)=>{const t=new Date(); t.setDate(t.getDate()-n); return t.toISOString().slice(0,10)};
 const mk=(i,over)=>({id:'seed-t'+i,title:'',notes:'',notesHtml:'',listId:d.lists[1].id,tags:[],priority:'none',date:null,time:null,deadline:null,deadlineTime:null,checklist:[],repeat:null,done:false,doneAt:null,createdAt:new Date().toISOString(),order:100+i,...over});
 let i=0; const tasks=[]; const sessions=[];
 for(let k=0;k<26;k++){ const person=ct[k%ct.length]; const dueAgo=k<8?-1-k%4:k<20?Math.floor(Math.random()*40)+1:2+k%5; const done=k<20; const lateBy=k%3===0?1+k%4:0;
   const due=day(dueAgo); const doneDay=day(dueAgo-lateBy);
   tasks.push(mk(i++,{title:(k%2?'Send proposal to ':'Call ')+person.name,date:due,deadline:due,crm:{type:'contact',id:person.id,name:person.name},done:done&&k>=8||k<8&&false,doneAt:(done&&k>=8)?new Date(doneDay+'T11:00:00').toISOString():null}));
 }
 for(let k=0;k<12;k++){ const c=co[k%5]; const t=mk(i++,{title:'Prepare demo for '+c.name,date:day(k*3),crm:{type:'company',id:c.id,name:c.name},done:k%2===0,doneAt:k%2===0?new Date(day(k*3)+'T15:00:00').toISOString():null}); tasks.push(t);
   for(let s=0;s<2;s++){ const start=new Date(day(k*3+s)+'T1'+(s+1)+':00:00'); sessions.push({id:'seed-s'+k+'-'+s,taskId:t.id,kind:'focus',start:start.toISOString(),end:new Date(start.getTime()+25*60000).toISOString(),minutes:25+10*((k+s)%3),complete:true}); } }
 // today
 tasks.push(mk(i++,{title:'Call '+ct[2].name,date:day(0),crm:{type:'contact',id:ct[2].id,name:ct[2].name}}));
 d.tasks=d.tasks.filter(t=>!String(t.id).startsWith('seed-t')).concat(tasks); d.sessions=d.sessions.filter(s=>!String(s.id).startsWith('seed-s')).concat(sessions);
 await window.prodiBridge.save(d); return tasks.length+' tasks, '+sessions.length+' sessions'})()`);
console.log(doc);
console.log(await ev('location.reload(), 1'));
close();
