import { createServer } from "node:http";
import { configFromEnv, configForNetwork, networks } from "./config.js";
import { createContext } from "./context.js";
import { createApp } from "./app.js";
import { networkRouter } from "./networkRouter.js";
const config = configFromEnv();
const runtimes = new Map(Object.keys(networks).map((id) => {
  const ctx = createContext(configForNetwork(config, id));
  const { app, scheduler } = createApp(ctx);
  scheduler.start();
  return [id, { ctx, app, scheduler }];
}));
const server = createServer(networkRouter(new Map(
  [...runtimes].map(([id, runtime]) => [id, runtime.app]),
), config.networkId));
server.listen(config.port, config.host, () =>
  console.info(
    `Pharos: ${config.publicOrigin || `http://127.0.0.1:${config.port}`}`,
  ),
);
async function close() {
  server.close();
  await Promise.all([...runtimes.values()].map(async ({ ctx, scheduler }) => {
    await scheduler.stop();
    await ctx.close();
  }));
  process.exit(0);
}
process.on("SIGTERM", close);
process.on("SIGINT", close);
