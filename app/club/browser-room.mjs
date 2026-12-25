import { seed, apply, view, Problem } from "../api/arena/engine.mjs";

const roles = {
  host: { role: "host", member: "-" },
  guest: { role: "guest", member: "m0" },
  second: { role: "guest", member: "m1" },
  staff: { role: "staff" },
  owner: { role: "owner" },
};
const links = { guest: "demo:guest", second: "demo:second", staff: "demo:staff", owner: "demo:owner" };

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("arena.demo.v1", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("rooms");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Tabs in a single browser share one room. Mutations run in one IndexedDB
// transaction so two independent windows cannot claim the same seat.
function transact(db, write, change) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("rooms", write ? "readwrite" : "readonly");
    const store = tx.objectStore("rooms");
    const req = store.get("demo");
    let result;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(new Error("浏览器存储不可用，请检查可用空间"));
    req.onsuccess = () => {
      try {
        result = change(req.result);
        if (write) store.put(result, "demo");
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
  });
}

export async function openRoom(ticket) {
  const id = ticket.slice("demo:".length);
  if (!Object.hasOwn(roles, id)) throw new Problem("请重新打开演示入口", 401);
  const actor = roles[id];
  const db = await openDB().catch(() => null);
  const urls = new Map();
  let memory;
  const initial = () => ({ doc: seed(), rev: 1, files: {} });
  if (db) await transact(db, true, (row) => row || initial());
  else memory = initial();
  function close() {
    db?.close();
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
  }
  async function request(cmd, file) {
    if (cmd.op === "links") {
      if (actor.role !== "host") throw new Problem("仅主持人可以分发入口", 403);
      if (!db) throw new Problem("浏览器未启用存储，请在当前窗口切换视图");
      return links;
    }
    const write = cmd.op !== "snapshot";
    function change(row) {
      if (!write) return row;
      if (cmd.op === "product") {
        const ext = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" }[file?.type];
        if (!ext || !file.size || file.size > 5242880) throw new Problem("请选择不超过 5 MB 的 PNG、JPEG 或 WebP 图片");
        cmd = { ...cmd, image: crypto.randomUUID() + "." + ext };
      }
      const { data, replay } = apply(row.doc, cmd, actor);
      if (replay) return row;
      const files = cmd.op === "reset" ? {} : row.files;
      if (cmd.op === "product") files[cmd.image] = file;
      return { doc: data, rev: row.rev + 1, files };
    }
    const row = db ? await transact(db, write, change) : (memory = change(structuredClone(memory)));
    for (const [key, url] of urls) {
      if (!row.files[key]) {
        URL.revokeObjectURL(url);
        urls.delete(key);
      }
    }
    const state = view(row.doc, row.rev, actor);
    state.products = state.products.map((product) => {
      const key = product.image;
      if (!key) return product;
      if (!urls.has(key)) urls.set(key, URL.createObjectURL(row.files[key]));
      return { ...product, image: urls.get(key) };
    });
    return { ...state, backend: "browser", persistent: !!db };
  }
  return { request, close };
}
