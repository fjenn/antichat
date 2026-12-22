#!/bin/zsh
# One phone model on everyday file requests: eval.sh lfm|e2b|e4b|q2b|q4b|q9b [ids]
cd "${0:A:h}/../../.."; M=${ANTICHAT_MODELS:-$HOME/antichat-mobile/models}
case $1 in
  lfm) f=LFM3-1.7B-Q4_K_M; fam=lfm3; ctx=4096; c=A; p=18911;;
  e2b) f=gemma-4-E2B-it-qat-UD-Q4_K_XL; fam=gemma4; ctx=8192; c=C; p=18912;;
  e4b) f=gemma-4-E4B-it-qat-UD-Q4_K_XL; fam=gemma4; ctx=16384; c=D; p=18913;;
  q2b) f=Qwen3.5-2B-Q4_K_M; fam=qwen35; ctx=8192; c=B; p=18914;;
  q4b) f=Qwen3.5-4B-Q4_K_M; fam=qwen35; ctx=8192; c=C; p=18915;;
  q9b) f=Qwen3.5-9B-Q4_K_M; fam=qwen35; ctx=16384; c=D; p=18916;;
esac
O=$PWD/tools/antichat/documents/.cache/eval/$1${ANTICHAT_DOCS_TAG}; rm -rf $O; mkdir -p $O
llama-server -m $M/$f.gguf --jinja -c $ctx -np 1 -ngl 99 --no-mmproj --no-webui --host 127.0.0.1 --port $p > $O/server.log 2>&1 &
S=$!; trap "kill $S" EXIT
until curl -sf http://127.0.0.1:$p/health >/dev/null; do sleep 1; kill -0 $S || exit 1; done
ANTICHAT_DOCS_OUT=$O ANTICHAT_DOCS_ONLY=$2 \
ANTICHAT_DOCS_EVAL="{\"port\":$p,\"family\":\"$fam\",\"name\":\"$f\",\"nCtx\":$ctx,\"deviceClass\":\"$c\"}" \
  tools/antichat/documents/jest.sh src/antichat/engine/documents/__tests__/requests.eval | tail -25
[ -n "$ANTICHAT_DOCS_SET" ] && { echo "$1 $ANTICHAT_DOCS_SET: $(grep -c '^ok' $O/progress.txt) ok, $(grep -c '^FAIL' $O/progress.txt) failed"; grep '^FAIL' $O/progress.txt | cut -c1-200; exit; }
T=tools/antichat/documents/test; PY=${ANTICHAT_PY:-$HOME/AntiChat/tools/.venv/bin/python3}
[ -z "$2" ] && for s in edit-inplace holdout holdout2 holdout3 holdout4; do
  d=$T/fixtures/edit-inplace; [ $s = edit-inplace ] || d=$d/$s
  $PY -I $T/office-style-diff.py --orig $d --edited $O/mac/$s --spec $d/$s.jsonl --out $O/$s.json
  $PY -c "import json;d=json.load(open('$O/$s.json'));k=[v for v in d.values() if isinstance(v,list)][0];[print('  MAC FAIL',i['id'],i['problems']) for i in k if not i['pass']]"
done
# "ok" only says that the file changed: the Mac check says whether it is right.
W=($(python3 -c "
import json,re
bad=[i['id'] for s in ['edit-inplace','holdout','holdout2','holdout3','holdout4'] for d in [json.load(open('$O/'+s+'.json'))] for i in [v for v in d.values() if isinstance(v,list)][0] if not i['pass']]
ok=set(re.findall(r'^ok +(\S+)',open('$O/progress.txt').read(),re.M))
print(*[b for b in bad if b in ok])" 2>/dev/null))
echo "$1: $(( $(grep -c '^ok' $O/progress.txt) - ${#W} )) ok, $(grep -c '^FAIL' $O/progress.txt) failed, ${#W} changed but rejected by the Mac check: $W"; grep '^FAIL' $O/progress.txt | cut -c1-260
