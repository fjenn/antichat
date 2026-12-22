"""python3 score.py [models]: evals counted whole: not made, or made with wrong contents."""
import json,os,sys
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'.cache/eval')
for m in sys.argv[1:] or ('lfm','e2b','e4b','q4b','q9b'):
    L=open(f'{R}/{m}/progress.txt').read().splitlines()
    res={l.split()[1]:l.startswith('ok') for l in L if l.startswith(('ok','FAIL'))}
    bad={k for k,v in res.items() if not v}
    for s in ('edit-inplace','holdout','holdout2','holdout3','holdout4'):
        d=json.load(open(f'{R}/{m}/{s}.json'))
        bad|={i['id'] for i in next(v for v in d.values() if isinstance(v,list)) if not i['pass']}
    print(f'{m}: {len(res)-len(bad)}/{len(res)} right; wrong: {" ".join(sorted(bad))}')
