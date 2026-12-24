import { randomUUID, timingSafeEqual } from "node:crypto";
import OSS from "ali-oss";
import MNSClient from "@alicloud/mns";
import { URICredentialsProvider } from "@alicloud/credentials";
import { createClient } from "@supabase/supabase-js";

const timeout = 6500;
const cleanId = (v) => typeof v === "string" && /^[\w.-]{1,96}$/.test(v) ? v : "";
const missing = (field) => { throw new Problem("MISSING", field); };
class Problem extends Error {
  constructor(code, detail) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

// PCG can log request headers. Send the demo passphrase in a small POST body only.
export async function authorized(request, env = process.env) {
  const key = env.EFC_DEMO_TOKEN;
  if (!key || key.length < 20 || key.length > 256 || !request.body ||
      request.headers.get("content-type") !== "application/octet-stream") return false;
  const expected = Buffer.from(key);
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > expected.length) {
        await reader.cancel();
        return false;
      }
      chunks.push(value);
    }
  } catch { return false; }
  const provided = Buffer.concat(chunks);
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

// Only server-side integration settings determine the endpoints and resource names.
function config(env, network) {
  const read = (...names) => names.map((n) => env["DEMO_" + n]?.trim()).find(Boolean);
  const endpoint = (product) => {
    const scopes = network === "private" ? ["INTERNAL", "PRIVATE", "VPC"] : ["PUBLIC", "EXTERNAL"];
    const names = scopes.flatMap((scope) => ["ENDPOINT_", "ASSETS_ENDPOINT_", "API_ENDPOINT_"].map((kind) => product + "_" + kind + scope));
    return read(...names);
  };
  const db = network === "private"
    ? read("SUPABASE_URL_INTERNAL", "SUPABASE_URL", "SUPABASE_URL_PRIVATE")
    : read("SUPABASE_URL_PUBLIC");
  const key = read("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_KEY");
  return {
    oss: endpoint("OSS"), mns: endpoint("MNS"), db, key,
    bucket: read("OSS_ASSETS_BUCKET", "OSS_BUCKET", "OSS_BUCKET_NAME"),
    region: read("OSS_ASSETS_REGION", "OSS_REGION"), topic: read("MNS_TOPIC_NAME"),
    id: env.ALIBABA_CLOUD_ACCESS_KEY_ID, secret: env.ALIBABA_CLOUD_ACCESS_KEY_SECRET,
    sts: env.ALIBABA_CLOUD_SECURITY_TOKEN,
  };
}

// Use only the runtime-supplied provider. No request-supplied URLs or credential chain.
async function resolveSession(c, env, fixture) {
  const credentialsURI = env.ALIBABA_CLOUD_CREDENTIALS_URI;
  if ((c.id && c.secret && c.sts) || !credentialsURI) return c;
  try {
    if (fixture && new URL(credentialsURI).hostname !== "127.0.0.1") throw new Error();
    const provider = URICredentialsProvider.builder()
      .withCredentialsURI(credentialsURI)
      .withReadTimeout(timeout)
      .withConnectTimeout(timeout)
      .build();
    const { accessKeyId, accessKeySecret, securityToken } = await provider.getCredentials();
    if (!accessKeyId || !accessKeySecret || !securityToken) throw new Error();
    return { ...c, id: accessKeyId, secret: accessKeySecret, sts: securityToken, viaURI: true };
  } catch (e) {
    // The original SDK exception can include the full provider response.
    const status = e?.message?.match(/^get sts token failed, httpStatus: (\d{3}),/)?.[1];
    const reason = status ? "HTTP " + status :
      ["ECONNRESET", "ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT"].includes(e?.code) ? e.code :
      e instanceof TypeError ? "SDK 初始化或调用异常" : "未取得有效的 STS 临时凭证";
    throw new Problem("PROVIDER", "凭据 URI · " + reason);
  }
}

function urlOf(value, name, fixture) {
  if (!value) missing(name);
  const url = new URL(value.includes("://") ? value : "https://" + value);
  if (url.username || url.password || url.search || url.hash ||
      (fixture ? url.hostname !== "127.0.0.1" : url.protocol !== "https:")) {
    throw new Problem("ENDPOINT", "检查服务端地址及协议");
  }
  return url;
}

// Exercise the real constructors before reporting which documented inputs are absent.
// No application credentials, raw SDK payloads or provider URLs belong in the result.
function fromGuide(c, make) {
  const absent = [!c.id && "ID", !c.secret && "Secret", !c.sts && "Token"].filter(Boolean);
  let client;
  try {
    client = make();
  } catch (error) {
    if (!absent.length) throw error;
    const reason = [
      "require accessKeyId, accessKeySecret",
      'must pass in "opts.accessKeyID"',
      'must pass in "opts.accessKeySecret"',
    ].includes(error.message) ? error.message : "SDK 初始化失败";
    missing(reason + " · 缺 " + absent.join("/"));
  }
  if (absent.length) missing("SDK 已初始化 · 缺 " + absent.join("/") + "，未发请求");
  return client;
}

