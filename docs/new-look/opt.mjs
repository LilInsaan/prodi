import { ev, send, close, sleep, shot } from './drive.mjs';
const A='file://WORKDIR/b3d/out/', OUT='WORKDIR/look/v3/';
const P='html body:not(#p):not(#q):not(#r):not(#s)';
const C={Personal:'#3D9BE0',Studio:'#E0793D',Clients:'#2F9E6B',Office:'#8A63D2'}, I={Personal:'l0',Studio:'l1',Clients:'l2',Office:'l3'};
const ev3=[['10:00','Send the revised quote to Harbour & Pine','Clients'],['11:30','Review the spring catalogue proof','Studio'],['14:00','Call Leila about the studio lease','Office']], any=[['Write the January newsletter outline','Studio'],['Renew the passport','Personal']];
const dot=(l)=>`<i class="d" style="background:${C[l]}"></i>`, li=(t,n,l)=>`<div class="li">${dot(l)}<span>${n}</span><em>${t}</em></div>`;
const next=(art='')=>`<div class="nx">${art}<small>Next, in 45 min</small><b>Review the spring catalogue proof</b><p>11:30 ${dot('Studio')} Studio</p><div class="bt"><u class="pr">Start focus</u><u>Open</u></div></div>`;
const later=`<h4>Later today</h4>${li('14:00','Call Leila about the studio lease','Office')}<h4>Any time</h4>${any.map(a=>li('',a[0],a[1])).join('')}`;
const month=(()=>{let h='';const has={22:['Clients','Studio','Office'],23:['Studio'],24:['Studio'],28:['Studio'],20:['Office']};for(let i=0;i<35;i++){const n=i-0+30>30?i:30,d=i===0?30:i,out=i===0||i>31;h+=`<span class="${out?'o':''} ${d===22&&!out?'t':''}">${i>31?i-31:d}<s>${(!out&&has[d]||[]).map(dot).join('')}</s></span>`}return `<div class="mo"><header><b>December</b><em>2026</em></header><div class="g">${['M','T','W','T','F','S','S'].map(x=>`<i>${x}</i>`).join('')}${h}</div></div>`})();
const week=[['Today','22',[...ev3.map(e=>[e[0],e[1],e[2]]),...any.map(a=>['',a[0],a[1]])]],['Wed','23',[['','Choose paper for the catalogue cover','Studio']]],['Thu','24',[['09:30','Photograph the new samples','Studio']]],['Mon','28',[['','Update the price list for 2027','Studio']]]].map(d=>`<div class="wd ${d[0]==='Today'?'t':''}"><div><b>${d[1]}</b><small>${d[0]}</small></div><section>${d[2].map(x=>li(x[0],x[1],x[2])).join('')}</section></div>`).join('');
const pos=t=>((+t.split(':')[0]+ +t.split(':')[1]/60-8)/10*100).toFixed(2)+'%';
const strip=`<div class="st"><div class="sc">${[8,10,12,14,16,18].map(h=>`<i style="left:${(h-8)*10}%;${h===18?'transform:translateX(-100%)':''}">${String(h).padStart(2,'0')}:00</i>`).join('')}</div><div class="tr"><div class="past" style="width:${pos('10:45')}"></div>${ev3.map(e=>`<div class="ev" style="left:${pos(e[0])};--c:${C[e[2]]}"><b>${e[1]}</b><small>${e[0]}</small></div>`).join('')}<div class="now" style="left:${pos('10:45')}"></div></div></div>`;
const base=`${P}{
& .sheet{background:#fff!important}
& .hm-sheet::before,& .hm-sheet::after,& .hm-scroll::before,& .hm-scroll::after,& .hm-head::before,& .hm-head::after,& .hm-tabs::before{display:none!important}
& .hm-heading p{color:#6b7280!important;font-weight:450!important}
& .hm-greet{letter-spacing:-.02em}
& .hm-card.hm-work{border:0!important;box-shadow:none!important;border-radius:0!important;background:transparent!important}
& .hm-row,& .hm-cols{grid-template-columns:32px minmax(0,1fr) 94px 60px 82px 74px 24px!important;column-gap:8px!important;min-width:0!important;width:100%!important;border-color:#eef0f3!important}
& .hm-group-head{width:100%!important;min-width:0!important;border-color:transparent!important;background:transparent!important}
& .hm-cols{border-color:#eef0f3!important;background:transparent!important}& .hm-cols>*{border-color:transparent!important}
& .hm-rz::after,& .hm-rz::before{opacity:0!important}
& .hm-row{height:42px!important;min-height:42px!important;padding-block:0!important;border-radius:0!important;border-top:0!important;border-bottom:1px solid #f0f1f4!important}
& .hm-group{border-color:#e6e8ec!important;border-top:0!important;border-bottom:0!important;margin-top:6px}& .hm-group>div{border-color:transparent!important}& .vt-tabs{border-color:#e6e8ec!important}& .hm-add,& .add-bar,& .hm-main{max-width:none!important;width:100%!important}
& .hm-title{white-space:nowrap!important;overflow:hidden;text-overflow:ellipsis;display:block!important;font-weight:500}
& .hm-name{padding-block:0!important}
& .hm-pri-name{font-weight:450!important;color:#4b5563}
& .hm-status{background:transparent!important;border:0!important;padding:0!important;color:#6b7280!important;font-weight:450!important;box-shadow:none!important}
& .hm-check{border-radius:5px!important;border-color:#c3c8d1!important}
& .add-bar{height:42px!important;min-height:42px!important;border:0!important;background:#f5f6f8!important;border-radius:10px!important;box-shadow:none!important}& .hm-add{height:42px!important}
& .hm-grid{grid-template-columns:minmax(0,1fr) 288px!important;gap:32px!important;margin-top:-18px!important}
& .rc9{background:#f6f7f9!important;border:0!important;box-shadow:none!important;padding:12px 14px!important}& .rc31-week,& .rc31-ring{display:none!important}& .rc31-head b{font-size:13.5px!important;font-weight:600!important}& .rc31-head small{font-weight:450!important;color:#6b7280!important}& .rc31-weektotal{display:none!important}& .rc31-stat{font-weight:450!important;color:#4b5563}& .rc31-foot{margin-top:6px!important}& .rc31-lvl{background:#e6e9ee!important;color:#374151!important}
& .ic3+*{}& .list-icon.x3{display:none!important}
& .hm-agenda{display:none!important}
& .np{font-size:13.5px;color:#1c2027;align-self:start}& .np .d{display:inline-block;width:8px;height:8px;border-radius:3px;flex:none}& .np em{font-style:normal;color:#6b7280;font-size:12.5px;margin-left:auto;font-variant-numeric:tabular-nums}
& .np .li{display:flex;gap:10px;align-items:center;height:36px}& .np .li span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}& .np h4{margin:18px 0 4px;font-size:12px;font-weight:600;color:#6b7280}
& .nx{border-radius:14px;padding:18px;background:#fff;border:1px solid #e6e8ec;box-shadow:0 1px 2px #1018280a,0 8px 24px -12px #1018281f;position:relative}& .nx small{font-size:12.5px;color:#c2571b;font-weight:600}& .nx b{display:block;font-size:17px;line-height:1.3;margin:6px 0 8px;letter-spacing:-.01em;font-weight:650}& .nx p{margin:0 0 14px;color:#6b7280;display:flex;gap:7px;align-items:center}& .bt{display:flex;gap:8px}& .bt u{text-decoration:none;padding:7px 12px;border-radius:8px;background:#f0f1f4;font-weight:550;font-size:13px}& .bt .pr{background:#1c2027;color:#fff}
& .fk{position:fixed;top:0;left:0;right:0;height:48px;display:flex;align-items:center;gap:8px;padding-left:20px;z-index:9;font-size:13px}& .fk i{width:12px;height:12px;border-radius:50%}& .fk span{padding:5px 12px;border-radius:8px;color:#5b616c}& .fk .a{background:#fff;color:#1c2027;font-weight:550;margin-left:18px;box-shadow:0 1px 2px #10182814}
}`;

