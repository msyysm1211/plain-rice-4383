import { authenticate, login, links, perform, readImage, local, requireHostEntry } from "./store.mjs";
import { Problem } from "./engine.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const json = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
function fail(e) {
  if (e instanceof Problem) return json({ error: e.message }, e.status);
  console.warn("ARENA request", e?.name || "ERROR");
  return json({ error: "无法连接服务，请检查网络后刷新" }, 502);
}
export async function GET(req) {
  try {
    const p = new URL(req.url).searchParams;
    if (!p.has("image")) return json({ mode: local ? "local" : "cloud" });
    return await readImage(p.get("image"), p.get("v"));
  } catch (e) {
    return fail(e);
  }
}
export async function POST(req) {
  try {
    if (req.headers.get("sec-fetch-site") === "cross-site") return json({ error: "只允许同源操作" }, 403);
    const type = req.headers.get("content-type") || "";
    const multipart = type.startsWith("multipart/form-data;");
    if (Number(req.headers.get("content-length")) > (multipart ? 5260000 : 8192))
      return json({ error: "请求过大" }, 413);
    if (!multipart && !type.startsWith("application/json")) return json({ error: "无效请求" }, 415);
    const form = multipart ? await req.formData() : null;
    let body;
    try {
      body = form ? JSON.parse(form.get("data")) : await req.json();
    } catch {
      return json({ error: "无法读取请求" }, 400);
    }
    if (!body || typeof body.op !== "string") return json({ error: "请求不完整" }, 400);
    if (body.op === "login") return json({ ticket: login(req.headers) });
    const actor = authenticate(body.ticket);
    if (actor.role === "host") requireHostEntry(req.headers);
    if (body.op === "links") return json(links(actor));
    return json(await perform(body, actor, form?.get("image")));
  } catch (e) {
    return fail(e);
  }
}
