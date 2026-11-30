# Pharos Onchain Wizard

Pharos Onchain Wizard is a developer workspace for reading Pharos on-chain data, running policy and decision flows, monitoring contracts, preparing wallet-authorized actions, and keeping a persistent execution history.

It is a JavaScript full-stack application with a React interface, Express API, Pharos RPC, Chain MCP, Developer Docs retrieval, SkillEngine/Foundry reads, and SQLite-backed local history.

The application is non-custodial: it never stores private keys or signs transactions. Any action that can move funds must be reviewed and signed in the user’s browser wallet.

## What it does

- Switches between Pharos Mainnet and Atlantic Testnet from the top bar, with separate history, schedules, and feature inputs.
- Reads live Pharos data through network-matched RPC; the hosted Chain MCP is available for mainnet.
- Searches canonical Pharos developer documentation with source links.
- Runs configurable on-chain decision and monitoring workflows.
- Simulates transactions before wallet submission.
- Prepares unsigned transactions for explicit wallet review.
- Stores feature inputs, execution history, monitor cursors, decision traces, and errors.
- Provides a unified dashboard, feature navigation, connection status, and activity history.

## Features

| Feature | What it does |
|---|---|
| DOC-SEARCH CLI | Searches Pharos documentation and returns a concise, sourced answer. |
| THRESHOLD GUARDIAN | Evaluates three or more chain conditions and records a fire/hold trace. |
| SAGA EXECUTOR | Runs receipt-gated dependent steps with retry and compensation support. |
| ARBITRAGE SCANNER | Compares two quotes and calculates net profit after fees, slippage, and gas. |
| DRY-RUN EXECUTOR | Simulates a transaction, reports gas/revert evidence, and blocks unsafe execution. |
| TREND WATCHER | Persists observations and triggers only after a configurable multi-block trend. |
| POLICY GATEKEEPER | Checks native spend limits, allowlists, and time-window policies. |
| SKILL + CHAIN MCP FLOW | Sends live Chain MCP evidence into a decision Skill in one request. |
| DOCS MCP + CHAIN MCP AGENT | Explains a documented function, reads it on-chain, and interprets the result. |
| YIELD OPTIMIZER | Compares configured APR sources against fees, gas, and holding period. |
| LIQUIDATION WATCHDOG | Watches collateral, debt, and health factor and estimates recovery actions. |
| RECURRING PAYMENT AGENT | Manages weekly or monthly unsigned payment schedules without double-paying. |
| INVOICE-TO-PAYMENT AGENT | Validates invoices and prepares a payment containing the invoice reference. |
| ON-CHAIN ALERT BOT | Watches a chain condition and sends an edge-triggered notification. |
| WHALE-WATCHING AGENT | Tracks significant ERC-20 transfers for five or more watched addresses. |
| MULTI-PROTOCOL AGGREGATOR | Compares ERC-4626 vaults and prepares a user-signed deposit or withdrawal. |
| EVENT/LOG MONITOR | Polls Chain MCP for new contract events and persists decoded results. |
| X402 AGENT BUYER | Inspects two x402 paid APIs, enforces spend limits, and settles explicit browser-wallet payments into an idempotent ledger. |

## Run locally

Requires Node.js 24+.

```sh
npm ci
npm run build
npm start
```

Open `http://127.0.0.1:4317`.

For local development, run `npm start` and `npm run dev:ui` in separate terminals.

## Test

```sh
npm test
npm run test:live
```

`npm test` runs isolated application tests. `npm run test:live` only performs read-only calls to Pharos RPC, Chain MCP, Developer Docs, and Foundry.

## Included live defaults

- Threshold Guardian includes a safe three-read mainnet configuration.
- Event/Log Monitor has a WPROS Transfer example in `config/events-live.json`.
- Multi-Protocol Aggregator includes two verified Pharos mainnet ERC-4626 vaults in `config/aggregator-live.json`.
- X402 Agent Buyer supports OctoBot's public Pharos Atlantic x402 routes: `/data` (0.005 PHRS) and `/premium` (0.01 PHRS). It switches a browser wallet to chain `688689`, receives an explicit signature, then replays the facilitator request with a settlement proof.
- For reviewer evidence, follow [the paid x402 and on-chain saga runbook](docs/reviewer-runs.md). The included `SagaDemo.sol` contract provides three receipt-gated Atlantic transitions and a reversible forced-failure path; deploy it from your own wallet before the saga run. The buyer keeps a pending hash for safe settlement retries and displays the purchased API responses.

