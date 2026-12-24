import { createHmac, createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { catalog } from "../../catalog";
import { authorized, workspaceClients } from "../efc/probe.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const queue = "plain-rice-4383-pixelflow";
const table = "pixelflow_jobs";
const maxFile = 5 * 1024 * 1024;
const formats = ["webp", "jpeg", "png"];
const maxPixels = 16000000;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const json = (data, status = 200) => Response.json(data, { status, headers });
const now = () => new Date().toISOString();
const hash = data => createHash("sha256").update(data).digest("hex");
const sign = value => createHmac("sha256", process.env.EFC_DEMO_TOKEN).update(value).digest("hex");
const same = (a, b) => typeof a === "string" && /^[a-f0-9]{64}$/.test(a) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const validId = id => typeof id === "string" && /^[0-9a-f-]{36}$/.test(id);
const messageId = value => typeof value === "string" && /^[\w.-]{1,128}$/.test(value);
const objectKey = (job, output) => "pixelflow/" + job.id + (output
  ? "/export-" + job.generation + "." + job.format : "/original." + job.source_type);

class Failure extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}
function requireValue(value, reason, status = 400) {
  if (!value) throw new Failure(reason, status);
}
function describe(error) {
  if (error instanceof Failure) return error.message;
  const code = error?.code || error?.name;
  return typeof code === "string" && /^[a-zA-Z0-9_]{1,56}$/.test(code) ? code : "请求失败";
}
async function step(label, operation) {
  try { return await operation(); }
  catch (error) { throw new Failure(label + " · " + describe(error)); }
}
function validTicket(value) {
  if (typeof value !== "string" || !/^\d{13}\.[a-f0-9]{64}$/.test(value)) return false;
  const [expires, mac] = value.split(".");
  return Number(expires) > Date.now() && same(mac, sign("pixel-session:" + expires));
}
function store(clients, workspace, orders = false) {
  const supabase = createClient(clients.url, clients.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: { "x-pixel-workspace": workspace },
      fetch: (url, init) => fetch(url, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) })
    }
  });
  const rows = () => supabase.from(orders ? "pixelflow_orders" : table);
  async function query(operation, request) {
    const { data, status, error } = await request;
    if (error || !Array.isArray(data)) {
      throw new Failure("Supabase " + operation + " · HTTP " + status + " · " + describe(error));
    }
    return data;
  }
  return {
    covers: () => query("SELECT", supabase.from("pixelflow_covers").select("sku,job_id")),
    cover: (sku, job_id) => query("UPSERT", supabase.from("pixelflow_covers").upsert({ sku, job_id }).select()),
    recent: () => query("SELECT", rows().select("*").order("created_at", { ascending: false }).limit(60)),
    async find(id, optional = false) {
      requireValue(validId(id), "任务编号无效");
      const [job] = await query("SELECT", rows().select("*").eq("id", id).limit(1));
      if (optional && !job) return null;
      requireValue(job, "任务不存在或不可见", 404);
      return job;
    },
    async add(values) {
      const [job] = await query("INSERT", rows().insert(values).select());
      requireValue(job, "Supabase 未返回新记录", 502);
      return job;
    },
    async change(job, patch) {
      // Compare-and-swap prevents a late message overwriting a newer attempt.
      const [next] = await query("UPDATE", rows().update({
        ...patch, updated_at: now(), revision: job.revision + 1
      }).eq("id", job.id).eq("revision", job.revision).select());
      requireValue(next, "记录已更新，请刷新", 409);
      return next;
    }
  };
}
// Read fixed image headers without a native addon. OSS IMG performs decoding/encoding.
function imageMeta(bytes) {
  const str = (start, length) => bytes.toString("latin1", start, start + length);
  if (bytes.length < 26) return;
  if (bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" && str(12, 4) === "IHDR") {
    for (let i = 8; i + 12 <= bytes.length; i += bytes.readUInt32BE(i) + 12) {
      if (str(i + 4, 4) === "acTL") return;
      if (str(i + 4, 4) === "IDAT") return { format: "png", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
    }
  }
  if (str(0, 4) === "RIFF" && str(8, 4) === "WEBP" && bytes.length >= 30) {
    const kind = str(12, 4);
    if (kind === "VP8X" && !(bytes[20] & 2)) {
      return { format: "webp", width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
    }
    if (kind === "VP8L" && bytes[20] === 47) {
      const size = bytes.readUInt32LE(21);
      return { format: "webp", width: 1 + (size & 16383), height: 1 + ((size >>> 14) & 16383) };
    }
    if (kind === "VP8 " && bytes.readUIntBE(23, 3) === 0x9d012a) {
      return { format: "webp", width: bytes.readUInt16LE(26) & 16383, height: bytes.readUInt16LE(28) & 16383 };
    }
  }
  if (bytes.readUInt16BE(0) === 0xffd8) {
    let i = 2;
    while (i + 9 <= bytes.length && bytes[i] === 255) {
      if (bytes[i + 1] === 255) { i++; continue; }
      if ([0xc0, 0xc1, 0xc2].includes(bytes[i + 1])) {
        return { format: "jpeg", width: bytes.readUInt16BE(i + 7), height: bytes.readUInt16BE(i + 5) };
      }
      const length = bytes.readUInt16BE(i + 2);
      if (length < 2 || bytes[i + 1] === 0xda) break;
      i += length + 2;
    }
  }
}
async function processImage(oss, job, format, width, quality) {
  const process = "image/auto-orient,1" + (width ? "/resize,m_lfit,w_" + width + ",limit_1" : "") +
    "/format," + (format === "jpeg" ? "jpg" : format) + (format === "png" ? "" : "/quality,Q_" + quality);
  const { content: data } = await step("OSS IMG", () => oss.get(objectKey(job, false), { process }));
  const info = imageMeta(data);
  requireValue(info?.format === format && info.width && info.height && (!width || info.width <= width),
    "OSS IMG 返回的格式或宽度不符", 502);
  return { data, info };
}
async function inspect(form) {
  const file = form.get("file");
  const format = form.get("format");
  const width = Number(form.get("width"));
  const quality = Number(form.get("quality"));
  requireValue(file && file.size > 0 && file.size <= maxFile, "单张图片上限为 5 MB");
  requireValue(formats.includes(format) && Number.isInteger(width) && (width === 0 || width >= 64 && width <= 4096)
    && Number.isInteger(quality) && quality >= 10 && quality <= 100, "请检查导出设置");
  const bytes = Buffer.from(await file.arrayBuffer());
  const info = imageMeta(bytes);
  requireValue(info && info.width && info.height && info.width * info.height <= maxPixels, "仅支持 1600 万像素以内的静态 PNG、JPEG、WebP");
  const { width: w, height: h } = info;
  return { bytes, values: {
    id: randomUUID(), name: Array.from(file.name.replace(/[/\\\u0000-\u001f]/g, "_")).slice(0, 140).join("") || "image",
    format, quality, target_width: width, state: "created",
    source_width: w, source_height: h, source_type: info.format, source_bytes: bytes.length,
    source_hash: hash(bytes)
  } };
}
async function put(oss, job, bytes, output = false) {
  const result = await step("OSS PUT", () => oss.put(objectKey(job, output), bytes, {
    mime: "image/" + (output ? job.format : job.source_type),
    headers: output ? {} : { "x-oss-forbid-overwrite": "true" }
  }));
  requireValue(result.res?.status === 200, "OSS 写入未确认", 502);
}
async function read(oss, job, output = false) {
  const { content } = await step("OSS GET", () => oss.get(objectKey(job, output)));
  requireValue(Buffer.isBuffer(content) && hash(content) === (output ? job.checksum : job.source_hash),
    "OSS 文件校验失败", 502);
  return content;
}
function envelope(job) {
  const payload = (job.lines ? "order1." : "pf1.") + job.id + "." + job.generation;
  return payload + "." + sign(payload);
}
function unpack(body) {
  let payload = String(body ?? "").trim();
  if (!/^(pf1|order1)\./.test(payload)) payload = Buffer.from(payload, "base64").toString().trim();
  const [version, id, attempt, mac, ...extra] = payload.split(".");
  requireValue(!extra.length && ["pf1", "order1"].includes(version) && validId(id) && /^\d+$/.test(attempt) &&
    same(mac, sign([version, id, attempt].join("."))), "MNS 消息签名或格式不匹配，未确认", 422);
  return { id, generation: Number(attempt), order: version === "order1" };
}
async function publish(db, clients, job, bytes) {
  let receipt;
  try {
    const { oss, mns } = await clients.cloud();
    if (bytes) await put(oss, job, bytes);
    else if (!job.lines) await read(oss, job);
    // An inexpensive preview also ensures the stored source decodes before publishing.
    if (!job.lines) await processImage(oss, job, "webp", 240, 75);
    receipt = await step("MNS 发布", () => mns.publishMessage(clients.topic, {
      MessageBody: envelope(job), MessageTag: "pixelflow"
    }));
    requireValue(receipt.code === 201 && messageId(receipt.body?.MessageId), "MNS 发布未确认", 502);
  } catch (e) {
    await db.change(job, { state: "failed", detail: describe(e), finished_at: now() });
    throw e;
  }
  const queued = await db.change(job, { state: "queued", topic_id: receipt.body.MessageId });
  console.info("PIXELFLOW", job.id, "published", queued.topic_id);
  return queued;
}
async function convert(oss, job) {
  await read(oss, job);
  const { data, info } = await processImage(oss, job, job.format, job.target_width, job.quality);
  requireValue(data.length <= 10 * 1024 * 1024, "导出超过 10 MB，请降低宽度或改用 WebP");
  const checksum = hash(data);
  await put(oss, job, data, true);
  await read(oss, { ...job, checksum }, true);
  return { state: "done", checksum, out_bytes: data.length, out_width: info.width, out_height: info.height };
}

async function consume(clients, workspace) {
  const { oss, mns } = await clients.cloud();
  let result;
  try {
    result = await mns.receiveMessage(queue, 1);
  } catch (e) {
    if (e.name === "MNSMessageNotExistError") return { empty: true };
    throw new Failure("MNS ReceiveMessage · " + describe(e));
  }
  const message = result.body;
  requireValue(result.code === 200 && messageId(message?.MessageId) && message.ReceiptHandle,
    "MNS 接收响应异常 · HTTP " + result.code, 502);
  const { id, generation, order } = unpack(message.MessageBody);
  const db = store(clients, workspace, order);
  let job = await db.find(id);
  requireValue(job.generation >= generation, "任务版本异常，未确认", 409);
  if (job.generation === generation && !["done", "failed"].includes(job.state)) {
    // Publication and the receipt write can race with another open tab.
    if (job.state === "created" && Date.now() - Date.parse(job.updated_at) < 15000) {
      return { busy: true };
    }
    if (job.state === "processing" && Date.now() - Date.parse(job.updated_at) < 75000) {
      return { busy: true };
    }
    job = await db.change(job, { state: "processing", consumed_at: now(), received_id: message.MessageId,
      deliveries: Math.max(job.deliveries + 1, Number(message.DequeueCount) || 1), detail: null });
    console.info("PIXELFLOW", id, "received", job.received_id, job.deliveries);
    let patch;
    try { patch = order ? confirmOrder(job) : await convert(oss, job); }
    catch (e) { patch = { state: "failed", detail: describe(e) }; }
    job = await db.change(job, { ...patch, finished_at: now() });
  }
  // Commit the outcome first. Redelivery of a terminal job only retries the ACK.
  const ack = await step("MNS DeleteMessage", () => mns.deleteMessage(queue, message.ReceiptHandle));
  requireValue(ack.code === 204, "MNS 删除未确认 · HTTP " + ack.code, 502);
  console.info("PIXELFLOW", job.id, "deleted", message.MessageId, ack.code);
  if (job.generation === generation && !job.acked_at) job = await db.change(job, { acked_at: now() });
  return { job, ack: 204 };
}

const skuAllowed = sku => catalog.some(item => item.sku === sku);

function orderValues(form) {
  const id = form.get("id");
  requireValue(validId(id), "订单号无效");
  let cart;
  try { cart = JSON.parse(form.get("cart")); } catch {}
  requireValue(cart && !Array.isArray(cart) && typeof cart === "object", "购物袋无效");
  const lines = Object.entries(cart).map(([sku, qty]) => {
    const item = catalog.find(row => row.sku === sku);
    requireValue(item && Number.isInteger(qty) && qty >= 1 && qty <= 9, "请核对商品和数量");
    return { sku, qty, price: item.price, name: item.name };
  });
  requireValue(lines.length > 0, "购物袋为空");
  const total = lines.reduce((sum, item) => sum + item.price * item.qty, 0);
  return { id, lines, total, state: "created" };
}

async function checkout(db, clients, form) {
  const values = orderValues(form);
  const existing = await db.find(values.id, true);
  if (existing) {
    const matches = existing.total === values.total && existing.lines.length === values.lines.length &&
      values.lines.every(line => existing.lines.some(row => line.sku === row.sku && line.qty === row.qty));
    requireValue(matches, "订单号已使用，请刷新购物袋", 409);
    return existing;
  }
  const job = await db.add(values);
  return publish(db, clients, job);
}

function confirmOrder(job) {
  const sum = job.lines.reduce((total, line) => total + line.qty * line.price, 0);
  requireValue(job.total === sum && sum > 0, "订单金额不一致", 409);
  return { state: "done" };
}

// The public store can read only the current, explicitly published derivative per SKU.
// Neither source files, queue payloads, unlisted results nor customer orders are exposed.
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const sku = searchParams.get("sku");
    if (sku) requireValue(skuAllowed(sku), "未知商品", 404);
    const clients = workspaceClients();
    const db = store(clients, sign("pixel-db-workspace-v1"));
    const covers = await db.covers();
    if (!sku) return json({ covers: Object.fromEntries(covers.filter(c => c.job_id).map(c => [c.sku, c.job_id])) });
    const cover = covers.find(row => row.sku === sku);
    requireValue(cover?.job_id && cover.job_id === searchParams.get("v"), "商品图未发布", 404);
    const job = await db.find(cover.job_id);
    requireValue(job.state === "done" && job.acked_at, "商品图未完成", 404);
    const { oss } = await clients.cloud();
    return new Response(await read(oss, job, true), { headers: {
      ...headers, "Content-Type": "image/" + job.format, "Cache-Control": "private, max-age=60"
    } });
  } catch { return json({ error: "暂无已发布商品图" }, 404); }
}

