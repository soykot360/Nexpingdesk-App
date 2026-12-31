#!/usr/bin/env bash
# Publishes output-build/ (job "publish" of ci.yml, in its sandbox): a v* tag becomes a release with the changelog's
# notes, main replaces the Nightly pre-release. Needs GH_TOKEN, GH_REPO, IS_TAG and PRIVATE.
set -euo pipefail
verify="\`minisign -Vm SHA256SUMS -p minisign.pub\`"
if [ "$PRIVATE" != true ]; then verify="\`gh attestation verify <file> --repo $GITHUB_REPOSITORY\` and $verify"; fi

if [ "$IS_TAG" = true ]; then
  .github/scripts/notes.sh "${GITHUB_REF_NAME#v}" > /tmp/notes.md
  printf '\nVerify a download: %s.\n' "$verify" >> /tmp/notes.md
  # The app's updater reads the latest release: a draft until every file is up, and a version like 1.0.0-rc.1
  # is never "latest", so it is offered to nobody.
  kind=(--latest)
  case "$GITHUB_REF_NAME" in *-*) kind=(--prerelease --latest=false) ;; esac
  gh release create "$GITHUB_REF_NAME" output-build/* --draft --title "Nexpingdesk $GITHUB_REF_NAME" --notes-file /tmp/notes.md --verify-tag
  gh release edit "$GITHUB_REF_NAME" --draft=false "${kind[@]}"
  exit
fi

# GITHUB_TOKEN gets a 403 tagging a commit whose workflow files differ from main,
# and auto-merged PRs start no run to cancel this one: keep Nightly, rebuild from main.
if [ "$(gh api "repos/$GITHUB_REPOSITORY/commits/main" --jq .sha)" != "$GITHUB_SHA" ]; then
  echo "::notice::main moved past ${GITHUB_SHA::7}: keeping Nightly and rebuilding from main."
  gh workflow run ci.yml --ref main
  exit
fi
gh release delete nightly --yes --cleanup-tag 2>/dev/null || true
gh release create nightly output-build/* --prerelease --target "$GITHUB_SHA" --title "Nightly" \
  --notes "Latest build of main (${GITHUB_SHA::7}): macOS Apple Silicon, Windows x64 (installer, offline installer, portable), Linux x64 and ARM64. Verify: $verify."
