import test from "node:test";
import assert from "node:assert/strict";
import { authorized, runProbe } from "../app/api/efc/probe.mjs";
import { fixture } from "./fixture.mjs";

const run = (app, network = "private", mode = "flow") => runProbe({ network, mode }, app.env);
function noSecrets(result) {
  assert.doesNotMatch(JSON.stringify(result), /fixture-(id|secret|sts)|sb_publishable_|fixture todo|fixture country|127\.0\.0\.1/);
}
function scenario(label, fn) {
  test(label, async (t) => {
    const app = await fixture();
    t.after(app.close);
    await fn(app);
  });
}

test("No anonymous calls, even if the token is missing or too short", async () => {
  const key = "A".repeat(32);
  const req = (body=key) => new Request("http://localhost/api/efc", {
    method: "POST", headers: { "content-type": "application/octet-stream" }, body
  });
  assert.equal(await authorized(req(), {}), false);
  assert.equal(await authorized(req(), { EFC_DEMO_TOKEN: "weak" }), false);
  assert.equal(await authorized(req(), { EFC_DEMO_TOKEN: "B".repeat(32) }), false);
  assert.equal(await authorized(req(key.repeat(10)), { EFC_DEMO_TOKEN: key }), false);
  assert.equal(await authorized(req(), { EFC_DEMO_TOKEN: key }), true);
});

test("Missing integrations cannot produce a success", async () => {
  const result = await run({ env: {} });
  assert.equal(result.ok, false);
  assert.deepEqual(result.steps.map(s => s.status), ["missing", "missing", "missing", "missing", "skip"]);
});

