import { useEffect, useState } from "react";
import { Icon, Head, Photo, cash, clock, span, two, seatData, isFree } from "./ui";

export function Seats({ d, selected, select, visitor = false }) {
  const used = d.seats.filter((s) => s.session).length,
    free = d.seats.filter(isFree).length;
  return (
    <div className="ac-map">
      <div className="ac-legend">
        <span>
          <i />
          空闲 <b>{free}</b>
        </span>
        <span>
          <i />
          上机 <b>{used}</b>
        </span>
        <span>
          <i />
          维护 <b>{48 - free - used}</b>
        </span>
        <small>共 48 台</small>
      </div>
      <div className="ac-zones">
        {["A", "B", "C", "D"].map((code, i) => {
          const seats = d.seats.slice(i * 12, i * 12 + 12);
          return (
            <section key={code}>
              <div className="ac-row ac-zone">
                <span>
                  <b>{code}</b>
                  {seats[0].zone}
                </span>
                <small>{cash(seats[0].rate * 60)}/时</small>
              </div>
              <div className="ac-grid">
                {seats.map((p) => {
                  const status = p.maintenance ? "维护" : p.session ? "上机" : "空闲";
                  const pending = d.orders.some((o) => o.no === p.no && o.state === "new");
                  return (
                    <button
                      key={p.no}
                      className={"ac-seat " + (p.maintenance ? "repair" : p.session ? "taken" : "idle")}
                      aria-label={two(p.no) + " 号机 " + status}
                      aria-pressed={selected === p.no}
                      disabled={visitor && !isFree(p)}
                      onClick={() => select(p.no)}
                    >
                      <span>{two(p.no)}</span>
                      {pending && <i title="有餐饮待送达" />}
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
export function Guest({ d, busy, now, act, open, me, playing, pick, choose, compact }) {
  const p = playing || pick;
  const orders = playing ? d.orders.filter((o) => o.sid === playing.session.id) : [];
  const paid = d.receipts.find((r) => !r.demo && r.member === me.id);
  const list = d.products.filter((p) => p.active !== false);
  return (
    <article className="ac-panel ac-guest">
      <Head title="顾客端" icon="phone">
        <div className="ac-user">
          <i>{me.name[0]}</i>
          {me.name}
        </div>
      </Head>
      <div className="ac-cover">
        <div className="ac-row">
          <strong>{playing ? "正在上机" : "可选机位"}</strong>
          <span>余额 {cash(me.balance, true)}</span>
        </div>
        <div className="ac-coverno">
          <b>{p ? two(p.no) : "—"}</b>
          <div>
            <strong>{p ? p.zone : "暂无空闲"}</strong>
            {p && <span>{cash(p.rate * 60)} / 小时</span>}
          </div>
        </div>
        {playing ? (
          <div className="ac-row ac-playing">
            <strong>
              <Icon i="time" size={16} />
              {span(p.session.started, now)}
            </strong>
            <span>
              已消费 <b>{cash(p.session.amount.total, true)}</b>
            </span>
          </div>
        ) : (
          <div className="ac-buttons">
            <button
              className="ac-dark"
              disabled={busy || !p}
              onClick={() => act({ op: "start", no: p.no, member: me.id }, two(p.no) + " 号机已开机")}
            >
              立即上机
              <Icon i="arrow" />
            </button>
            <button className="ac-ghost" disabled={!p} onClick={() => open("pick")}>
              选座
            </button>
          </div>
        )}
      </div>
      {playing ? (
        <div className="ac-row ac-sub">
          <span>机费 {cash(p.session.amount.fee, true)}</span>
          <span>餐饮 {cash(p.session.amount.food, true)}</span>
          <button onClick={() => open("orders")} className="ac-txt">
            订单 {orders.length} <Icon i="right" size={13} />
          </button>
        </div>
      ) : paid ? (
        <button className="ac-row ac-sub ac-paid" onClick={() => open("paid", paid)}>
          <span>
            <Icon i="check" size={15} />
            已结账 {cash(paid.total, true)}
          </span>
          查看小票 →
        </button>
      ) : (
        <p className="ac-sub">按分钟计费，结账时从模拟余额扣除</p>
      )}
      {orders.length > 0 && (
        <button className={"ac-last " + orders[0].state} onClick={() => open("orders")}>
          <span>
            {orders[0].name} × {orders[0].qty}
          </span>
          <b>{labels[orders[0].state]}</b>
        </button>
      )}
      <div className="ac-row ac-section">
        <h3>
          <Icon i="cup" size={17} />
          送到机位
        </h3>
        <small>{playing ? "点 + 直接下单" : "上机后可点单"}</small>
      </div>
      <div className="ac-menu">
        {list.map((x) => (
          <div className="ac-good" key={x.id}>
            <Photo p={x} />
            <div>
              <b>{x.name}</b>
              <small>
                <strong>{cash(x.price)}</strong> · {x.stock ? "余 " + x.stock : "已售罄"}
              </small>
            </div>
            <button
              className="ac-add"
              aria-label={"点一份" + x.name}
              disabled={!playing || busy || !x.stock}
              onClick={() =>
                act({ op: "order", ...seatData(playing), product: x.id, qty: 1 }, "已下单，等待网管送达")
              }
            >
              <Icon i="plus" size={19} />
            </button>
          </div>
        ))}
        {!list.length && <p className="ac-help">门店暂无在售商品</p>}
      </div>
      {!compact && !playing && (
        <div className="ac-mobile-map">
          <h3>选择空闲机位</h3>
          <Seats d={d} selected={pick?.no} visitor select={choose} />
        </div>
      )}
    </article>
  );
}
export const labels = { served: "已送达", new: "待送达", cancel: "已取消" };
export function Service({ d, act, busy, select, full }) {
  const pending = d.orders.filter((o) => o.state === "new");
  return (
    <div className="ac-service">
      <div className="ac-row ac-section">
        <h3>
          <Icon i="bell" size={17} />
          待送餐饮 <b className={pending.length ? "ac-orange" : ""}>{pending.length}</b>
        </h3>
        <small>{pending.length ? "确认送到机位后再点送达" : "新订单会自动出现"}</small>
      </div>
      <div className={full ? "" : "ac-scroll"}>
        {pending.length ? (
          pending.map((o) => (
            <div key={o.id} className="ac-serve">
              <button className="ac-table" onClick={() => select(o.no)}>
                {two(o.no)}
              </button>
              <div>
                <strong>
                  {o.name} × {o.qty}
                </strong>
                <small>
                  {clock(o.at)} · {cash(o.qty * o.price)}
                </small>
              </div>
              <button
                className="ac-txt"
                disabled={busy}
                onClick={() => act({ op: "cancel", id: o.id }, "已取消，库存已退回")}
              >
                退单
              </button>
              <button
                className="ac-btn hot"
                disabled={busy}
                onClick={() => {
                  select(o.no);
                  act({ op: "deliver", id: o.id }, two(o.no) + " 号机已送达");
                }}
              >
                确认送达
              </button>
            </div>
          ))
        ) : (
          <div className="ac-clear">
            <Icon i="check" size={17} />
            暂无待送订单
          </div>
        )}
      </div>
    </div>
  );
}
export function Staff({ d, focus: seat, busy, now, act, open, select, compact }) {
  const s = seat.session;
  return (
    <article className="ac-panel ac-staff">
      <Head title="网管端" icon="screen">
        <button onClick={() => open("goods")} className="ac-btn">
          <Icon i="bag" size={15} />
          商品管理
        </button>
      </Head>
      <Seats d={d} selected={seat.no} select={select} />
      <div className="ac-operations">
        <div className="ac-machine">
          <strong>{two(seat.no)}</strong>
          <div>
            <b>{s ? s.amount.member : seat.zone + (seat.maintenance ? " · 维护" : " · 空闲")}</b>
            <small>
              {s
                ? span(s.started, now) + " · " + cash(s.amount.total, true)
                : cash(seat.rate * 60) + " / 小时"}
            </small>
          </div>
        </div>
        <div className="ac-buttons">
          {s ? (
            <>
              <button className="ac-btn" onClick={() => open("move", seat)}>
                换机
              </button>
              <button className="ac-btn hot" onClick={() => open("bill", seat)}>
                结账下机
              </button>
            </>
          ) : (
            <>
              <button
                className="ac-btn"
                disabled={busy}
                onClick={() =>
                  act(
                    { op: "maintenance", no: seat.no, value: !seat.maintenance },
                    seat.maintenance ? "机位已恢复" : "已设为维护",
                  )
                }
              >
                {seat.maintenance ? "恢复空闲" : "维护"}
              </button>
              {!seat.maintenance && (
                <button className="ac-btn hot" onClick={() => open("start", seat)}>
                  会员开机
                </button>
              )}
            </>
          )}
        </div>
      </div>
      <Service d={d} busy={busy} act={act} select={select} full={!compact} />
    </article>
  );
}

export function Revenue({ d, open }) {
  const { receipts: rs, seats } = d;
  const total = rs.reduce((a, r) => a + r.total, 0),
    fee = rs.reduce((a, r) => a + r.fee, 0);
  const bins = Array(12).fill(0);
  rs.forEach((r) => (bins[Math.floor(+clock(r.at).slice(0, 2) / 2)] += r.total));
  const current = Math.floor(+clock(d.now).slice(0, 2) / 2);
  const count = seats.filter((s) => s.session).length;
  const [idx, setIdx] = useState(null);
  const fresh = rs.find((r) => !r.demo);
  return (
    <article className="ac-panel ac-owner">
      <Head title="经营看板" icon="chart">
        <button className="ac-txt" onClick={() => open("history")}>
          流水明细 <Icon i="right" size={14} />
        </button>
      </Head>
      <div className="ac-metric">
        <div className="ac-row">
          <span>今日已结收入</span>
          <small>含演示数据</small>
        </div>
        <strong data-testid="income">{cash(total, true)}</strong>
        {fresh && (
          <button className="ac-just" onClick={() => open("paid", fresh)}>
            {two(fresh.no)} 号机结账 +{cash(fresh.total, true)}
          </button>
        )}
      </div>
      <div className="ac-breakdown">
        <div>
          机费 <b>{cash(fee, true)}</b>
        </div>
        <div>
          餐饮 <b>{cash(total - fee, true)}</b>
        </div>
      </div>
      <div className="ac-track">
        <span style={{ width: (total ? (100 * fee) / total : 0) + "%" }} />
      </div>
      <div className="ac-kpis">
        <div>
          <small>上座率</small>
          <b>
            {Math.round((count / 48) * 100)}
            <em>%</em>
          </b>
        </div>
        <div>
          <small>在用机位</small>
          <b>
            {count}
            <em> / 48</em>
          </b>
        </div>
        <div>
          <small>结账笔数</small>
          <b>
            {rs.length}
            <em> 笔</em>
          </b>
        </div>
      </div>
      <div className="ac-row ac-section">
        <h3>分时收入</h3>
        <small>
          {idx === null ? "每 2 小时" : two(idx * 2) + "–" + two(idx * 2 + 2) + " 时  " + cash(bins[idx])}
        </small>
      </div>
      <div className="ac-bars" onMouseLeave={() => setIdx(null)}>
        {bins.map((amount, i) => (
          <button
            key={i}
            onMouseEnter={() => setIdx(i)}
            onFocus={() => setIdx(i)}
            onBlur={() => setIdx(null)}
            onClick={() => setIdx(i)}
            aria-label={two(i * 2) + "时至" + two(i * 2 + 2) + "时 " + cash(amount, true)}
            className={i === current ? "ac-current" : ""}
          >
            <i style={{ height: (amount ? Math.max(4, (amount / Math.max(1, ...bins)) * 99) : 2) + "%" }} />
          </button>
        ))}
      </div>
      <div className="ac-row ac-hours">
        {["00", "06", "12", "18", "24"].map((t) => (
          <small key={t}>{t}</small>
        ))}
      </div>
      <div className="ac-row ac-section">
        <h3>
          <Icon i="pulse" size={17} />
          门店动态
        </h3>
        <small>最新 4 条</small>
      </div>
      <div className="ac-log">
        {d.events.slice(0, 4).map((e, i) => (
          <div key={e.at + e.subject + i}>
            <i className={e.tag}>
              <Icon i={{ seat: "screen", paid: "cash", order: "cup", product: "bag" }[e.tag]} size={15} />
            </i>
            <div>
              <b>{e.subject}</b>
              <small>{e.text}</small>
            </div>
            <time>{clock(e.at, 8)}</time>
          </div>
        ))}
      </div>
    </article>
  );
}

export function Insights({ d, open }) {
  const items = {};
  d.receipts.forEach((r) =>
    r.items.forEach((o) => {
      const a = (items[o.product] ??= { name: o.name, qty: 0, total: 0 });
      a.total += o.price * o.qty;
      a.qty += o.qty;
    }),
  );
  const ranked = Object.values(items).sort((a, b) => b.total - a.total);
  return (
    <article className="ac-panel ac-insights">
      <Head title="分区使用情况" icon="grid">
        <small>实时上机台数</small>
      </Head>
      {["竞技区", "高刷区", "双人区", "包厢区"].map((z) => {
        const n = d.seats.filter((x) => x.zone === z && x.session).length;
        return (
          <div key={z} className="ac-util">
            <b>{z}</b>
            <div className="ac-track">
              <span style={{ width: (100 * n) / 12 + "%" }} />
            </div>
            <small>{n} / 12</small>
          </div>
        );
      })}
      <div className="ac-row ac-section">
        <h3>今日餐饮排行</h3>
        <small>按已结金额排序</small>
      </div>
      {ranked.map((r, i) => (
        <div className="ac-util" key={r.name}>
          <span className="ac-rank">{two(i + 1)}</span>
          <b>{r.name}</b>
          <small>{r.qty} 份</small>
          <strong>{cash(r.total, true)}</strong>
        </div>
      ))}
      <div className="ac-row ac-section">
        <h3>最近结账</h3>
        <button className="ac-txt" onClick={() => open("history")}>
          全部流水 →
        </button>
      </div>
      <History records={d.receipts.slice(0, 4)} open={open} />
    </article>
  );
}
export function History({ records, open }) {
  return (
    <div className="ac-history">
      {records.map((r) => (
        <button className="ac-util" key={r.id} onClick={() => open("paid", r)}>
          <time>{clock(r.at, 8)}</time>
          <b>{two(r.no)} 号机</b>
          <small>{r.demo ? "样例" : "已结账"}</small>
          <strong>{cash(r.total, true)}</strong>
          <Icon i="right" size={14} />
        </button>
      ))}
      {!records.length && <p className="ac-help">今日还没有已结账单</p>}
    </div>
  );
}
