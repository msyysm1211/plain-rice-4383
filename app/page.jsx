"use client";
import { useEffect, useState, useRef } from "react";
import { Icon, Logo, clock, isFree } from "./club/ui";
import { Staff, Guest, Revenue, Insights } from "./club/Desk";
import { Actions } from "./club/Actions";
import "./club/arena.css";
import "./club/detail.css";

const tabs = {
  all: ["grid", "三端同屏"],
  guest: ["phone", "顾客端"],
  staff: ["screen", "网管端"],
  owner: ["chart", "经营看板"],
};
const authKey = "arena.ticket.v2";
function storedRole(value) {
  try {
    if (value === undefined) return sessionStorage.getItem(authKey);
    if (value) sessionStorage.setItem(authKey, value);
    else sessionStorage.removeItem(authKey);
  } catch {
    // Storage-blocking browsers can still run in this window.
  }
}
async function call(body, image) {
  let data, headers;
  if (image) {
    data = new FormData();
    data.set("data", JSON.stringify(body));
    data.set("image", image);
  } else {
    data = JSON.stringify(body);
    headers = { "Content-Type": "application/json" };
  }
  const r = await fetch("/api/arena", {
    method: "POST",
    body: data,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(image ? 40000 : 16000),
  });
  const v = await r.json().catch(() => ({ error: "访问已失效，请从 ESA 或主持人入口重新进入" }));
  if (!r.ok || v.error) throw Object.assign(new Error(v.error || "服务暂不可用"), { status: r.status });
  return v;
}
const explain = (e) =>
  e?.name === "TimeoutError" || e instanceof TypeError ? "网络连接不稳定，请刷新核对最新状态" : e.message;
