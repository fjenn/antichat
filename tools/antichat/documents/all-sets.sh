#!/bin/zsh
# Every model on the two strict sets and the tuned one: all-sets.sh [models]
cd "${0:A:h}"
for set in ${=SETS:-fresh4 fresh3 fresh2 fresh}; do for m in ${=1:-lfm e2b e4b q4b q9b}; do
  ANTICHAT_DOCS_SET=$set ANTICHAT_DOCS_TAG=-$set ./eval.sh $m 2>&1 | grep -E "^$m $set:|^FAIL"
done; done
[ -n "$SETS" ] && exit
./evals.sh "${1:-lfm e2b e4b q4b q9b}" > /dev/null; python3 score.py ${=1}
