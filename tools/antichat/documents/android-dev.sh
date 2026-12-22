#!/bin/zsh
# Build the Android debug app from the main checkout (its native build is warm)
# and put it on the emulator: android-dev.sh [emulator-5584]
B=${0:A:h}/../../..; source ${0:A:h}/../../android-env.sh
(cd $B && tools/antichat/build-android-debug.sh) && adb -s ${1:-emulator-5584} install -r $B/android/app/build/outputs/apk/prod/debug/app-prod-debug.apk | tail -1
