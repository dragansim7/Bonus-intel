import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const DOMAIN_KEY = "pokies.domainList.v1";
const CACHE_KEY = "pokies.bonusCache.v1";
const RUN_KEY = "pokies.bonusRun.v1";

function load(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function save(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function normalizeDomain(input) {
  let value = String(input || "").trim().toLowerCase();
  value = value.replace(/^(?:https?:\/\/)/, "");
  value = value.split(/[/?#]/)[0];
  value = value.replace(/:\d+$/, "");
  value = value.replace(/^www\./, "").replace(/\.$/, "");
  return value;
}

function isPublicHostname(domain) {
  if (!domain || domain.includes("localhost") || domain.includes("127.") || domain.includes("0.0.") || domain.includes("192.168.") || domain.includes("10.") || domain.includes("172.")) return false;
  if (!domain.includes(".")) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(domain)) return false;
  if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) return false;
  const suffix = domain.split(".").pop();
  if (["local", "internal", "invalid", "test", "example"].includes(suffix)) return false;
  return true;
}

function splitDomains(text) {
  return String(text).split(/[\n,\s;]+/).map(normalizeDomain).filter(isPublicHostname);
}

function mergeDomainList(current, incoming) {
  const byDomain = new Map(current.map((row) => [row.domain, row]));
  const added = [];
  incoming.forEach((domain) => {
    if (!byDomain.has(domain)) {
      const row = { domain, addedAt: new Date().toISOString(), source: "custom", status: "unknown" };
      byDomain.set(domain, row);
      added.push(row);
    }
  });
  return { list: [...byDomain.values()], added: added.length };
}

function Icon({ name, size = 18 }) {
  const paths = {
    plus: <><path d="M12 5v14M5 12h14" /></>,
    list: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>,
    upload: <><path d="M12 16V4M7.5 8.5 12 4l4.5 4.5" /><path d="M5 20h14" /></>,
    download: <><path d="M12 4v12M7.5 11.5 12 16l4.5-4.5" /><path d="M5 20h14" /></>,
    refresh: <><path d="M20 6v5h-5" /><path d="M18.5 15a8 8 0 1 1-1.8-8.7L20 11" /></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v5M14 11v5" /></>,
    eyeoff: <><path d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 4.2A10.7 10.7 0 0 1 12 4c5.5 0 9 8 9 8a17 17 0 0 1-2.1 3.2M6.6 6.6C4.2 8.2 3 12 3 12s3.5 8 9 8a9.7 9.7 0 0 0 4.1-1" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    stop: <><rect x="7" y="7" width="10" height="10" rx="1" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function App() {
  const [route, setRoute] = useState(location.pathname === "/bonuses" ? "/bonuses" : "/intel");
  useEffect(() => {
    if (location.pathname !== "/intel" && location.pathname !== "/bonuses") history.replaceState({}, "", "/intel");
    const onPop = () => setRoute(location.pathname === "/bonuses" ? "/bonuses" : "/intel");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const navigate = (path) => {
    history.pushState({}, "", path);
    setRoute(path);
  };
  return (
    <div className="app-shell">
      <main>{route === "/intel" ? <Intel /> : <Bonuses />}</main>
      <nav className="tabs" aria-label="Primary">
        <button className={route === "/intel" ? "active" : ""} onClick={() => navigate("/intel")}>
          <span className="tab-dot" />Intel
        </button>
        <button className={route === "/bonuses" ? "active" : ""} onClick={() => navigate("/bonuses")}>
          <span className="tab-dot" />Bonuses
        </button>
      </nav>
    </div>
  );
}

function Intel() {
  const [domains, setDomains] = useState(() => load(DOMAIN_KEY, []));
  const [oneDomain, setOneDomain] = useState("");
  const [paste, setPaste] = useState("");
  const [selected, setSelected] = useState({});
  const [message, setMessage] = useState("");
  const [latestLoading, setLatestLoading] = useState(false);
  const [statusLoading, setStatusLoading] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => save(DOMAIN_KEY, domains), [domains]);

  const addDomains = (incoming) => {
    setDomains((current) => {
      const result = mergeDomainList(current, incoming);
      setMessage(`Added ${result.added} new domain${result.added === 1 ? "" : "s"}.`);
      return result.list;
    });
  };

  const addOne = () => {
    const domain = normalizeDomain(oneDomain);
    if (!domain) return;
    if (!isPublicHostname(domain)) {
      setMessage("Enter a valid public domain.");
      return;
    }
    addDomains([domain]);
    setOneDomain("");
  };

  const pasteList = () => {
    const incoming = splitDomains(paste);
    if (!incoming.length) {
      setMessage("No public domains found.");
      return;
    }
    addDomains(incoming);
    setPaste("");
  };

  const importFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const incoming = splitDomains(text);
    if (!incoming.length) setMessage("No public domains found in the file.");
    else addDomains(incoming);
    event.target.value = "";
  };

  const latestList = async () => {
    setLatestLoading(true);
    setMessage("Fetching the latest domain list…");
    try {
      const response = await fetch("https://intel.bestpokieslist.online/public/homepage-catalogue.json", { cache: "no-store" });
      if (!response.ok) throw new Error(`Request failed (${response.status})`);
      const body = await response.json();
      const rows = Array.isArray(body?.domains) ? body.domains : [];
      const valid = rows.filter((row) => row && row.domain && row.addedAt)
        .sort((a, b) => new Date(b.addedAt) - new Date(a.addedAt));
      const unique = [];
      const seen = new Set();
      valid.forEach((row) => {
        const domain = normalizeDomain(row.domain);
        if (isPublicHostname(domain) && !seen.has(domain)) {
          seen.add(domain);
          unique.push(domain);
        }
      });
      setDomains((current) => {
        const result = mergeDomainList(current, unique);
        setMessage(`Imported ${result.added} new domain${result.added === 1 ? "" : "s"} from ${rows.length} in the latest list.`);
        return result.list;
      });
    } catch (error) {
      setMessage(error?.message && error.message !== "Failed to fetch" ? error.message : "Could not load the latest domain list.");
    } finally {
      setLatestLoading(false);
    }
  };

  const checkStatus = async () => {
    setStatusLoading(true);
    setMessage("Checking domain status…");
    const checked = await Promise.all(domains.map(async (row) => {
      let status = "unknown";
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      try {
        const response = await fetch(`https://${row.domain}/`, { method: "HEAD", cache: "no-store", redirect: "manual", signal: controller.signal });
        if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) status = "redirect";
        else if (response.status >= 500) status = "down";
        else if (response.status >= 200 && response.status < 400) status = "up";
        else if (response.status === 0) status = "unknown";
        else status = "down";
      } catch (error) {
        status = error?.name === "AbortError" ? "slow" : "down";
      } finally {
        clearTimeout(timeout);
      }
      return { ...row, status, statusCheckedAt: new Date().toISOString() };
    }));
    setDomains(checked);
    setStatusLoading(false);
    setMessage("Status check complete.");
  };

  const removeSelected = () => {
    setDomains((rows) => rows.filter((row) => !selected[row.domain]));
    setSelected({});
  };

  const hideDown = () => {
    setDomains((rows) => rows.filter((row) => row.status !== "down"));
  };

  const toggleAll = () => {
    const allSelected = domains.length > 0 && domains.every((row) => selected[row.domain]);
    setSelected(allSelected ? {} : Object.fromEntries(domains.map((row) => [row.domain, true])));
  };

  const selectedCount = Object.values(selected).filter(Boolean).length;

  return (
    <section className="screen">
      <header className="header">
        <div>
          <p className="eyebrow">Site workspace</p>
          <h1>Domain Intel</h1>
        </div>
        <span className="count-badge">{domains.length}</span>
      </header>

      <div className="hint">Add one domain, paste a list, import a .txt file, or pull the latest list. Bonuses loads the public offers for the sites on this list.</div>

      <div className="panel add-panel">
        <label className="label" htmlFor="domain">Add a domain</label>
        <div className="single-row">
          <input id="domain" value={oneDomain} onChange={(e) => setOneDomain(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addOne()} placeholder="example.com" />
          <button className="icon-button accent" onClick={addOne} aria-label="Add domain"><Icon name="plus" /></button>
        </div>
      </div>

      <div className="tool-grid">
        <button className="tool-card" onClick={() => document.querySelector("#paste-box")?.focus()}>
          <Icon name="list" /><span><strong>Paste a list</strong><small>Line, space or comma</small></span>
        </button>
        <button className="tool-card" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" /><span><strong>Import .txt</strong><small>Choose a file</small></span>
        </button>
      </div>
      <input ref={fileRef} type="file" accept=".txt,text/plain" onChange={importFile} hidden />

      <div className="panel paste-panel">
        <textarea id="paste-box" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"domain1.com\ndomain2.com"} />
        <button className="secondary-button" onClick={pasteList} disabled={!paste.trim()}>Add pasted domains</button>
      </div>

      <button className="latest-button" onClick={latestList} disabled={latestLoading}>
        {latestLoading ? <span className="spinner" /> : <Icon name="download" />}
        <span>{latestLoading ? "Fetching…" : "Add latest list"}</span>
      </button>

      {message && <div className="message" role="status">{message}</div>}

      <div className="list-section">
        <div className="list-heading">
          <label className="check-all"><input type="checkbox" checked={domains.length > 0 && domains.every((row) => selected[row.domain])} onChange={toggleAll} /><span>Domain</span></label>
          <span>Status</span>
        </div>
        {domains.length === 0 ? (
          <div className="empty-state">
            <div className="empty-mark"><Icon name="list" size={22} /></div>
            <strong>No domains yet</strong>
            <p>Add sites to start building your list.</p>
          </div>
        ) : domains.map((row) => (
          <div className="domain-row" key={row.domain}>
            <label className="domain-name">
              <input type="checkbox" checked={!!selected[row.domain]} onChange={(e) => setSelected((value) => ({ ...value, [row.domain]: e.target.checked }))} />
              <span>{row.domain}</span>
            </label>
            <span className={`status status-${row.status || "unknown"}`}>{row.status || "unknown"}</span>
          </div>
        ))}
      </div>

      {domains.length > 0 && (
        <div className="action-bar">
          <button onClick={checkStatus} disabled={statusLoading}>
            {statusLoading ? <span className="spinner dark" /> : <Icon name="refresh" />} Check status
          </button>
          <button onClick={removeSelected} disabled={!selectedCount}><Icon name="trash" /> Remove selected{selectedCount ? ` (${selectedCount})` : ""}</button>
          <button onClick={hideDown}><Icon name="eyeoff" /> Hide down</button>
        </div>
      )}
    </section>
  );
}

function classifyPromotion(promo) {
  const name = String(promo.name || "").toLowerCase();
  const condition = String(promo.claimCondition || "").toUpper();
  const percent = Number(promo.bonus || 0);
  if (name.includes("birthday")) return "Birthday";
  if (/(share|invite)/.test(name)) return "Invite / Share";
  if (condition === "DEPOSIT" && percent > 0) return "Signup Deposit";
  const isFree = condition === "FREE" || /\b(free|chip)\b/.test(name);
  if (isFree && name.includes("daily")) return "Daily Free";
  if (isFree && /(signup|sign up|register|welcome|free chip)/.test(name) && !name.includes("daily")) return "Signup Free";
  return null;
}

function promotionAmount(promo) {
  const fixed = Number(promo.bonusFixed || 0);
  const percent = Number(promo.bonus || 0);
  if (percent > 0) return `${percent}%`;
  if (fixed > 0) return `$${fixed}`;
  if (String(promo.name || "").toLowerCase().includes("birthday")) return "Available";
  return "Available";
}

const FILTERS = ["Signup Deposit", "Signup Free", "Invite / Share", "Daily Free", "Birthday"];

function Bonuses() {
  const [domains] = useState(() => load(DOMAIN_KEY, []));
  const [cache, setCache] = useState(() => load(CACHE_KEY, {}));
  const [run, setRun] = useState(() => load(RUN_KEY, { nextIndex: 0, stopped: false }));
  const [running, setRunning] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState("name");
  const stopRef = useRef(false);

  useEffect(() => save(CACHE_KEY, cache), [cache]);
  useEffect(() => save(RUN_KEY, run), [run]);

  const fetchDomain = async (domain) => {
    const body = new URLSearchParams({
      "module": "/merchants/getPublicInfo",
      "merchantId": "",
      "accessId": "",
      "accessToken": "",
      "walletIsAdmin": "",
    });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(`https://${domain}/api/v1/index.php`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
          "accept": "application/json,text/plain,*/*",
        },
        body,
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Request failed");
      const json = await response.json();
      return json?.status === "SUCCESS" && Array.isArray(json?.data?.promotions) ? json.data.promotions : [];
    } catch {
      return [];
    } finally {
      clearTimeout(timeout);
    }
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const startRun = async () => {
    if (!domains.length) return;
    setRunning(true);
    stopRef.current = false;
    let nextIndex = Math.min(run.nextIndex || 0, domains.length);
    while (nextIndex < domains.length && !stopRef.current) {
      const batch = domains.slice(nextIndex, nextIndex + 3);
      await Promise.all(batch.map(async (row) => {
        if (cache[row.domain]) return;
        const promotions = await fetchDomain(row.domain);
        setCache((old) => ({ ...old, [row.domain]: { promotions, checkedAt: new Date().toISOString() } }));
      }));
      nextIndex += batch.length;
      setRun({ nextIndex, stopped: false });
      if (nextIndex < domains.length && !stopRef.current) await sleep(900);
    }
    setRunning(false);
    setRun((old) => ({ ...old, stopped: stopRef.current }));
  };

  const stopRun = () => {
    stopRef.current = true;
  };

  const cards = useMemo(() => {
    return domains.map((row) => {
      const all = cache[row.domain]?.promotions || [];
      const promotions = all.map((promo) => ({ ...promo, slot: classifyPromotion(promo), amount: promotionAmount(promo) }))
        .filter((promo) => promo.slot && (!filter || promo.slot === filter))
        .filter((promo) => {
          if (!search.trim()) return true;
          const hay = `${promo.name || ""} ${promo.slot || ""}`.toLowerCase();
          return hay.includes(search.trim().toLowerCase());
        });
      return { domain: row.domain, promotions };
    }).filter((card) => card.promotions.length > 0);
  }, [domains, cache, filter, search]);

  const sortedCards = useMemo(() => {
    const copy = [...cards];
    copy.sort((a, b) => {
      if (sort === "offer count") return b.promotions.length - a.promotions.length;
      if (sort === "amount") return (Number(b.promotions[0]?.bonusFixed || b.promotions[0]?.bonus || 0) - Number(a.promotions[0]?.bonusFixed || a.promotions[0]?.bonus || 0));
      if (sort === "max withdrawal") return (Number(b.promotions[0]?.maxWithdraw || 0) - Number(a.promotions[0]?.maxWithdraw || 0));
      if (sort === "turnover") return (Number(b.promotions[0]?.rollover || 0) - Number(a.promotions[0]?.rollover || 0));
      return a.domain.localeCompare(b.domain);
    });
    return copy;
  }, [cards, sort]);

  const loadedCount = domains.filter((row) => cache[row.domain]).length;
  const progress = domains.length ? Math.round((loadedCount / domains.length) * 100) : 0;
  const inProgress = run.nextIndex > 0 && run.nextIndex < domains.length;

  return (
    <section className="screen bonuses-screen">
      <header className="header">
        <div>
          <p className="eyebrow">Public offers</p>
          <h1>Bonus Finder</h1>
        </div>
        <span className="count-badge">{cards.length}</span>
      </header>

      <div className="run-panel panel">
        <div className="run-top">
          <div><strong>{running ? "Loading offers" : inProgress ? "Run stopped" : loadedCount ? "Run complete" : "Ready"}</strong><small>{loadedCount} of {domains.length} sites checked</small></div>
          {domains.length > 0 && (running ? (
            <button className="stop-button" onClick={stopRun}><Icon name="stop" /> Stop</button>
          ) : (
            <button className="load-button" onClick={startRun} disabled={!domains.length}><Icon name="refresh" /> {inProgress ? "Resume" : "Load bonuses"}</button>
          ))}
        </div>
        <div className="progress"><span style={{ width: `${progress}%` }} /></div>
      </div>

      {domains.length === 0 ? (
        <div className="empty-state bonus-empty">
          <div className="empty-mark"><Icon name="download" size={22} /></div>
          <strong>Start in Domain Intel</strong>
          <p>Bonuses loads public offers for the sites on your list.</p>
          <button className="secondary-button" onClick={() => location.assign("/intel")}>Open Intel</button>
        </div>
      ) : (
        <>
          <div className="search-panel">
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search offers" aria-label="Search offers" />
          </div>
          <div className="filter-row" aria-label="Offer filters">
            <button className={!filter ? "selected" : ""} onClick={() => setFilter("")}>All</button>
            {FILTERS.map((item) => <button key={item} className={filter === item ? "selected" : ""} onClick={() => setFilter(filter === item ? "" : item)}>{item}</button>)}
          </div>
          <label className="sort-row">
            <span>Sort</span>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="name">name</option>
              <option value="amount">amount</option>
              <option value="max withdrawal">max withdrawal</option>
              <option value="turnover">turnover</option>
              <option value="offer count">offer count</option>
            </select>
          </label>

          {loadedCount === 0 && !running ? (
            <div className="empty-state">
              <strong>No offers loaded</strong>
              <p>Load bonuses to check your domain list.</p>
            </div>
          ) : sortedCards.length === 0 ? (
            <div className="empty-state">
              <strong>No matching offers</strong>
              <p>Try another filter or search.</p>
            </div>
          ) : sortedCards.map((card) => (
            <article className="offer-card" key={card.domain}>
              <div className="offer-head">
                <div><span className="site-icon">{card.domain.slice(0, 1).toUpper()}</span><strong>{card.domain}</strong></div>
                <span>{card.promotions.length} offer{card.promotions.length === 1 ? "" : "s"}</span>
              </div>
              {card.promotions.map((promo, index) => (
                <div className="offer" key={`${promo.name}-${index}`}>
                  <div className="offer-main">
                    <div><span className="slot-label">{promo.slot}</span><strong>{promo.name || "Public offer"}</strong></div>
                    <span className="amount">{promo.amount}</span>
                  </div>
                  <div className="offer-meta">
                    {promo.maxWithdraw != null && <span>Max withdraw <b>{promo.maxWithdraw}</b></span>}
                    {promo.rollover != null && <span>Turnover <b>{promo.rollover}x</b></span>}
                    {promo.minTopup != null && <span>Min top-up <b>{promo.minTopup}</b></span>}
                  </div>
                </div>
              ))}
            </article>
          ))}
        </>
      )}
    </section>
  );
}

createRoot(document.getElementById("root")).render(<App />);
