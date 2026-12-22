"""python3 -I lab-results.py <since, e.g. 2026-12-20T00:50>: the self-test reports fetched by diag-read.sh, per phone."""
import json,glob,collections,sys
by=collections.defaultdict(list)
for f in glob.glob('/private/tmp/antichat-diag/*.json'):
    try:d=json.load(open(f))
    except Exception: continue
    if str(d.get('at'))>sys.argv[1]: by[d['install']].append(d)
for k,v in by.items():
    v.sort(key=lambda d:d['at']); print('=====',k[:8],v[0]['at'],v[-1]['at'],len(v))
    for d in v:
        x=d.get('data') or {}
        if d.get('name')=='load_start': print('load',x.get('modelId'),x.get('attempt',{}).get('contextSize'),round(x.get('memory',{}).get('totalBytes',0)/1e9,1),'GB, free',round(x.get('memory',{}).get('availableBytes',0)/1e9,1))
        elif d.get('name') in('selftest_ready','selftest_fail','selftest_documents','selftest_done','crash','js_error'): print(d.get('name'),json.dumps(x,ensure_ascii=False)[:200])
        elif d.get('name')=='selftest_document': print('  ','ok  ' if x['pass'] else 'no  ' if not x.get('declined') else 'said no',x['seconds'],x['ask'][:72],'|',x.get('file'),x.get('version'),'|',str(x.get('answer'))[:160].replace('\n',' / '))
        elif d.get('name')=='selftest_setup' and d is v[-1]: print('setup',x)
