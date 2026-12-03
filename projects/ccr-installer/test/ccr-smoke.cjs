"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const net = require("node:net");
const {configure, alias, model, providerName} = require("../configure.cjs");

const fakeKey = "test-only-provider-key";
const start = server => new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => resolve(server.address().port));
});
const close = server => new Promise(resolve => server.close(resolve));
const json = file => JSON.parse(fs.readFileSync(file, "utf8"));

async function smoke(executable) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "cirrascale-ccr-smoke-"));
  const testHome = path.join(temp, "home");
  const testAppData = path.join(testHome, "AppData", "Roaming");
  const testDesktop = process.platform === "win32" ?
    path.join(testHome, "AppData", "Local", "Claude-3p") :
    path.join(testHome, "Library", "Application Support", "Claude-3p");
  process.env.CCR_INTERNAL_HOME_DIR = testHome;
  process.env.CCR_INTERNAL_APP_DATA_DIR = testAppData;
  process.env.CCR_INTERNAL_USER_DATA_DIR = path.join(temp, "app-data");
  if (process.platform === "win32") delete process.env.LOCALAPPDATA;
  const configDir = process.platform === "win32" ?
    path.join(testAppData, "claude-code-router") : path.join(testHome, ".claude-code-router");
  const openaiConfig = path.join(testHome, ".codex", "config.toml");
  const original = 'model_provider = "openai"\n';
  fs.mkdirSync(path.dirname(openaiConfig), {recursive: true});
  fs.writeFileSync(openaiConfig, original);
  let completions = 0;
  let unauthorized = 0;
  const mock = http.createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.headers.authorization !== "Bearer " + fakeKey) {
      unauthorized++;
      res.writeHead(401).end(JSON.stringify({error: {message: "unauthorized"}}));
      return;
    }
    if (req.url === "/api/models") {
      res.end(JSON.stringify({object: "list", data: [{id: model, object: "model"}]}));
      return;
    }
    if (req.url !== "/api/chat/completions" || req.method !== "POST") {
      res.writeHead(404).end("{}");
      return;
    }
    try {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      assert.equal(JSON.parse(raw).model, model);
      completions++;
      res.end(JSON.stringify({
        id: "chatcmpl-installer-smoke", object: "chat.completion", created: 42, model,
        choices: [{index: 0, message: {role: "assistant", content: "OK"}, finish_reason: "stop"}],
        usage: {prompt_tokens: 5, completion_tokens: 1, total_tokens: 6},
      }));
    } catch {
      res.writeHead(400).end(JSON.stringify({error: {message: "unexpected completion shape"}}));
    }
  });
  try {
    const upstreamPort = await start(mock);
    const reserve = net.createServer();
    const gatewayPort = await start(reserve);
    await close(reserve);
    const input = {
      executable, desktopRoot: testDesktop, configDir, gatewayPort,
      baseUrl: "http://127.0.0.1:" + upstreamPort + "/api",
    };
    await assert.rejects(configure({...input, key: "wrong-test-provider-key"}), /rejected the key/);
    assert.equal(unauthorized, 1);
    assert.equal(fs.existsSync(path.join(configDir, "config.sqlite")), false);
    await configure({...input, key: fakeKey});
    assert.equal(completions, 2);
    assert.equal(fs.readFileSync(openaiConfig, "utf8"), original);
    const library = path.join(testDesktop, "configLibrary");
    const [{name}] = json(path.join(library, "_meta.json")).entries;
    assert.equal(name, "Claude Code Router");
    const [generated] = fs.readdirSync(library).filter(file => file !== "_meta.json");
    const desktop = json(path.join(library, generated));
    assert.equal(desktop.modelPrefer1mContext, true);
    assert.equal(desktop.inferenceModels.find(entry => entry.name === alias)?.supports1m, true);
    assert.notEqual(desktop.inferenceGatewayApiKey, fakeKey);
    const scoped = path.join(configDir, "profiles", "default-claude-code", "claude", ".claude-code-router",
      "claude-app-user-data", "default-claude-code-3p", "configLibrary", generated);
    assert.equal(json(scoped).modelPrefer1mContext, true);
    await configure({...input, key: fakeKey});
    assert.equal(completions, 4);
    assert.equal(json(path.join(library, "_meta.json")).entries.length, 1);
    assert.equal(json(path.join(library, generated)).modelPrefer1mContext, true);
    assert.equal(fs.readFileSync(openaiConfig, "utf8"), original);
    console.log("Passed: invalid key, clean setup, rerun, live Messages translation, 1M Desktop metadata, and standalone Codex settings.");
  } finally {
    await close(mock);
    fs.rmSync(temp, {force: true, recursive: true, maxRetries: 4, retryDelay: 250});
  }
}

smoke(process.argv[2]).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
