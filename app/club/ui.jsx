import { useEffect, useRef } from "react";

const glyph = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  screen: "M4 3h16a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2zM12 17v4M8 21h8",
  phone: "M7 2h10a2 2 0 012 2v16a2 2 0 01-2 2H7a2 2 0 01-2-2V4a2 2 0 012-2zM11 18h2",
  chart: "M4 3v17h17M8 15v-4M13 15V5M18 15V8",
  arrow: "M3 12h17m-6-6 6 6-6 6",
  right: "M9 5l7 7-7 7",
  plus: "M12 5v14M5 12h14",
  x: "M5 5l14 14M5 19 19 5",
  check: "M4 12l5 5L20 6",
  qr: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h2v3h5v4m-7 0h2m5-7v.2",
  reset: "M3 5v6h6M3 11a9 9 0 119 10 9 9 0 01-7-3",
  cup: "M4 8h13v7a5 5 0 01-5 5H9a5 5 0 01-5-5zM17 9h2a3 3 0 010 6h-2M7 3v2m4-2v2m4-2v2",
  bag: "M5 7h14l2 14H3L5 7zM9 10V6a3 3 0 016 0v4",
  scan: "M8 3H3v5M16 3h5v5M3 16v5h5M16 21h5v-5M3 12h18",
  bolt: "M13 2L4 14h7l-1 8 10-13h-8z",
  time: "M12 3a9 9 0 110 18 9 9 0 110-18zM12 7v5l3 2",
  cash: "M3 6h18v13H3zM3 10h18M6 15h3",
  bell: "M3 18h18L19 15v-5a7 7 0 10-14 0v5zM10 21h4",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  move: "M4 7h16l-4-4M20 17H4l4 4",
  copy: "M9 9h12v12H9zM15 6V3H3v12h3",
  database: "M3 6a9 3 0 1018 0 9 3 0 10-18 0v12a9 3 0 0018 0V6M3 12a9 3 0 0018 0",
  photo: "M3 3h18v18H3zM3 17l6-6 4 4 3-3 5 5M16 8a1 1 0 102 0 1 1 0 10-2 0",
  logout: "M10 4H4v16h6M9 12h12l-4-4m4 4-4 4",
  tool: "M14 5a6 6 0 00-4 8L3 20l2 2 8-7a6 6 0 008-8l-4 4-4-4 4-4z",
  ticket: "M5 3h14v18l-3-2-4 2-4-2-3 2zM9 9h6m-6 4h4",
  trend: "M3 17l6-6 4 4 8-9M14 6h7v7",
};
export function Icon({ i, size = 18 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={glyph[i]} />
    </svg>
  );
}
export const two = (n) => String(n).padStart(2, "0");
export const cash = (c, full = false) =>
  "¥" +
  (c / 100).toLocaleString("zh-CN", {
    minimumFractionDigits: full || c % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
export const clock = (t, end = 5) => new Date(t + 28800000).toISOString().slice(11, 11 + end);
export const span = (start, t) => {
  const s = Math.max(0, Math.floor((t - start) / 1000));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(two).join(":");
};
export const isFree = (p) => p && !p.maintenance && !p.session;
export const seatData = (p) => ({ no: p.no, sid: p.session?.id });
export function Logo() {
  return (
    <div className="ac-logo">
      <em aria-hidden="true">
        <i />
        <i />
        <i />
      </em>
      <div>
        竞界网咖<small>APEX ARENA</small>
      </div>
    </div>
  );
}
export function Head({ title, icon, children }) {
  return (
    <div className="ac-row ac-head">
      <h2>
        <Icon i={icon} size={20} />
        {title}
      </h2>
      {children}
    </div>
  );
}
export function Photo({ p }) {
  return p.image ? (
    <img className="ac-photo" alt={p.name} src={p.image} />
  ) : (
    <span
      className="ac-photo"
      role="img"
      aria-label={p.name}
      style={{ backgroundPosition: (p.tile % 2 ? "100%" : "0") + " " + (p.tile >= 2 ? "100%" : "0") }}
    />
  );
}
export function Modal({ title, close, busy, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="ac-dialog"
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (!busy && e.target === ref.current) close();
      }}
    >
      <div>
        <div className="ac-row ac-head">
          <h2>{title}</h2>
          <button className="ac-icon" disabled={busy} aria-label="关闭" onClick={close}>
            <Icon i="x" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
