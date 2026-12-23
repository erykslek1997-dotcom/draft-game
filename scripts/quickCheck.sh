#!/bin/bash
# 2026-12-09 (the user: "szybsze testy na przyszłość"): a check sized to the change, before a deploy.
#   bash scripts/quickCheck.sh ui      — types, build, AI pick regression (UI, or engine code behind a knob that is off)
#   bash scripts/quickCheck.sh engine  — ui + the fast engine tests, in parallel, + the judges on every third season
# The full suite still runs hourly from main (verify-daily.yml).
set -u
cd "$(dirname "$0")/.."
export PATH="$PWD/node_modules/.bin:$PATH"
mode="${1:-ui}"
log=$(mktemp -d)
fail=0
run() { local name=$1; shift; if "$@" > "$log/$name.log" 2>&1; then echo "ok   $name"; else echo "FAIL $name (log: $log/$name.log)"; tail -5 "$log/$name.log"; return 1; fi; }
start=$(date +%s)
run types tsc --noEmit -p tsconfig.app.json &
p1=$!
run build vite build --logLevel error &
p2=$!
run aiPicks tsx scripts/testAiPickRegression.ts &
p3=$!
pids="$p1 $p2 $p3"
if [ "$mode" = engine ]; then
  for t in testDraftRules testRotationInvariants testRotationEditable testScoringLogic testFit testDailyDraft testMultiplayerAllTime testDefensiveHuntability testSeasonSimulation; do
    run "$t" tsx "scripts/$t.ts" &
    pids="$pids $!"
  done
  if [ -f scripts/_mu.ts ]; then
    run judges bash -c 'JUDGE_QUICK=1 tsx scripts/_mu.ts --quick | grep -m1 "playoff teams"; tsx scripts/_targetFives.ts | tail -1; tsx scripts/_topcheck.ts | tail -1' &
    pids="$pids $!"
  fi
fi
for p in $pids; do wait "$p" || fail=1; done
[ "$mode" = engine ] && [ -f "$log/judges.log" ] && cat "$log/judges.log"
echo "quickCheck $mode: $([ $fail = 0 ] && echo PASS || echo FAIL) in $(( $(date +%s) - start ))s"
exit $fail
