#!/usr/bin/env bash
# notes.sh VERSION: that version's section of CHANGELOG.md, without its heading; fails when there is none.
set -euo pipefail
awk -v h="## [$1]" 'index($0, h) == 1 { on = 1; next } on && /^## \[/ { exit } on' "$(dirname "$0")/../../CHANGELOG.md" |
  sed -e '/./,$!d' | grep . -B1 --no-group-separator || { echo "::error::CHANGELOG.md has no notes for $1" >&2; exit 1; }
