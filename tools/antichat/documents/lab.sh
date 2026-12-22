#!/bin/bash
# The app's self-test on real phones (Firebase Test Lab, free tier):
#   lab.sh <apk> <project> model:version [model:version ...]
# Reports arrive at the diagnostics worker: tools/antichat/diag-read.sh
set -u
apk=$1
project=$2
shift 2
date -u
for device in "$@"; do
  gcloud firebase test android run --project "$project" --type game-loop \
    --app "$apk" --timeout 45m --async \
    --device "model=${device%%:*},version=${device##*:},locale=en,orientation=portrait" 2>&1 |
    grep -E "created in|ERROR|quota|limit"
done