## Configuration

Copy `.env.example` to `.env` to configure optional services such as Discord, Telegram, a remote Docs MCP, authentication, or an alternate network. Keep all secrets server-side; never commit `.env` or place secrets in frontend variables.

Default network: Pharos Mainnet, chain ID `1672`, RPC `https://rpc.pharos.xyz`, native token `PROS`. Select **Pharos Atlantic** in the top bar for testnet (chain ID `688689`, RPC `https://atlantic.dplabs-internal.com`, native token `PHRS`). The connected browser wallet is prompted to switch or add the selected chain. A testnet Chain MCP endpoint is not provided by the hosted mainnet MCP; set `CHAIN_MCP_TESTNET_URL` and, if required, `CHAIN_MCP_TESTNET_TOKEN` for testnet Chain MCP features. RPC and wallet-backed workflows can run on Atlantic without Chain MCP. If you override a network RPC, verify that its returned chain ID matches the selected chain.

## Free Vercel deployment with durable state

The repository includes a same-origin Vercel Function at `/api/*`, so the dashboard and API can be deployed as one Vercel project without Render or an administrator login. Remove `VITE_API_BASE_URL` from Vercel Environment Variables so the frontend calls its own `/api` route. Keep the Vite defaults (`npm run build`, output directory `dist`, root `./`) and redeploy.

For durable execution history, monitor cursors, payment deduplication and schedules on Vercel, use the Supabase Free plan:

1. Create a Supabase project and open **SQL Editor**.
2. Run [`docs/supabase.sql`](docs/supabase.sql) once.
3. In Vercel **Settings → Environment Variables**, add these server-side production secrets:

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
CRON_SECRET=a-long-random-secret
```

Never use `VITE_` for the Supabase service-role key. It must never enter browser code. Redeploy after adding the values. With no Supabase values, local SQLite remains the default for local development and temporary Vercel review sessions.

### Free scheduled monitor checks

The included GitHub Actions workflow, [`.github/workflows/pharos-monitor.yml`](.github/workflows/pharos-monitor.yml), invokes enabled monitor jobs every 15 minutes. In the GitHub repository, add these **Actions secrets**:

```text
PHAROS_CRON_URL=https://your-vercel-project.vercel.app/api/cron/tick
PHAROS_CRON_SECRET=the-same-value-as-CRON_SECRET
```

Use **Actions → Pharos monitor tick → Run workflow** to test it immediately. The endpoint is secret-protected. Free scheduled services can be delayed and are appropriate for a demonstration, not a production uptime guarantee.

## Important limits

The project contains working feature flows, validation, persistence, and tests. Some end-to-end demonstrations require external information that is not bundled with the repository:

- A user wallet and explicit signature for transactions.
- Discord or Telegram credentials for real external alert delivery.
- Verified same-asset price sources for arbitrage.
- Three comparable live APR sources for yield comparison.
- A real lending position for liquidation monitoring.
- Two live x402 endpoints and a compatible wallet for x402 payments. The included OctoBot demonstration endpoints require Atlantic testnet PHRS on chain `688689`; signing always remains in the user’s browser wallet.

Vercel plus Supabase and the included scheduled workflow provides durable demo state and recurring checks. Production-grade 24/7 guarantees, transaction signing, and paid x402 usage still require the corresponding real service, wallet and protocol configuration.

SkillEngine uses the official Foundry `cast` runtime. The project packages the Windows and Linux x64 runtime binaries so Vercel and local Windows development select the correct executable automatically. If deployment reports a missing `cast` binary, redeploy the current `main` branch so Vercel installs the Linux optional dependency.

The application does not fabricate those results or auto-send transactions.

## Project documentation

- [Architecture](docs/architecture.md)
- [Feature acceptance mapping](docs/acceptance.md)
- [Requirements matrix](docs/requirements-matrix.md)
- [Integration details](docs/integrations.md)
- [Verification report](docs/verification.md)
