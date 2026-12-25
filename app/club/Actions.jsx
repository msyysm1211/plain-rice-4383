import { useState, useEffect } from "react";
import { History, Seats, labels } from "./Desk";
import { Modal, Icon, Photo, cash, two, seatData, isFree, clock } from "./ui";

function Share({ links, tell, backend }) {
  const [k, set] = useState("guest"),
    [img, qr] = useState("");
  const link = links[k];
  useEffect(() => {
    let live = true;
    qr("");
    if (link && links.portable)
      import("qrcode")
        .then((m) => m.default.toDataURL(link, { width: 360, margin: 3, errorCorrectionLevel: "M" }))
        .then((src) => {
          if (live) qr(src);
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [link, links.portable]);
  return (
    <>
      <div className="ac-roles">
        {Object.entries({ guest: "顾客一", second: "顾客二", staff: "网管", owner: "老板" }).map(
          ([id, title]) => (
            <button key={id} className={"ac-btn " + (k === id ? "hot" : "")} onClick={() => set(id)}>
              {title}
            </button>
          ),
        )}
      </div>
      <div className="ac-sharing">
        {img && <img src={img} alt="当前角色入口二维码" />}
        <h3>
          {
            {
              guest: "顾客 · 林小满",
              second: "顾客 · 陈默",
              staff: "网管 · 开机与商品管理",
              owner: "老板 · 只读经营看板",
            }[k]
          }
        </h3>
        <p className="ac-help">
          {backend === "browser"
            ? "请在同一浏览器打开，各窗口共享本次独立演示。"
            : links.portable
              ? "手机扫码进入对应角色，也可在当前浏览器打开独立窗口。"
              : "请在当前浏览器打开独立窗口。"}
        </p>
      </div>
      <div className="ac-buttons">
        <button
          className="ac-btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              tell("已复制当前角色入口");
            } catch {
              tell("复制失败，请在新窗口打开");
            }
          }}
        >
          <Icon i="copy" size={15} />
          复制链接
        </button>
        <a className="ac-btn hot" target="_blank" rel="noopener noreferrer" href={"/" + new URL(link).hash}>
          打开独立窗口
          <Icon i="arrow" />
        </a>
      </div>
      {backend === "cloud" && <p className="ac-help">角色链接最长有效 8 小时。仅向参与演示的人展示，网管可修改门店数据。</p>}
    </>
  );
}

