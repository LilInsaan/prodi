import subprocess,time,sys,re
def tot(app):
    out=subprocess.run(['ps','-axo','pid=,time=,command='],capture_output=True,text=True).stdout
    res={}
    for l in out.splitlines():
        if app not in l: continue
        m=re.match(r'\s*(\d+)\s+(\S+)\s+(.*)',l)
        pid,t,cmd=m.groups()
        parts=t.split(':'); sec=float(parts[-1])+60*int(parts[-2])+(3600*int(parts[-3]) if len(parts)>2 else 0)
        kind='gpu' if 'type=gpu' in cmd else 'renderer' if 'type=renderer' in cmd else 'main' if 'MacOS/Prodi ' in cmd or cmd.endswith('MacOS/Prodi') else 'other'
        res[pid]=(kind,sec)
    return res
app=sys.argv[1]; secs=float(sys.argv[2])
a=tot(app); time.sleep(secs); b=tot(app)
agg={}
for pid,(k,s) in b.items():
    if pid in a: agg[k]=agg.get(k,0)+(s-a[pid][1])
print(' '.join(f'{k} {100*v/secs:.1f}%' for k,v in sorted(agg.items())), '| total', f'{100*sum(agg.values())/secs:.1f}%')
