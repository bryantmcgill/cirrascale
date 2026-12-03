# Cirrascale CCR installer

Set up **Claude Desktop → Claude Code Router (CCR) → Cirrascale Cosmo** with a **1M context window**. The installer pins CCR 3.1.6, prompts privately for your Cirrascale key, and turns off CCR’s Codex profile and rule. Standalone Codex keeps its OpenAI settings.

## Install

You need a Cirrascale Cosmo API key and access to this private repository. Install Claude Desktop first, then fully quit Claude Desktop and any running CCR instance. [Claude Desktop download](https://claude.com/download)

Choose the **macOS** archive for Apple Silicon or Intel, or the **Windows** archive for Windows x64. Open the extracted folder and run `install-macos.command` on macOS or `install-windows.cmd` on Windows. The Windows installer may show a CCR installation wizard. Leave CCR closed after the wizard finishes. [Installer release](https://github.com/bryantmcgill/cirrascale/releases/tag/ccr-installer-v0.1.0)

Alternatively, use these commands with GitHub CLI signed into an account with repository access. [GitHub CLI installation](https://cli.github.com/)

### macOS Terminal

```bash
stage="$(mktemp -d)"
gh release download ccr-installer-v0.1.0 -R bryantmcgill/cirrascale -p ccr-installer-macos.zip -D "$stage" &&
  unzip -q "$stage/ccr-installer-macos.zip" -d "$stage" &&
  /bin/bash "$stage/ccr-installer/install-macos.command"
```

### Windows PowerShell

```powershell
$stage = Join-Path ([IO.Path]::GetTempPath()) ('cirrascale-ccr-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $stage | Out-Null
gh release download ccr-installer-v0.1.0 -R bryantmcgill/cirrascale -p ccr-installer-windows.zip -D $stage
if ($LASTEXITCODE -ne 0) { throw 'Could not download the private installer release.' }
Expand-Archive -LiteralPath (Join-Path $stage 'ccr-installer-windows.zip') -DestinationPath $stage
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File (Join-Path $stage 'ccr-installer\install-windows.ps1')
```

After the installer opens CCR, go to **Agent Profiles → Claude Cosmo → Start App**. Start a new **Code** session, send a short prompt, and run `/context`. It should display **1M**. Open Codex separately.

## What the installer verifies

The installer checks the downloaded CCR binary against the upstream release checksum and uses CCR’s bundled runtime to save the configuration. It verifies the key with a short Cirrascale request, checks that CCR advertises the `[1m]` model, and sends a second short prompt through CCR’s Claude Messages endpoint. It also checks the generated desktop model entry for `supports1m` and enables `modelPrefer1mContext`. [CCR 3.1.6](https://github.com/musistudio/claude-code-router/releases/tag/v3.1.6) · [Claude Desktop 1M setting](https://claude.com/docs/third-party/claude-desktop/configuration#modelprefer1mcontext)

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
