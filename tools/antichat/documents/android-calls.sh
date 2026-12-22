#!/bin/zsh
# The calls behind the newest answers on the emulator: android-calls.sh [how many] [device]
source ${0:A:h}/../../android-env.sh; D=${0:A:h}/.cache/adb; mkdir -p $D
for f in pocketpalai.db pocketpalai.db-wal; do adb -s ${2:-emulator-5584} exec-out "run-as ai.antichat.app.dev cat $f" > $D/$f; done
python3 -I - $D/pocketpalai.db ${1:-3} <<'P'
import sqlite3,json,sys
c=sqlite3.connect(sys.argv[1])
for m,t in c.execute("select metadata,text from messages where metadata like '%steps%' order by created_at desc limit ?",(int(sys.argv[2]),)).fetchall():
    d=json.loads(m); print('======', {k:v for k,v in d.items() if k in('interrupted','truncationLikely','error')}, d.get('completionResult',{}).get('used'), d.get('completionResult',{}).get('contextFull'))
    for s in d['steps']:
        print('- step', 'partial' if s.get('partial') else '')
        for t in s.get('toolCalls') or []: print('CALL',t['function']['name'],t['function']['arguments'][:1500])
        for o in s.get('toolOutcomes') or []: print('  ->',o['result'].get('type'),o['result'].get('summary','')[:400])
        if s.get('content'): print('TEXT',s['content'][:300])
P
