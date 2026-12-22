#!/bin/zsh
# Forget the crash records my force-stops left: uncrash-android.sh [emulator-5584] [app id]
source ${0:A:h}/../../android-env.sh; D=${1:-emulator-5584}; A=${2:-ai.antichat.app.dev}; T=$(mktemp -d)
adb -s $D shell am force-stop $A; adb -s $D shell "run-as $A rm -f databases/RKStorage-journal"
adb -s $D exec-out run-as $A cat databases/RKStorage > $T/rk
sqlite3 $T/rk "delete from catalystLocalStorage where key like 'antichat.models.load.%' or key='antichat.models.history'"
adb -s $D push $T/rk /data/local/tmp/rk >/dev/null; adb -s $D shell "chmod 644 /data/local/tmp/rk; run-as $A cp /data/local/tmp/rk databases/RKStorage; rm /data/local/tmp/rk"; rm -r $T
