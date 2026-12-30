import { ev, close } from './drive.mjs';
const edges = (n) => { const d = new Date(); d.setHours(0,0,0,0); const e=[]; for (let i=n;i>=0;i--){const x=new Date(d); x.setDate(x.getDate()-i+1); e.push(x.toISOString());} return e; };
for (const [name, n] of [['week',7],['month',30]]) {
  const e = edges(n);
  const r = await ev(`(async()=>{const t=performance.now(); const a=await window.prodiBridge.crmCall('stats',{edges:${JSON.stringify(e)},prev:[${JSON.stringify(new Date(+new Date(e[0])-n*864e5).toISOString())},${JSON.stringify(e[0])}]}); const ms=performance.now()-t; return JSON.stringify({ok:a.ok, ms:Math.round(ms), contacts:a.value&&a.value.total.contacts})})()`);
  console.log(name, r);
}
close();
