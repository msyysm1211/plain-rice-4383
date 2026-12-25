// Money is always integer fen. Records for a room are committed together by revision.
// Use the same rules and IDs in Node and in the browser-only demo.
const randomUUID = () => globalThis.crypto.randomUUID();

export class Problem extends Error {
  constructor(message, status = 409) {
    super(message);
    this.status = status;
  }
}
const check = (yes, msg, code) => {
  if (!yes) throw new Problem(msg, code);
};
export const chinaDay = (t) => new Date(t + 28800000).toISOString().slice(0, 10);
const minute = 60000;
const human = [
  "林小满",
  "陈默",
  "江野",
  "杜松",
  "苏桐",
  "许星",
  "钟路",
  "徐可",
  "阿文",
  "顾南",
  "周昕",
  "柚子",
  "小东",
  "白杨",
  "张阳",
  "陶洋",
  "秋一",
  "夏至",
  "何小山",
  "北辰",
  "程凯",
  "方舟",
  "文森",
  "沈宁",
  "任意",
  "小唐",
  "许川",
  "余欢",
  "路遥",
  "阿哲",
  "一舟",
  "简宁",
  "吴言",
  "苏打",
  "小齐",
  "嘉禾",
  "慕青",
  "马超",
  "陆晨",
  "天乐",
  "罗伊",
  "阿远",
  "小黑",
  "大林",
  "杨帆",
  "小夏",
  "叶斌",
  "秦风",
  "石头",
  "李想",
  "东青",
  "于飞",
  "瑶瑶",
  "周扬",
];
export function seed(now = Date.now()) {
  const members = human.map((name, i) => ({
    id: "m" + i,
    name,
    balance: i === 0 ? 10000 : i === 1 ? 8000 : 20000 + (i % 6) * 1600,
  }));
  const products = [
    { id: "cold", name: "冰美式", price: 1500, stock: 28, tile: 0 },
    { id: "volt", name: "青柠能量饮", price: 900, stock: 42, tile: 1 },
    { id: "noodle", name: "豚骨拉面", price: 1800, stock: 6, tile: 2 },
    { id: "soda", name: "鲜橙气泡水", price: 1200, stock: 23, tile: 3 },
  ];
  const spaces = ["竞技区", "高刷区", "双人区", "包厢区"];
  const seats = Array.from({ length: 48 }, (_, i) => ({
    no: i + 1,
    zone: spaces[Math.floor(i / 12)],
    rate: [10, 15, 20, 25][Math.floor(i / 12)],
    maintenance: [12, 41].includes(i + 1),
    session: null,
  }));
  const membersPlaying = [2, 3, 5, 7, 10, 13, 14, 15, 18, 19, 23, 26, 28, 32, 33, 34, 37, 39, 40, 44, 47];
  const midnight = Date.parse(chinaDay(now) + "T00:00:00+08:00");
  const orders = [],
    receipts = [],
    events = [];
  membersPlaying.forEach((no, i) => {
    const begin = now - (11 + ((i * 31) % 173)) * minute;
    seats[no - 1].session = {
      id: randomUUID(),
      member: members[i + 3].id,
      started: begin,
      since: begin,
      carry: 0,
    };
  });
  // The initial register is sample activity for a single venue, not real turnover.
  for (let i = 0; i < 31; i++) {
    const product = products[(i * 3 + Math.floor(i / 7)) % 4],
      amount = i % 3 === 0 ? 2 : i % 3 === 1 ? 1 : 0;
    const at = midnight + Math.floor((now - midnight) * (0.18 + 0.8 * (i / 31) ** 0.8));
    const fee = (55 + ((i * 23) % 185)) * seats[i].rate,
      food = product.price * amount;
    receipts.unshift({
      id: randomUUID(),
      member: members[(i + 24) % members.length].id,
      at,
      no: i + 1,
      fee,
      food,
      total: fee + food,
      items: amount ? [{ name: product.name, qty: amount, price: product.price, product: product.id }] : [],
      demo: true,
    });
  }
  for (const i of membersPlaying) {
    const se = seats[i - 1].session;
    events.push({
      at: se.started,
      subject: i + " 号机上机",
      text: members.find((m) => m.id === se.member).name,
      tag: "seat",
    });
  }
  events.sort((a, b) => b.at - a.at);
  return { members, products, seats, orders, receipts, events, ops: [], started: now };
}
function rawFee(seat, now) {
  const s = seat.session;
  return s.carry + (Math.max(0, now - s.since) * seat.rate) / minute;
}
export function bill(d, seat, now) {
  const s = seat.session;
  if (!s) return null;
  const member = d.members.find((m) => m.id === s.member),
    items = d.orders.filter((o) => o.sid === s.id && o.state !== "cancel");
  const food = items.reduce((a, b) => a + b.price * b.qty, 0);
  const elapsed = Math.max(0, now - s.since);
  const fee = Math.ceil(s.carry) + Math.max(s.carry === 0 ? 1 : 0, Math.ceil(elapsed / minute)) * seat.rate;
  const actual = Math.min(Math.max(0, member.balance - food), fee);
  return {
    food,
    fee: actual,
    total: food + actual,
    unpaid: items.some((o) => o.state === "new"),
    limited: actual < fee,
    member: member.name,
  };
}
function text(value, n) {
  check(
    typeof value === "string" &&
      value.trim().length > 0 &&
      Array.from(value.trim()).length <= n &&
      !/[\u0000-\u001f]/.test(value),
    "请检查名称长度",
    400,
  );
  return value.trim();
}
function count(value, min, max) {
  check(Number.isInteger(value) && value >= min && value <= max, "数量或金额超出范围", 400);
  return value;
}
export function apply(d, cmd, actor, now = Date.now()) {
  check(
    cmd && typeof cmd.op === "string" && typeof cmd.key === "string" && /^[a-f0-9-]{36}$/.test(cmd.key),
    "缺少请求编号",
    400,
  );
  const staff = actor.role === "host" || actor.role === "staff";
  check(
    staff || (actor.role === "guest" && ["start", "order"].includes(cmd.op)),
    "该身份不能执行此操作",
    403,
  );
  const opkey = actor.role + "-" + (actor.member || "") + "-" + cmd.key;
  if (d.ops.includes(opkey)) return { replay: true, data: d };
  if (cmd.op === "reset") {
    check(actor.role === "host", "只有主持人可以重开演示", 403);
    const fresh = seed(now);
    fresh.ops = [...d.ops.slice(-119), opkey];
    return { data: fresh };
  }
  const memberId = actor.role === "guest" ? actor.member : cmd.member;
  const member = d.members.find((m) => m.id === memberId);
  const seat = d.seats.find((s) => s.no === cmd.no),
    s = seat?.session;
  const log = (subject, detail, tag) => {
    d.events.unshift({ at: now, subject, text: detail, tag });
    d.events = d.events.slice(0, 60);
  };
  const free = (place) =>
    check(place && !place.maintenance && !place.session, "该机位已被占用或在维护中，请换一个机位");
  const same = () => check(s && s.id === cmd.sid, "该上机记录已变化，请刷新后重试");
  const money = (c) => "¥" + (c / 100).toFixed(2);
  switch (cmd.op) {
    case "start": {
      free(seat);
      check(member, "请选择会员", 400);
      check(!d.seats.some((p) => p.session?.member === memberId), "这位会员已经在上机");
      check(member.balance >= seat.rate, "余额不足，请换一位演示会员");
      seat.session = { id: randomUUID(), member: memberId, started: now, since: now, carry: 0 };
      log(seat.no + " 号机上机", member.name + " · " + seat.zone, "seat");
      break;
    }
    case "maintenance": {
      check(seat && !s, "使用中的机位不能切换维护状态");
      check(typeof cmd.value === "boolean", "机位状态无效", 400);
      seat.maintenance = cmd.value;
      log(seat.no + " 号机" + (cmd.value ? "维护中" : "已恢复"), seat.zone, "seat");
      break;
    }
    case "move": {
      same();
      const to = d.seats.find((p) => p.no === cmd.target);
      free(to);
      s.carry = rawFee(seat, now);
      s.since = now;
      to.session = s;
      seat.session = null;
      for (const o of d.orders) if (o.sid === s.id && o.state === "new") o.no = to.no;
      log(seat.no + " 号机换到 " + to.no + " 号机", "保留原时长和订单", "seat");
      break;
    }
    case "order": {
      same();
      check(staff || s.member === memberId, "只能为自己的机位点单", 403);
      const p = d.products.find((x) => x.id === cmd.product);
      check(p && p.active !== false, "商品已下架");
      const qty = count(cmd.qty, 1, 9);
      check(p.stock >= qty, "库存不足，请调整数量");
      const b = bill(d, seat, now),
        owner = d.members.find((m) => m.id === s.member);
      check(owner.balance >= b.total + p.price * qty, "模拟余额不足");
      const order = {
        id: randomUUID(),
        sid: s.id,
        member: s.member,
        no: seat.no,
        product: p.id,
        name: p.name,
        qty,
        price: p.price,
        state: "new",
        at: now,
      };
      p.stock -= qty;
      d.orders.unshift(order);
      log(seat.no + " 号机点单", p.name + " × " + qty + " · " + money(qty * p.price), "order");
      break;
    }
    case "deliver":
    case "cancel": {
      const order = d.orders.find((x) => x.id === cmd.id);
      check(order?.state === "new", "这笔订单已经处理");
      order.state = cmd.op === "deliver" ? "served" : "cancel";
      if (order.state === "cancel") d.products.find((p) => p.id === order.product).stock += order.qty;
      log(
        order.no + " 号机" + (order.state === "served" ? "已送达" : "已退单"),
        order.name + " × " + order.qty,
        "order",
      );
      break;
    }
    case "close": {
      same();
      const price = bill(d, seat, now);
      check(!price.unpaid, "请先送达或取消待处理订单");
      check(cmd.expected === price.total, "金额已变化，请核对后再次确认");
      const player = d.members.find((m) => m.id === s.member);
      const items = d.orders.filter((o) => o.sid === s.id && o.state === "served");
      check(player.balance >= price.total, "余额不足");
      player.balance -= price.total;
      d.receipts.unshift({
        id: s.id,
        member: player.id,
        no: seat.no,
        at: now,
        started: s.started,
        fee: price.fee,
        food: price.food,
        total: price.total,
        items,
      });
      d.orders = d.orders.filter((o) => o.sid !== s.id);
      seat.session = null;
      log(seat.no + " 号机结账", player.name + " · 实收 " + money(price.total), "paid");
      break;
    }
    case "product": {
      check(d.products.length < 40, "本轮最多 40 件商品");
      const name = text(cmd.name, 18);
      check(!d.products.some((p) => p.name === name), "商品名称已经存在");
      check(
        typeof cmd.image === "string" && /^[a-f0-9-]{36}\.(png|jpeg|webp)$/.test(cmd.image),
        "请先上传商品图",
        400,
      );
      const item = {
        id: randomUUID(),
        name,
        price: count(cmd.price, 1, 50000),
        stock: count(cmd.stock, 1, 999),
        image: cmd.image,
      };
      d.products.unshift(item);
      log("商品上架", name + " · " + money(item.price), "product");
      break;
    }
    case "toggle": {
      const p = d.products.find((x) => x.id === cmd.id);
      check(p && typeof cmd.active === "boolean", "请选择商品", 400);
      p.active = cmd.active;
      log(p.active ? "商品上架" : "商品下架", p.name, "product");
      break;
    }
    default:
      throw new Problem("未知操作", 400);
  }
  d.ops = [...d.ops.slice(-119), opkey];
  return { data: d };
}
export function view(d, rev, actor, now = Date.now()) {
  const guest = actor.role === "guest",
    owner = actor.role === "owner",
    today = chinaDay(now);
  const seats = d.seats.map((p) => {
    const visible = !guest || p.session?.member === actor.member;
    return {
      ...p,
      session: !p.session
        ? null
        : visible
          ? {
              id: p.session.id,
              member: p.session.member,
              started: p.session.started,
              amount: bill(d, p, now),
            }
          : { busy: true },
    };
  });
  const receipts = d.receipts.filter(
    (r) => chinaDay(r.at) === today && (!guest || r.member === actor.member),
  );
  const result = {
    rev,
    now,
    started: d.started,
    seats,
    role: actor.role,
    me: actor.member,
    members: guest
      ? d.members.filter((m) => m.id === actor.member)
      : owner
        ? d.members.map(({ id, name }) => ({ id, name }))
        : d.members,
    products: d.products.filter((p) => !guest || p.active !== false),
    orders: d.orders.filter((o) => !guest || o.member === actor.member),
    receipts,
    events: guest ? [] : d.events.slice(0, 20),
  };
  return result;
}
