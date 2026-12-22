#!/bin/zsh
# Several models one after the other, failures only.
cd "${0:A:h}"; for m in ${=1}; do ./eval.sh $m $2; done 2>&1 | grep -vE "^Test|Snap|^Time|Ran|✓|PASS|documents with|office-style-diff"
