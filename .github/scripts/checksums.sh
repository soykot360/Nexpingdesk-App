#!/usr/bin/env bash
# Completes output-build/ for publishing (job "publish" of ci.yml, in its sandbox): latest.json with a signature per
# package (releases only: the feed of the app's updater, app/src/updates.rs), SHA256SUMS and its signature.
# Plain tools on purpose: the key of every installed copy's updates never meets a dependency's build code.
# MINISIGN_KEY_BASE64: the key (forks have none: no signature); NEXPINGDESK_VERSION: set for a release.
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077
key="$(mktemp)" sig="$(mktemp)"
trap 'rm -f "$key" "$sig"' EXIT
printf '%s' "${MINISIGN_KEY_BASE64:-}" | base64 -d > "$key"
unset MINISIGN_KEY_BASE64
umask 022

cp signing/*.cer signing/minisign.pub output-build/

if [ -n "${NEXPINGDESK_VERSION:-}" ]; then
  v="$NEXPINGDESK_VERSION"
  [ -s "$key" ] || { echo "::error::a release needs the minisign key"; exit 1; }
  [ "$(jq -r .plugins.updater.pubkey app/tauri.conf.json)" = "$(base64 -w0 signing/minisign.pub)" ] ||
    { echo "::error::the updater key in app/tauri.conf.json is not signing/minisign.pub"; exit 1; }
  platforms='{}'
  # The name app/src/updates.rs asks for (system, processor, how the copy was installed), and its file.
  while read -r target suffix; do
    name="Nexpingdesk_${v}_$suffix"
    # The app refuses a package whose signed comment names another version.
    minisign -S -s "$key" -x "$sig" -m "output-build/$name" -t "file:$name"$'\t'"version:$v" < /dev/null
    # The key that signs must be the one the app trusts, or nobody could update.
    minisign -V -q -p signing/minisign.pub -x "$sig" -m "output-build/$name"
    platforms="$(jq --arg t "$target" --arg s "$(base64 -w0 "$sig")" \
      --arg u "https://github.com/$GITHUB_REPOSITORY/releases/download/v$v/$name" \
      '.[$t] = { url: $u, signature: $s }' <<< "$platforms")"
  done <<'END'
macos-aarch64-app macos-arm64.app.tar.gz
windows-x86_64-setup windows-x64-setup.exe
windows-x86_64-portable windows-x64-portable.zip
linux-x86_64-deb linux-x64.deb
linux-x86_64-rpm linux-x64.rpm
linux-x86_64-tar linux-x64.tar.gz
linux-aarch64-deb linux-arm64.deb
linux-aarch64-rpm linux-arm64.rpm
linux-aarch64-tar linux-arm64.tar.gz
END
  jq -n --arg v "$v" --arg n "$(.github/scripts/notes.sh "$v")" --argjson p "$platforms" \
    '{ version: $v, notes: $n, platforms: $p }' > output-build/latest.json
fi

cd output-build
find . -maxdepth 1 -type f ! -name '.*' ! -name 'SHA256SUMS*' -printf '%f\n' | LC_ALL=C sort | xargs -d '\n' sha256sum > ../SHA256SUMS
mv ../SHA256SUMS .
if [ -s "$key" ]; then
  minisign -S -s "$key" -m SHA256SUMS -t "Nexpingdesk release checksums" < /dev/null
  minisign -V -q -p minisign.pub -m SHA256SUMS
fi
ls -la
