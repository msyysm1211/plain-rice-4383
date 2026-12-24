// Loopback-only protocol fixtures. Credentials and data below are synthetic.
// Each SDK still serializes the real HTTP request and parses the HTTP response.
import { createServer } from "node:http";
import { once } from "node:events";

export async function fixture() {
  const objects = new Map();
  const messages = [];
  const seen = [];
  const options = { badRead: false, noCountries: false, noTodos: false, denied: false, refuseDelete: false };
  const token = "fixture-local-only-no-cloud";
  const server = createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, "http://127.0.0.1");
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const data = Buffer.concat(chunks);
    const respond = (code, text, mime = "text/xml") => {
      res.writeHead(code, { "content-type": mime, "x-oss-request-id": "fixture-oss", "x-mns-request-id": "fixture-mns" });
      res.end(text);
    };
    const json = (code, obj) => respond(code, JSON.stringify(obj), "application/json");
    const h = req.headers;
    seen.push([req.method, pathname]);
    if (pathname === "/credential" && req.method === "GET") {
      if (options.noSession) return json(403, { error: "fixture-secret" });
      return json(200, {
        AccessKeyId: "fixture-id", AccessKeySecret: "fixture-secret", SecurityToken: "fixture-sts",
        Expiration: new Date(Date.now() + 3600000).toISOString(),
      });
    }
    if (pathname === "/storage/v1/bucket" && req.method === "GET" && h.apikey === "sb_publishable_Fixture") {
      return json(200, []);
    }
    if (pathname.startsWith("/rest/v1/")) {
      if ((h.apikey || searchParams.get("apikey")) !== "sb_publishable_Fixture") return json(401, { code: "INVALID_KEY" });
      if (pathname.endsWith("/todos")) {
        if (options.noTodos) return json(404, { code: "PGRST205", message: "not found" });
        return json(200, [{ id: 1, title: "fixture todo" }]);
      }
      if (pathname.endsWith("/countries")) {
        if (options.noCountries) return json(404, { code: "PGRST205", message: "not found" });
        return json(200, [{ id: 1, name: "fixture country" }]);
      }
    }
    if (pathname.startsWith("/topics/") || pathname.startsWith("/queues/")) {
      if (!h.authorization?.startsWith("MNS ") || h["security-token"] !== "fixture-sts") return respond(403, "");
      if (pathname === "/topics/demo-topic" && req.method === "GET") {
        return respond(200, "<Topic><TopicName>demo-topic</TopicName><MessageCount>0</MessageCount></Topic>");
      }
      if (pathname === "/queues/demo-queue" && req.method === "GET") {
        return respond(200, "<Queue><QueueName>demo-queue</QueueName></Queue>");
      }
      if (pathname === "/topics/demo-topic/messages" && req.method === "POST") {
        if (options.denied) return respond(403, "<Error><Code>AccessDenied</Code><Message>fixture-secret</Message><RequestId>test</RequestId><HostId>test</HostId></Error>");
        const body = data.toString().match(/<MessageBody>(.+?)<\/MessageBody>/)?.[1];
        if (!body) return respond(400, "");
        messages.push(JSON.parse(body));
        return respond(201, "<Message><MessageId>local-" + messages.length + "</MessageId></Message>");
      }
    }
    if (!h.authorization?.startsWith("OSS4-HMAC-SHA256 ") || h["x-oss-security-token"] !== "fixture-sts") return respond(403, "");
    if (searchParams.get("list-type") === "2" && searchParams.get("max-keys") === "1") {
      return respond(200, "<ListBucketResult><Name>demo-bucket</Name><KeyCount>0</KeyCount><IsTruncated>false</IsTruncated></ListBucketResult>");
    }
    if (/^\/efc-demo\/[a-f0-9-]{36}\.json$/.test(pathname)) {
      if (req.method === "PUT" && h["x-oss-forbid-overwrite"] === "true" && !objects.has(pathname)) {
        objects.set(pathname, data);
        res.setHeader("ETag", '"test"');
        return respond(200, "");
      }
      if (req.method === "GET" && objects.has(pathname)) return respond(200, options.badRead ? "corrupt" : objects.get(pathname), "application/json");
      if (req.method === "DELETE" && options.refuseDelete) return respond(403, "<Error><Code>AccessDenied</Code><Message>fixture-secret</Message></Error>");
      if (req.method === "DELETE" && objects.delete(pathname)) return respond(204, "");
    }
    respond(404, "");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const endpoint = "http://127.0.0.1:" + server.address().port;
  const env = {
    EFC_TEST_FIXTURE: "loopback", EFC_DEMO_TOKEN: token, EFC_ALLOW_PUBLISH: "yes",
    DEMO_OSS_BUCKET: "demo-bucket", DEMO_OSS_REGION: "cn-hangzhou",
    DEMO_OSS_ENDPOINT_INTERNAL: endpoint, DEMO_OSS_ENDPOINT_PUBLIC: endpoint,
    DEMO_MNS_TOPIC_NAME: "demo-topic", DEMO_MNS_ASSETS_ENDPOINT_INTERNAL: endpoint,
    DEMO_MNS_ASSETS_ENDPOINT_PUBLIC: endpoint, DEMO_SUPABASE_URL: endpoint,
    DEMO_SUPABASE_URL_PUBLIC: endpoint, DEMO_SUPABASE_ANON_KEY: "sb_publishable_Fixture",
    ALIBABA_CLOUD_ACCESS_KEY_ID: "fixture-id", ALIBABA_CLOUD_ACCESS_KEY_SECRET: "fixture-secret",
    ALIBABA_CLOUD_SECURITY_TOKEN: "fixture-sts",
  };
  return { env, endpoint, options, objects, messages, seen, close: () => { server.close(); server.closeAllConnections(); } };
}
