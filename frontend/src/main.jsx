import React, { useState, useEffect, useRef, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutDashboard,
  Activity,
  Settings,
  Server,
  Wallet,
  ArrowUpRight,
  RefreshCw,
  LogOut,
  Menu,
  Search,
} from "lucide-react";
import { api, setToken, setNetwork } from "./api.js";
import "./styles.css";
import Login from "./login.jsx";
const Workspace = lazy(() => import("./workspace.jsx"));
const Details = ({ value }) => <pre>{JSON.stringify(value, null, 2)}</pre>;
function Badge({ status }) {
  return (
    <span
      className={`badge ${status === "connected" || status === "succeeded" ? "good" : status === "failed" || status === "unavailable" ? "bad" : ""}`}
    >
      {status || "checking"}
    </span>
  );
}
function App() {
  const [boot, setBoot] = useState(null),
    [health, setHealth] = useState(null),
    [history, setHistory] = useState([]),
    [page, setPage] = useState(location.hash.slice(1) || "home"),
    [error, setError] = useState(""),
    [account, setAccount] = useState(""),
    [filter, setFilter] = useState(""),
    [mobile, setMobile] = useState(false),
    [jobs, setJobs] = useState([]),
    [auth, setAuth] = useState(null),
    [walletProvider, setWalletProvider] = useState(null),
    [walletChain, setWalletChain] = useState(null),
    [networkChoice, setNetworkChoice] = useState(() => {
      try {
        const saved = localStorage.getItem("pharos:network");
        return ["mainnet", "atlantic-testnet"].includes(saved) ? saved : "";
      } catch { return ""; }
    });
  const generation = useRef(0);
  const refresh = async (expectedGeneration = generation.current) => {
    const results = await Promise.allSettled([
      api("/health"),
      api("/history"),
      api("/jobs"),
    ]);
    if (expectedGeneration !== generation.current) return;
    results.forEach((r, i) => {
      if (r.status === "fulfilled")
        [setHealth, setHistory, setJobs][i](r.value);
      else setError(r.reason.message);
    });
  };
  useEffect(() => {
    setNetwork(networkChoice);
    api("/auth/status")
      .then((s) => {
        setAuth(s);
        if (s.required && !s.authenticated) return null;
        return api("/bootstrap");
      })
      .then((b) => {
        if (!b) return;
        setBoot(b);
        setNetworkChoice(b.networkId);
        setNetwork(b.networkId);
        setToken(b.csrf);
        refresh();
      })
      .catch((e) => setError(e.message));
    const nav = () => setPage(location.hash.slice(1) || "home");
    window.addEventListener("hashchange", nav);
    return () => window.removeEventListener("hashchange", nav);
  }, []);
  useEffect(() => {
    if (!boot) return;
    const timer = setInterval(refresh, 30000);
    return () => clearInterval(timer);
  }, [boot]);
  useEffect(() => {
    const changed = (accounts) => setAccount(accounts[0] || "");
    const chainChanged = (chain) => setWalletChain(Number(BigInt(chain)));
    const provider = walletProvider || window.ethereum;
    provider?.on?.("accountsChanged", changed);
    provider?.on?.("chainChanged", chainChanged);
    return () => {
      provider?.removeListener?.("accountsChanged", changed);
      provider?.removeListener?.("chainChanged", chainChanged);
    };
  }, [walletProvider]);
  useEffect(() => {
    const select = (provider) => {
      if (!provider?.request) return;
      setWalletProvider((current) => current || provider);
      if (!window.ethereum) window.ethereum = provider;
    };
    const announced = (event) => select(event.detail?.provider);
    window.addEventListener("eip6963:announceProvider", announced);
    for (const provider of window.ethereum?.providers || [window.ethereum])
      select(provider);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () =>
      window.removeEventListener("eip6963:announceProvider", announced);
  }, []);
  async function ensureWalletNetwork(target) {
    const provider = walletProvider || window.ethereum;
    if (!provider) return;
    const expected = `0x${target.chainId.toString(16)}`;
    let current = await provider.request({ method: "eth_chainId" });
    if (current.toLowerCase() !== expected.toLowerCase()) {
      try {
        await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: expected }] });
      } catch (error) {
        if (error.code !== 4902) throw error;
        await provider.request({ method: "wallet_addEthereumChain", params: [{
          chainId: expected,
          chainName: target.name,
          nativeCurrency: { name: target.symbol, symbol: target.symbol, decimals: 18 },
          rpcUrls: [target.walletRpc],
          blockExplorerUrls: [target.explorer],
        }] });
      }
      current = await provider.request({ method: "eth_chainId" });
    }
    const actual = Number(BigInt(current));
    setWalletChain(actual);
    if (actual !== target.chainId) throw new Error(`Switch your wallet to ${target.name} (chain ${target.chainId}).`);
  }
  async function changeNetwork(id) {
    if (id === boot.networkId) return;
    const currentGeneration = ++generation.current;
    setError("");
    setNetwork(id);
    setNetworkChoice(id);
    try { localStorage.setItem("pharos:network", id); } catch { /* Selection remains active for this tab. */ }
    setToken("");
    setBoot(null);
    setHealth(null);
    setHistory([]);
    setJobs([]);
    try {
      const status = await api("/auth/status");
      if (currentGeneration !== generation.current) return;
      setAuth(status);
      if (status.required && !status.authenticated) return;
      const next = await api("/bootstrap");
      if (currentGeneration !== generation.current) return;
      setToken(next.csrf);
      setBoot(next);
      await refresh(currentGeneration);
      if (account) {
        try {
          await ensureWalletNetwork(next.networks.find((item) => item.id === id));
        } catch (walletError) {
          setAccount("");
          setError(`${walletError.message} Reconnect your wallet after switching.`);
        }
      }
    } catch (e) { if (currentGeneration === generation.current) setError(e.message); }
  }
  async function connect() {
    try {
      const provider = walletProvider || window.ethereum;
      if (!provider)
        throw new Error(
          "No browser wallet was found. Install or unlock MetaMask, Rabby, or another EIP-1193 wallet extension, then refresh this page.",
        );
      const accounts = await provider.request({
        method: "eth_requestAccounts",
      });
      await ensureWalletNetwork(boot.networks.find((item) => item.id === boot.networkId));
      setAccount(accounts[0] || "");
    } catch (e) {
      setError(e.message);
    }
  }
  function disconnect() {
    setAccount("");
    setWalletChain(null);
    setError("");
  }
  if (auth?.required && !auth.authenticated) return <Login />;
  if (!boot)
    return (
      <main className="startup">
        <h1>Pharos</h1>
        <p>{error || "Loading application…"}</p>
        {error && networkChoice === "atlantic-testnet" && (
          <button onClick={() => { localStorage.removeItem("pharos:network"); location.reload(); }}>
            Try Pharos Mainnet
          </button>
        )}
      </main>
    );
  const module = boot.modules.find((m) => m.id === page);
  const title =
    module?.title ||
    {
      dashboard: "Dashboard",
      home: "Home",
      infrastructure: "Shared infrastructure",
      activity: "Execution history",
      traces: "Decision traces",
      logs: "System logs",
      settings: "Settings",
      wallet: "Wallet",
    }[page] ||
    "Page not found";
  const dependencyReady = (d) =>
    d === "rpc"
      ? health?.rpc.status === "connected"
      : d === "chain"
        ? health?.chain.status === "connected"
        : d === "docs"
          ? health?.docs.status === "connected"
          : d === "wallet"
            ? !!account
            : d === "channel"
              ? boot.configuration.channelConfigured
              : false;
  const ready = boot.modules.filter((m) =>
    m.dependencies.every(dependencyReady),
  ).length;
  const nav = (id, label, Icon) => (
    <a
      key={id}
      className={page === id ? "active" : ""}
      href={`#${id}`}
      onClick={() => setMobile(false)}
    >
      {Icon && <Icon size={16} />}
      <span>{label}</span>
    </a>
  );
  return (
    <div
      className={`shell ${["home", "dashboard"].includes(page) ? "ambient-shell" : ""}`}
    >
      <aside className={mobile ? "visible" : ""}>
        <div className="brand">
          <div className="brand-logo">
            <img src="/assets/pharos-logo.jpg" alt="Pharos" />
          </div>
        </div>
        <div className="nav-scroll">
          <div className="nav-label">OVERVIEW</div>
          {nav("home", "Home", LayoutDashboard)}
          {nav("dashboard", "Dashboard", LayoutDashboard)}
          <div className="nav-label feature-label">
            FEATURES <span>{boot.modules.length}</span>
          </div>
          <div className="nav-search">
            <Search size={13} />
            <input
              aria-label="Find a feature"
              placeholder="Find a feature"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          {boot.modules
            .filter((m) => m.title.toLowerCase().includes(filter.toLowerCase()))
            .map((m) => (
              <a
                key={m.id}
                href={`#${m.id}`}
                onClick={() => setMobile(false)}
                className={page === m.id ? "active" : ""}
              >
                <span className="module-number">{m.code.slice(1)}</span>
                <span>{m.title}</span>
              </a>
            ))}
          <div className="nav-label">INFRASTRUCTURE</div>
          {nav("infrastructure", "Connections & Skills", Server)}
          {nav("wallet", "Wallet", Wallet)}
          <div className="nav-label">ACTIVITY</div>
          {nav("activity", "Execution history", Activity)}
          {nav("traces", "Decision traces")}
          {nav("logs", "System logs")}
          {nav("settings", "Settings", Settings)}
        </div>
        <div className="sidebar-foot">
          <span className="dot" /> <span>On-chain workspace</span>
        </div>
      </aside>
      <div className="main">
        <header>
          <button
            className="icon mobile-menu"
            onClick={() => setMobile(!mobile)}
            aria-label="Toggle navigation"
          >
            <Menu size={20} />
          </button>
          <div className="breadcrumb">
            Workspace <span>/</span> <strong>{title}</strong>
          </div>
          <div className="top-status">
            {auth?.required && (
              <button
                onClick={async () => {
                  await api("/auth/logout", {});
                  location.reload();
                }}
              >
                Sign out
              </button>
            )}
            <label className="network-switch" aria-label="Active Pharos network">
              <span>Network</span>
              <select value={boot.networkId} onChange={(event) => changeNetwork(event.target.value)}>
                {boot.networks.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <span
              className={`dot ${health?.rpc.status === "connected" ? "green" : ""}`}
            />
            {account && walletChain !== null && walletChain !== boot.network.chainId && <span className="network-mismatch">Wallet on chain {walletChain}</span>}
            {account ? (
              <>
                <button className="wallet-button" onClick={disconnect}>
                  <Wallet size={14} />
                  {`${account.slice(0, 6)}…${account.slice(-4)}`}
                </button>
                <button
                  className="icon wallet-disconnect"
                  onClick={disconnect}
                  aria-label="Disconnect wallet"
                  title="Disconnect wallet"
                >
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <button className="wallet-button" onClick={connect}>
                <Wallet size={14} />
                Connect wallet
              </button>
            )}
          </div>
        </header>
        <main>
          {error && (
            <div role="alert" className="error-banner">
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                ×
              </button>
            </div>
          )}
          {module ? (
            <Suspense fallback={<p>Loading module…</p>}>
              <Workspace
                key={`${boot.networkId}:${module.id}`}
                module={module}
                network={boot.network}
                account={account}
                refresh={refresh}
                health={health}
                configuration={boot.configuration}
              />
            </Suspense>
          ) : (
            <>
              {page !== "home" && <div className="page-heading">
                <div>
                  <p className="eyebrow">PHAROS WORKSPACE</p>
                  <h1>{title}</h1>
                  <p>
                    {page === "dashboard"
                      ? "One workspace for Pharos intelligence and execution."
                      : page === "infrastructure"
                        ? "Inspect the actual services behind every feature."
                        : "Review evidence, configuration and execution state."}
                  </p>
                </div>
                <button className="secondary" onClick={refresh}>
                  <RefreshCw size={14} />
                  Refresh
                </button>
              </div>}
              {page === "dashboard" && (
                <>
                  <div className="stats">
                    <div>
                      <span>Features</span>
                      <strong>
                        {boot.modules.length}
                        <small>available</small>
                      </strong>
                    </div>
                    <div>
                      <span>Connections ready</span>
                      <strong>
                        {ready}
                        <small>of {boot.modules.length}</small>
                      </strong>
                    </div>
                    <div>
                      <span>Latest RPC block</span>
                      <strong className="block-number">
                        {health?.rpc.details?.block || "—"}
                      </strong>
                    </div>
                    <div>
                      <span>Recorded executions</span>
                      <strong>
                        {history.length}
                        <small>recent</small>
                      </strong>
                    </div>
                  </div>
                  <div className="dashboard-grid">
                    <section className="panel">
                      <div className="section-heading">
                        <h2>Infrastructure</h2>
                        <a href="#infrastructure">
                          Inspect <ArrowUpRight size={13} />
                        </a>
                      </div>
                      {[
                        ["rpc", "Pharos RPC"],
                        ["chain", "Chain MCP"],
                        ["docs", "Developer Docs MCP"],
                        ["skill", "SkillEngine"],
                      ].map(([key, label]) => (
                        <div className="connection-row" key={key}>
                          <span>{label}</span>
                          <Badge status={health?.[key]?.status} />
                        </div>
                      ))}
                      <p className="note">
                        Readiness indicates available dependencies. Configure
                        contract-specific sources inside each feature.
                      </p>
                    </section>
                    <section className="panel feature-coverage">
                      <div className="section-heading">
                        <h2>Feature readiness</h2>
                        <span className="muted">Live connections only</span>
                      </div>
                      <p>
                        Each workspace validates its own inputs before it runs. Features that use protocols or alert channels need your verified configuration before live use.
                      </p>
                      <div className="coverage-bar" aria-label={`${ready} of ${boot.modules.length} feature dependencies connected`}>
                        <span style={{ width: `${(ready / boot.modules.length) * 100}%` }} />
                      </div>
                      <div className="coverage-labels">
                        <span>{ready} connection-ready</span>
                        <a href="#infrastructure">Review connections <ArrowUpRight size={12} /></a>
                      </div>
                    </section>
                    <section className="panel">
                      <div className="section-heading">
                        <h2>Active monitors</h2>
                        <span className="muted">
                          {jobs.filter((j) => j.enabled).length} running
                        </span>
                      </div>
                      {jobs.length ? (
                        jobs.map((j) => (
                          <div className="connection-row" key={j.id}>
                            <span>
                              {
                                boot.modules.find((m) => m.id === j.module)
                                  ?.title
                              }
                              <small>
                                {j.error
                                  ? "Last run failed"
                                  : new Date(j.next_run).toLocaleString()}
                              </small>
                            </span>
                            <button
                              className="secondary"
                              onClick={async () => {
                                try {
                                  await api(`/jobs/${j.id}`, {
                                    enabled: !j.enabled,
                                  });
                                  refresh();
                                } catch (e) {
                                  setError(e.message);
                                }
                              }}
                            >
                              {j.enabled ? "Pause" : "Resume"}
                            </button>
                          </div>
                        ))
                      ) : (
                        <div className="empty">
                          <Activity size={25} />
                          <h3>No active monitors</h3>
                          <p>
                            Start a monitor from a feature workspace.
                            <br />
                            Its cursor and history survive restarts.
                          </p>
                        </div>
                      )}
                    </section>
                  </div>
                  <History rows={history.slice(0, 8)} modules={boot.modules} />
                  {history.some((h) => h.status === "failed") && (
                    <section className="panel">
                      <h2>Recent failures</h2>
                      {history
                        .filter((h) => h.status === "failed")
                        .slice(0, 3)
                        .map((h) => (
                          <p className="failure" key={h.id}>
                            {h.module}: {h.error?.message}
                          </p>
                        ))}
                    </section>
                  )}
                </>
              )}
              {page === "home" && (
                <section className="welcome-hero">
                  <div className="mesh-field" aria-hidden="true" />
                  <div className="welcome-content">
                    <div className="hero-logo"><img src="/assets/pharos-logo.jpg" alt="Pharos" /></div>
                    <p className="eyebrow">ON-CHAIN OPERATIONS WORKSPACE</p>
                    <h1>Pharos Onchain<br />Wizard</h1>
                    <p>Operate, monitor, and verify Pharos workflows from one secure, non-custodial workspace.</p>
                    <div className="hero-actions"><a className="primary hero-primary" href="#dashboard">Open dashboard <ArrowUpRight size={15} /></a><a className="secondary hero-link" href="#doc-search">Explore features <span aria-hidden="true">→</span></a></div>
                    <div className="hero-foot"><span>{boot.modules.length} guided features</span><span>Real chain evidence</span><span>Explicit signatures only</span></div>
                  </div>
                </section>
              )}
              {["activity", "traces", "logs"].includes(page) && (
                <History
                  rows={
                    page === "traces"
                      ? history.filter(
                          (r) => r.result?.trace || r.result?.decision,
                        )
                      : page === "logs"
                        ? history.filter((r) => r.error)
                        : history
                  }
                  modules={boot.modules}
                  expanded
                />
              )}
              {page === "infrastructure" && (
                <div className="infra-grid">
                  {[
                    ["rpc", "Pharos RPC"],
                    ["chain", "Chain MCP"],
                    ["docs", "Developer Docs MCP"],
                    ["skill", "SkillEngine"],
                  ].map(([key, label]) => (
                    <section className="panel" key={key}>
                      <div className="section-heading">
                        <h2>{label}</h2>
                        <Badge status={health?.[key]?.status} />
                      </div>
                      <p>
                        {health?.[key]?.error?.message ||
                          "Read-only connection details and discovered capabilities."}
                      </p>
                      <Details
                        value={
                          health?.[key]?.details || {
                            status: "No successful connection yet",
                          }
                        }
                      />
                    </section>
                  ))}
                </div>
              )}
              {page === "wallet" && (
                <section className="panel narrow">
                  <h2>Wallet connection</h2>
                  <p>{account || "No wallet connected"}</p>
                  {account ? (
                    <button className="secondary" onClick={disconnect}>
                      <LogOut size={14} />
                      Disconnect wallet
                    </button>
                  ) : (
                    <button className="primary" onClick={connect}>
                      <Wallet size={14} />
                      Connect wallet
                    </button>
                  )}
                  <p className="note">
                    {walletProvider
                      ? "A browser wallet was detected. Connect it to continue."
                      : "No browser wallet was detected in this browser profile."}
                    <br />
                    Keys stay in your wallet. Every transaction requires
                    explicit review and a wallet signature. Intent states and
                    receipts are recorded by the backend.
                  </p>
                  <p>
                    Expected chain: {boot.network.chainId} ·{" "}
                    {boot.network.symbol}
                  </p>
                </section>
              )}
              {page === "settings" && (
                <>
                  <section className="panel narrow">
                    <h2>Connection configuration</h2>
                    <p>
                      Connection states reflect the active deployment. Optional
                      alert credentials remain server-side and are never sent
                      to the browser.
                    </p>
                    <div className="connection-list">
                      <div className="connection-row">
                        <span>Pharos RPC <small>{boot.configuration.rpcHost}</small></span>
                        <Badge status="connected" />
                      </div>
                      <div className="connection-row">
                        <span>Chain MCP <small>Hosted Pharos Chain MCP</small></span>
                        <Badge status={boot.configuration.chainMcpConfigured ? "connected" : "not configured"} />
                      </div>
                      <div className="connection-row">
                        <span>Developer Docs <small>{boot.configuration.docsMode === "index" ? "Official Pharos documentation index" : "Remote Developer Docs MCP"}</small></span>
                        <Badge status={health?.docs?.status || "checking"} />
                      </div>
                      <div className="connection-row">
                        <span>SkillEngine <small>{health?.skill?.error?.message || "Requires the official package and Foundry cast runtime"}</small></span>
                        <Badge status={health?.skill?.status || "checking"} />
                      </div>
                      <div className="connection-row">
                        <span>Alert delivery <small>{boot.configuration.channelConfigured ? "A Discord or Telegram channel is configured" : "Optional — configure Discord or Telegram credentials for external alerts"}</small></span>
                        <Badge status={boot.configuration.channelConfigured ? "connected" : "not configured"} />
                      </div>
                    </div>
                    <p>
                      Network: {boot.network.name} ({boot.network.chainId})
                    </p>
                    <p className="note">
                      The hosted Chain MCP uses mainnet. Atlantic requires a matching
                      testnet MCP endpoint; RPC and wallet features work without it.
                      Server credentials remain in environment variables.
                    </p>
                  </section>
                  <section className="panel narrow">
                    <h2>Visual identity</h2>
                    <div className="brand-logo">
                      <img
                        src="/assets/pharos-logo.jpg"
                        alt="Official Pharos logo"
                      />
                    </div>
                  </section>
                </>
              )}
            </>
          )}
          <footer>
            Pharos data · explicit authorization · persistent evidence{" "}
            <span>
              {health?.checkedAt
                ? `Connections checked ${new Date(health.checkedAt).toLocaleTimeString()}`
                : "Checking connections"}
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}
function History({ rows, modules, expanded = false }) {
  return (
    <section className="panel">
      <div className="section-heading">
        <h2>Execution history</h2>
        <span className="muted">Actual recorded runs</span>
      </div>
      {!rows.length ? (
        <div className="empty">
          <h3>No executions yet</h3>
          <p>Choose a feature from the sidebar to run it.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Feature</th>
                <th>Started</th>
                <th>Status</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <a href={`#${r.module}`}>
                      {modules.find((m) => m.id === r.module)?.title ||
                        r.module}
                    </a>
                  </td>
                  <td>{new Date(r.started).toLocaleString()}</td>
                  <td>
                    <Badge status={r.status} />
                  </td>
                  <td>
                    <details open={expanded || undefined}>
                      <summary>View run</summary>
                      <Details
                        value={r.result || r.error || { status: r.status }}
                      />
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
class ErrorBoundary extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <main className="startup">
        <h1>Workspace error</h1>
        <p>{this.state.error.message}</p>
        <button onClick={() => location.reload()}>Reload</button>
      </main>
    ) : (
      this.props.children
    );
  }
}
createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
