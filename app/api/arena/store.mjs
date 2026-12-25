import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { arenaClients } from "../efc/probe.mjs";
import { Problem, seed, apply, view } from "./engine.mjs";

const table = "arena_rooms_v1";
const demo =
  process.env.ARENA_LOCAL === "rehearsal" && !process.env.ARENA_SECRET_V1 && !process.env.EFC_DEMO_TOKEN;
const rehearsal = (globalThis.__arenaData ??= { row: null, objects: new Map(), seed: randomUUID() });
function sign(data) {
  const k = demo ? rehearsal.seed : process.env.ARENA_SECRET_V1;
  if (!k || k.length < 32) throw new Problem("EFC 尚未绑定网咖工作区", 503);
  return createHmac("sha256", k).update(data).digest("hex");
}
function equal(a, b) {
  return (
    typeof a === "string" &&
    a.length === b.length &&
    /^[a-f0-9]+$/.test(a) &&
    timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}
// ESA authenticates its debug domain before routing to this app. A custom
// domain, forwarded host or user-supplied URL parameter is not a host grant.
export function requireHostEntry(headers) {
  if (demo) return;
  const host = headers.get("host")?.toLowerCase();
  if (!/^plain-rice-4383-\d+\.debug\.er\.aliyun-esa\.net$/.test(host) ||
      headers.get("origin") !== "https://" + host)
    throw new Problem("请从 ESA 控制台访问云端门店", 403);
}
export function login(headers) {
  requireHostEntry(headers);
  return token("host");
}
function token(role, member = "-") {
  const value = role + "." + member + "." + (Date.now() + 8 * 3600000);
  return value + "." + sign("session:" + value);
}
export function authenticate(value) {
  if (typeof value === "string" && value.length < 140) {
    const [role, member, expires, mac, ...extra] = value.split(".");
    if (
      !extra.length &&
      Number(expires) > Date.now() &&
      equal(mac, sign("session:" + role + "." + member + "." + expires))
    )
      return { role, member };
  }
  throw new Problem("请重新进入演示", 401);
}
export function links(actor) {
  if (actor.role !== "host") throw new Problem("仅主持人可以分发入口", 403);
  const origin = process.env.ARENA_ROLE_ORIGIN || "";
  return {
    // Only role tickets go to the public domain. Never share ESA credentials.
    origin: !demo && /^https:\/\/[a-z0-9.-]+$/i.test(origin) ? origin : "",
    guest: token("guest", "m0"),
    second: token("guest", "m1"),
    staff: token("staff"),
    owner: token("owner"),
  };
}
function failure(err, action) {
  const code = String(err?.code || err?.name || "").match(/^[\w.-]{1,50}$/)?.[0] || "UNKNOWN";
  console.warn("ARENA", action, code);
  if (["42P01", "PGRST205"].includes(code)) throw new Problem("演示表尚未就绪，请检查数据库迁移", 503);
  throw new Problem(action + "失败 · " + code, 502);
}
export function database() {
  if (demo)
    return {
      async read() {
        return structuredClone((rehearsal.row ??= { doc: seed(), revision: 1 }));
      },
      async put(expected, doc) {
        if (rehearsal.row.revision !== expected) return false;
        rehearsal.row = { revision: expected + 1, doc: structuredClone(doc) };
        return true;
      },
    };
  const { url, key } = arenaClients();
  const id = sign("arena-room-v1")
    .slice(0, 32)
    .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
  const client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: {
      headers: { "x-arena-workspace": sign("arena-db-v1") },
      fetch: (url, init) =>
        fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(8500), redirect: "error" }),
    },
  });
  const rows = () => client.from(table);
  return {
    async read() {
      for (let i = 0; i < 2; i++) {
        const { data, error } = await rows().select("revision,doc").eq("id", id).limit(1);
        if (error) failure(error, "Supabase 查询");
        if (data?.[0]) return data[0];
        if (i === 0) {
          const { error: e } = await rows().insert({ id, doc: seed() });
          if (e && e.code !== "23505") failure(e, "Supabase 新建");
        }
      }
      throw new Problem("演示表没有返回可用数据", 503);
    },
    async put(revision, doc) {
      const { data, error } = await rows()
        .update({ revision: revision + 1, doc, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("revision", revision)
        .select("revision");
      if (error) failure(error, "Supabase 更新");
      return data?.[0]?.revision === revision + 1;
    },
  };
}
function signedImage(key) {
  return "/api/arena?image=" + key + "&v=" + sign("image:" + key).slice(0, 32);
}
export async function readImage(key, v) {
  if (!/^[a-f0-9-]{36}\.(png|webp|jpeg)$/.test(key) || !equal(v, sign("image:" + key).slice(0, 32)))
    throw new Problem("图片不存在", 404);
  const buffer = demo
    ? rehearsal.objects.get(key)
    : (await (await arenaClients().oss()).get("arena-v1/products/" + key)).content;
  if (!buffer) throw new Problem("图片不存在", 404);
  return new Response(buffer, {
    headers: {
      "Content-Type": "image/" + key.split(".")[1],
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
function response(row, actor) {
  const state = view(row.doc, row.revision, actor);
  return {
    ...state,
    backend: demo ? "local" : "cloud",
    products: state.products.map((p) => (p.image ? { ...p, image: signedImage(p.image) } : p)),
  };
}
async function imageFile(file) {
  if (!file || !file.size || file.size > 5242880) throw new Problem("商品图大小不能超过 5 MB", 400);
  const b = Buffer.from(await file.arrayBuffer());
  const type =
    b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
      ? "png"
      : b.subarray(0, 3).toString("hex") === "ffd8ff"
        ? "jpeg"
        : b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP"
          ? "webp"
          : "";
  if (!type || b.length < 32) throw new Problem("请选择 PNG、JPEG 或 WebP 图片", 400);
  const key = randomUUID() + "." + type;
  return {
    key,
    async upload() {
      if (demo) {
        rehearsal.objects.set(key, b);
        return;
      }
      try {
        const oss = await arenaClients().oss();
        const k = "arena-v1/products/" + key;
        const ret = await oss.put(k, b, {
          mime: "image/" + type,
          headers: { "x-oss-forbid-overwrite": "true" },
        });
        if (ret.res?.status !== 200) throw Error("OSS");
        const check = await oss.get(k);
        if (!b.equals(check.content)) throw Error("OSS");
      } catch (e) {
        failure(e, "OSS 商品图写入与回读");
      }
    },
  };
}
export async function perform(cmd, actor, file = null, db = database()) {
  if (cmd.op === "checkImage") {
    if (actor.role !== "host") throw new Problem("仅主持人可以核验图片", 403);
    const probe = await imageFile(file);
    await probe.upload();
    return { image: signedImage(probe.key), backend: demo ? "local" : "cloud" };
  }
  if (cmd.op === "snapshot") return response(await db.read(), actor);
  const asset = cmd.op === "product" ? await imageFile(file) : null;
  if (asset) cmd.image = asset.key;
  let saved = false;
  for (let n = 0; n < 6; n++) {
    const row = await db.read();
    const { replay, data } = apply(row.doc, cmd, actor);
    if (replay) return response(row, actor);
    if (asset && !saved) {
      await asset.upload();
      saved = true;
    }
    if (await db.put(row.revision, data)) {
      return response({ doc: data, revision: row.revision + 1 }, actor);
    }
  }
  throw new Problem("门店正在处理其他操作，请刷新后重试");
}
export const local = demo;
