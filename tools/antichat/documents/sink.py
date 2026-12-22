import json,sys
"""Shows what the app sent and got (debug sink)."""
for l in open(sys.argv[1]):
    d=json.loads(l)
    if 'result' in d:
        r=d['result']; print('<<', str(r.get('text'))[-1500:], '| calls', json.dumps(r.get('tool_calls'))[:300], '| stop', {k:r.get(k) for k in ('tokens_predicted','tokens_evaluated','truncated','context_full','stopped_eos','stopped_limit')}, (r.get('timings') or {}).get('predicted_per_second'))
    else: print('>>',[t['function']['name'] for t in d.get('tools') or []], d.get('tool_choice'), len(json.dumps(d['messages'])), str(d['messages'][-1].get('content'))[-int(sys.argv[2]) if len(sys.argv)>2 else -300:])
