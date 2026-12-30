const fs=require('fs'),vm=require('vm');const h=fs.readFileSync(process.argv[2],'utf8');let n=0,bad=0;
for(const m of h.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)){n++;const src=m[2]||'';const mod=/type="module"/.test(m[1]||'');
 try{ if(mod) new vm.SourceTextModule(src); else new vm.Script(src); }catch(e){bad++;console.log('script',n,'ERR',e.message)}}
console.log('checked',n,'bad',bad);
