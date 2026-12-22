#!/bin/sh
# AntiChat active users (owner only). usage-stats.sh [test]
# Same numbers in a browser: <worker address>/stats?token=$(cat ~/.config/antichat/usage-stats-token)
cd "$(dirname "$0")/usage-worker" || exit 1
t=0; [ "$1" = test ] && t=1
q() { npx wrangler d1 execute antichat-usage --remote --json --command "$1" 2>/dev/null | python3 -c '
import json,sys
rows=json.load(sys.stdin)[0]["results"]
if rows:
  print("  "+"  ".join(rows[0]))
  for r in rows: print("  "+"  ".join(str(v) for v in r.values()))
else: print("  (none)")'; }
echo "DAU / WAU / MAU (UTC days):"
q "SELECT (SELECT COUNT(DISTINCT id) FROM active WHERE test=$t AND day=date('now')) AS dau, (SELECT COUNT(DISTINCT id) FROM active WHERE test=$t AND day>=date('now','-6 days')) AS wau, (SELECT COUNT(DISTINCT id) FROM active WHERE test=$t AND day>=date('now','-29 days')) AS mau, (SELECT COUNT(*) FROM installs WHERE test=$t) AS installs"
echo "Per day (30 days):"
q "SELECT a.day, COUNT(*) AS active, (SELECT COUNT(*) FROM installs i WHERE i.test=$t AND i.first_day=a.day) AS new FROM active a WHERE a.test=$t AND a.day>=date('now','-29 days') GROUP BY a.day ORDER BY a.day DESC"
echo "By edition, platform, version (7 days):"
q "SELECT edition, platform, version, COUNT(DISTINCT id) AS users FROM active WHERE test=$t AND day>=date('now','-6 days') GROUP BY 1,2,3 ORDER BY users DESC"