function storage(c, fixture) {
  if (!c.bucket) missing("DEMO_OSS_ASSETS_BUCKET");
  const ep = urlOf(c.oss, "OSS Endpoint", fixture);
  const region = c.region?.replace(/^oss-/, "") || ep.hostname.match(/^oss-(.+?)(?:-internal)?\.aliyuncs\.com$/)?.[1];
  if (!region) missing("DEMO_OSS_ASSETS_REGION");
  return fromGuide(c, () => new OSS({
    bucket: c.bucket, region: "oss-" + region, endpoint: ep.origin,
    authorizationV4: true, accessKeyId: c.id, accessKeySecret: c.secret, stsToken: c.sts, timeout,
  }));
}

function messaging(c, fixture) {
  if (!c.topic) missing("DEMO_MNS_TOPIC_NAME");
  if (!/^[a-zA-Z][\w-]{0,255}$/.test(c.topic)) throw new Problem("TOPIC", "请确认主题名称");
  const ep = urlOf(c.mns, "MNS Endpoint", fixture);
  const account = ep.hostname.split(".")[0];
  if (!/^\d+$/.test(account)) throw new Problem("ACCOUNT", "请确认 MNS 接入点中的账号 ID");
  return fromGuide(c, () => new MNSClient(account, {
    endpoint: ep.origin, accessKeyId: c.id, accessKeySecret: c.secret, securityToken: c.sts,
    connectTimeout: timeout, readTimeout: timeout,
  }));
}

function database(c, fixture) {
  const url = urlOf(c.db, "Supabase URL", fixture).href.replace(/\/+$/, "");
  if (!c.key) missing("Supabase anon 或 publishable key");
  if (!c.key.startsWith("sb_publishable_")) {
    let role;
    try { role = JSON.parse(Buffer.from(c.key.split(".")[1], "base64url").toString()).role; } catch {}
    if (role !== "anon") throw new Problem("KEY_TYPE", "仅接受 anon 或 publishable key");
  }
  return { url, key: c.key };
}

// The cafe only needs Supabase and OSS. Keep MNS out of its initialization path.
export function arenaClients(env = process.env) {
  const c = config(env, "private");
  const db = database(c, false);
  return { ...db, oss: async () => storage(await resolveSession(c, env, false), false) };
}

// Share the same private integration endpoints with the PixelFlow worker.
export function workspaceClients(env = process.env) {
  const c = config(env, "private");
  const fixture = env.EFC_TEST_FIXTURE === "loopback";
  const db = database(c, fixture);
  let clients;
  return { ...db, topic: c.topic, cloud() {
    return clients ??= resolveSession(c, env, fixture).then(id => ({
      oss: storage(id, fixture), mns: messaging(id, fixture),
    }));
  } };
}

function readableError(e) {
  if (e instanceof Problem) return e.detail;
  const code = cleanId(e?.code) || cleanId(e?.cause?.code) || cleanId(e?.name) || "REQUEST_FAILED";
  const status = Number.isInteger(e?.status) && e.status > 0 ? "HTTP " + e.status + " · " : "";
  if (code === "PGRST205" || code === "42P01") return status + code + " · 示例表不存在或尚未加载";
  if (code === "42501") return status + code + " · 检查 SELECT 授权及 RLS";
  if (e?.status === 0) return "未收到 HTTP 响应 · " + code;
  return status + code;
}

