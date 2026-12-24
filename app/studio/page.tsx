"use client";

import { useEffect, useRef, useState } from "react";

import { catalog, photo } from "../catalog";

type Job = {
  id: string; name: string; format: string; quality: number; target_width: number;
  source_bytes: number; source_width: number; source_height: number; source_type: string;
  out_bytes: number; out_width: number; out_height: number; state: keyof typeof labels;
  generation: number; revision: number; received_id: string; topic_id: string; deliveries: number;
  created_at: string; updated_at: string; consumed_at: string; finished_at: string;
  acked_at: string; checksum: string; detail: string;
};
const labels = { created: "写入中", queued: "待消费", processing: "处理中", done: "已完成", failed: "失败" };
const paths = {
  upload: "M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5",
  down: "M12 3v13m-5-5 5 5 5-5M4 16v3q0 2 2 2h12q2 0 2-2v-3",
  image: "M5 3H19Q21 3 21 5V19Q21 21 19 21H5Q3 21 3 19V5Q3 3 5 3M3 17l5-5 4 4 4-5 5 6M16 7h.1v.1H16z",
  tune: "M4 7h5m4 0h7M4 17h9m4 0h3M9 5h4v4H9zM13 15h4v4h-4z",
  close: "M6 6l12 12M6 18 18 6", arrow: "M4 12h16m-7-7 7 7-7 7",
  refresh: "M20 10A8 8 0 1 0 19 16M20 4v6h-6", enter: "M13 5h6v14h-6M3 12h12m-5-5 5 5-5 5",
  log: "M3 6v5h5M3 11a9 9 0 1 1 2 7M12 7v5l3 2", code: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
  check: "M4 12l5 5 11-11", stack:"M3 7l9-5 9 5-9 5-9-5Zm0 5 9 5 9-5M3 17l9 5 9-5",
};
function Icon({name}: {name: keyof typeof paths}) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
const size = (n: number) => n >= 1048576 ? (n / 1048576).toFixed(2) + " MB" : (n / 1024).toFixed(1) + " KB";
const time = (s: string) => s ? new Date(s).toLocaleString("zh-CN", { hour12: false }) : "—";
const pending = (j: Job) => j.state === "queued" || j.state === "processing" || j.state === "created" || (!!j.received_id && !j.acked_at);
const info = (e: unknown) => e instanceof Error ? e.message : "请求未成功";
const sessionKey = "pixel.session.v1";
function save(url: string, job: Job) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = job.name.replace(/\.[^.]+$/, "") + "-pixel." + job.format;
  anchor.click();
}
function Details({job}: {job: Job}) {
  return <div className="pf-detail">
    <div><b>Supabase · 任务</b><code>{job.id}</code><small>第 {job.generation} 次提交 · 修订 {job.revision} · {time(job.updated_at)}</small></div>
    <div><b>MNS · 发布</b><code>{job.topic_id || "等待发布回执"}</code><small>主题标签 pixelflow</small></div>
    <div><b>MNS · 消费 {job.deliveries} 次</b><code>{job.received_id || "等待队列投递"}</code><small>{time(job.consumed_at)}</small></div>
    <div><b>{job.acked_at ? "MNS · 已确认删除 · 204" : "MNS · 未确认删除"}</b><small>{time(job.acked_at)}</small></div>
    {job.checksum && <div className="pf-wide"><b>OSS · 已回读校验</b><code>SHA-256 {job.checksum}</code></div>}
    {job.detail && <strong className="pf-wide">{job.detail}</strong>}
  </div>;
}

