import { selectedNetwork } from "./config.js";

export function networkRouter(apps, fallback) {
  return (request, response) => {
    let id;
    try { id = selectedNetwork(request.headers["x-pharos-network"], fallback); }
    catch {
      response.writeHead(400, { "content-type": "application/json" });
      return response.end(JSON.stringify({ error: {
        code: "INVALID_NETWORK",
        message: "Select mainnet or atlantic-testnet",
      } }));
    }
    return apps.get(id)(request, response);
  };
}
