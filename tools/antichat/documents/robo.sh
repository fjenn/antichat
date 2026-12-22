#!/bin/bash
# The app used by hand on a lab phone: robo.sh <apk> <project> model:version
# Taps through robo.json (ROBO=robo-pages.json: web pages and previews) (first start, attach, ask, open) and records a video.
set -u
here=$(cd "$(dirname "$0")" && pwd)
files=${ANTICHAT_ROBO_FILES:-$here/.cache/robo}
# The model files, uploaded once to each project's lab bucket (from
# ~/antichat-mobile/models): the phone gets them with the test files instead
# of downloading them. ROBO_MODELS=0 tests the real download.
case $2 in
  antichat-device-tests) bucket=gs://test-lab-phi33cbcq54jw-mip5v1uykavi4/models ;;
  *) bucket=gs://test-lab-h3nxvjpswp1w2-h6prs0619qdcz/models ;;
esac
# "apk/<name>.apk": an APK already in the project's lab bucket (saves the
# 240 MB upload per test).
app=$1; case $app in apk/*) app=${bucket%/models}/$app ;; esac
models=""
[ "${ROBO_MODELS:-1}" = 0 ] || for m in LFM3-1.7B-Q4_K_M.gguf gemma-4-E2B-it-qat-UD-Q4_K_XL.gguf mmproj-F16.gguf; do
  models="$models,/data/local/tmp/antichat-models/$m=$bucket/$m"
done
gcloud firebase test android run --project "$2" --type robo --app "$app" \
  --robo-script "$here/${ROBO:-robo.json}" --timeout 45m --async \
  --other-files "/sdcard/Download/cv.docx=$files/cv.docx,/sdcard/Download/receipt.png=$files/receipt.png,/sdcard/Download/expenses.csv=$files/expenses.csv,/sdcard/Download/form.pdf=$files/form.pdf,/sdcard/Download/awide.xlsx=$files/awide.xlsx,/sdcard/Download/areadme.md=$files/areadme.md,/sdcard/Download/anote.txt=$files/anote.txt,/sdcard/Download/bakery.html=$files/bakery.html,/sdcard/Download/pitch.pptx=$files/pitch.pptx$models" \
  --device "model=${3%%:*},version=${3##*:},locale=en,orientation=portrait" 2>&1 |
  grep -E "created in|rror|Reason|bucket at"
