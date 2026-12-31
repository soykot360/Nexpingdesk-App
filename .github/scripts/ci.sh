#!/usr/bin/env bash
# The Linux jobs of .github/workflows/ci.yml. Each runs in a container of the pinned Rust image, inside the job's
# throwaway Docker-in-Docker sandbox (scripts/ci-dind.sh); the runner itself needs only bash, git and Docker.
#
#   ci.sh box checks|tests|package-linux|package-windows   start the container and run that job in it
#   ci.sh checks|tests|…                                             the job itself (in the container)
#
# Tools are pinned by version and SHA-256; the image and the Node.js, pnpm and nfpm versions come from docker/Dockerfile.
set -euo pipefail
cd "$(dirname "$0")/../.."

NEXTEST=0.9.154 NEXTEST_SHA=4168dffaa1d41dd9490c7027e4f59fe654d0a139cebcc96bf418d42c7c4b0e31
DENY=0.22.3 DENY_SHA=f035cdae94653ba549241b4ef9e442b35649e9f7f5c1ee462381571763a9ff8c
XWIN=0.25.0 XWIN_SHA=0f09f9df77889309550cf868f38172b3adc103f6509078c1130c145fc3016a85

pin() { sed -nE "s/^(ARG $1=|.*$1@)([^ ;]+).*/\2/p" docker/Dockerfile | head -n1; }

apt() {
  apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends "$@" >/dev/null
}

# tool URL SHA256 NAME: a pinned release archive's program NAME, into /usr/local/bin
tool() {
  local dir
  dir="$(mktemp -d)"
  RUNNER_TEMP="$dir" .github/scripts/ghdl.sh "$dir/a.tar.gz" "$1"
  echo "$2  $dir/a.tar.gz" | sha256sum -c -
  tar -xzf "$dir/a.tar.gz" -C "$dir"
  install -m 755 "$(find "$dir" -type f -name "$3" | head -n1)" "/usr/local/bin/$3"
  rm -rf "$dir"
}

node_pnpm() {
  local arch base file dir
  case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) echo "unsupported CPU" >&2; exit 1 ;; esac
  base="https://nodejs.org/dist/latest-v$(pin NODE_MAJOR).x"
  dir="$(mktemp -d)"
  curl --retry 10 --retry-all-errors -fsSL "$base/SHASUMS256.txt" -o "$dir/sums"
  file="$(grep -o "node-v[0-9.]*-linux-$arch.tar.xz" "$dir/sums" | head -n1)"
  curl --retry 10 --retry-all-errors -fsSL "$base/$file" -o "$dir/$file"
  (cd "$dir" && grep " $file\$" sums | sha256sum -c -)
  tar -xJf "$dir/$file" -C /usr/local --strip-components=1 --no-same-owner
  rm -rf "$dir"
  npm install -g --silent "pnpm@$(pin pnpm)"
}

desktop_libs() { apt libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev xz-utils "$@"; }

# Signing keys arrive base64-encoded in the environment and leave with the container.
key_file() { # VALUE FILE
  (umask 077; printf '%s' "$1" | base64 -d > "$2")
}

