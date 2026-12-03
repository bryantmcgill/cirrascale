#!/bin/bash
set -euo pipefail

installer_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
release='https://github.com/musistudio/claude-code-router/releases/download/v3.1.6'
app_name='Claude Code Router.app'
version='3.1.6'

if [[ "$(uname -s)" != Darwin ]]; then
  echo 'Use install-windows.ps1 on Windows.' >&2
  exit 1
fi

if [[ ! -x /Applications/Claude.app/Contents/MacOS/Claude &&
      ! -x "$HOME/Applications/Claude.app/Contents/MacOS/Claude" ]]; then
  echo 'Install Claude Desktop from https://claude.com/download and rerun this installer.' >&2
  exit 1
fi

if /usr/sbin/lsof -nP -iTCP:3456 -sTCP:LISTEN >/dev/null 2>&1; then
  echo 'Quit Claude Code Router and any gateway on port 3456, then rerun.' >&2
  exit 1
fi

case "$(uname -m)" in
  arm64)
    asset='Claude-Code-Router_3.1.6-mac-Apple-Silicon-arm64.zip'
    digest='91859b5cabdbfe95732b01c98a3a35d9b0e1c6ec69318e86ad78c3eb7fe32316'
    ;;
  x86_64)
    if [[ "$(/usr/sbin/sysctl -in sysctl.proc_translated 2>/dev/null || true)" == 1 ]]; then
      echo 'Open a native Apple Silicon terminal and rerun this installer.' >&2
      exit 1
    fi
    asset='Claude-Code-Router_3.1.6-mac-Intel-x64.zip'
    digest='cbf8c243e4eab65e69cf2b86cdd5cfdf0de61e1696fcdc674345356cc581b0d7'
    ;;
  *) echo 'This macOS architecture is unsupported.' >&2; exit 1 ;;
esac

ccr_app="$HOME/Applications/$app_name"
if [[ -d "/Applications/$app_name" ]]; then ccr_app="/Applications/$app_name"; fi

if [[ ! -d "$ccr_app" ]]; then
  stage="$(mktemp -d "${TMPDIR:-/tmp}/cirrascale-ccr.XXXXXXXX")"
  trap 'if [[ -n "${stage:-}" && -d "$stage" && "${stage##*/}" == cirrascale-ccr.* ]]; then /bin/rm -rf -- "$stage"; fi' EXIT
  echo "Downloading CCR $version from its official release..."
  /usr/bin/curl -fLsS --proto '=https' --proto-redir '=https' --retry 2 --max-time 180 \
    "$release/$asset" -o "$stage/ccr.zip"
  printf '%s  %s\n' "$digest" "$stage/ccr.zip" | /usr/bin/shasum -a 256 -c -
  /usr/bin/ditto -x -k "$stage/ccr.zip" "$stage"
  /usr/bin/codesign --verify --deep --strict "$stage/$app_name"
  mkdir -p "$HOME/Applications"
  /bin/mv -n "$stage/$app_name" "$ccr_app"
fi

installed="$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$ccr_app/Contents/Info.plist")"
if [[ "$installed" != "$version" ]]; then
  echo "Found CCR $installed at $ccr_app. Install the $version release and rerun." >&2
  exit 1
fi

ccr="$ccr_app/Contents/MacOS/Claude Code Router"
echo 'Quit Claude Desktop before continuing. The installer will send two short test prompts.'
IFS= read -r -s -p 'Enter your Cirrascale Cosmo API key: ' cosmo_key </dev/tty
printf '\n'
printf '%s\n' "$cosmo_key" | ELECTRON_RUN_AS_NODE=1 "$ccr" "$installer_dir/configure.cjs" "$ccr"
unset cosmo_key
/usr/bin/open -a "$ccr_app"
echo 'In CCR, open Agent Profiles and click Start App on Claude Cosmo. In a new Code session, /context should show 1M.'
