#!/bin/sh
# Short Jest report: failures without the stack noise.
cd "$(dirname "$0")/../../.." && npx jest "$@" --coverage=false 2>&1 |
  grep -vE "^\s+at |atchman|MustScan|Recrawl|^To clear|baseline-browser|^$" | cut -c1-190
