import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { seed, apply, view, bill } from "../app/api/arena/engine.mjs";
process.env.ARENA_LOCAL = "rehearsal";
delete process.env.ARENA_SECRET_V1;
delete process.env.EFC_DEMO_TOKEN;
const { perform, links, login, authenticate, readImage, objectRoom } = await import("../app/api/arena/store.mjs");
const host = { role: "host", member: "-" },
  guest = { role: "guest", member: "m0" },
  second = { role: "guest", member: "m1" },
  staff = { role: "staff" },
  owner = { role: "owner" };
const t = Date.parse("2026-12-24T06:20:00Z");
const cmd = (op, other = {}) => ({ op, key: randomUUID(), ...other });
function rig() {
  const data = seed(t),
    run = (actor, op, props, delta = 0) => apply(data, cmd(op, props), actor, t + delta);
  run(guest, "start", { no: 8, member: "m1" });
  const seat = data.seats[7],
    session = seat.session,
    info = { no: 8, sid: session.id };
  return { data, run, session, info, seat };
}
test("seed, server controlled role and guest privacy", () => {
  const { data, session } = rig();
  assert.equal(data.seats.length, 48);
  assert.equal(session.member, "m0");
  const v = view(data, 1, second, t);
  assert.deepEqual(v.seats[7].session, { busy: true });
  assert.equal(v.members.length, 1);
  assert.ok(v.receipts.every((r) => r.member === "m1"));
  assert.deepEqual(v.events, []);
  assert.equal(view(data, 1, owner, t).members[0].balance, undefined);
  assert.equal(view(data, 1, host, t + 86400000).receipts.length, 0);
});
test("scope checks, old seat IDs and fake pricing", () => {
  const { data, run, info, seat } = rig();
  const order = { ...info, qty: 1, product: "volt", price: 1 };
  assert.throws(() => run(second, "order", order), /自己的/);
  assert.throws(() => run(guest, "move", { ...info, target: 4 }), /身份/);
  assert.throws(() => run(guest, "start", { no: 1 }), /已经/);
  assert.throws(() => run(owner, "start", { no: 1, member: "m1" }), /身份/);
  assert.throws(() => run(staff, "reset", {}), /主持人/);
  assert.throws(() => run(staff, "close", { ...info, sid: randomUUID() }), /已变化/);
  assert.throws(() => run(guest, "order", { ...order, qty: 0 }), /数量/);
  run(guest, "order", order);
  assert.equal(data.orders[0].price, 900);
  assert.equal(bill(data, seat, t).total, 910);
  assert.throws(() => run(staff, "close", info), /送达/);
  assert.equal(seat.session.member, "m0");
});
test("order, transfer, delivery, correct receipt and one debit", () => {
  const { data, run, session, info } = rig();
  run(guest, "order", { ...info, qty: 2, product: "cold" });
  run(staff, "move", { ...info, target: 16 }, 120000);
  assert.equal(data.seats[7].session, null);
  assert.equal(data.orders[0].no, 16);
  assert.equal(data.seats[15].session.id, session.id);
  const id = data.orders[0].id;
  run(staff, "deliver", { id }, 130000);
  assert.throws(() => run(staff, "cancel", { id }), /已经/);
  const close = { no: 16, sid: session.id, expected: 3035 };
  assert.throws(() => run(staff, "close", { ...close, expected: 1 }, 180000), /金额/);
  run(staff, "close", close, 180000);
  assert.equal(data.receipts[0].total, 3035);
  assert.equal(data.members[0].balance, 6965);
  assert.equal(data.seats[15].session, null);
  assert.equal(data.orders.length, 0);
  assert.equal(view(data, 12, guest, t + 180000).receipts[0].id, session.id);
  assert.throws(() => run(staff, "close", close, 180000), /变化/);
});
test("order cancellation, duplicate key and stock", () => {
  const { data, run, info } = rig();
  assert.throws(() => run(guest, "order", { ...info, product: "cold", qty: 9 }), /余额/);
  const order = cmd("order", { ...info, product: "noodle", qty: 4 });
  apply(data, order, guest, t);
  assert.equal(apply(data, order, guest, t).replay, true);
  assert.equal(data.products[2].stock, 2);
  assert.throws(() => run(guest, "order", { ...order, key: randomUUID() }), /库存/);
  run(staff, "cancel", { id: data.orders[0].id });
  assert.equal(data.products[2].stock, 6);
  run(staff, "toggle", { id: "noodle", active: false });
  assert.throws(() => run(guest, "order", { ...order, key: randomUUID() }), /下架/);
  assert.equal(view(data, 1, guest, t).products.length, 3);
  run(staff, "maintenance", { no: 1, value: true });
  assert.throws(() => run(second, "start", { no: 1 }), /维护/);
});
test("links cannot elevate access", () => {
  const tokens = links(authenticate(login()));
  assert.deepEqual(authenticate(tokens.guest), guest);
  assert.deepEqual(authenticate(tokens.second), second);
  assert.throws(() => authenticate(tokens.guest.replace("guest", "host")), /重新进入/);
  assert.throws(() => links(staff), /主持人/);
});
test("cloud host access requires the ESA debug origin, role tickets stay scoped", async () => {
  const prior = { ...process.env };
  try {
    delete process.env.ARENA_LOCAL;
    process.env.ARENA_SECRET_V1 = randomUUID();
    process.env.ARENA_ROLE_ORIGIN = "https://demo.example.org";
    const cloud = await import("../app/api/arena/store.mjs?cloud");
    const host = "plain-rice-4383-123.debug.er.aliyun-esa.net";
    const origin = "https://" + host;
    const headers = new Headers({ host, origin });
    const actor = cloud.authenticate(cloud.login(headers));
    assert.equal(actor.role, "host");
    const roles = cloud.links(actor);
    assert.equal(roles.origin, process.env.ARENA_ROLE_ORIGIN);
    assert.deepEqual(cloud.authenticate(roles.guest), guest);
    assert.throws(() => cloud.links(cloud.authenticate(roles.staff)), /主持人/);
    for (const fake of [
      { host: "demo.example.org", origin: roles.origin },
      { host: "demo.example.org", "x-forwarded-host": host, origin },
      { host: host + ".example.org", origin: origin + ".example.org" },
      { host, origin: roles.origin }, { host }, {},
    ]) {
      assert.throws(() => cloud.login(new Headers(fake)), { status: 403 });
      assert.throws(() => cloud.requireHostEntry(new Headers(fake)), { status: 403 });
    }
    assert.throws(() => cloud.authenticate("demo:host"), { status: 401 });
  } finally {
    for (const k of ["ARENA_LOCAL", "ARENA_SECRET_V1", "ARENA_ROLE_ORIGIN"]) {
      if (prior[k] === undefined) delete process.env[k];
      else process.env[k] = prior[k];
    }
  }
});
test("parallel seat requests, optimistic retry for stock and replay", async () => {
  const start = cmd("start", { no: 8 });
  const results = await Promise.allSettled([perform(start, guest), perform(cmd("start", { no: 8 }), second)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.match(results.find((r) => r.status === "rejected").reason.message, /占用/);
  await perform(cmd("reset"), host);
  const s = await perform(cmd("start", { no: 8 }), guest);
  const order = cmd("order", { no: 8, sid: s.seats[7].session.id, qty: 4, product: "noodle" });
  const twins = await Promise.all([perform(order, guest), perform(order, guest)]);
  assert.equal(twins[0].rev, twins[1].rev);
  assert.equal(twins[1].orders.length, 1);
  await assert.rejects(perform({ ...order, key: randomUUID() }, guest), /库存/);
});
test("private OSS room serializes competing windows, survives reconnect and rejects corrupted tails", async () => {
  let bytes = Buffer.alloc(0);
  const connect = async () => ({
    async head() {
      if (!bytes.length) throw Object.assign(new Error("new"), { status: 404 });
      return { res: { headers: { "x-oss-next-append-position": String(bytes.length) } } };
    },
    async get(key, { headers }) {
      const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(headers.Range);
      return { content: bytes.subarray(+start, +end + 1) };
    },
    async append(key, data, { position }) {
      if (+position !== bytes.length) throw Object.assign(new Error("conflict"), { code: "PositionNotEqualToLength" });
      bytes = Buffer.concat([bytes, data]);
      return { nextAppendPosition: String(bytes.length) };
    },
  });
  const room = () => objectRoom(connect, "test");
  const run = (action, user) => perform(action, user, null, room());
  const first = cmd("start", { no: 8 });
  const result = await Promise.allSettled([run(first, guest), run(first, second)]);
  assert.equal(result.filter((x) => x.status === "fulfilled").length, 1);
  const player = result[0].status === "fulfilled" ? guest : second;
  const snap = await run({ op: "snapshot" }, player);
  const order = cmd("order", { no: 8, sid: snap.seats[7].session.id, qty: 1, product: "volt" });
  const twin = await Promise.all([run(order, player), run(order, player)]);
  assert.deepEqual(twin.map((s) => s.rev), [3, 3]);
  assert.equal((await run({ op: "snapshot" }, staff)).orders.length, 1);
  const row = await room().read();
  row.doc.large = Array.from({ length: 1500 }, () => randomUUID());
  assert.ok(await room().put(row.revision, row.doc, row.position));
  assert.deepEqual((await room().read()).doc.large, row.doc.large);
  await run(cmd("reset"), host);
  assert.equal((await room().read()).doc.orders.length, 0);
  bytes.writeUInt32BE(0, bytes.length - 4);
  const size = bytes.length;
  await assert.rejects(run(cmd("reset"), host), /停止写入/);
  assert.equal(bytes.length, size);
});
test("image validation, persistence and signed reads", async () => {
  const c = cmd("product", { name: "新品测试", price: 1300, stock: 11 });
  const bad = new Blob(["<svg/onload=alert(1)>"]);
  await assert.rejects(perform(c, staff, bad), /图片/);
  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile(new URL("../public/images/arena-grape.png", import.meta.url));
  const snap = await perform(c, staff, new Blob([bytes]));
  const u = new URL(snap.products[0].image, "http://localhost");
  const key = u.searchParams.get("image"),
    v = u.searchParams.get("v");
  assert.deepEqual(Buffer.from(await (await readImage(key, v)).arrayBuffer()), bytes);
  await assert.rejects(readImage(key, "123"), /不存在/);
});
