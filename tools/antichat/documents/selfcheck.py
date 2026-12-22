"""Can a phone model tell a right change from a wrong one? python3 selfcheck.py [models]
Asks each model about every saved change in the logged request sets; prints how many
wrong ones it catches and how many right ones it would stop, at several thresholds."""
import ast,json,math,os,re,subprocess,sys,time,urllib.request
H=os.path.dirname(os.path.abspath(__file__)); R=H+'/.cache/eval'
F=dict(lfm='LFM3-1.7B-Q4_K_M',e2b='gemma-4-E2B-it-qat-UD-Q4_K_XL',e4b='gemma-4-E4B-it-qat-UD-Q4_K_XL',q4b='Qwen3.5-4B-Q4_K_M',q9b='Qwen3.5-9B-Q4_K_M')
src=open(H+'/../../../src/antichat/engine/documents/__tests__/support/fresh.ts').read()
say={}
for m in re.finditer(r"id:\s*'([^']+)'.*?say:\s*(\[.*?\n?\s*\]),\s*\n?\s*judge",src,re.S):
    try: say[m[1]]=ast.literal_eval(m[2])
    except Exception as e: print('unparsed',m[1])
RIGHT={'h-garlic','g-pdf-split'}; SKIP={'g-sheet-two'}
items={}
for s in ('fresh','fresh2','fresh3'):
    for m in F:
        for r in json.load(open(f'{R}/{m}-{s}/report.json')):
            saved=[x['result'].split(' The user sees')[0].strip() for x in r['log'] if x.get('tool') and x['result'].startswith('Saved ')]
            if r['id'] in SKIP or r['id'] not in say or len(saved)!=1 or len(say[r['id']])!=1: continue
            ok=r['pass'] or r['id'] in RIGHT
            items[(r['id'],saved[0])]=ok
print(len(items),'different changes,',sum(not v for v in items.values()),'wrong')
def ask(p,req,ch):
    t=(f'A user asked for a change to a file. Check the change that was made.\n\nThe user asked: "{req}"\n\n{ch}\n\n'
       'Is this exactly what the user asked for: the right place, nothing missing, and nothing else changed or lost? Answer only yes or no.')
    b=json.dumps(dict(messages=[dict(role='user',content=t)],max_tokens=1,temperature=0,logprobs=True,top_logprobs=20,chat_template_kwargs=dict(enable_thinking=False))).encode()
    d=json.load(urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{p}/v1/chat/completions',b,{'Content-Type':'application/json'}),timeout=120))
    y=n=1e-9
    for c in d['choices'][0]['logprobs']['content'][0]['top_logprobs']:
        w=c['token'].strip().lower()
        if w=='yes': y+=math.exp(c['logprob'])
        if w=='no': n+=math.exp(c['logprob'])
    return n/(y+n)
for k,m in enumerate(sys.argv[1:] or F):
    p=18930+k; out=open(f'{R}/selfcheck-{m}.log','w')
    S=subprocess.Popen(['llama-server','-m',os.path.expanduser(f'~/antichat-mobile/models/{F[m]}.gguf'),'--jinja','-c','4096','-np','1','-ngl','99','--no-mmproj','--host','127.0.0.1','--port',str(p)],stdout=out,stderr=out)
    try:
        while True:
            try: urllib.request.urlopen(f'http://127.0.0.1:{p}/health',timeout=2); break
            except Exception:
                if S.poll() is not None: sys.exit('server stopped')
                time.sleep(1)
        res=[(ask(p,say[i][0],c),ok,i,c) for (i,c),ok in items.items()]
    finally: S.terminate(); S.wait()
    json.dump(res,open(f'{R}/selfcheck-{m}.json','w'))
    W=[x[0] for x in res if not x[1]]; G=[x[0] for x in res if x[1]]
    print(m,' '.join(f'| no>{t}: catches {sum(x>t for x in W)}/{len(W)}, stops {sum(x>t for x in G)}/{len(G)} right' for t in (.3,.5,.8,.95)),flush=True)
