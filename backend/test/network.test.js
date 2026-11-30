import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { configFromEnv, configForNetwork, selectedNetwork } from "../src/config.js";
import { Store } from "../src/database.js";
import { createContext } from "../src/context.js";
import { createApp } from "../src/app.js";
import { networkRouter } from "../src/networkRouter.js";
import { SupabaseState } from "../src/infrastructure/supabaseState.js";

test("network selection uses verified chain presets and does not borrow mainnet MCP", () => {
  const mainnet = configFromEnv({});
  const testnet = configForNetwork(mainnet, "atlantic-testnet", {});
  assert.equal(mainnet.network.chainId, 1672);
  assert.equal(testnet.network.chainId, 688689);
  assert.equal(testnet.network.rpc, "https://atlantic.dplabs-internal.com");
  assert.equal(testnet.chainMcp.url, undefined);
  assert.notEqual(testnet.dataDir, mainnet.dataDir);
  assert.equal(selectedNetwork(undefined, "mainnet"), "mainnet");
  assert.throws(() => selectedNetwork("arbitrary-network"));
  assert.throws(() => configFromEnv({ PHAROS_NETWORK: "atlantic-testnet", PHAROS_CHAIN_ID: "1672" }));
});

test("Supabase keeps Atlantic state, run keys and jobs separate from existing mainnet rows", () => {
  const mainnet = new SupabaseState({ networkId: "mainnet" });
  const testnet = new SupabaseState({ networkId: "atlantic-testnet" });
  const runs = [{ id: "run-1", request_key: "request-1", module: "saga" }];
  const testnetRuns = testnet.pack("executions", runs);
  assert.notEqual(testnetRuns[0].id, runs[0].id);
  assert.notEqual(testnetRuns[0].request_key, runs[0].request_key);
  assert.deepEqual(testnet.unpack("executions", [...runs, ...testnetRuns]), runs);
  assert.deepEqual(mainnet.unpack("executions", [...runs, ...testnetRuns]), runs);
  for (const table of ["state", "events", "jobs"]) {
    const primary = table === "state" ? "key" : "id";
    const rows = [{ [primary]: "same-id", value: "example" }];
    assert.deepEqual(testnet.unpack(table, testnet.pack(table, rows)), rows);
    assert.deepEqual(mainnet.unpack(table, testnet.pack(table, rows)), []);
  }
});

test("one HTTP server routes bootstrap and history to isolated network contexts", async () => {
  const base = configFromEnv({});
  const main = createContext(base, new Store(":memory:"));
  const atlantic = createContext(configForNetwork(base, "atlantic-testnet", {}), new Store(":memory:"));
  const apps = new Map([
    ["mainnet", createApp(main).app],
    ["atlantic-testnet", createApp(atlantic).app],
  ]);
  main.store.db.prepare("INSERT INTO executions(id,module,status,started,input) VALUES (?,?,?,?,?)")
    .run("main-run", "saga", "succeeded", new Date().toISOString(), "{}");
  const server = createServer(networkRouter(apps, "mainnet"));
  server.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const mainBoot = await (await fetch(`${url}/api/bootstrap`)).json();
    const testBoot = await (await fetch(`${url}/api/bootstrap`, { headers: { "x-pharos-network": "atlantic-testnet" } })).json();
    assert.equal(mainBoot.network.chainId, 1672);
    assert.equal(testBoot.network.chainId, 688689);
    assert.equal(testBoot.networkId, "atlantic-testnet");
    assert.equal(testBoot.networks.length, 2);
    assert.equal((await (await fetch(`${url}/api/history`)).json()).length, 1);
    assert.equal((await (await fetch(`${url}/api/history`, { headers: { "x-pharos-network": "atlantic-testnet" } })).json()).length, 0);
    assert.equal((await fetch(`${url}/api/bootstrap`, { headers: { "x-pharos-network": "unknown" } })).status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await main.close();
    await atlantic.close();
  }
});