case "${1:-}" in
  box)
    shift
    if [ "$1" = checks ]; then
      # Rules, limits and image: scripts/tool-versions.env. Any finding fails; a false alarm gets "nosemgrep: rule -- why".
      # shellcheck source=/dev/null
      . scripts/tool-versions.env
      # shellcheck disable=SC2086 # a list of options
      docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e SEMGREP_RULES="$SEMGREP_RULES" -v "$PWD:/src:ro" -w /src "$SEMGREP_IMAGE" \
        semgrep scan $SEMGREP_FLAGS --error --quiet --text
    fi
    image="$(sed -n 's/^FROM \(rust:[^ ]*\).*/\1/p' docker/Dockerfile)"
    device=()
    # Keyboard and mouse injection through uinput, where the runner has it.
    if [ "$1" = tests ] && [ -e /dev/uinput ]; then device=(--device /dev/uinput); fi
    exec docker run --rm "${device[@]}" -v "$PWD:/src" -w /src \
      -e CARGO_TERM_COLOR=always -e CARGO_INCREMENTAL=0 -e CARGO_PROFILE_DEV_DEBUG=0 -e CARGO_PROFILE_TEST_DEBUG=0 \
      -e GITHUB_REPOSITORY -e NEXPINGDESK_VERSION -e WIN_PFX_BASE64 -e SIGN_PASSWORD \
      "$image" bash .github/scripts/ci.sh "$@"
    ;;

  checks)
    if [ -n "${NEXPINGDESK_VERSION:-}" ]; then
      # A tag is refused before anything is built when the sources or the changelog name another version.
      grep -qx "version = \"$NEXPINGDESK_VERSION\"" Cargo.toml || { echo "::error::Cargo.toml is not version $NEXPINGDESK_VERSION"; exit 1; }
      .github/scripts/notes.sh "$NEXPINGDESK_VERSION" >/dev/null
    fi
    rustup component add rustfmt clippy
    cargo fmt --all -- --check
    tool "https://github.com/EmbarkStudios/cargo-deny/releases/download/$DENY/cargo-deny-$DENY-x86_64-unknown-linux-musl.tar.gz" "$DENY_SHA" cargo-deny
    cargo deny --locked check
    desktop_libs
    node_pnpm
    (cd app/ui && pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm build)
    cargo clippy --workspace --all-targets --locked -- -D warnings
    ;;

  tests)
    desktop_libs xvfb x11-xserver-utils procps
    node_pnpm
    (cd app/ui && pnpm install --frozen-lockfile && pnpm build)
    tool "https://github.com/nextest-rs/nextest/releases/download/cargo-nextest-$NEXTEST/cargo-nextest-$NEXTEST-x86_64-unknown-linux-gnu.tar.gz" "$NEXTEST_SHA" cargo-nextest
    cargo nextest run --workspace --locked --no-fail-fast
    cargo build -p nexpingdesk-app --locked
    # Real agents: connect, client restarts, self-test.
    Xvfb :99 -screen 0 1920x1080x24 -nolisten tcp >/dev/null 2>&1 &
    sleep 1
    DISPLAY=:99 bash scripts/os-smoke.sh target/debug/nexpingdesk
    ;;

  package-linux)
    desktop_libs
    node_pnpm
    case "$(uname -m)" in x86_64) a=x86_64 sum=NFPM_SHA256_X86_64 ;; *) a=arm64 sum=NFPM_SHA256_ARM64 ;; esac
    v="$(pin NFPM_VERSION)"
    tool "https://github.com/goreleaser/nfpm/releases/download/v$v/nfpm_${v}_Linux_$a.tar.gz" "$(pin "$sum")" nfpm
    cargo xtask package linux
    ;;

  package-windows)
    apt clang lld llvm nsis osslsigncode xz-utils
    # The versioned names Debian ships, under the names our tools call.
    for t in lld-link llvm-rc llvm-lib llvm-ar; do
      command -v "$t" >/dev/null || ln -s "$(find /usr/bin -name "$t-*" | sort -V | tail -n1)" "/usr/local/bin/$t"
    done
    install -m 755 docker/bin/nd-* /usr/local/bin/
    node_pnpm
    rustup target add x86_64-pc-windows-msvc
    tool "https://github.com/rust-cross/cargo-xwin/releases/download/v$XWIN/cargo-xwin-v$XWIN.x86_64-unknown-linux-musl.tar.gz" "$XWIN_SHA" cargo-xwin
    export XWIN_ACCEPT_LICENSE=1 XWIN_CROSS_COMPILER=clang
    if [ -n "${WIN_PFX_BASE64:-}" ]; then
      key_file "$WIN_PFX_BASE64" /tmp/win.pfx
      export NEXPINGDESK_WIN_PFX=/tmp/win.pfx NEXPINGDESK_WIN_PFX_PASSWORD="$SIGN_PASSWORD"
    else
      echo "::notice::No NEXPINGDESK_WIN_PFX_BASE64 secret: Windows files are unsigned."
    fi
    cargo xtask package windows
    ;;

  *) echo "usage: $0 [box] checks|tests|package-linux|package-windows" >&2; exit 2 ;;
esac
