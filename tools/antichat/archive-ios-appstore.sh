#!/bin/bash
# Archive of the App Store build: scheme AntiChat, configuration AppStore
# (ai.antichat.app, "AntiChat", 1.0.0 (6)). Incremental, never cleans; not
# exported or uploaded. -> ios/build/AntiChat.xcarchive
#
# By default it signs for development with the team's wildcard profile and
# without the memory entitlements (proves the archive builds, nothing is
# registered with Apple). ANTICHAT_STORE_SIGNING=1 uses the real entitlements
# and automatic provisioning: needs the App ID ai.antichat.app with the
# Increased Memory Limit and Extended Virtual Addressing capabilities, and the
# team's Apple ID in Xcode, or an App Store Connect API key via
# ASC_KEY_PATH / ASC_KEY_ID / ASC_ISSUER_ID (passed to -authenticationKey*).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
ARGS=(-destination 'generic/platform=iOS')
if [ -n "${ANTICHAT_STORE_SIGNING:-}" ]; then
  ARGS+=(-allowProvisioningUpdates)
  if [ -n "${ASC_KEY_PATH:-}" ]; then
    ARGS+=(-authenticationKeyPath "$ASC_KEY_PATH" -authenticationKeyID "$ASC_KEY_ID"
      -authenticationKeyIssuerID "$ASC_ISSUER_ID")
  fi
else
  ARGS+=(ANTICHAT_ENTITLEMENTS=AntiChat/AntiChatDevBaseline.entitlements)
fi
LOG="$ROOT/ios/build/antichat-appstore-archive.log"
mkdir -p "$ROOT/ios/build"
cd "$ROOT/ios"
if SKIP_BUNDLING_METRO_IP=1 xcodebuild \
  -workspace PocketPal.xcworkspace -scheme AntiChat -configuration AppStore \
  -derivedDataPath build "${ARGS[@]}" \
  -archivePath build/AntiChat.xcarchive archive >"$LOG" 2>&1; then
  echo "archive ok: ios/build/AntiChat.xcarchive"
else
  grep -E "^/.*: (fatal )?error:|^error:|: error: |requires a provisioning|No profiles|No Account|errSec" "$LOG" | cut -c1-400 | sort -u | head -20 >&2
  echo "archive failed; log: $LOG" >&2
  exit 1
fi
