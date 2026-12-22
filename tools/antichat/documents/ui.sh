#!/bin/zsh
# Use the app like a person: ui.sh ask "text" | shot name | flow file
U=${ANTICHAT_DEVICE:-023F13AE-9199-447D-A390-7CDF225FE4A3}; APP=${ANTICHAT_APP:-ai.antichat.mobile.dev}
O=${ANTICHAT_SHOTS:-${0:A:h}/.cache/shots}; mkdir -p $O; H=${0:A:h}
source $H/../../android-env.sh
export MAESTRO_CLI_NO_ANALYTICS=1
shot() { case $U in emulator*) adb -s $U exec-out screencap -p > $O/$1.png;; *) xcrun simctl io $U screenshot $O/$1.png >/dev/null 2>&1;; esac; sips -Z 1000 $O/$1.png >/dev/null; echo $O/$1.png; }
case $1 in
  ask) maestro --device $U test -e APP=$APP -e "TEXT=$2" $H/flows/ask.yaml 2>&1 | grep -iE "fail|error|not found" ;;
  attach) maestro --device $U test -e APP=$APP -e "NAME=$2" $H/flows/attach$([[ $U == emulator* ]] && echo -android).yaml 2>&1 | grep -iE "failed|error" | tail -5 ;;
  shot) shot $2 ;;
  pair) P=$2; shift 2; A=(); for n in $@; do A+=(-i $O/$n.png); done; ffmpeg -v error -y $A -filter_complex hstack=inputs=$# $O/$P.png; echo $O/$P.png ;;
  flow) maestro --device $U test -e APP=$APP $2 2>&1 | grep -E "FAILED|✅|❌|rror" | tail -8 ;;
esac
