"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const {spawn} = require("node:child_process");
const {randomBytes} = require("node:crypto");
const {setTimeout: delay} = require("node:timers/promises");

const providerName = "Cosmo Direct Cirrascale-AI";
const providerId = "cirrascale-cosmo";
const model = "Cirrascale-AI";
const target = providerName + "/" + model;
const alias = "anthropic/claude-ccr-h" + Buffer.from(target).toString("hex");
const upstream = "https://cosmo.cirrascale.ai/api";
const version = "3.1.6";
const endpoint = "http://127.0.0.1:3456";
const profileId = "default-claude-code";
const modelRoles = ["model", "fableModel", "opusModel", "sonnetModel", "haikuModel", "smallFastModel"];

class SetupError extends Error {}

function requireSetup(condition, message) {
  if (!condition) throw new SetupError(message);
}

function composeConfig(current, key, baseUrl = upstream, gatewayPort = 3456) {
  const matches = current.Providers.filter(p => p.id === providerId || p.name === providerName);
  requireSetup(matches.length <= 1, "CCR has multiple matching Cosmo providers. Resolve the duplicate in CCR first.");
  const prior = matches[0];
  const claudeProfiles = current.profile.profiles.filter(p => p.agent === "claude-code" &&
    (p.id === profileId || p.name === "Claude Cosmo"));
  requireSetup(claudeProfiles.length <= 1, "CCR has multiple matching Claude Cosmo profiles. Resolve the duplicate in CCR first.");
  const existing = claudeProfiles[0];
  const blank = current.Providers.length === 0;
  requireSetup(blank || !existing?.enabled || existing.scope === "ccr", "An existing Claude profile applies outside CCR. Switch it to Only opened from CCR or rename it first.");
  requireSetup(blank || !existing || existing.name === "Claude Cosmo" || !existing.enabled,
    "The default Claude profile is in use. Rename it or disable it before running setup.");
  requireSetup(blank || !current.profile.profiles.some(p => p.agent === "codex" && p.enabled && p.scope !== "ccr"),
    "A Codex profile applies outside CCR. Restore its original settings in CCR before running setup.");
  requireSetup(!current.Router.rules?.some(rule => rule.enabled !== false),
    "CCR has enabled custom routing rules. Disable those rules before running setup so this installer can verify the direct route.");
  requireSetup(!current.proxy?.enabled, "CCR proxy mode is enabled. Disable it in CCR before running setup.");
  requireSetup(current.gateway.host === "127.0.0.1" && [3456, gatewayPort].includes(current.gateway.port),
    "CCR uses a custom gateway address. Set it to 127.0.0.1:3456 in CCR before running setup.");

  const provider = {
    id: prior?.id || providerId, name: providerName, enabled: true,
    type: "openai_chat_completions", api_base_url: baseUrl, api_key: key,
    capabilities: [{baseUrl, endpoint: baseUrl + "/chat/completions", type: "openai_chat_completions"}],
    models: [model], autoFetchKnownModels: [model],
    modelMetadata: {[model]: {contextWindow: 1000000, maxContextWindow: 1000000, contextWindowPinned: true}},
  };
  const profile = {
    id: existing?.id || profileId, agent: "claude-code", name: "Claude Cosmo",
    enabled: true, scope: "ccr", surface: "app", managedCompact: false,
    settingsFile: "~/.claude/settings.json",
    ...Object.fromEntries(modelRoles.map(role => [role, target])),
    env: {CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY: "1"},
    ...(existing?.appPath ? {appPath: existing.appPath} : {}),
  };
  const others = current.profile.profiles.filter(p => p !== existing).map(p =>
    p.agent === "codex" ? {...p, enabled: false} : p);
  return {
    ...current, HOST: "127.0.0.1", PORT: gatewayPort, autoStart: true,
    gateway: {...current.gateway, enabled: true, host: "127.0.0.1", port: gatewayPort},
    Providers: [...current.Providers.filter(p => p !== prior), provider],
    preferredProvider: current.preferredProvider && current.preferredProvider !== prior?.id ?
      current.preferredProvider : provider.id,
    Router: {...current.Router,
      builtInRules: {...current.Router.builtInRules, "claude-code": {enabled: true}, codex: {enabled: false}},
      fallback: {...current.Router.fallback, mode: "off", models: []},
    },
    profile: {...current.profile, enabled: true, profiles: [profile, ...others]},
  };
}

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), {recursive: true, mode: 0o700});
  const temporary = file + "." + randomBytes(8).toString("hex") + ".tmp";
  try {
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2) + "\n", {mode: 0o600, flag: "wx"});
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, {force: true});
  }
}

