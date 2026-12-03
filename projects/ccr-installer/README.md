# Cosmo Crab Router (CCR)

<img src="assets/cosmo-crab.png" alt="Cosmo Crab, a pixel-art cloud crab with a galaxy swirl on its shell" width="192" align="right">

An unofficial installer that connects Claude Desktop to Cirrascale Cosmo through Claude Code Router.

Install Claude Desktop, run the macOS or Windows setup, and enter your Cosmo API key locally. The installer configures a dedicated **Claude Cosmo** profile in Claude Code Router (CCR) and sets Claude Desktop to prefer the 1M-token context window. Standalone Codex keeps its OpenAI settings.

The installer reproduces the same routing and model settings on another machine, which is useful for long coding sessions and large repositories. Setup verifies the route and the 1M model before reporting success. In a fresh Code session, `/context` shows the window Claude Desktop actually selected.

## Install

**CCR already installed on Windows?** The [Windows setup guide](docs/windows-manual-setup.md) covers [provider import](docs/windows-manual-setup.md#import-the-provider), manual setup, and [gateway troubleshooting](docs/windows-manual-setup.md#if-claude-requests-are-missing-from-ccr-logs).

You need an authorized Cirrascale Cosmo API key. Install Claude Desktop first, then fully quit Claude Desktop and any running CCR instance. [Claude Desktop download](https://claude.com/download)

Choose the **macOS** archive for Apple Silicon or Intel, or the **Windows** archive for Windows x64. Open the extracted folder and run `install-macos.command` on macOS or `install-windows.cmd` on Windows. The Windows installer may show a CCR installation wizard. Leave CCR closed after the wizard finishes. [Installer release and SHA-256 checksums](https://github.com/bryantmcgill/cirrascale/releases/tag/ccr-installer-v0.1.2)

You can also download and launch the installer from a terminal.

### macOS Terminal

```bash
stage="$(mktemp -d)"
curl -fsSL 'https://github.com/bryantmcgill/cirrascale/releases/download/ccr-installer-v0.1.2/ccr-installer-macos.zip' -o "$stage/ccr-installer-macos.zip" &&
  unzip -q "$stage/ccr-installer-macos.zip" -d "$stage" &&
  /bin/bash "$stage/ccr-installer/install-macos.command"
```

### Windows PowerShell

```powershell
$stage = Join-Path ([IO.Path]::GetTempPath()) ('cirrascale-ccr-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
$archive = Join-Path $stage 'ccr-installer-windows.zip'
Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/bryantmcgill/cirrascale/releases/download/ccr-installer-v0.1.2/ccr-installer-windows.zip' -OutFile $archive -ErrorAction Stop
Expand-Archive -LiteralPath $archive -DestinationPath $stage -ErrorAction Stop
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $stage 'ccr-installer\install-windows.ps1')
```

After the installer opens CCR, go to **Agent Profiles → Claude Cosmo → Start App**. Start a new **Code** session, send a short prompt, and run `/context`. It should display **1M**. Open Codex separately.

## How it works

Claude Desktop sends Anthropic Messages requests to CCR at `127.0.0.1:3456`. CCR translates those requests to OpenAI Chat Completions and sends them directly to `Cirrascale-AI` at `https://cosmo.cirrascale.ai/api`.

The setup verifies the CCR 3.1.6 download against the published checksum and uses its bundled runtime. It pins the context window at 1,000,000 tokens, checks the generated desktop model entry for `supports1m`, and enables `modelPrefer1mContext`. [CCR 3.1.6](https://github.com/musistudio/claude-code-router/releases/tag/v3.1.6) · [Claude Desktop 1M setting](https://claude.com/docs/third-party/claude-desktop/configuration#modelprefer1mcontext)

Before reporting success, setup verifies the key with Cirrascale, checks that CCR advertises the `[1m]` model, and sends a second short prompt through CCR’s Claude Messages endpoint.

Both requests may count against your Cirrascale quota. The key is entered locally and saved as the CCR provider credential. GitHub receives no key. Installation success requires an available Cirrascale endpoint, an authorized key, and desktop software permitted by your machine’s policies.

## If setup stops

| Error | Action |
| --- | --- |
| Port 3456 is in use | Quit CCR and any separate local gateway, then rerun. |
| CCR version mismatch | Install CCR 3.1.6 and rerun. The installer preserves other CCR versions when it encounters one. |
| Cirrascale rejected the key or returned a rate limit | Use an authorized key, or wait for quota to become available and rerun. |
| CCR sits at an onboarding screen or its endpoint is paused | Open CCR and start the gateway, then open **Claude Cosmo**. |
| Desktop says 200K | Quit Claude Desktop fully, reopen from **Claude Cosmo**, and use a new Code session. In the active third-party inference profile, check **Use 1M wherever it’s available**. |
| Windows cannot find CCR | Run `install-windows.ps1 -CcrExe 'C:\path\to\Claude Code Router.exe'` from PowerShell. |
| Windows blocks the script under your organization’s policy | Use your organization’s approved signing or deployment process. |

## Release checks

GitHub Actions tests the official CCR binary with a mock Cirrascale endpoint on Apple Silicon, Intel macOS, and Windows x64. The tests check key rejection, clean setup, a rerun, a translated Messages completion, and the generated 1M configuration. A real Claude Desktop session on a destination machine is the final check for its `/context` display.

## License

The installer code and documentation are available under the [MIT License](LICENSE). Upstream applications and services are governed by their own terms. Cosmo Crab is this project’s mascot.

## Disclaimer

This is an unofficial, independent release. Cirrascale, Anthropic, and the upstream Claude Code Router maintainers are separate third parties and have provided no sponsorship, endorsement, or support for this release.

The installer is provided as is, without warranty. Use it at your own risk. To the fullest extent permitted by applicable law, the project authors, contributors, and distributors assume no liability for claims, damages, or losses arising from installation or use. References to third-party products and services create no warranty or undertaking by their providers. Their own terms apply.
