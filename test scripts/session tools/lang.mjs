import { ev, shot, close, sleep, send } from './drive.mjs';
import { openRecord } from './nav.mjs';
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
for (const lang of ['ar','es','tr']) {
  await ev(`(async()=>{const d=await window.prodiBridge.load();const doc=d.document||d;doc.settings.language='${lang}';await window.prodiBridge.save(doc)})()`);
  await send("Page.reload"); await sleep(4000); console.log(await ev(`[...document.querySelectorAll(".rail-item")].map(b=>b.getAttribute("aria-label")).join("|")`)); console.log(await openRecord("companies","Harbour Roasters")); await sleep(900);
  console.log(lang, 'dir', await ev(`document.documentElement.dir`), '|', await ev(`(document.querySelector('.crm-pf')?.innerText||'NO RECORD').replace(/\\n+/g,' | ').slice(0,330)`));
  await shot('lang-'+lang+'.png');
  // details tab + country editor
  await ev(`document.querySelectorAll('.crm-pf-tab')[1]?.click()`); await sleep(500);
  const r = await ev(`(()=>{const p=[...document.querySelectorAll('.crm-prop')];const c=p.find(e=>e.querySelector('.crm-prop-value')&&/Australia|أستراليا|Avustralya/.test(e.innerText));if(!c)return 'no country prop';c.querySelector('.crm-prop-value').click();return 'clicked'})()`);
  await sleep(500);
  const inp = await ev(`(()=>{const i=document.querySelector('.crm-prop.editing input');if(!i)return 'no input';const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,'${lang==='ar'?'الأر':lang==='es'?'Jord':'Ürd'}');i.dispatchEvent(new Event('input',{bubbles:true}));return i.value})()`);
  await sleep(500);
  console.log('  editor', r, inp, '|', await ev(`[...document.querySelectorAll('.crm-menu [role=option], .crm-menu button')].slice(0,4).map(e=>e.innerText.trim()).join(' / ')`));
  await shot('lang-'+lang+'-country.png');
  await ev(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await ev(`document.activeElement?.blur()`); await sleep(300);
}
close();
