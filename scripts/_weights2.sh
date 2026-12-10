#!/bin/bash
# 2026-12-10 (the user: "Czy 35/30/16/19 to najlepsze możliwe przeliczniki?"): the weights audit again on today's engine —
# each multiplier x0.8 / x1.25 around its default, all judges (series, SRS, prior, fives, pairs).
cd "$(dirname "$0")/.."
declare -A D=([W_TAL]=1.5 [W_BENCH]=1 [W_FIT]=0.25 [W_OFF]=2.25 [W_DEF]=0.75)
args=("X=0")
for k in W_TAL W_BENCH W_FIT W_OFF W_DEF; do for m in 0.8 1.25; do args+=("$k=$(python3 -c "print(round(${D[$k]}*$m,4))")"); done; done
bash scripts/_pogrid.sh "${args[@]}"
