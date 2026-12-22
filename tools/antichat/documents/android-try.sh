#!/bin/zsh
# Build this branch for Android, forget crash records, then run requests:
# android-try.sh "file|question|seconds|shot" …   (file may be empty)
cd ${0:A:h}/../../..; source tools/android-env.sh; export ANTICHAT_DEVICE=${ANTICHAT_DEVICE:-emulator-5584} ANTICHAT_APP=ai.antichat.app.dev
U=tools/antichat/documents/ui.sh; N=tools/antichat/documents/flows/new-android.yaml; S=()
[[ -z $NOBUILD ]] && { (git checkout -q --detach files/documents) && tools/antichat/documents/android-dev.sh $ANTICHAT_DEVICE; }
tools/antichat/documents/uncrash-android.sh $ANTICHAT_DEVICE >/dev/null
for t in "$@"; do p=("${(@s:|:)t}"); $U flow $N; [[ -n $p[1] ]] && $U attach $p[1]; [[ -n $p[2] ]] && $U ask "$p[2]"; sleep $p[3]; $U shot $p[4] >/dev/null; S+=($p[4]); done
$U pair try $S