function Gate({ ready, busy, login, error }) {
  return (
    <div className="arena ac-gate">
      <div>
        <Logo />
        <h1>{ready && !busy ? "门店演示" : "正在连接门店…"}</h1>
        {ready && (
          <button className="ac-btn hot wide" disabled={busy} onClick={() => login()}>
            {busy ? "连接中…" : "进入三端同屏"}
            <Icon i="arrow" />
          </button>
        )}
        {error && (
          <p className="ac-warn" role="alert">
            {error}
          </p>
        )}
        {ready && error && (
          <a className="ac-btn wide" href="/?demo=1">进入独立演示</a>
        )}
        <p className="ac-help">
          演示使用模拟余额，不产生真实扣款。
        </p>
        {ready && (
          <a href="/qiwu" className="ac-txt" style={{ marginTop: 18 }}>
            访问原栖物店铺 <Icon i="right" size={14} />
          </a>
        )}
      </div>
    </div>
  );
}
export default function Arena() {
  const [d, update] = useState(null),
    [busy, setBusy] = useState(false),
    [ready, setReady] = useState(false),
    [error, err] = useState("");
  const [modal, show] = useState(null),
    [message, msg] = useState(""),
    [tab, view] = useState("all"),
    [links, setLinks] = useState({});
  const [chosen, choose] = useState(8),
    [selected, select] = useState(8),
    [now, time] = useState(0),
    [lost, lostSync] = useState("");
  const session = useRef(null),
    rev = useRef(-1),
    since = useRef(0),
    timer = useRef(),
    active = useRef(false),
    starting = useRef(false),
    reading = useRef(false),
    last = useRef(null);
  function tell(text, bad = false) {
    if (bad) {
      err(text);
      return;
    }
    clearTimeout(timer.current);
    msg(text);
    timer.current = setTimeout(() => msg(""), 2400);
  }
  function open(kind, val) {
    err("");
    msg("");
    show([kind, val]);
  }
  function close() {
    err("");
    show(null);
  }
  function exit() {
    session.current?.close?.();
    session.current = null;
    rev.current = -1;
    last.current = null;
    storedRole(null);
    close();
    update(null);
    setReady(true);
    view("all");
    setLinks({});
  }
  function receive(next) {
    if (next.rev < rev.current || (next.rev === rev.current && next.now < last.current?.now)) return;
    const old = last.current;
    const mine = next.seats.find((s) => s.session?.member === (next.role === "guest" ? next.me : "m0"));
    if (next.started !== old?.started) {
      select(mine?.no || next.orders.find((o) => o.state === "new")?.no || 8);
      choose(8);
      if (old) close();
    } else if (next.rev > rev.current) {
      const arrived = next.orders.find((o) => o.state === "new" && !old.orders.some((x) => x.id === o.id));
      const started = next.seats.find(
        (p) => p.session?.id && !old.seats.some((s) => s.session?.id === p.session.id && s.no === p.no),
      );
      if (arrived || started) select(arrived?.no || started.no);
    }
    since.current = next.now - Date.now();
    time(next.now);
    rev.current = next.rev;
    last.current = next;
    update(next);
    lostSync("");
  }
  async function sync() {
    const room = session.current;
    if (!room || reading.current === room) return;
    reading.current = room;
    try {
      const next = await room.request({ op: "snapshot" });
      if (session.current === room) receive(next);
    } catch (e) {
      if (session.current === room) {
        if (e.status === 401 || !last.current) {
          exit();
          err(explain(e));
        } else lostSync(explain(e));
      }
    } finally {
      if (reading.current === room) reading.current = null;
    }
  }
  async function login(ticket) {
    if (active.current) return;
    setBusy(true);
    active.current = true;
    err("");
    try {
      const url = new URL(location.href);
      const debug = url.hostname.endsWith(".debug.er.aliyun-esa.net");
      const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
      if (!ticket && (url.searchParams.get("demo") === "1" || (!debug && !loopback))) ticket = "demo:host";
      if (!ticket && loopback) {
        const mode = await fetch("/api/arena", { cache: "no-store" }).then((r) => r.json());
        if (mode.mode !== "local") ticket = "demo:host";
      }
      if (ticket?.startsWith("demo:")) {
        const { openRoom } = await import("./club/browser-room.mjs");
        session.current = await openRoom(ticket);
      } else {
        const t = ticket || (await call({ op: "login" })).ticket;
        session.current = { request: (cmd, image) => call({ ...cmd, ticket: t }, image) };
      }
      storedRole(ticket && ticket !== "demo:host" ? ticket : null);
      await sync();
    } catch (e) {
      err(explain(e));
    } finally {
      setBusy(false);
      active.current = false;
      setReady(true);
    }
  }
  useEffect(() => {
    if (!starting.current) {
      starting.current = true;
      const url = new URL(location.href),
        args = new URLSearchParams(url.hash.slice(1)),
        inbound = args.get("ticket");
      const specified = url.searchParams.get("view");
      if (Object.hasOwn(tabs, specified)) view(specified);
      const fresh = url.searchParams.has("esa_er_token") || url.searchParams.get("demo") === "1";
      const ticket = inbound || (fresh ? null : storedRole());
      try {
        sessionStorage.removeItem("arena.preview");
        sessionStorage.removeItem("arena.ticket.v1");
      } catch {}
      if (url.hash || url.searchParams.has("esa_er_token")) {
        url.hash = "";
        url.searchParams.delete("esa_er_token");
        history.replaceState(null, "", url.pathname + url.search);
      }
      login(ticket);
    }
    document.documentElement.lang = "zh-CN";
    function visible() {
      if (!document.hidden && !active.current) sync();
    }
    const poll = setInterval(visible, 2400),
      tick = setInterval(() => time(Date.now() + since.current), 1000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  const role = d?.role === "host" ? tab : d?.role;
  const host = d?.role === "host";
  const me = d?.members.find((m) => m.id === (host ? "m0" : d.me));
  const playing = me ? d.seats.find((p) => p.session?.member === me.id) : null;
  const pick = isFree(d?.seats[chosen - 1]) ? d.seats[chosen - 1] : d?.seats.find(isFree);
  async function act(cmd, success, file) {
    if (active.current) return false;
    active.current = true;
    setBusy(true);
    err("");
    const room = session.current;
    try {
      const next = await room.request({ ...cmd, key: crypto.randomUUID() }, file);
      if (session.current !== room) return false;
      receive(next);
      if (cmd.op === "move") select(cmd.target);
      if (cmd.op === "start") select(cmd.no);
      if (cmd.op === "close") {
        choose(cmd.no);
        open(
          "paid",
          next.receipts.find((r) => r.id === cmd.sid),
        );
      } else if (cmd.op !== "toggle") close();
      tell(success);
      return true;
    } catch (e) {
      if (e.status === 401) exit();
      else await sync();
      err(explain(e));
      return false;
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  async function distribute() {
    if (active.current) return;
    setBusy(true);
    active.current = true;
    try {
      const { origin, ...list } = await session.current.request({ op: "links" });
      const next = { portable: !!origin };
      for (const [k, v] of Object.entries(list))
        next[k] = (origin || location.origin) + "/#ticket=" + encodeURIComponent(v);
      setLinks(next);
      open("links");
    } catch (e) {
      err(explain(e));
    } finally {
      setBusy(false);
      active.current = false;
    }
  }
  if (!d) return <Gate {...{ ready, busy, login, error }} />;
  const compact = role === "all",
    cloud = d.backend === "cloud";
  const shared = { d, busy, now, act, open, compact, select };
  function change(key) {
    view(key);
    err("");
    const url = new URL(location.href);
    if (key === "all") url.searchParams.delete("view");
    else url.searchParams.set("view", key);
    history.replaceState(null, "", url.pathname + url.search);
  }
  function chooseFree(n) {
    choose(n);
    select(n);
  }
  function chooseSeat(n) {
    select(n);
    if (!playing && isFree(d.seats[n - 1])) choose(n);
  }
  return (
    <div className={"arena ac-view-" + role}>
      <header className="ac-header">
        <div className="ac-inner">
          <Logo />
          {host ? (
            <nav>
              {Object.entries(tabs).map(([key, [icon, label]]) => (
                <button key={key} aria-pressed={role === key} onClick={() => change(key)}>
                  <Icon i={icon} size={17} />
                  {label}
                </button>
              ))}
            </nav>
          ) : (
            <strong className="ac-role">{tabs[role][1]}</strong>
          )}
          <div className="ac-tools">
            {host && (
              <>
                <button className="ac-btn" onClick={distribute} disabled={busy}>
                  <Icon i="qr" size={16} />
                  三端入口
                </button>
                <button
                  className="ac-icon"
                  onClick={() => open("reset")}
                  aria-label="重开演示"
                  title="重开演示"
                  disabled={busy}
                >
                  <Icon i="reset" />
                </button>
              </>
            )}
            <button
              className="ac-icon"
              aria-label="退出演示"
              title="退出演示"
              disabled={busy}
              onClick={() => open("exit")}
            >
              <Icon i="logout" />
            </button>
          </div>
        </div>
      </header>
      <div className="ac-inner">
        <div className="ac-row ac-branch">
          <div>
            <h1>杭州 · 滨江店</h1>
            <span className={lost ? "ac-off" : ""}>
              <i />
              {lost ? "重新连接中" : busy ? "正在保存" : cloud ? "云端同步" : d.backend === "browser" ? "独立演示" : "本机彩排"}
            </span>
          </div>
          <div>
            <small>演示门店 · 模拟结算</small>
            <time>{clock(now, 8)}</time>
          </div>
        </div>
        {lost && (
          <div className="ac-warn ac-row" role="alert">
            {lost}
            <button onClick={sync}>重试</button>
          </div>
        )}
        <div className="ac-board">
          {(compact || role === "guest") && (
            <Guest {...shared} {...{ me, playing, pick }} choose={chooseFree} />
          )}
          {(compact || role === "staff") && (
            <Staff {...shared} focus={d.seats[selected - 1]} select={chooseSeat} />
          )}
          {(compact || role === "owner") && <Revenue d={d} open={open} />}
          {role === "owner" && <Insights d={d} open={open} />}
        </div>
        <div className="ac-foot">
          <div>
            {cloud ? (
              <>
                <span>
                  <Icon i="bolt" size={14} /> EFC 业务处理
                </span>
                <span>
                  <Icon i="database" size={14} /> {d.storage || "Supabase"} · v{d.rev}
                </span>
                <span>
                  <Icon i="photo" size={14} /> OSS 商品图 {d.products.filter((p) => p.image).length}
                </span>
              </>
            ) : d.backend === "browser" ? (
              <span>{d.persistent ? "仅保存在当前浏览器" : "仅当前窗口可用"} · v{d.rev}</span>
            ) : (
              <span>本机内存彩排 · v{d.rev} · 未连接云服务</span>
            )}
          </div>
          {cloud && host && <a className="ac-txt" href="/?demo=1" target="_blank" rel="noopener noreferrer">独立演示</a>}
          <a className="ac-txt" href="/qiwu">访问原栖物店铺 <Icon i="right" size={14} /></a>
        </div>
      </div>
      {modal && (
        <Actions
          key={modal[0]}
          {...{ modal, busy, d, act, open, close, pick, playing, links, tell, error, exit }}
          choose={chooseFree}
        />
      )}
      {!modal && (message || error) && (
        <button
          role="status"
          onClick={() => {
            msg("");
            err("");
          }}
          className={"ac-toast " + (error ? "bad" : "")}
        >
          <Icon i={error ? "x" : "check"} />
          {error || message}
        </button>
      )}
    </div>
  );
}