for (const network of ["private", "public"]) {
  scenario(network + ": read-only examples, then one verified receipt", async (app) => {
    const read = await run(app, network, "read");
    assert.equal(read.ok, true, JSON.stringify(read.steps));
    assert.equal(read.steps.length, 4);
    assert.equal(app.seen.length, 4);
    assert.ok(app.seen.every(([verb]) => verb === "GET"));
    noSecrets(read);
    const report = await run(app, network);
    assert.equal(report.ok, true, JSON.stringify(report.steps));
    assert.equal(report.steps.length, 8);
    assert.equal(app.objects.size, 0);
    assert.equal(app.messages.length, 1);
    assert.equal(app.messages[0].runId, report.runId);
    assert.equal(app.messages[0].todoCount, 1);
    assert.ok(app.messages[0].verifiedBytes > 0);
    noSecrets(report);
  });
}
scenario("ESA injects the OSS bucket, region and endpoints under ASSETS", async (app) => {
  for (const suffix of ["BUCKET", "REGION", "ENDPOINT_INTERNAL", "ENDPOINT_PUBLIC"]) {
    app.env["DEMO_OSS_ASSETS_" + suffix] = app.env["DEMO_OSS_" + suffix];
    delete app.env["DEMO_OSS_" + suffix];
  }
  for (const side of ["private", "public"]) {
    app.env.DEMO_SUPABASE_URL_INTERNAL ??= app.env.DEMO_SUPABASE_URL;
    app.env.DEMO_SUPABASE_URL = "https://unused.invalid";
    const result = await run(app, side);
    assert.equal(result.ok, true, JSON.stringify(result.steps));
    assert.equal(app.objects.size, 0);
  }
  assert.equal(app.messages.length, 2);
});
scenario("Run both SDK constructors with missing guide variables; never send partial credentials", async (app) => {
  for (const suffix of ["ACCESS_KEY_ID", "ACCESS_KEY_SECRET", "SECURITY_TOKEN"]) {
    delete app.env["ALIBABA_CLOUD_" + suffix];
  }
  const result = await run(app);
  assert.match(result.steps[0].detail, /require accessKeyId, accessKeySecret · 缺 ID\/Secret\/Token/);
  assert.match(result.steps[1].detail, /must pass in "opts.accessKeyID"/);
  assert.deepEqual(result.steps.map(s => s.status), ["missing", "missing", "ok", "ok", "skip"]);
  app.env.ALIBABA_CLOUD_ACCESS_KEY_ID = "fixture-id";
  app.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET = "fixture-secret";
  const noToken = await run(app);
  assert.ok(noToken.steps.slice(0, 2).every(s => s.status === "missing" && s.detail.includes("缺 Token")));
  assert.ok(app.seen.every(([, path]) => path.startsWith("/rest/")));
  noSecrets(noToken);
});
function useProvider(app) {
  for (const key of ["ACCESS_KEY_ID", "ACCESS_KEY_SECRET", "SECURITY_TOKEN"]) {
    delete app.env["ALIBABA_CLOUD_" + key];
  }
  app.env.ALIBABA_CLOUD_CREDENTIALS_URI = app.endpoint + "/credential";
}
scenario("One runtime credential per request, shared by both clients, refreshed across invocations", async (app) => {
  useProvider(app);
  for (const side of ["private", "public"]) {
    const result = await run(app, side);
    assert.ok(result.ok, JSON.stringify(result.steps));
    assert.ok(result.steps.slice(0, 2).every(step => step.detail.includes("凭据 URI")));
    noSecrets(result);
  }
  assert.equal(app.seen.filter(([, p]) => p === "/credential").length, 2);
  assert.equal(app.messages.length, 2);
});
scenario("Provider errors stay private and block storage writes", async (app) => {
  useProvider(app);
  app.options.noSession = true;
  const result = await run(app, "private", "storage");
  assert.deepEqual(result.steps.map(s => s.status), ["fail", "fail", "ok", "skip"]);
  assert.equal(app.seen.length, 2);
  noSecrets(result);
});
scenario("Storage flow is explicit, checks the switch, and reports bucket count separately", async (app) => {
  useProvider(app);
  app.options.noTodos = app.options.noCountries = true;
  const report = await run(app, "private", "storage");
  assert.ok(report.ok, JSON.stringify(report.steps));
  assert.equal(report.steps.length, 7);
  assert.equal(app.messages.length, 1);
  assert.equal(app.messages[0].runId, report.runId);
  assert.equal(app.messages[0].bucketCount, 0);
  assert.ok(!("todoCount" in app.messages[0]));
  assert.equal(app.objects.size, 0);
  assert.ok(!app.seen.some(([, p]) => p.startsWith("/rest/")));
  app.env.EFC_ALLOW_PUBLISH = "no";
  const blocked = await run(app, "private", "storage");
  assert.equal(blocked.steps.at(-1).status, "skip");
  assert.equal(app.messages.length, 1);
  noSecrets(report);
});
scenario("No private to public fallback or side effects if a required address is absent", async (app) => {
  delete app.env.DEMO_OSS_ENDPOINT_INTERNAL;
  const report = await run(app);
  assert.equal(report.steps[0].status, "missing");
  assert.equal(report.steps.at(-1).status, "skip");
  assert.equal(app.messages.length, 0);
});
scenario("Missing todos blocks writes; Fetch does not mask the missing SDK table", async (app) => {
  app.options.noTodos = true;
  const result = await run(app);
  assert.match(result.steps[2].detail, /HTTP 404 · PGRST205/);
  assert.equal(result.steps[3].status, "ok");
  assert.equal(result.steps[4].status, "ok");
  assert.equal(result.steps[4].action, "补测 · Storage");
  assert.equal(result.steps.at(-1).status, "skip");
  assert.deepEqual(app.seen.at(-1), ["GET", "/storage/v1/bucket"]);
  assert.equal(result.ok, false);
  assert.equal(app.messages.length, 0);
});
scenario("HTTP 404 with JSON is not a successful Fetch example", async (app) => {
  app.options.noCountries = true;
  const report = await run(app, "private", "read");
  assert.equal(report.ok, false);
  assert.match(report.steps[3].detail, /PGRST205/);
  assert.equal(report.steps[2].status, "ok");
});
scenario("No publishing until explicitly enabled", async (app) => {
  delete app.env.EFC_ALLOW_PUBLISH;
  const report = await run(app);
  assert.equal(report.ok, false);
  assert.ok(app.seen.every(([verb]) => verb === "GET"));
});
scenario("Corrupt read-back suppresses publication and cleans up only the test object", async (app) => {
  app.objects.set("/unrelated", "untouched");
  app.options.badRead = true;
  const report = await run(app);
  assert.equal(report.ok, false);
  assert.equal(app.messages.length, 0);
  assert.deepEqual(Array.from(app.objects.keys()), ["/unrelated"]);
  assert.equal(report.steps.at(-1).status, "ok");
});
scenario("MNS rejection cannot leak an SDK error payload or strand the object", async (app) => {
  app.options.denied = true;
  const report = await run(app);
  assert.equal(report.ok, false);
  assert.match(report.steps.at(-2).detail, /AccessDenied/);
  assert.equal(app.objects.size, 0);
  noSecrets(report);
});
scenario("Service role keys are rejected", async (app) => {
  app.env.DEMO_SUPABASE_ANON_KEY = "sb_secret_NotAllowed";
  const report = await run(app);
  assert.equal(report.ok, false);
  assert.equal(app.seen.some(([, path]) => path.startsWith("/rest/")), false);
});
scenario("A failed cleanup stays visible with the specific temporary object ID", async (app) => {
  app.options.refuseDelete = true;
  const report = await run(app);
  assert.equal(report.ok, false);
  assert.equal(report.steps.at(-1).status, "fail");
  assert.equal(report.steps.at(-1).action, "delete");
  assert.equal(report.steps.find(s => s.action === "put").detail, "efc-demo/" + report.runId + ".json");
  assert.equal(app.objects.size, 1);
  noSecrets(report);
});