export async function runProbe({ network, mode }, env = process.env) {
  const c = config(env, network);
  const runId = randomUUID();
  const start = Date.now();
  const fixture = env.EFC_TEST_FIXTURE === "loopback";
  const steps = [];
  async function check(product, action, task) {
    const step = { product, action, status: "fail", detail: "", ms: 0 };
    steps.push(step);
    const started = Date.now();
    try {
      step.detail = await task();
      step.status = "ok";
    } catch (e) {
      if (e instanceof Problem && e.code === "MISSING") step.status = "missing";
      step.detail = readableError(e);
    }
    step.ms = Date.now() - started;
    return step.status === "ok";
  }

  let oss, mns, todoCount, bucketCount, missingTable = false;
  const session = resolveSession(c, env, fixture);
  const readBuckets = async () => {
    const { url, key } = database(c, fixture);
    const client = createClient(url, key, {
      global: { fetch: (input, options) => fetch(input, {
        ...options, signal: AbortSignal.timeout(timeout), redirect: "error", cache: "no-store",
      }) },
    });
    const { data, error } = await client.storage.listBuckets({ limit: 1 });
    if (error) throw { code: error.name || "STORAGE", status: error.status };
    if (!Array.isArray(data)) throw new Problem("FORMAT", "未收到存储桶列表");
    bucketCount = data.length;
    return "SDK 列举成功 · " + bucketCount + " 个可见桶（上限 1）";
  };
  const [canList, canPublish, canQuery] = await Promise.all([
    check("OSS", "listV2", async () => {
      const identity = await session;
      oss = storage(identity, fixture);
      const result = await oss.listV2({ "max-keys": 1 });
      if (result.res?.status !== 200) throw new Problem("LIST", "未收到有效列表响应");
      return (identity.viaURI ? "凭据 URI · " : "") + "HTTP 200 · " + (result.objects?.length || 0) + " 个对象（上限 1）";
    }),
    check("MNS", "getTopicAttributes", async () => {
      const identity = await session;
      mns = messaging(identity, fixture);
      const result = await mns.getTopicAttributes(c.topic);
      if (result.code !== 200 || result.body?.TopicName !== c.topic) {
        throw new Problem("TOPIC", "主题属性与配置不一致");
      }
      return (identity.viaURI ? "凭据 URI · " : "") + "HTTP 200 · 主题名称匹配";
    }),
    mode === "storage" ? check("Supabase", "SDK · Storage", readBuckets) : check("Supabase", "SDK · todos", async () => {
      const { url, key } = database(c, fixture);
      const client = createClient(url, key);
      const { data, error, status } = await client.from("todos").select("*").limit(1)
        .abortSignal(AbortSignal.timeout(timeout));
      if (error) {
        missingTable = ["PGRST205", "42P01"].includes(error.code);
        throw { code: error.code || "POSTGREST", status };
      }
      if (!Array.isArray(data)) throw new Problem("FORMAT", "响应不是记录列表");
      todoCount = data.length;
      return "HTTP " + status + " · " + todoCount + " 行（上限 1）";
    }),
    mode !== "storage" && check("Supabase", "Fetch · countries", async () => {
      const { url, key } = database(c, fixture);
      const response = await fetch(url + "/rest/v1/countries", {
        headers: { apikey: key, Range: "0-0" }, cache: "no-store", redirect: "error",
        signal: AbortSignal.timeout(timeout),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(json)) throw { code: json?.code || "FORMAT", status: response.status };
      return "HTTP " + response.status + " · " + json.length + " 行";
    }),
  ]);

  // Independent read to isolate a missing sample table from a broken SDK or gateway.
  // This can never turn a failed example into a pass or unlock writes.
  if (missingTable) await check("Supabase", "补测 · Storage", readBuckets);

  if (mode === "flow" || mode === "storage") {
    if (!canList || !canPublish || !canQuery || env.EFC_ALLOW_PUBLISH !== "yes") {
      steps.push({ product: "EFC", action: "写入与发布", ms: 0, status: "skip",
        detail: !canList || !canPublish || !canQuery ? "先通过三个 SDK 的只读检查" : "需为专用测试主题启用 EFC_ALLOW_PUBLISH" });
    } else {
      const key = "efc-demo/" + runId + ".json";
      const receipt = mode === "storage" ? { runId, bucketCount } : { runId, todoCount };
      const content = Buffer.from(JSON.stringify(receipt));
      const uploaded = await check("OSS", "put", async () => {
        const result = await oss.put(key, content, { headers: { "x-oss-forbid-overwrite": "true" } });
        if (result.res?.status !== 200) throw new Problem("PUT", "写入未确认");
        return key;
      });
      if (uploaded) {
        try {
          const verified = await check("OSS", "get", async () => {
            const result = await oss.get(key);
            if (!content.equals(result.content)) throw new Problem("VERIFY", "回读内容不一致");
            return content.length + " 字节 · 逐字节一致";
          });
          if (verified) await check("MNS", "publishMessage", async () => {
            // Send a verification receipt, not a pointer to an object that will be removed.
            const result = await mns.publishMessage(c.topic, {
              MessageBody: JSON.stringify({ ...receipt, verifiedBytes: content.length }),
            });
            const messageId = cleanId(result.body?.MessageId);
            if (result.code !== 201 || !messageId) throw new Problem("RECEIPT", "未取得发布回执");
            return "MessageId " + messageId;
          });
        } finally {
          await check("OSS", "delete", async () => {
            const result = await oss.delete(key);
            if (result.res?.status !== 204) throw new Problem("DELETE", "请检查临时对象 " + key);
            return "HTTP 204 · 临时对象已清理";
          });
        }
      }
    }
  }
  return {
    runId, fixture, mode, network, runtime: process.version, ms: Date.now() - start,
    ok: steps.every((s) => s.status === "ok"), steps,
  };
}