const H=(img,a,a2,tint,ink)=>({h:next()+later,img,css:`html body:not(#p):not(#q):not(#r):not(#s){background:${tint}!important}${P}{& .app,& .app-shell,& #root,& #root>*{background:transparent!important}
& .fk{background:transparent}& .layout{background:transparent!important}& .hm-grid,& .hm-main,& .hm-add,& .np{overflow:visible!important;clip-path:none!important;-webkit-mask:none!important;mask:none!important}& .hm-tabs{align-self:flex-start!important;margin-inline:0 auto!important;width:max-content!important;display:block!important}
& .hero{position:absolute;left:0;top:0;width:100%;height:290px;object-fit:cover;object-position:50% 60%;filter:${img==='h-dunes'?'saturate(1.15)':'none'};pointer-events:none;-webkit-mask:linear-gradient(#000 62%,transparent)}
& .hm-head,& .hm-tabs,& .hm-grid{position:relative;z-index:1}& .hm-head{padding-top:44px!important;height:auto!important}& .hm-tabs{margin-top:72px!important}& .hm-grid{margin-top:-18px!important}
& .hm-greet{font-size:34px!important;color:${ink}!important}& .hm-heading p{color:${ink}!important;opacity:.78;font-size:14px!important}
& .vt-tabs{border-color:transparent!important;gap:4px;display:inline-flex!important;width:auto!important;background:#ffffffb8;backdrop-filter:blur(18px) saturate(1.5);border-radius:12px;padding:4px;box-shadow:0 0 0 1px #ffffffd9,0 6px 20px -8px #1c20413d}& .hm-tabs{width:auto!important;border:0!important;background:transparent!important}& .vt-grow,& .vt-tabs .popover-anchor{display:none!important}
& .vt-tab{border:0!important;border-radius:9px!important;height:32px!important}& .vt-tab::after,& .vt-tab::before{display:none!important}& .vt-tab.on{background:#fff!important;box-shadow:0 1px 3px #1c204126!important}& .vt-tab.on svg{color:${a}!important}
& .sidebar{background:#fff!important}
& .view-link,& .category-main{position:relative}
& .rail-item.active{box-shadow:0 1px 3px #1c204124,0 0 0 1px #1c20410a!important;color:${a}!important}& .rail-item.active svg{color:${a}!important}
& .s31-create{background:linear-gradient(180deg,${a2},${a})!important;color:#fff!important;box-shadow:inset 0 1px 0 #ffffff66,0 4px 10px -3px ${a}99!important}& .s31-create svg{color:#fff!important}
& .rail-badge{background:#ec3d7c!important}
& .first-on{background:color-mix(in srgb,${a} 10%,#fff)!important;border-radius:10px!important}
& .hm-status{display:inline-flex!important;align-items:center;height:22px!important;padding:0 9px!important;border-radius:6px!important;font-size:12px!important;font-weight:600!important;background:#e9ebf0!important;color:#4d5562!important}& .hm-status.prog{background:${a}!important;color:#fff!important}
& .hm-row,& .hm-cols{grid-template-columns:32px minmax(0,1fr) 92px 92px 84px 72px 20px!important}
& .hm-pri svg path{fill:currentColor;fill-opacity:.95}
& .hm-check{border-radius:50%!important;border-width:1.5px!important}
& .add-bar{background:#fff!important;box-shadow:0 0 0 1px #1c204114,0 2px 6px -2px #1c20411a!important}& .add-circle{border-color:${a}!important}
& .nx{border:0!important;box-shadow:0 0 0 1px #1c20410f,0 14px 34px -16px #1c204152!important}& .nx small{color:${a}!important}& .bt .pr{background:linear-gradient(180deg,${a2},${a})!important;box-shadow:inset 0 1px 0 #ffffff59,0 4px 10px -3px ${a}80}
& .rc9{background:linear-gradient(180deg,#fff,color-mix(in srgb,${a} 6%,#fff))!important;box-shadow:0 0 0 1px #1c204112!important}& .rc31-lvl{background:color-mix(in srgb,${a} 13%,#fff)!important;color:color-mix(in srgb,${a} 80%,#000)!important}
& .fk{background:transparent}& .fk .a svg{color:${a}}
}`});
const O={silk:H('h-silk','#5468F0','#7C8CFF','linear-gradient(180deg,#e9edfb,#eeeefa)','#141a33'),sea:H('h-sea','#3E6FE0','#6C97F7','linear-gradient(180deg,#e8eaf8,#f6ebe8)','#1b1b3a'),dunes:H('h-dunes','#D9622F','#F28A54','linear-gradient(180deg,#eceaf5,#f7ece4)','#2b1c1c')};
await send('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:2,mobile:false});await sleep(500);
const only=process.argv.slice(2);
for(const [k,o] of Object.entries(O)){ if(only.length&&!only.includes(k))continue;
await ev(`(()=>{document.querySelectorAll('.np,.st,.hero,.fk,#opt,.ic3').forEach(e=>e.remove());document.querySelectorAll('.x3').forEach(e=>e.classList.remove('x3'));document.querySelectorAll('[data-hid]').forEach(e=>{e.style.display='';delete e.dataset.hid});const s=document.createElement('style');s.id='opt';s.textContent=${JSON.stringify(base+o.css)};document.head.append(s);
document.body.insertAdjacentHTML('beforeend','<div class="fk"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span class="a">Home</span><span>Scratchbook</span></div>');
document.querySelector('.hm-greet').textContent='Good morning';document.querySelector('.hm-heading p').textContent='Tuesday 22 December';
document.querySelector('.hm-grid').insertAdjacentHTML('beforeend',${JSON.stringify(`<aside class="np">${o.h}</aside>`)});
${o.strip?`document.querySelector('.hm-tabs').insertAdjacentHTML('afterend',${JSON.stringify(strip)});`:''}
${o.img?`const sc=document.querySelector('.hm-scroll');sc.style.position='relative';sc.insertAdjacentHTML('afterbegin',${JSON.stringify(`<img class="hero" src="${A}${o.img}.png">${o.img==='h-sea'?'<div class="hero" style="background:radial-gradient(circle at 70.4% 63%,#fff6dcd9 0,#ffe3b08c 6%,#ffd09a3d 14%,transparent 26%);z-index:0"></div>':''}`)});`:''}
const C=${JSON.stringify(C)},I=${JSON.stringify(I)};document.querySelectorAll('.hm-list-name').forEach(e=>{const c=C[e.textContent];e.style.background=${k==='d'}?'color-mix(in srgb,'+c+' 14%,#fff)':'';e.style.color=${k==='d'}?'color-mix(in srgb,'+c+' 70%,#10131a)':''});
const V={Today:'#F08A24',Scheduled:'#3E7BEA',Anytime:'#12A594',Completed:'#2F9E6B',Upcoming:'#8A5CF0',Done:'#2F9E6B'};document.querySelectorAll('nav.sidebar .view-link,nav.sidebar .category-main').forEach(e=>{const n=e.querySelector('.view-name').textContent,g=e.querySelector('.view-icon,.category-icon');g.style.setProperty('color',V[n],'important');g.querySelectorAll('svg').forEach(x=>{x.style.setProperty('color',V[n],'important');x.style.strokeWidth='2.1'});if(n==='Today')e.classList.add('first-on')});
['1','4'].forEach(i=>{const b=document.querySelectorAll('.hm-row .hm-status')[i];b.textContent='In progress';b.classList.add('prog')});
if(${!!o.icons}){document.querySelectorAll('.list-link').forEach(e=>{const n=e.querySelector('.view-name').textContent,g=e.querySelector('.list-icon');g.classList.add('x3');g.parentElement.insertAdjacentHTML('beforeend','<img class="ic3" style="width:26px;height:26px;max-width:none;flex:none;margin:-5px -4px" src="${A}'+I[n]+'.png">')});document.querySelectorAll('.hm-list').forEach(e=>{const g=e.querySelector('.list-icon');g.classList.add('x3');g.insertAdjacentHTML('afterend','<img class="ic3" style="width:22px;height:22px;flex:none" src="${A}'+I[e.title]+'.png">')})}
})()`); await sleep(700); await shot(OUT+k+'.png'); }
close();process.exit(0);
