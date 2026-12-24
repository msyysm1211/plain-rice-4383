"use client";

import { useState } from "react";
import type { runProbe } from "../api/efc/probe.mjs";

type Report = Awaited<ReturnType<typeof runProbe>>;
const products = [
  { name: "Supabase", method: "读取样例表", hint: "todos · countries", color: "#087255", icon: "M4 6c0-4 16-4 16 0s-16 4-16 0v12c0 4 16 4 16 0V6M4 12c0 4 16 4 16 0" },
  { name: "OSS", method: "校验临时对象", hint: "listV2 · put · get · delete", color: "#b74d0b", icon: "M12 3 3 8l9 5 9-5-9-5ZM3 8v9l9 5 9-5V8M12 13v9M7 6l9 5" },
  { name: "MNS", method: "发布校验回执", hint: "Topic · publishMessage", color: "#2455c0", icon: "M3 4h18v13H9l-5 4v-4H3V4Zm5 5h8M8 12h5" },
];
const labels: Record<string, string> = { ok: "通过", fail: "失败", missing: "缺少配置", skip: "已跳过" };
const colors: Record<string, string> = {
  ok: "text-emerald-800 bg-emerald-50", fail: "text-red-800 bg-red-50",
  missing: "text-amber-900 bg-amber-50", skip: "text-stone-600 bg-stone-100",
};

export function ConsolePanel({ fixture }: { fixture: boolean }) {
  const [key, setKey] = useState("");
  const [network, setNetwork] = useState("private");
  const [report, setReport] = useState<Report>();
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [mode, setMode] = useState("read");
  async function invoke() {
    setPending(mode);
    setError("");
    setReport(undefined);
    try {
      const res = await fetch("/api/efc?network=" + network + "&mode=" + mode, {
        method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: key.trim(),
        cache: "no-store", redirect: "error", mode: "same-origin",
        signal: AbortSignal.timeout(55000),
      });
      const data = await res.json().catch(() => null);
      if (!Array.isArray(data?.steps) || data.fixture !== fixture) {
        setError(data?.error || "服务响应异常，HTTP " + res.status);
      } else setReport(data);
    } catch {
      setError("未收到函数回执，请先核对日志，避免重复发布。");
    } finally { setPending(""); }
  }
  const btn = "rounded-md px-3 py-2 cursor-pointer text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
  return (
    <section lang="zh-CN" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs font-semibold tracking-widest text-blue-700">ESA / EFC</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">函数集成测试</h1>
        </div>
        <span className={"rounded-md border px-3 py-1.5 text-sm " + (fixture ? "border-amber-300 bg-amber-50 text-amber-900" : "border-blue-200 bg-blue-50 text-blue-800")}>
          {fixture ? "本地模拟服务 · 真实 SDK" : "云资源模式"}
        </span>
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {products.map(({ name, method, hint, color, icon }, i) => (
          <div key={name} className="rounded-xl border border-stone-200 bg-white p-5">
            <div className="flex items-center gap-2.5">
              <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d={icon}/></svg>
              <h2 className="font-semibold">{name}</h2>
              <span className="ml-auto font-mono text-xs text-stone-500">0{i+1}</span>
            </div>
            <p className="mt-3 text-sm">{i === 0 && mode === "storage" ? "列举存储桶" : method}</p>
            <p className="mt-1 font-mono text-xs text-stone-600">{i === 0 && mode === "storage" ? "storage.listBuckets" : hint}</p>
          </div>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void invoke(); }} className="rounded-xl border border-stone-200 bg-white p-5">
        <div className="flex flex-wrap items-end gap-4">
          {[
            { title: "网络", value: network, update: setNetwork, items: [["private", "私网"], ["public", "公网"]] },
            { title: "操作", value: mode, update: setMode, items: [["read", "只读检查"], ["flow", "完整联调"], ["storage", "Storage 联调"]] },
          ].map(({ title, value, update, items }) => (
            <fieldset key={title} disabled={!!pending}>
              <legend className="mb-2 text-sm text-stone-600">{title}</legend>
              <div className="flex flex-wrap rounded-lg bg-stone-100 p-1">
                {items.map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={id === value}
                    onClick={() => { update(id); setReport(undefined); setError(""); }}
                    className={btn + (id === value ? " bg-white text-blue-800 shadow-sm" : " text-stone-600 hover:text-stone-950")}>{label}</button>
                ))}
              </div>
            </fieldset>
          ))}
          <label className="min-w-40 flex-1 text-sm text-stone-600">
            演示口令
            <input className="mt-2 block h-11 w-full rounded-lg border border-stone-300 px-3 text-stone-900 focus:outline-blue-700" autoComplete="off"
              type="password" placeholder="EFC_DEMO_TOKEN" required value={key} maxLength={256}
              onChange={e => setKey(e.target.value)} disabled={!!pending}/>
          </label>
          <button disabled={!!pending || !key.trim()} className={btn + " h-11 min-w-28 bg-blue-700 text-white enabled:hover:bg-blue-800"}>
            {pending ? "运行中…" : mode === "read" ? "运行检查" : "运行联调"}
          </button>
        </div>
        <p className="mt-4 text-sm leading-6 text-stone-600">
          {mode === "read" ? "检查存储列表、主题属性和两张示例表。仅返回数量和状态。" :
            (mode === "storage" ? "读取 Supabase 存储桶数量，跳过两张示例表。" : "读取 Supabase 示例表。") +
              "写入并回读 OSS 临时对象，向专用主题发布一条校验回执，随后清理对象。"}
        </p>
      </form>
      <div aria-live="polite" aria-busy={!!pending}>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
        {pending && <p className="text-sm text-stone-600">正在等待函数返回…</p>}
        {report && (
          <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-stone-200 px-5 py-4">
              <h2 className="font-semibold">{report.fixture ? "本地模拟" : "运行结果"} · {report.steps.filter(s => s.status === "ok").length}/{report.steps.length} 通过</h2>
              <p className="font-mono text-xs text-stone-600">Node {report.runtime} · {report.ms} ms</p>
            </div>
            {report.steps.map(s => (
              <div key={s.product + s.action} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 border-b border-stone-100 px-5 py-3 text-sm md:grid-cols-[6rem_10rem_1fr_5rem_4rem]">
                <span className="font-medium">{s.product}</span>
                <code className="text-xs">{s.action}</code>
                <span className="col-span-3 row-start-2 break-all text-sm text-stone-600 md:col-auto md:row-auto">{s.detail}</span>
                <span className={"justify-self-end rounded px-2 py-1 text-xs " + colors[s.status]}>{labels[s.status]}</span>
                <span className="col-span-3 text-xs tabular-nums text-stone-500 md:col-auto md:text-right">{s.ms} ms</span>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 px-5 py-3">
              <span className="break-all font-mono text-xs text-stone-600">ID {report.runId}</span>
              <a download={"efc-" + report.runId + ".json"} className="text-sm text-blue-700 hover:underline"
                href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(report, null, 2))}>下载结果</a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
