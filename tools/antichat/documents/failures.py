"""python3 failures.py fresh2 [models]: what the models did in each failed request, grouped by request."""
import json,os,sys
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'.cache/eval')
by={}
for m in sys.argv[2:] or ('e4b','q4b','q9b','e2b','lfm'):
    for r in json.load(open(f'{R}/{m}-{sys.argv[1]}/report.json')):
        if not r['pass']: by.setdefault(r['id'],[]).append((m,r))
for i,L in sorted(by.items(),key=lambda x:-len(x[1])):
    for m,r in L:
        print('##',i,m,'|',str(r['wrong'])[:60].replace('\n',' / '))
        seen=set()
        for s in r['log']:
            if s.get('tool'): t='   R '+s['result'].split(' The user sees')[0].split(' Correct the call')[0][:210]
            elif s.get('calls'): t='   C '+' '.join(c['name']+c['arguments'] for c in s['calls'])[:300]
            else: t='   T '+s['said'][:170]
            t=t.replace('\n',' / ')
            if t not in seen: print(t)
            seen.add(t)