function Goods({ d, act, open, busy }) {
  return (
    <>
      <button className="ac-btn hot wide" onClick={() => open("product")}>
        <Icon i="plus" />
        上架新品
      </button>
      <div className="ac-product-list">
        {d.products.map((p) => (
          <div key={p.id} className="ac-good">
            <Photo p={p} />
            <div>
              <b>{p.name}</b>
              <small>
                {cash(p.price)} · 库存 {p.stock}{" "}
                {p.image ? (d.backend === "cloud" ? "· OSS" : "· 彩排") : "· 预置"}
              </small>
            </div>
            <button
              disabled={busy}
              className="ac-btn"
              onClick={() =>
                act(
                  { op: "toggle", id: p.id, active: p.active === false },
                  p.active === false ? "已上架" : "已下架",
                )
              }
            >
              {p.active === false ? "上架" : "下架"}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
function Upload({ d, busy, act, tell }) {
  const [file, setFile] = useState(null),
    [url, setUrl] = useState(""),
    [name, setName] = useState(""),
    [preparing, prep] = useState(false);
  useEffect(() => {
    if (!file) return;
    const path = URL.createObjectURL(file);
    setUrl(path);
    return () => URL.revokeObjectURL(path);
  }, [file]);
  const sample = async () => {
    try {
      prep(true);
      const res = await fetch("/images/arena-grape.png");
      if (!res.ok) throw Error();
      const blob = await res.blob();
      setFile(new File([blob], "青提冰茶.png", { type: "image/png" }));
      let t = "青提冰茶",
        n = 1;
      while (d.products.some((p) => p.name === t)) t = "青提冰茶 " + ++n;
      setName(t);
    } catch {
      tell("示例图读取失败，请改用本机图片", true);
    } finally {
      prep(false);
    }
  };
  async function submit(e) {
    e.preventDefault();
    if (!file || file.size > 5242880) return tell("请选择不超过 5 MB 的商品图片", true);
    const v = new FormData(e.currentTarget);
    if (
      await act(
        { op: "product", name, price: Math.round(+v.get("price") * 100), stock: +v.get("stock") },
        d.backend === "cloud" ? "图片已从 OSS 读回，新品已上架" : "彩排新品已上架",
        file,
      )
    )
      return;
  }
  return (
    <form onSubmit={submit} className="ac-form">
      <div className="ac-picker">
        {url ? <img src={url} alt="新品预览" /> : <Icon i="photo" size={40} />}
        <div>
          <label className="ac-btn">
            选择本机图片
            <input
              hidden
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                if (e.target.files[0]) setFile(e.target.files[0]);
              }}
            />
          </label>
          <button type="button" disabled={busy || preparing} className="ac-txt" onClick={sample}>
            {preparing ? "正在读取…" : "使用示例图 · 青提冰茶"}
          </button>
        </div>
      </div>
      <label>
        商品名称
        <input
          required
          maxLength={18}
          placeholder="输入商品名称"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="ac-formrow">
        <label>
          售价（元）
          <input name="price" type="number" min="0.01" max="500" step="0.01" defaultValue="16" required />
        </label>
        <label>
          库存（份）
          <input name="stock" type="number" min="1" max="999" step="1" defaultValue="20" required />
        </label>
      </div>
      <p className="ac-help">
        {d.backend === "cloud" ? "图片由 EFC 写入 OSS，回读成功后再保存商品。" : d.backend === "browser" ? "图片仅在本浏览器使用。" : "本机彩排使用内存存储。"}支持
        PNG、JPEG、WebP，最大 5 MB。
      </p>
      <button className="ac-btn hot wide" disabled={busy || preparing || !file || !name.trim()}>
        {busy ? "正在保存…" : d.backend === "browser" ? "确认上架" : "上传并上架"}
        <Icon i="arrow" />
      </button>
    </form>
  );
}
function Receipt({ record: r }) {
  return (
    <div className="ac-receipt">
      <div className="ac-row">
        <b>{two(r.no)} 号机</b>
        <span>{r.at ? clock(r.at, 8) : "当前账单"}</span>
      </div>
      <div className="ac-row">
        <span>上机费用</span>
        <b>{cash(r.fee, true)}</b>
      </div>
      {r.items.map((o, i) => (
        <div className="ac-row" key={i}>
          <span>
            {o.name} × {o.qty}
          </span>
          <b>{cash(o.qty * o.price, true)}</b>
        </div>
      ))}
      <div className="ac-row ac-sum">
        <b>{r.at ? "已结金额" : "预计合计"}</b>
        <strong>{cash(r.total, true)}</strong>
      </div>
      {r.limited && <p className="ac-warn">机费已达到余额上限</p>}
    </div>
  );
}
const titles = {
  goods: "商品管理",
  product: "上架新品",
  reset: "重新开始演示",
  start: "会员开机",
  bill: "结账下机",
  move: "更换机位",
  paid: "结账小票",
  history: "今日流水",
  links: "三端入口",
  pick: "选择空闲机位",
  orders: "我的餐饮订单",
  exit: "退出当前身份",
};
export function Actions({
  modal: [type, val],
  busy,
  d,
  act,
  open,
  close,
  choose,
  pick,
  playing,
  links,
  tell,
  error,
  exit,
}) {
  const seat = d.seats.find((s) => s.no === val?.no);
  const available = d.members.filter((m) => !d.seats.some((p) => p.session?.member === m.id));
  const live = seat?.session,
    same = live && live.id === val?.session?.id;
  return (
    <Modal title={titles[type]} close={close} busy={busy}>
      {type === "goods" && <Goods {...{ d, act, open, busy }} />}
      {type === "product" && <Upload {...{ d, busy, act, tell }} />}
      {type === "links" && <Share {...{ links, tell }} backend={d.backend} />}
      {type === "history" && <History records={d.receipts} open={open} />}
      {type === "paid" && (
        <>
          <Receipt record={val} />
          <p className="ac-help">{val.demo ? "预置样例" : "模拟余额结算"} · 未发生实际扣款</p>
          <button className="ac-btn wide" onClick={close}>
            完成
          </button>
        </>
      )}
      {type === "pick" && (
        <Seats
          d={d}
          visitor
          selected={pick?.no}
          select={(n) => {
            choose(n);
            close();
          }}
        />
      )}
      {type === "orders" && (
        <div className="ac-history">
          {d.orders
            .filter((o) => o.sid === playing?.session.id)
            .map((o) => (
              <div key={o.id} className="ac-util">
                <span>{clock(o.at)}</span>
                <b>
                  {o.name} × {o.qty}
                </b>
                <small>{labels[o.state]}</small>
                <strong>{cash(o.qty * o.price)}</strong>
              </div>
            ))}
          {!d.orders.some((o) => o.sid === playing?.session.id) && (
            <p className="ac-help">本次上机还没有餐饮订单</p>
          )}
        </div>
      )}
      {type === "reset" && (
        <>
          <p className="ac-help">
            恢复 48 个机位、会员余额和样例流水。本轮新增商品、订单和演示进度将从三个端一起移除。
            {d.backend === "cloud" ? "已上传的 OSS 文件保留。" : "不影响云端门店。"}原栖物数据不受影响。
          </p>
          <button
            className="ac-btn hot wide"
            disabled={busy}
            onClick={() => act({ op: "reset" }, "演示已恢复到初始状态")}
          >
            确认重开
          </button>
        </>
      )}
      {type === "exit" && (
        <>
          <p className="ac-help">仅退出当前窗口。{d.role === "host" ? "可直接重新进入三端同屏。" : "再次进入当前身份请使用对应角色链接。"}</p>
          <button className="ac-btn hot wide" onClick={exit}>
            退出
          </button>
        </>
      )}
      {type === "start" &&
        (isFree(seat) ? (
          <form
            className="ac-form"
            onSubmit={(e) => {
              e.preventDefault();
              act(
                { op: type, no: seat.no, member: new FormData(e.currentTarget).get("member") },
                two(seat.no) + " 号机已开机",
              );
            }}
          >
            <b>
              {two(seat.no)} 号机 · {seat.zone} · {cash(seat.rate * 60)} / 小时
            </b>
            <label>
              选择空闲会员
              <select name="member" required>
                {available.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} · 余额 {cash(m.balance)}
                  </option>
                ))}
              </select>
            </label>
            <button className="ac-btn hot wide" disabled={busy}>
              确认开机
            </button>
          </form>
        ) : (
          <p className="ac-help">机位已被占用或维护，请重新选择。</p>
        ))}
      {(type === "move" || type === "bill") && !same && (
        <p className="ac-help">上机记录已改变，请重新选择。</p>
      )}
      {type === "move" && same && (
        <form
          className="ac-form"
          onSubmit={(e) => {
            e.preventDefault();
            act(
              { op: "move", ...seatData(val), target: +new FormData(e.currentTarget).get("target") },
              "换机成功，时长和订单已保留",
            );
          }}
        >
          <b>
            {live.amount.member} · {two(seat.no)} 号机
          </b>
          <label>
            选择目标机位
            <select required name="target">
              {d.seats.filter(isFree).map((p) => (
                <option key={p.no} value={p.no}>
                  {two(p.no)} 号 · {p.zone} · {cash(p.rate * 60)}/小时
                </option>
              ))}
            </select>
          </label>
          <p className="ac-help">原机位按实际使用时长计费，换机后按新区费率计算。待送订单会跟随机位。</p>
          <button className="ac-btn hot wide" disabled={busy || !d.seats.some(isFree)}>
            确认换机
          </button>
        </form>
      )}
      {type === "bill" && same && (
        <>
          <Receipt
            record={{
              ...live.amount,
              no: seat.no,
              items: d.orders.filter((o) => o.sid === live.id && o.state !== "cancel"),
            }}
          />
          <p className="ac-help">
            {live.amount.unpaid
              ? "还有餐饮待送达，请处理后再结账。"
              : live.amount.member + " · 以确认时的服务端计费为准，仅扣模拟余额。"}
          </p>
          <button
            className="ac-btn hot wide"
            disabled={busy || live.amount.unpaid}
            onClick={() =>
              act({ op: "close", ...seatData(val), expected: live.amount.total }, "已结账，机位已释放")
            }
          >
            确认结账
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="ac-warn">
          {error}
        </p>
      )}
    </Modal>
  );
}
