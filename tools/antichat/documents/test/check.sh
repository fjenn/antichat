#!/bin/zsh
# Edits every Mac fixture with the app's own code and scores the files with
# the Mac app's checker, which reads them with independent Python libraries.
cd "${0:A:h}/../../../.."; O=$PWD/tools/antichat/documents/.cache/out; rm -rf $O; mkdir -p $O
PY=${ANTICHAT_PY:-$HOME/AntiChat/tools/.venv/bin/python3}; T=tools/antichat/documents/test
ANTICHAT_EDIT_OUT=$O npx jest src/antichat/engine/documents/__tests__/macTasks.test.ts --silent 2>&1 | grep -E "✕|●|Tests:" | sort -u
for s in edit-inplace holdout holdout2 holdout3 holdout4; do
  d=$T/fixtures/edit-inplace; [ $s = edit-inplace ] || d=$d/$s
  $PY -I $T/office-style-diff.py --orig $d --edited $O/$s --spec $d/$s.jsonl --out $O/$s.json
  $PY -c "import json;d=json.load(open('$O/$s.json'));k=[v for v in d.values() if isinstance(v,list)][0];[print(' ',i['id'],i['problems']) for i in k if not i['pass']]"
done
