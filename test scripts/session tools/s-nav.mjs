import { ev, shot, close, sleep, send } from './drive.mjs';
const [,, what, file] = process.argv;
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
const labels = { stats:/Statistics|Estadísticas|İstatistik|الإحصاءات/, crm:/CRM|إدارة العملاء|العملاء/, today:/Today|Hoy|Bugün|اليوم/ };
await ev(`(()=>{const re=${labels[what]};const b=[...document.querySelectorAll('.rail-item, .view-link')].find(e=>re.test(e.getAttribute('aria-label')||e.textContent||''));b&&b.click();return !!b})()`);
await sleep(1200);
await shot(file || (what+'.png'));
close();
