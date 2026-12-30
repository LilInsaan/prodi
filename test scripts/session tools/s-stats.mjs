// Opens Statistics, picks a range, and screenshots the page scrolled in parts. Usage: node s-stats.mjs <range> <prefix> [lang] [theme]
import { ev, shot, close, sleep, send } from './drive.mjs';
const [,, range = 'week', prefix = '/private/tmp/claude-501/st', lang, theme] = process.argv;
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
if (lang || theme) {
  await ev(`(async()=>{const d=await window.prodiBridge.load(); ${lang ? `d.settings.language=${JSON.stringify(lang)};` : ''} d.settings.christmas=false; await window.prodiBridge.save(d); location.reload()})()`);
  await sleep(3500);
}
await ev(`(()=>{const re=/Statistics|Estad|İstat|الإحصا/;if(document.querySelector('.sb-page'))return true;const b=[...document.querySelectorAll('.rail-item, .view-link')].find(e=>re.test(e.getAttribute('aria-label')||e.textContent||''));b&&b.click();return !!b})()`);
await sleep(1500);
await ev(`[...document.querySelectorAll('button')].find(b=>/^(Keep it|Turn off)$/.test(b.textContent.trim()))?.click()`);
if (theme === 'dark') await ev(`document.body.classList.add('theme-dark')`);
const labels = { today: /^(Today|Hoy|Bugün|اليوم)$/, week: /^(Week|Semana|Hafta|أسبوع)$/, month: /^(Month|Mes|Ay|شهر)$/, year: /^(Year|A.o|Yıl|سنة)$/ };
await ev(`(()=>{const re=${labels[range]};const b=[...document.querySelectorAll('.sb-range button, .sb-range [role=radio], .sb-range [role=tab]')].find(e=>re.test(e.textContent.trim()));b&&b.click();return !!b})()`);
await sleep(1200);
const h = await ev(`(()=>{const s=document.querySelector('.sb-page .sheet-scroll');return s?s.scrollHeight:0})()`);
console.log('height', h);
const sec = await ev(`(()=>{const s=document.querySelector('.sc-section');if(!s)return null;const r=s.getBoundingClientRect();const sc=document.querySelector('.sb-page .sheet-scroll');return Math.round(r.top+sc.scrollTop)})()`);
console.log('crm section top', sec);
let y = sec == null ? 0 : Math.max(0, sec - 70), i = 0;
while (y < h && i < 4) { await ev(`document.querySelector('.sb-page .sheet-scroll').scrollTop=${y}`); await sleep(500); await shot(`${prefix}-${range}-${i}.png`); y += 880; i++; }
close();
