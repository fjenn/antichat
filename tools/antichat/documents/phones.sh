#!/bin/bash
# The real-phone round (Firebase Test Lab, free tier): documents and web pages
# with previews on Galaxy A15 (4 GB class; the lab A16 sat behind its setup wizard), Pixel 8 and Galaxy S24, eight tests over the two
# free projects (5 a day each), so 2 stay for a rerun; robo-owner.json replays
# what the owner said to a real iPhone.
#   phones.sh [apk | apk/<name>.apk in both lab buckets]   -> test ids; results: lab-results.py / gcloud ... list
set -u
here=$(cd "$(dirname "$0")" && pwd)
apk=${1:-$here/../../../android/app/build/outputs/apk/prod/release/app-prod-release.apk}
date -u
# All at once: gcloud copies the model files for each test before it starts it
# (about 14 minutes), so one after the other takes two hours.
run() { (out=$(ROBO=${2:-robo.json} "$here/robo.sh" "$apk" "$1" "$3"); echo "== $1 $3 ${2:-robo.json}"; echo "$out") & }
run antichat-device-tests "" a15:34
run antichat-device-tests robo-pages.json a15:34
run antichat-device-tests "" shiba:34
run antichat-device-tests robo-owner.json a15:34
run antichat-device-tests-2 robo-pages.json shiba:34
run antichat-device-tests-2 "" e1q:34
run antichat-device-tests-2 robo-pages.json e1q:34
run antichat-device-tests-2 robo-owner.json e1q:34
wait
