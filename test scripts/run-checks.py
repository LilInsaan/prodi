"""Runs app checks, each on its own fresh profile. Needs source/dist/Prodi.app (pack.sh). Three workers at most.
Usage: python3 run-checks.py <first port> <workers> <check>[:argument] ...   Logs go to $RUNS, or the temporary folder."""
import subprocess,sys,os,tempfile,queue,threading,uuid
base,workers,tests=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3:]
T=os.path.join(os.path.dirname(os.path.abspath(__file__)),'session tools'); LOGS=os.environ.get('RUNS') or os.path.join(tempfile.gettempdir(),'prodi-checks'); os.makedirs(LOGS,exist_ok=True); q=queue.Queue(); [q.put(t) for t in tests]; res={}
def one(cmd,env,cwd,t):
    p=subprocess.Popen(cmd,env=env,cwd=cwd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,start_new_session=True)
    try: return p.communicate(timeout=t)[0]
    except subprocess.TimeoutExpired:
        p.kill(); return (p.communicate()[0] or '')+'\nTIMEOUT'
def w(i):
    env=dict(os.environ,PORT=str(base+i))
    while True:
        try: t=q.get_nowait()
        except queue.Empty: return
        prof='r-'+t+'-'+uuid.uuid4().hex[:6]
        subprocess.run(['zsh','up-min.sh',prof],cwd=T,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        a=t.split(':'); out=one(['node',a[0]+'.mjs']+a[1:],env,T,85)
        if t.endswith(':set'):
            subprocess.run(['zsh','up-min.sh',prof],cwd=T,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            out+='\n'+one(['node',a[0]+'.mjs','check'],env,T,85)
        subprocess.run(['zsh','down.sh'],cwd=T,env=env)
        open(LOGS+'/'+t.replace(':','_')+'.log','w').write(out)
        res[t]=out
        ok='ALL OK' in out and 'FAIL' not in out
        print(('PASS ' if ok else 'FAIL ')+t,flush=True)
        if not ok: print('\n'.join('     '+l[:220] for l in out.strip().split('\n') if not l.lower().startswith('ok'))[-900:],flush=True)
th=[threading.Thread(target=w,args=(i,)) for i in range(workers)]; [x.start() for x in th]; [x.join() for x in th]
print('passed',sum('ALL OK' in o and 'FAIL' not in o for o in res.values()),'of',len(res))
