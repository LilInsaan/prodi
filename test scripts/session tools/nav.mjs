import { ev, sleep } from './drive.mjs';
const names = { contacts: ['Contacts','Contactos','Kişiler','جهات الاتصال'], companies: ['Companies','Empresas','Şirketler','الشركات'] };
export async function openRecord(tab, name) {
  await ev(`[...document.querySelectorAll('.rail-item')].find(b=>/CRM|إدارة العملاء|العملاء/.test(b.getAttribute('aria-label')||''))?.click()`); await sleep(900);
  const t = await ev(`(()=>{const want=${JSON.stringify(names[tab])};const b=[...document.querySelectorAll('.crm-page button, .crm-page [role=tab], button')].find(e=>want.includes(e.textContent.trim()));if(!b)return 'notab';b.click();return 'tab'})()`); await sleep(900);
  return t+':'+await ev(`(()=>{const el=[...document.querySelectorAll('.crm-page *')].find(e=>e.children.length===0&&e.textContent.trim()===${JSON.stringify(name)});if(!el)return 'nofind';(el.closest('button,[role=row],tr')||el).click();return 'ok'})()`);
}
