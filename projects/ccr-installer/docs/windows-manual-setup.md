# Windows manual setup for existing CCR installations

Connect Claude Desktop to Cirrascale Cosmo through the Claude Code Router (CCR) app already on your Windows PC. These steps use the CCR 3.1.6 UI as the baseline. Start with [Claude Desktop](https://claude.com/download) installed and an authorized Cirrascale Cosmo API key.

## 1. Add the Cirrascale provider

If `Cosmo Direct Cirrascale-AI` already exists in **CCR → Providers**, check it against the manual settings below and edit that entry as needed. For a new provider, use the import or enter the settings by hand.

### Import the provider

Open CCR Desktop, then paste this into Windows PowerShell. It reads the public JSON from GitHub and opens CCR’s provider import form. [View the provider manifest](cirrascale-ccr-provider.json) · [CCR provider import documentation](https://github.com/musistudio/claude-code-router/blob/v3.1.6/docs/src/content/docs/en/configuration/provider-deeplink.md)

```powershell
$manifestUrl = 'https://raw.githubusercontent.com/bryantmcgill/cirrascale/main/projects/ccr-installer/docs/cirrascale-ccr-provider.json'
$manifest = (Invoke-WebRequest -Uri $manifestUrl -UseBasicParsing -ErrorAction Stop).Content | ConvertFrom-Json -ErrorAction Stop
$payload = $manifest.provider | ConvertTo-Json -Depth 10 -Compress
Start-Process -FilePath ('ccr://provider?payload=' + [Uri]::EscapeDataString($payload))
```

In **Import Provider**, review the endpoint and model, enter your authorized Cirrascale Cosmo API key, and save. The manifest sets both context limits to `1000000` and pins the override. Use **Check Connection** for `Cirrascale-AI`, then continue to the Claude profile in step 2. If Windows cannot open the `ccr://` link, enter the same settings by hand.

### Enter the provider settings by hand

In **CCR → Providers**, select **Add Provider** and choose **Other / custom API endpoint**. If the provider already exists, edit that entry.

| Field | Value |
| --- | --- |
| Name | `Cosmo Direct Cirrascale-AI` |
| Protocol | `OpenAI Chat Completions` |
| API base URL | `https://cosmo.cirrascale.ai/api` |
| API key | Your authorized Cirrascale Cosmo API key |
| Model ID | `Cirrascale-AI` |

Use the base URL and model ID exactly as shown. If the model list is empty, use **Custom model** to add `Cirrascale-AI`. Click the model under **Added models**, enter `1000000` in **Context Window (Tokens)**, and save. CCR 3.1.6 pins both the context window and the maximum context window with this override. If your version shows two fields, set both to `1000000`.

If **Check Connection** is available, use it to verify the provider. It sends a small request to Cirrascale. [CCR provider setup](https://github.com/musistudio/claude-code-router/blob/v3.1.6/docs/src/content/docs/en/guides/provider.md)

## 2. Create the Claude Desktop profile

In **CCR → Agent Profiles**, add or edit a **Claude Code** profile named **Claude Cosmo**.

1. Set **Effect scope** to **Only opened from CCR** and **Entry mode** to **App only**.
2. Select `Cosmo Direct Cirrascale-AI/Cirrascale-AI` for the primary model and every model role shown, including Fable, Opus, Sonnet, and Haiku.
3. Add the environment variable `CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY` with value `1`.
4. Save the profile and switch it on. Let CCR manage the local Claude Desktop credential. Enter the Cirrascale API key only in **Providers**.

For a dedicated Cosmo setup, open **Global Routing**, enable the **Claude Code** rule, and leave **Fallback** and CCR’s Codex rule and profile off. Launch standalone Codex separately to keep its OpenAI configuration. Global Routing settings apply to the CCR instance, so review existing rules before changing them on a machine that already routes other applications. [CCR Claude Code profile settings](https://github.com/musistudio/claude-code-router/blob/v3.1.6/docs/src/content/docs/en/configuration/agents/claude-code.md)

## 3. Start CCR and launch Claude Desktop

1. Start or resume the gateway from CCR’s top bar. The endpoint should show **Running**, normally at `http://127.0.0.1:3456`. Keep CCR open.
2. Fully quit any running Claude Desktop instance through its **Quit** or **Exit** command. Check the Windows system tray if the app stays open there.
3. In **CCR → Agent Profiles → Claude Cosmo**, select **Start App**. In the resulting Claude Desktop window, open **Code** and start a fresh session.

If CCR reports **Claude App was not found**, open Claude Desktop once from the Windows Start menu and quit it completely. Try **Start App** again. If CCR still cannot discover it, use the installed Claude Desktop executable in the profile's **App path** field if available. CCR 3.1.6 also accepts `CLAUDE_APP_PATH` in CCR's own launch environment. [CCR Windows app discovery and profile launch](https://github.com/musistudio/claude-code-router/blob/v3.1.6/packages/core/src/agents/claude-app/launch.ts)

### If Claude requests are missing from CCR Logs

1. In PowerShell, run `Invoke-RestMethod 'http://127.0.0.1:3456/health'`. Use the port shown in CCR if it differs. A successful response confirms CCR is listening. Run **Providers → Check Connection** for `Cirrascale-AI` to test the separate connection from CCR to Cirrascale. [CCR verification guide](https://github.com/musistudio/claude-code-router/blob/v3.1.6/docs/src/content/docs/en/guides/install.md#verify-the-installation)
2. If you are testing Claude Code **in PowerShell**, use **CLI & APP** for the profile’s entry mode and run the command copied from the profile’s terminal button. For **Claude Desktop**, use the profile’s play button and test from a fresh Code session. The **Only opened from CCR** scope applies the profile to those CCR launches. [CCR Claude Code launch modes](https://github.com/musistudio/claude-code-router/blob/v3.1.6/docs/src/content/docs/en/configuration/agents/claude-code.md#open-and-use)
3. If both connection checks pass but a new Desktop prompt produces no entry with request logging enabled, open **Developer → Configure Third-Party Inference** in the CCR-launched Claude window. Confirm the active **Connection** uses **Gateway** and the base URL matches the loopback address shown in CCR. Use **Test connection** in Claude if available. Keep the CCR-managed gateway credential in Claude and the Cirrascale key in **CCR → Providers**. [Claude Desktop connection settings](https://claude.com/docs/third-party/claude-desktop/in-app-configuration)

## 4. Enable and verify 1M context

1. In the CCR-launched Claude window, open **Help → Troubleshooting → Enable Developer Mode**, then **Developer → Configure Third-Party Inference**. In the active gateway configuration, enable **Use 1M wherever it’s available** and select **Apply Changes**.
2. Fully quit Claude Desktop, reopen **Claude Cosmo** from CCR, and start a new **Code** session.
3. Send a short prompt. Check the request in **CCR → Logs** if enabled, or look for new provider activity in **Overview**. Confirm `Cirrascale-AI` handled the request.
4. Run `/context` in that session. The usage display should show a **1M** denominator.

If the reply works but the window shows **200K**, first recheck the exact `1000000` pin in CCR and verify the toggle in the **CCR-launched** Claude window. If the toggle is unavailable, use the file fallback below. The fresh Windows Desktop session is the final verification. [Claude Desktop in-app configuration](https://claude.com/docs/third-party/claude-desktop/in-app-configuration) · [Claude Desktop 1M setting](https://claude.com/docs/third-party/claude-desktop/configuration#modelprefer1mcontext)

### File fallback for the 1M preference

Fully quit Claude Desktop after first launching **Claude Cosmo** from CCR so the generated files exist. Open File Explorer and paste the appropriate path.

| Configuration | Library to check |
| --- | --- |
| Default Windows third-party configuration | `%LOCALAPPDATA%\Claude-3p\configLibrary` |
| CCR profile with an isolated data directory | Under `%APPDATA%\claude-code-router\profiles\<profile-id>\claude\.claude-code-router\claude-app-user-data\<profile-id>-3p\configLibrary` |

For the isolated configuration, use the profile’s actual folder ID. If CCR uses a different configuration directory, start at that directory’s `profiles` folder. Open `_meta.json` in the relevant library and read `appliedId`. Open the corresponding `<appliedId>.json`, confirm it points to the loopback CCR gateway and contains the generated Cosmo model entry with `"supports1m": true`, and set `"modelPrefer1mContext": true` at the top level. Preserve the rest of the JSON, including the generated gateway credential. If the model entry lacks `supports1m`, recheck the pin and regenerate the profile through CCR. Relaunch from CCR and check `/context` in a new session. [CCR’s Windows gateway paths and configuration generation](https://github.com/musistudio/claude-code-router/blob/v3.1.6/packages/core/src/agents/claude-app/gateway-service.ts)

### Quick troubleshooting

| Symptom | First check |
| --- | --- |
| The provider test returns 401 or 403 | Re-enter the authorized Cosmo key in **CCR → Providers** and confirm the API base URL. |
| The gateway is unavailable | Start or resume CCR and run the [listener check](#if-claude-requests-are-missing-from-ccr-logs). |
| Claude Desktop opens with the regular Claude models | Fully exit that instance and reopen **Claude Cosmo** using **Start App** in CCR. |
| Replies work and the window shows 200K | Confirm the exact provider pin, the active third-party 1M preference, and a fresh Code session. |

When sharing diagnostics, include whether you used Desktop or PowerShell, the `/health` result, whether the prompt appeared in CCR Logs, the exact error, and the CCR version. Keep credentials and complete configuration files on the Windows machine.

## Disclaimer

This is an unofficial, independent guide. Cirrascale, Anthropic, and the upstream CCR maintainers have provided no sponsorship, endorsement, or support for this guide. It is provided as is, without warranty. To the fullest extent permitted by applicable law, the project authors and contributors assume no liability for claims, damages, or losses arising from its use.
