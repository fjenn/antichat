#!/bin/bash
# TEST BRANCH ONLY. run.sh <android|ios> <device> <app id>
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$HERE/../../.." && pwd)"
PLATFORM=$1 DEVICE=$2 APP=$3
OUT="$ROOT/device-checks-$PLATFORM"; mkdir -p "$OUT/shots"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=300000
if [ "$PLATFORM" = android ]; then
  export MAESTRO_OPTS=-Xmx1g
  (while sleep 20; do echo "HOST $(date +%T) $(free -m | awk '/Mem/{print "free",$7}') $(df -m / | awk 'NR==2{print "disk",$4}') $(ps -C qemu-system-x86_64-headless,qemu-system-x86_64 -o rss= | head -1)"; done > "$OUT/host.log") & HOSTPID=$!
  adb logcat -c; adb logcat -v time > "$OUT/device.log" & LOGPID=$!
else
  xcrun simctl spawn "$DEVICE" log stream --style compact --predicate 'process == "PocketPal"' > "$OUT/device.log" & LOGPID=$!
fi
FAILED=0 SMALL=no
limit() { perl -e 'my $s = shift; my $p = fork; if (!$p) { setpgrp(0, 0); exec @ARGV } $SIG{ALRM} = sub { print "TOO LONG\n"; kill "TERM", -$p; exit 124 }; alarm $s; waitpid $p, 0; exit($? >> 8 || ($? ? 1 : 0))' "$@"; }
pictures() { # small pictures in the log itself: the artifacts cannot be opened from everywhere
  echo "::group::pictures $1"
  for f in "$OUT"/shots/"$1"-*.png; do
    [ -f "$f" ] || continue
    if [ "$PLATFORM" = ios ]; then sips -Z 900 -s format jpeg -s formatOptions 45 "$f" --out /tmp/p.jpg >/dev/null 2>&1
    else convert "$f" -resize 420x -quality 45 /tmp/p.jpg; fi
    echo "PICTURE $(basename "$f" .png | tr ' ' '_') $(base64 < /tmp/p.jpg | tr -d '\n')"
  done
  echo "::endgroup::"
}
check() { # name file backend rate
  echo "::group::$1"
  if limit 1200 maestro --device "$DEVICE" test -e APP_ID="$APP" -e METRO=127.0.0.1:1 -e BACKEND="$3" -e RATE="$4" -e SMALL="$SMALL" -e KIND="${KIND:-file}" \
      --debug-output "$OUT/$1" "$2"; then R=PASS; else R=FAIL; FAILED=1; fi
  echo "::endgroup::"
  echo "RESULT $PLATFORM $1 $R" | tee -a "$OUT/results.txt"
  find "$OUT/$1" -name '*.png' | while read -r f; do cp "$f" "$OUT/shots/$1-$(basename "$f")"; done
  pictures "$1"
}
F="$HERE/flows"; E="$ROOT/e2e/antichat/flows"
# The idle button is "disabled" now that hands-free is off; the old flows still say "voice".
for f in "$E"/chat-*.yaml; do sed 's/id: composer-voice/id: composer-(voice|disabled)/' "$f" > /tmp/flow.yaml && cp /tmp/flow.yaml "$f"; done
if [ "$PLATFORM" = android ]; then # sometimes the emulator starts without a network
  for try in 1 2 3 4 5 6; do
    adb shell dumpsys connectivity | grep -q 'WIFI.*VALIDATED' && break
    echo "waiting for the network"; [ $try = 3 ] && adb shell 'svc wifi disable; sleep 3; svc wifi enable'; sleep 15
  done
fi
if [ "$PLATFORM" = ios ]; then
  xcrun simctl addmedia "$DEVICE" "$HERE/gate-note.png"
  xcrun simctl launch "$DEVICE" com.apple.DocumentsApp; sleep 25; xcrun simctl terminate "$DEVICE" com.apple.DocumentsApp
  for d in "$HOME/Library/Developer/CoreSimulator/Devices/$DEVICE/data/Containers/Shared/AppGroup"/*/; do
    if plutil -p "$d/.com.apple.mobile_container_manager.metadata.plist" | grep -q FileProvider.LocalStorage; then
      mkdir -p "$d/File Provider Storage"; echo 'The gate code is 4417. Ask for Marta at the desk.' > "$d/File Provider Storage/gate-note.txt"; echo "note put in $d"
    fi
  done
fi
if [ "$PLATFORM" = ios ]; then # a Mac that just started a simulator is busy for minutes; taps get lost
  for try in $(seq 1 20); do sysctl -n vm.loadavg; [ "$(sysctl -n vm.loadavg | awk '{print ($2 < 6)}')" = 1 ] && break; sleep 15; done
fi
for name in ${CHECKS:-first-run failed-send relaunch}; do
  [ "$name" = none ] && break
  check "$name" "$F/$name.yaml" real 60
  if [ "$name" = first-run ] && [ $FAILED = 1 ]; then FAILED=0; check first-run "$F/$name.yaml" real 60; fi
  if [ "$name" = first-run ] && [ $FAILED = 1 ]; then echo "no first run, nothing else can work"; FAKE_CHECKS=none; break; fi
done
SMALL=no
for name in ${FAKE_CHECKS:-fake-setup chat-send chat-actions chat-composer}; do
  [ "$name" = none ] && break
  RATE=60; [ "$name" = chat-send ] && RATE=4
  if [ "$PLATFORM" = android ]; then # a release build takes the backend at its next start
    adb shell am start -W -a android.intent.action.VIEW -d "'pocketpal://hub/dev/backend/fake?rate=$RATE'" "$APP" >/dev/null; sleep 15
    adb shell am force-stop "$APP"
  fi
  flow="$F/$name.yaml"; [ -f "$flow" ] || flow="$E/$name.yaml"
  check "$name" "$flow" fake $RATE
done
kill $LOGPID ${HOSTPID:-} 2>/dev/null
find /tmp -maxdepth 4 -iname "*crash*" 2>/dev/null | head; ls -la /tmp | head -30
if [ "$PLATFORM" = android ]; then
  echo "== the machine"; tail -40 "$OUT/host.log"; sudo dmesg | grep -iE 'oom|killed|segfault|trap' | tail
  echo "== last device lines"; tail -25 "$OUT/device.log" | cut -c1-220
fi
echo "== from the app"; grep -o 'ANTICHAT_CHECK.*' "$OUT/device.log" | sort -u
echo "== crashes"; grep -E "FATAL EXCEPTION|Fatal signal|ANR in $APP|Terminating app due to uncaught" -A12 "$OUT/device.log" | head -60
echo "== results"; cat "$OUT/results.txt"
exit $FAILED