export default function PixelFlow() {
  const [session, setSession] = useState("");
  const [local, setLocal] = useState(false);
  const [ready, setReady] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [selected, setSelected] = useState(0);
  const [active, setActive] = useState("");
  const [expanded, setExpanded] = useState("");
  const [source, setSource] = useState("");
  const [result, setResult] = useState("");
  const [split, setSplit] = useState(50);
  const [sku, setSku] = useState(catalog[0].sku);
  const [covers, setCovers] = useState<Record<string,string>>({});
  const [format, setFormat] = useState("webp");
  const [width, setWidth] = useState("960");
  const [quality, setQuality] = useState(82);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState("");
  const [history, setHistory] = useState(false);
  const [filter, setFilter] = useState("all");
  const [notice, setNotice] = useState("");
  const [fingerprint, setFingerprint] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const run = useRef(false);
  const chosen = files[selected];
  const current = jobs.find(j => j.id === active);
  const previews = history ? jobs.filter(j => filter === "all" || j.state === filter) : jobs.slice(0, 5);
  const queued = jobs.some(pending);

  function lock() {
    sessionStorage.removeItem(sessionKey);
    setSession(""); setJobs([]); setActive(""); setReady(false);
    setCovers({}); setLocal(false); setNotice(""); setFingerprint(""); setExpanded("");
  }
  async function call(op: string, fields: Record<string, string | File> = {}, key = session) {
    const form = new FormData();
    form.append("ticket", key);
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    const response = await fetch("/api/pixel?op=" + op, { method: "POST", body: form, cache: "no-store" });
    if (response.ok && op === "file" && response.headers.get("Content-Type")?.startsWith("image/")) return response.blob();
    const data = await response.json().catch(() => null);
    if (response.status === 401) lock();
    if (data?.fingerprint) setFingerprint(data.fingerprint);
    if (!response.ok || !data || op === "file") throw new Error(data?.error || "调试域名或函数响应异常 · HTTP " + response.status);
    return data;
  }
  async function refresh(key: string): Promise<Job[]> {
    const { jobs: fresh, fixture } = await call("list", {}, key);
    setJobs(fresh); setReady(true); setLocal(fixture); setFingerprint("");
    const gallery = await fetch("/api/pixel", { cache: "no-store" }).then(r => r.json()).catch(() => ({}));
    setCovers(gallery.covers || {});
    return fresh;
  }
  async function work(key: string, action?: () => Promise<void>, pull = true) {
    if (run.current) return;
    run.current = true;
    setNotice(""); setBusy("同步中");
    try {
      if (action) await action();
      let rows = await refresh(key);
      for (let i = 0, empty = 0; pull && i < 18 && rows.some(pending); i++) {
        setBusy("消费队列");
        const reply = await call("consume", {}, key);
        rows = await refresh(key);
        if (reply.empty || reply.busy) {
          if (++empty >= 3 && rows.some(pending)) {
            setNotice("暂时没有可见消息。等待投递或 90 秒可见性超时后，再点「继续消费」。");
            break;
          }
        } else empty = 0;
      }
    } catch (e) {
      setNotice(info(e));
      if (action) await refresh(key).catch(() => {}); else if (!ready) setReady(false);
    } finally { run.current = false; setBusy(""); }
  }
  useEffect(() => {
    document.title = "PixelFlow · 图片处理工作台";
    const item = new URLSearchParams(window.location.search).get("sku");
    if (item && catalog.some(x => x.sku === item)) setSku(item);
    const saved = sessionStorage.getItem(sessionKey);
    if (saved) { setSession(saved); void work(saved); }
  }, []);
  useEffect(() => {
    let stale = false;
    const urls: string[] = [];
    function preview(blob: Blob, setter: (url:string) => void) {
      if (!stale) { const url = URL.createObjectURL(blob); urls.push(url); setter(url); }
    }
    setSource(""); setResult(""); setSplit(50);
    if (chosen) preview(chosen, setSource);
    else if (active && session && current) {
      const failed = (e:unknown) => { if (!stale) setNotice(info(e)); };
      call("file", { id: active, kind: "source" }).then(blob => preview(blob, setSource)).catch(failed);
      if (current.state === "done") call("file", { id: active, kind: "result" }).then(blob => preview(blob, setResult)).catch(failed);
    }
    return () => { stale = true; urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [chosen, active, session, current?.state, current?.generation]);

  async function unlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password"));
    form.reset(); setNotice(""); setBusy("解锁中");
    try {
      const res = await fetch("/api/pixel?op=login", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: password });
      const reply = await res.json().catch(() => null);
      if (!reply?.ticket) throw new Error(reply?.error || "未能访问函数 · HTTP " + res.status);
      sessionStorage.setItem(sessionKey, reply.ticket);
      setSession(reply.ticket); modal.current?.close();
      await work(reply.ticket);
    } catch (e) { setNotice(info(e)); }
    finally { setBusy(""); }
  }
  function pick(list: File[]) {
    if (!list.length || busy) return;
    if (list.length > 8 || list.some(f => f.size > 5242880 || !f.size || !/^image\/(jpeg|png|webp)$/.test(f.type))) {
      setNotice("请选择 1 至 8 张 PNG、JPEG 或 WebP 图片，单张不超过 5 MB。"); return;
    }
    setFiles(list); setSelected(0); setActive(""); setHistory(false);
    if (!fingerprint) setNotice("");
  }
  async function productImage() {
    const item = catalog.find(p => p.sku === sku);
    if (!item) return;
    try {
      const data = await fetch(photo(item), { referrerPolicy: "no-referrer" });
      if (!data.ok || !data.headers.get("Content-Type")?.startsWith("image/")) throw new Error();
      const blob = await data.blob();
      pick([new File([blob], item.sku + ".jpg", { type: blob.type })]);
    } catch { setNotice("未能读取商品样图，请改用本地图片。"); }
  }
  async function sample() {
    try {
      const data = await fetch("/images/public-horizon.png");
      if (!data.ok || !data.headers.get("Content-Type")?.startsWith("image/")) throw new Error("示例图加载失败");
      pick([new File([await data.blob()], "horizon.png", { type: "image/png" })]);
    } catch (e) { setNotice(info(e)); }
  }
  function open(job: Job) {
    setFiles([]); setActive(job.id); setExpanded(job.id); setHistory(false);
    window.scrollTo({ top: 0 });
  }
  function submit() {
    if (!session) { modal.current?.showModal(); return; }
    if (!files.length) { input.current?.click(); return; }
    void work(session, async () => {
      for (let i = 0; i < files.length; i++) {
        setBusy("提交 " + (i+1) + "/" + files.length);
        const { job } = await call("submit", { file: files[i], format, quality: String(quality), width });
        setFiles(files.slice(i + 1)); setSelected(0); setActive(job.id); setExpanded(job.id);
      }
    });
  }
  async function download(job: Job) {
    try {
      const url = URL.createObjectURL(await call("file", { id: job.id, kind: "result" }));
      save(url, job); setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) { setNotice(info(e)); }
  }
  const validWidth = width === "0" || (Number.isInteger(+width) && +width >= 64 && +width <= 4096);
  const savings = current?.out_bytes ? Math.round((1 - current.out_bytes / current.source_bytes)*100) : 0;
  const selectFile = () => input.current?.click();

  return <div className="pf" lang="zh-CN">
    <header><div className="pf-bar">
      <span className="pf-logo"><i><Icon name="stack"/></i>PixelFlow</span>
      <nav>{["工作台","处理记录"].map((name,i) => <button key={name} aria-pressed={history === !!i}
        onClick={() => setHistory(!!i)}>{name}</button>)}</nav>
      <a href="/qiwu">返回店铺</a><a className="pf-efc" href="/efc"><Icon name="code"/> EFC 诊断</a>
      <button className="pf-btn" disabled={!!busy} onClick={() => session ? lock() : modal.current?.showModal()}>
        <Icon name="enter"/>{session ? "锁定" : "解锁工作台"}</button>
    </div></header>
    <section className="pf-body">
      <div className="pf-row pf-title"><h1>{history ? "处理记录" : "商品图工作台"}</h1>
        <div className="pf-side">{local && <span>本地测试</span>}
          <span className={ready ? "pf-live" : ""}>{ready ? "Supabase 已连接" : session ? "数据未同步" : "未解锁"}</span>
        </div>
      </div>
      {notice && <div role="alert" className="pf-alert">{notice}
        {fingerprint && <details><summary>数据库初始化信息</summary>pixelflow_jobs · 部署指纹 <code>{fingerprint}</code></details>}
      </div>}
      {!history && <div className="pf-grid">
        <div className="pf-panel pf-left">
          <div className="pf-row"><h2><Icon name="image"/>{result ? "效果对比" : "原始图片"}</h2>
            {chosen || current ? <button className="pf-text" disabled={!!busy} onClick={() => {setFiles([]);setActive("");}}>清空预览</button>
              : <button className="pf-text" disabled={!!busy} onClick={sample}>试用示例图 <Icon name="arrow"/></button>}</div>
          <input hidden type="file" multiple accept="image/png,image/jpeg,image/webp" ref={input}
            onChange={e => {pick(Array.from(e.target.files || [])); e.target.value = "";}}/>
          <div className={"pf_canvas " + (drag ? "pf-drag" : "")}
            onDragOver={e => {e.preventDefault();setDrag(true);}} onDragLeave={() => setDrag(false)}
            onDrop={e => {e.preventDefault();setDrag(false);pick(Array.from(e.dataTransfer.files));}}>
            {!chosen && !current ? <div className="pf-drop">
              <div className="pf-illustration" aria-hidden="true"><i/><i/><img alt="" src="/images/public-horizon.png"/></div>
              <h3>拖放图片到这里</h3>
              <p>PNG、JPEG、WebP · 最多 8 张，每张 5 MB 以内</p>
              <button className="pf-btn pf-choose" disabled={!!busy} onClick={selectFile}><Icon name="upload"/>选择图片</button>
            </div> : <div className="pf-stage">
              {source && <img alt="原图" src={source}/>}
              {result && <>
                <img alt="处理结果" src={result} style={{clipPath:"inset(0 0 0 " + split + "%)"}}/>
                <span>原图</span><span>{current?.format.toUpperCase()}</span>
                <b style={{left:split+"%"}}><i>↔</i></b>
                <input type="range" min={0} max={100} aria-label="对比原图和结果" value={split} onChange={e=>setSplit(+e.target.value)}/>
              </>}
              {!source && !result && <p>读取原图中</p>}
            </div>}
          </div>
          {files.length > 1 && <div className="pf-tabs">{files.map((item, i) => <button key={i} aria-pressed={i === selected}
            onClick={() => setSelected(i)}>{i+1}. {item.name}</button>)}</div>}
          {(chosen || current) && <div className="pf-row pf-caption">
            <span>{chosen?.name || current?.name} · {size(chosen?.size || current?.source_bytes || 0)}</span>
            {current?.out_bytes ? <em>{current.out_width} × {current.out_height} · {size(current.out_bytes)} · {savings >= 0 ? "减少 " + savings : "增加 " + -savings}%</em>
              : <button className="pf-text" disabled={!!busy} onClick={selectFile}>重新选择</button>}</div>}
        </div>
        <div className="pf-panel pf-controls">
          <div className="pf-row"><h2><Icon name="tune"/>导出设置</h2>
            <button className="pf-text" disabled={!!busy} onClick={() => {setFormat("webp");setQuality(82);setWidth("960");}}>重置</button></div>
          <fieldset disabled={!!busy}>
            <legend>图片格式</legend>
            <div className="pf-segment">{["WebP","JPEG","PNG"].map(f =>
              <button key={f} aria-pressed={format === f.toLowerCase()} onClick={()=>setFormat(f.toLowerCase())}>{f}</button>)}</div>
            <label htmlFor="pf-width">最大宽度</label>
            <div className="pf-dims"><input id="pf-width" aria-invalid={!validWidth} type="number" min={0} max={4096}
              value={width} placeholder="64 – 4096" onChange={e=> setWidth(e.target.value)}/><span>px</span>
              <button aria-pressed={width === "0"} onClick={()=>setWidth(width === "0" ? "960" : "0")}>原尺寸</button></div>
            <small>{validWidth ? "保持宽高比，不放大小图" : "请填写 64 至 4096 的整数，或选择原尺寸"}</small>
            <div className="pf-row"><label htmlFor="pf-quality">图片质量</label><b>{format === "png" ? "无损" : quality + "%"}</b></div>
            <input className="pf-range" type="range" id="pf-quality" value={quality} min={10} max={100}
              disabled={format === "png"} onChange={e => setQuality(+e.target.value)}/>
            <div className="pf-row"><small>更小体积</small><small>更高画质</small></div>
          </fieldset>
          {result && current ? <div className="pf-actions">
            <button className="pf-btn" onClick={selectFile} disabled={!!busy}>换图</button>
            <button className="pf-btn pf-primary" onClick={() => save(result,current)}><Icon name="down"/>下载结果</button></div>
            : <button className="pf-btn pf-primary" disabled={!!busy || !validWidth || (!!current && !chosen)}
              onClick={submit}>{busy || (current && !chosen ? labels[current.state] : files.length ? "开始处理" + (files.length > 1 ? " · " + files.length + " 张" : "") : "添加图片")}<Icon name="arrow"/></button>}
        </div>
      </div>}
      {!history && session && <div className="pf-panel pf-publish">
        <div><h2>店铺主图</h2><small>{covers[sku] ? "已使用处理后的图片" : "当前使用默认商品图"} · 仅发布已确认的导出结果</small></div>
        <select aria-label="关联商品" value={sku} onChange={e=>setSku(e.target.value)}>
          {catalog.map(item=><option value={item.sku} key={item.sku}>{item.name}</option>)}
        </select>
        <button className="pf-btn" disabled={!!busy} onClick={productImage}>载入商品样图</button>
        <button className="pf-btn" disabled={!!busy || !current?.acked_at || current?.state !== "done" || current.id===covers[sku]}
          onClick={()=>work(session,async()=>{await call("cover",{sku,id:active});},false)}>
          {covers[sku] && covers[sku]===active ? "已设为主图" : "发布为商品主图"}
        </button>
        {covers[sku] && <button className="pf-text" disabled={!!busy} onClick={()=>work(session,async()=>{await call("cover",{sku,id:""});},false)}>恢复默认图</button>}
      </div>}
      <div className="pf-panel pf-recent">
        <div className="pf-row"><h2><Icon name="log"/>{history ? "最近 60 条任务" : "最近任务"}</h2>
          <div className="pf-side">
            {history && <select aria-label="筛选状态" value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="all">全部状态</option>{Object.entries(labels).map(([key,title])=><option key={key} value={key}>{title}</option>)}</select>}
            {session && <button className="pf-text" disabled={!!busy} onClick={() => work(session)}><Icon name="refresh"/>{busy || (queued ? "继续消费" : "刷新")}</button>}
            {!history && <button className="pf-text" onClick={()=>setHistory(true)}>查看全部 <Icon name="arrow"/></button>}
          </div>
        </div>
        {!previews.length ? <p className="pf-empty">{!session ? "解锁工作台后可提交图片和查看处理记录" : busy ? "正在同步任务" : !ready ? "等待连接 Supabase" : "暂无处理记录"}</p>
          : previews.map(j => <div key={j.id} className="pf-record">
            <div className="pf-job">
              <button className="pf-name" onClick={()=>open(j)}>{j.name}<small>{time(j.created_at)}</small></button>
              <span>{j.source_type.toUpperCase()} → {j.format.toUpperCase()}<small>{size(j.source_bytes)} → {j.out_bytes ? size(j.out_bytes) : "—"}</small></span>
              <span className={"pf-state pf-"+j.state}>{labels[j.state]}<small>{j.acked_at ? "MNS 已确认" : j.received_id ? "待确认" : j.topic_id ? "已发布" : "—"}</small></span>
              <div className="pf-side">
                {j.state === "done" && <button className="pf-text" aria-label={"下载 " + j.name} onClick={()=>download(j)}><Icon name="down"/></button>}
                {(j.state === "failed" || (j.state !== "done" && Date.now()-Date.parse(j.updated_at)>120000)) &&
                  <button disabled={!!busy} className="pf-text" onClick={()=>work(session, async()=>{ await call("retry",{id:j.id}); })}>重试</button>}
                <button className="pf-text" aria-expanded={expanded === j.id} onClick={()=>setExpanded(expanded===j.id ? "" : j.id)}>{expanded===j.id ? "收起" : "详情"}</button>
              </div>
            </div>
            {expanded===j.id && <Details job={j}/>}
          </div>)}
      </div>
      <footer>原图和结果保存在私有 OSS。工作台打开时由 EFC 拉取消息，关闭后可重新进入继续消费。</footer>
    </section>
    <dialog ref={modal} onClose={()=>{modal.current?.querySelector("form")?.reset();}}>
      <form onSubmit={unlock}>
        <div className="pf-row"><h2>解锁工作台</h2><button type="button" aria-label="关闭" onClick={()=>modal.current?.close()}><Icon name="close"/></button></div>
        <label htmlFor="pf-key">工作台口令</label>
        <input id="pf-key" type="password" name="password" autoComplete="current-password" required maxLength={256}/>
        <p>使用店铺管理员口令，本标签页会话有效期为 4 小时。</p>
        {notice && <div role="alert" className="pf-alert">{notice}</div>}
        <button type="submit" className="pf-btn pf-primary" disabled={!!busy}>{busy || "解锁"}</button>
      </form>
    </dialog>
  </div>;
}