export async function POST(request) {
  let fingerprint;
  try {
    const op = new URL(request.url).searchParams.get("op");
    requireValue(request.headers.get("sec-fetch-site") !== "cross-site", "仅允许同源调用", 403);
    requireValue(process.env.EFC_DEMO_TOKEN?.length >= 20, "工作台口令未配置", 503);
    if (op === "login") {
      const key = process.env.PIXELFLOW_TOKEN || process.env.EFC_DEMO_TOKEN;
      requireValue(await authorized(request, { EFC_DEMO_TOKEN: key }), "工作台口令有误", 401);
      const expires = Date.now() + 4 * 60 * 60 * 1000;
      return json({ ticket: expires + "." + sign("pixel-session:" + expires) });
    }
    const maxBody = (op === "submit" ? maxFile : 0) + 8192;
    const size = Number(request.headers.get("content-length"));
    requireValue(size <= maxBody, "请求过大", 413);
    requireValue(request.headers.get("content-type")?.startsWith("multipart/form-data;"), "请求格式无效", 415);
    const form = await request.formData().catch(() => null);
    requireValue(validTicket(form?.get("ticket")), "会话已失效，请重新解锁", 401);
    const clients = workspaceClients();
    const workspace = sign("pixel-db-workspace-v1");
    const db = store(clients, workspace, ["orders", "order", "resend"].includes(op));
    if (op === "order") return json({ order: await checkout(db, clients, form) }, 201);
    if (op === "orders") return json({ orders: await db.recent(), fixture: process.env.EFC_TEST_FIXTURE === "loopback" });
    if (op === "cover") {
      const sku = form.get("sku");
      const id = form.get("id");
      requireValue(skuAllowed(sku), "未知商品");
      if (id) {
        const image = await db.find(id);
        requireValue(image.state === "done" && image.acked_at, "仅能发布已确认的结果", 409);
      }
      const [cover] = await db.cover(sku, id || null);
      requireValue(cover && cover.job_id === (id || null), "未收到主图更新回执", 502);
      return json({ cover });
    }
    if (op === "list") {
      fingerprint = hash(workspace);
      return json({ jobs: await db.recent(), fixture: process.env.EFC_TEST_FIXTURE === "loopback" });
    }
    if (op === "consume") return json(await consume(clients, workspace));
    if (op === "submit") {
      const { bytes, values } = await inspect(form);
      return json({ job: await publish(db, clients, await db.add(values), bytes) }, 201);
    }
    const job = await db.find(form.get("id"));
    if (op === "retry" || op === "resend") {
      const stale = Date.now() - Date.parse(job.updated_at) > 120000;
      requireValue(job.state === "failed" || (stale && job.state !== "done"), "当前任务无需重试", 409);
      const next = await db.change(job, { state: "created", generation: job.generation + 1, detail: null,
        deliveries: 0, received_id: null, topic_id: null, consumed_at: null, finished_at: null, acked_at: null });
      return json({ job: await publish(db, clients, next) });
    }
    requireValue(op === "file", "未知操作");
    const output = form.get("kind") === "result";
    requireValue(!output || job.state === "done", "结果尚不可用", 409);
    const { oss } = await clients.cloud();
    if (form.get("kind") === "thumb") {
      const thumb = await processImage(oss, job, "webp", 240, 75);
      return new Response(thumb.data, { headers: { ...headers, "Content-Type": "image/webp" } });
    }
    const bytes = await read(oss, job, output);
    return new Response(bytes, { headers: { ...headers, "Content-Type": "image/" + (output ? job.format : job.source_type) } });
  } catch (e) {
    const status = e instanceof Failure ? e.status : 502;
    const error = describe(e);
    if (status >= 500) console.warn("PIXELFLOW", status, error);
    return json({ error, fingerprint }, status);
  }
}