function prefer1m(desktopRoot, configDir, id, gatewayEndpoint = endpoint) {
  const library = path.join(desktopRoot, "configLibrary");
  const applied = readJson(path.join(library, "_meta.json")).appliedId;
  requireSetup(typeof applied === "string" && /^[0-9a-f-]{36}$/i.test(applied),
    "CCR did not select a valid Claude Desktop configuration.");
  const file = path.join(library, applied + ".json");
  const desktop = readJson(file);
  requireSetup(desktop.inferenceProvider === "gateway" && desktop.inferenceGatewayBaseUrl === gatewayEndpoint &&
      desktop.inferenceModels?.some(entry => entry.name === alias && entry.supports1m === true),
    "CCR did not generate the expected 1M Claude Desktop model. Check the provider and version in CCR.");
  writeJson(file, {...desktop, modelPrefer1mContext: true});
  // CCR merges its generated gateway entry into this per-profile file on first launch.
  const scoped = path.join(configDir, "profiles", id, "claude", ".claude-code-router",
    "claude-app-user-data", id + "-3p", "configLibrary", applied + ".json");
  const previous = fs.existsSync(scoped) ? readJson(scoped) : {};
  writeJson(scoped, {...previous, modelPrefer1mContext: true});
  return desktop.inferenceGatewayApiKey;
}

function freePort(port = 0) {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once("error", reject);
    listener.listen(port, "127.0.0.1", () => {
      const assigned = listener.address().port;
      listener.close(() => resolve(assigned));
    });
  });
}

async function request(url, options = {}) {
  try {
    const response = await fetch(url, {...options, redirect: "error", signal: AbortSignal.timeout(30000)});
    const data = await response.json().catch(() => null);
    return {status: response.status, ok: response.ok, data};
  } catch {
    throw new SetupError("Could not reach " + new URL(url).hostname + ". Check your network, proxy, or local gateway.");
  }
}

function jsonPost(headers, body) {
  return {method: "POST", headers: {"content-type": "application/json", ...headers}, body: JSON.stringify(body)};
}

async function verifyUpstream(baseUrl, key) {
  const result = await request(baseUrl + "/chat/completions", jsonPost({authorization: "Bearer " + key}, {
    model, messages: [{role: "user", content: "Respond with exactly OK."}], max_tokens: 512, stream: false,
  }));
  requireSetup(result.status !== 401 && result.status !== 403, "Cirrascale rejected the key. Obtain an authorized Cosmo API key and rerun.");
  requireSetup(result.status !== 429, "Cirrascale is rate-limiting this key. Wait or check your quota and rerun.");
  requireSetup(result.ok && result.data?.choices?.some(choice => choice.message?.content?.trim?.()),
    "Cirrascale did not return a test completion (HTTP " + result.status + ").");
}

async function verifyGateway(clientKey, gatewayEndpoint) {
  requireSetup(typeof clientKey === "string" && clientKey.length > 0, "CCR did not create a local Claude Desktop client key.");
  const headers = {authorization: "Bearer " + clientKey, "anthropic-version": "2023-06-01", "user-agent": "Claude Code"};
  const models = await request(gatewayEndpoint + "/v1/models", {headers});
  const modelId = alias + "[1m]";
  requireSetup(models.ok && models.data?.data?.some(item => item.id === modelId),
    "Claude Desktop’s 1M model is missing from the live CCR model list (HTTP " + models.status + ").");
  const result = await request(gatewayEndpoint + "/v1/messages", jsonPost(headers, {
    model: modelId, max_tokens: 512, messages: [{role: "user", content: "Respond with exactly OK."}],
  }));
  requireSetup(result.ok && result.data?.type === "message" &&
    result.data.content?.some(block => block.type === "text" && block.text?.trim()),
    "The CCR-to-Cirrascale Messages test failed (HTTP " + result.status + ").");
}

function makeRpc(port, token) {
  return async (method, ...args) => {
    const result = await request("http://127.0.0.1:" + port + "/api/ccr/rpc",
      jsonPost({"x-ccr-web-auth": token}, {method, args}));
    requireSetup(result.ok && result.data?.ok, "CCR " + method + " failed (HTTP " + result.status + ").");
    return result.data.value;
  };
}

async function waitForConfig(rpc, child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null || child.signalCode || child.setupFailed) break;
    try { return await rpc("getConfig"); } catch { await delay(250); }
  }
  throw new SetupError("CCR’s bundled management process did not start. Confirm you installed CCR 3.1.6 for your architecture.");
}

async function stopManagement(rpc, child) {
  if (child.setupFailed || child.exitCode !== null || child.signalCode) return;
  const exited = new Promise(resolve => child.once("exit", resolve));
  await rpc("stopGateway").catch(() => {});
  await rpc("quitApp").catch(() => {});
  await Promise.race([exited, delay(3500, undefined, {ref: false})]);
  if (child.exitCode === null && !child.signalCode) child.kill();
}

function appPaths(executable, platform = process.platform) {
  const resources = platform === "darwin" ? "../Resources" : "resources";
  const archive = path.resolve(path.dirname(executable), resources, "app.asar");
  return {archive, cli: path.join(archive, "dist", "main", "cli.js")};
}

async function configure({executable, key, baseUrl = upstream, desktopRoot = defaultDesktopRoot(), configDir, gatewayPort = 3456}) {
  requireSetup(key.length >= 12 && key.length <= 512 && /^[\x21-\x7e]+$/.test(key), "Enter a valid Cirrascale Cosmo key.");
  const {archive, cli} = appPaths(executable);
  const installed = readJson(path.join(archive, "package.json")).version;
  requireSetup(installed === version, "This installer requires CCR " + version + ". Found " + installed + ".");
  await freePort(gatewayPort).catch(() => { throw new SetupError("The CCR port is in use. Quit CCR and any existing gateway, then rerun."); });
  await verifyUpstream(baseUrl, key);

  const managementPort = await freePort();
  const token = randomBytes(32).toString("hex");
  const env = {...process.env, ELECTRON_RUN_AS_NODE: "1", CCR_WEB_AUTH_TOKEN: token};
  const child = spawn(executable, [cli, "serve", "--host", "127.0.0.1", "--port", String(managementPort),
    "--no-open", "--no-gateway"], {env, stdio: "ignore", windowsHide: true});
  child.on("error", () => { child.setupFailed = true; });
  const rpc = makeRpc(managementPort, token);
  try {
    const current = await waitForConfig(rpc, child);
    const app = await rpc("getAppInfo");
    requireSetup(app.version === version && typeof app.configDir === "string", "Unexpected CCR management runtime.");
    requireSetup(!configDir || path.resolve(app.configDir) === path.resolve(configDir),
      "CCR opened an unexpected configuration directory.");
    const next = composeConfig(current, key, baseUrl, gatewayPort);
    const saved = await rpc("saveConfig", next, {applyProfile: false});
    const pin = saved.Providers.find(p => p.name === providerName)?.modelMetadata?.[model];
    requireSetup(pin?.contextWindow === 1000000 && pin?.maxContextWindow === 1000000 && pin?.contextWindowPinned,
      "CCR did not persist the pinned 1M window.");
    let status = await rpc("getGatewayStatus");
    if (status.state === "stopped") status = await rpc("startGateway");
    const gatewayEndpoint = "http://127.0.0.1:" + gatewayPort;
    requireSetup(status.state === "running" && status.endpoint === gatewayEndpoint,
      "CCR saved the profile but could not start the local gateway. Check port 3456 in CCR and rerun.");
    const installedProfile = next.profile.profiles[0];
    requireSetup(/^[a-z0-9_-]+$/.test(installedProfile.id), "The existing CCR profile has an unsupported ID.");
    const desktopKey = prefer1m(desktopRoot, app.configDir, installedProfile.id, gatewayEndpoint);
    const clientKey = saved.APIKEYS?.find(item => item.id === "profile:" + installedProfile.id)?.key || desktopKey;
    await verifyGateway(clientKey, gatewayEndpoint);
    await rpc("setOnboardingFinished");
  } finally {
    await stopManagement(rpc, child);
  }
}

function defaultDesktopRoot() {
  return process.platform === "win32" ?
    path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Claude-3p") :
    path.join(os.homedir(), "Library", "Application Support", "Claude-3p");
}

async function main() {
  requireSetup(process.platform === "darwin" || process.platform === "win32", "This installer supports macOS and Windows.");
  const executable = process.argv[2];
  requireSetup(executable && path.isAbsolute(executable), "The CCR executable path is missing.");
  let input = "";
  for await (const chunk of process.stdin) {
    input += chunk;
    requireSetup(input.length <= 1024, "The entered key is too long.");
  }
  await configure({executable, key: input.trim()});
  console.log("Verified the Cirrascale key, a CCR Messages completion, and the advertised 1M Claude Desktop model.");
}

module.exports = {composeConfig, prefer1m, configure, alias, model, providerName, endpoint, SetupError};
if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof SetupError ? error.message : "Setup could not complete. Check CCR version and local application data, then rerun.");
    process.exitCode = 1;
  });
}
