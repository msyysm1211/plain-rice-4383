"use client";

import { useEffect, useRef, useState } from "react";
import { catalog, photo } from "../catalog";

type Product = typeof catalog[number];
type Basket = Record<string,number>;
type Order = {
  id: string; lines: {sku:string; qty:number; price:number; name:string}[]; total:number;
  created_at:string; updated_at:string; state:string; revision:number; topic_id?:string; received_id?:string;
  acked_at?:string; deliveries?:number; detail?:string;
};
type Panel = "item"|"cart"|"checkout"|"orders"|"saved"|"search";
const shelves = ["全部","家具","灯具","器物"];
const feature = [0,2,7];
const money = (n:number) => "¥ " + n.toLocaleString("zh-CN");
const sessionKey = "pixel.session.v1";
function readLocal<T,>(key:string, initial:T):T {
  try { return JSON.parse(localStorage.getItem("qiwu."+key) || "null") ?? initial; } catch { return initial; }
}
function saveLocal(key:string, data:unknown) {
  try { localStorage.setItem("qiwu."+key, JSON.stringify(data)); } catch {}
}
const icons = {
  bag:"M4 7h16l1 14H3L4 7Zm4 2V6a4 4 0 0 1 8 0v3",
  search:"M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Zm-2 5.5 5 5",
  heart:"M12 21 3.4 12.5C-2 6 7 0 12 6.5 17 0 26 6 20.6 12.5Z",
  order:"M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21V3Zm4 5h6m-6 5h4",
  close:"M5 5l14 14M5 19 19 5", plus:"M4 12h16M12 4v16", minus:"M4 12h16",
  next:"M3 12h18m-7-7 7 7-7 7",prev:"M21 12H3m7-7-7 7 7 7",check:"M3 12l6 6L21 6",
  back:"M4 20 20 4M6 4h14v14"
};
function Icon({name,filled=false}:{name:keyof typeof icons;filled?:boolean}) {
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill={filled?"currentColor":"none"} stroke="currentColor"
    strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>;
}
function NumberBox({qty,set,max=9}:{qty:number;set:(n:number)=>void;max?:number}) {
  return <div className="qw-count"><button disabled={qty<=1} onClick={()=>set(qty-1)} aria-label="减少数量"><Icon name="minus"/></button>
    <output>{qty}</output><button disabled={qty>=max} onClick={()=>set(qty+1)} aria-label="增加数量"><Icon name="plus"/></button></div>;
}

export default function Store() {
  const [group,setGroup] = useState("全部");
  const [sort,setSort] = useState("推荐排序");
  const [hero,setHero] = useState(0);
  const [saved,setSaved] = useState<string[]>([]);
  const [bag,setBag] = useState<Basket>({});
  const [query,setQuery] = useState("");
  const [panel,setPanel] = useState<Panel>("cart");
  const [item,setItem] = useState(catalog[0]);
  const [quantity,setQuantity] = useState(1);
  const [covers,setCovers] = useState<Record<string,string>>({});
  const [orders,setOrders] = useState<Order[]>([]);
  const [cloud,setCloud] = useState(false);
  const [fixture,setFixture] = useState(false);
  const [busy,setBusy] = useState("");
  const [error,setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const picks = useRef<HTMLDivElement>(null);
  const highlighted = catalog[feature[hero]];
  const visible = catalog.filter(p=>group==="全部" || p.group===group);
  if (sort!=="推荐排序") visible.sort((a,b)=>(a.price-b.price)*(sort==="价格从低到高"?1:-1));
  const items = catalog.filter(p=>bag[p.sku]);
  const total = items.reduce((sum,p)=>sum+p.price*bag[p.sku],0);
  const count = items.reduce((sum,p)=>sum+bag[p.sku],0);
  const pending = (o:Order) => o.state!=="local" && o.state!=="failed" && !o.acked_at;
  const mode = cloud ? (fixture ? "本地 SDK 测试" : "云端模拟订单") : "仅本机体验";

  useEffect(()=>{
    document.title="栖物 QIWU · 设计家居店";
    const cart=readLocal<Basket>("bag",{});
    setBag(Object.fromEntries(catalog.filter(p=>Number.isInteger(cart[p.sku])&&cart[p.sku]>0&&cart[p.sku]<=9).map(p=>[p.sku,cart[p.sku]])));
    setSaved(readLocal<string[]>("saved",[]));
    function sync() {
      const signed=!!sessionStorage.getItem(sessionKey);
      setCloud(signed);
      if (!signed) setOrders(readLocal<Order[]>("orders",[]));
      fetch("/api/pixel",{cache:"no-store"}).then(r=>r.json()).then(data=>setCovers(data.covers || {})).catch(()=>{});
      if (signed) void orderList().catch(()=>{});
    }
    sync();
    window.addEventListener("pageshow",sync);
    return ()=>window.removeEventListener("pageshow",sync);
  },[]);
  useEffect(()=>{if (panel==="search") search.current?.focus();},[panel]);

  function cover(p:Product,big=false) {
    return covers[p.sku] ? "/api/pixel?sku="+p.sku+"&v="+encodeURIComponent(covers[p.sku]) : photo(p,big);
  }
  function picture(p:Product,big=false) {
    return <img key={p.sku} src={cover(p,big)} alt={p.name} referrerPolicy="no-referrer"
      onError={e=>{if (e.currentTarget.getAttribute("src")!==photo(p,big)) e.currentTarget.src=photo(p,big);}}/>;
  }
  function choose(s:string) {
    setGroup(s);
    picks.current?.scrollIntoView({block:"start"});
  }
  function open(view:Panel) {
    setPanel(view); setError("");
    if (!dialog.current?.open) dialog.current?.showModal();
    if (dialog.current) dialog.current.scrollTop=0;
    if (view==="search") {setQuery("");requestAnimationFrame(()=>search.current?.focus());}
    if (view==="orders" && cloud) void processOrders();
  }
  function show(p:Product) { setItem(p);setQuantity(1);open("item"); }
  function favorite(p:Product) {
    const value=saved.includes(p.sku);
    return <button className="qw-fav" aria-label={(value?"取消收藏":"收藏")+p.name} aria-pressed={value} onClick={()=>{
      const next=value?saved.filter(s=>s!==p.sku):[...saved,p.sku];
      setSaved(next);saveLocal("saved",next);
    }}><Icon name="heart" filled={value}/></button>;
  }
  function change(p:Product,n:number) {
    const next={...bag};
    if (n<=0) delete next[p.sku];else next[p.sku]=Math.min(9,n);
    setBag(next);saveLocal("bag",next);sessionStorage.removeItem("qiwu.attempt");
  }
  function add(p:Product,n=1) { change(p,(bag[p.sku]||0)+n);open("cart"); }

  async function api(op:string,fields:Record<string,string>={}) {
    const body=new FormData();body.set("ticket",sessionStorage.getItem(sessionKey)||"");
    Object.entries(fields).forEach(([k,v])=>body.set(k,v));
    const res=await fetch("/api/pixel?op="+op,{method:"POST",body,cache:"no-store"});
    const data=await res.json().catch(()=>null);
    if (res.status===401) {
      sessionStorage.removeItem(sessionKey);
      setCloud(false);setOrders(readLocal<Order[]>("orders",[]));
      throw new Error("会话已过期。请在商品图后台重新解锁，再提交云端订单。");
    }
    if (!res.ok||!data) throw new Error(data?.error||"订单服务暂不可用，请重新查看订单。");
    return data;
  }
  async function orderList():Promise<Order[]> {
    const result=await api("orders");
    setOrders(result.orders);setFixture(result.fixture);return result.orders;
  }
  async function processOrders(send=false,retry="") {
    if (inFlight.current) return;
    inFlight.current=true;setError("");setBusy("正在同步");
    try {
      if (send) {
        if (!count) return;
        const id=sessionStorage.getItem("qiwu.attempt")||crypto.randomUUID();
        sessionStorage.setItem("qiwu.attempt",id);
        if (cloud) {
          setBusy("正在提交");
          await api("order",{id,cart:JSON.stringify(bag)});
        } else {
          const receipt = {id,total,state:"local",revision:0,created_at:new Date().toISOString(),updated_at:new Date().toISOString(),
            lines:items.map(p=>({sku:p.sku,qty:bag[p.sku],price:p.price,name:p.name}))};
          const next=[receipt,...orders].slice(0,60);
          setOrders(next);saveLocal("orders",next);
        }
        setBag({});saveLocal("bag",{});sessionStorage.removeItem("qiwu.attempt");
        setPanel("orders");if (dialog.current) dialog.current.scrollTop=0;
      }
      if (!cloud) return;
      if (retry) await api("resend",{id:retry});
      let rows=await orderList();
      for (let i=0;i<10 && rows.some(pending);i++) {
        setBusy("等待队列确认");
        const reply=await api("consume");
        rows=await orderList();
        if (reply.empty||reply.busy) break;
      }
    } catch(e) {
      setError(e instanceof Error?e.message:"服务暂不可用，请重试");
      if (cloud && sessionStorage.getItem(sessionKey)) await orderList().catch(()=>{});
    } finally { inFlight.current=false;setBusy(""); }
  }
  const matches = panel==="saved"?catalog.filter(p=>saved.includes(p.sku)):
    catalog.filter(p=>[p.name,p.group,p.material,p.color].join(" ").includes(query.trim()));
  const close=()=>dialog.current?.close();
  const titles={item:"商品详情",cart:"购物袋",checkout:"确认订单",orders:"我的订单",saved:"我的收藏",search:"搜索商品"};

  return <div className="qw" lang="zh-CN">
    <header className="qw-head">
      <a href="/qiwu" className="qw-logo" aria-label="栖物首页">
        <svg aria-hidden="true" width="37" height="36" viewBox="0 0 38 36" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M3 19a16 16 0 1 1 32 0v13H3ZM9 32V19a10 10 0 0 1 20 0v13M15 32V19a4 4 0 1 1 8 0v13"/>
        </svg>栖物 <span>QIWU</span>
      </a>
      <nav aria-label="商品分类">{shelves.map(s=><button key={s} aria-pressed={group===s} onClick={()=>choose(s)}>{s==="全部"?"全部商品":s}</button>)}</nav>
      <div className="qw-tools">
        <button aria-label="搜索商品" onClick={()=>open("search")}><Icon name="search"/></button>
        <button aria-label="我的收藏" onClick={()=>open("saved")}><Icon name="heart" filled={saved.length>0}/></button>
        <button aria-label="我的订单" onClick={()=>open("orders")}><Icon name="order"/></button>
        <button className="qw-bag" aria-label={"购物袋 "+count} onClick={()=>open("cart")}><Icon name="bag"/><span>{count}</span></button>
      </div>
    </header>
    <section className={"qw-hero tone"+hero} aria-label="本期推荐">
      <div className="qw-banner">
        <div aria-live="polite"><h1>{highlighted.name}</h1>
          <p>{highlighted.color}　/　{highlighted.material}</p>
          <button className="qw-solid" onClick={()=>show(highlighted)}>查看商品 <Icon name="next"/></button>
        </div>
        <div className="qw-switch"><button aria-label="上一款" onClick={()=>setHero((hero+2)%3)}><Icon name="prev"/></button>
          <span>0{hero+1} <i/> 03</span>
          <button aria-label="下一款" onClick={()=>setHero((hero+1)%3)}><Icon name="next"/></button></div>
      </div>
      <button className="qw-scene" onClick={()=>show(highlighted)}>{picture(highlighted,true)}</button>
    </section>
    <section ref={picks} className="qw-products">
      <div className="qw-heading">
        <h2>{group==="全部"?"日常选物":group}<span>{visible.length} 件</span></h2>
        <select value={sort} aria-label="商品排序" onChange={e=>setSort(e.target.value)}>
          <option>推荐排序</option><option>价格从低到高</option><option>价格从高到低</option>
        </select>
      </div>
      <div className="qw-grid">{visible.map(p=><article key={p.sku}>
        <button className="qw-photo" aria-label={"查看"+p.name} onClick={()=>show(p)}>{picture(p)}</button>
        {favorite(p)}
        <div className="qw-meta"><button className="qw-title" onClick={()=>show(p)}>{p.name}</button>
          <button className="qw-add" onClick={()=>add(p)} aria-label={"加购"+p.name} disabled={bag[p.sku]>=9}><Icon name="plus"/></button></div>
        <p>{p.color}</p><strong>{money(p.price)}</strong>
      </article>)}</div>
    </section>
    <footer><span>栖物 QIWU　·　演示店铺，商品仅供体验</span>
      <div><a href="/studio">商品图后台</a><a href="/efc">EFC 诊断</a></div></footer>

    <dialog ref={dialog} aria-label={titles[panel]} onClick={e=>{if(e.target===dialog.current)close();}}>
      <div className="qw-inside">
        <div className="qw-top"><h2>{titles[panel]}</h2><button aria-label="关闭" onClick={close}><Icon name="close"/></button></div>
        {!!error && <p className="qw-error" role="alert">{error}</p>}
        {panel==="item" && <>
          <div className="qw-detail">{picture(item)}{favorite(item)}</div>
          <div className="qw-meta"><h3>{item.name}</h3><strong>{money(item.price)}</strong></div>
          <p className="qw-fine">{item.color}　·　{item.material}</p>
          <p className="qw-copy">{item.text}</p><p className="qw-fine">尺寸　{item.dims}</p>
          <div className="qw-end"><NumberBox qty={quantity} set={setQuantity} max={9-(bag[item.sku]||0)}/>
            <button className="qw-solid" disabled={(bag[item.sku]||0)+quantity>9} onClick={()=>add(item,quantity)}>
              {bag[item.sku]>=9?"已达 9 件上限":"加入购物袋"} <Icon name="bag"/></button></div>
          {cloud && <a className="qw-link" href={"/studio?sku="+item.sku}>管理商品图 <Icon name="back"/></a>}
        </>}
        {(panel==="saved"||panel==="search")&&<>
          {panel==="search"&&<input ref={search} aria-label="搜索商品名称或材质" type="search" placeholder="搜索商品、材质或颜色" value={query}
            onChange={e=>setQuery(e.target.value)}/>}
          {!matches.length&&<p className="qw-empty">{panel==="saved"?"点商品右上角的心形图标即可收藏。":"没有找到商品，试试「沙发」或「灯」。"}</p>}
          {matches.map(p=><div className="qw-line" key={p.sku}><button onClick={()=>show(p)}>{picture(p)}</button>
            <button className="qw-desc" onClick={()=>show(p)}><b>{p.name}</b><span>{p.color} · {money(p.price)}</span></button>
            {favorite(p)}</div>)}
        </>}
        {(panel==="cart" || panel==="checkout")&&<>
          {!items.length&&<div className="qw-empty"><p>购物袋里还没有商品。</p><button className="qw-solid" onClick={()=>{close();choose("全部");}}>浏览商品</button></div>}
          {items.map(p=><div className="qw-line" key={p.sku}>{picture(p)}
            <div className="qw-desc"><b>{p.name}</b><span>{p.color} · {money(p.price)}{panel==="checkout"?" × "+bag[p.sku]:""}</span>
              {panel==="cart"&&<NumberBox qty={bag[p.sku]} set={n=>change(p,n)}/>}</div>
            <div className="qw-price">{money(p.price*bag[p.sku])}
              {panel==="cart"&&<button className="qw-link" onClick={()=>change(p,0)}>移除</button>}</div>
          </div>)}
          {!!items.length&&<><div className="qw-meta"><b>合计 · {count} 件</b><strong>{money(total)}</strong></div>
            {panel==="cart"?<button className="qw-solid" onClick={()=>open("checkout")}>去结算 <Icon name="next"/></button>:<>
              <div className="qw-note"><b>{mode} · 到店自提</b>
                <p>不会扣款或发货。{cloud?"店铺管理员可查看这笔模拟订单。":"本次订单只保存在当前浏览器。解锁商品图后台后可测试云端订单。"}</p></div>
              <button className="qw-solid" disabled={!!busy} onClick={()=>processOrders(true)}>{busy||"确认模拟下单"}</button>
              <button disabled={!!busy} className="qw-link" onClick={()=>open("cart")}>返回购物袋</button>
            </>}</>}
        </>}
        {panel==="orders"&&<>
          <div className="qw-meta"><span className="qw-fine">{mode}</span>
            {cloud && <button className="qw-link" disabled={!!busy} onClick={()=>processOrders()}>{busy||(orders.some(pending)?"继续消费":"刷新订单")}</button>}</div>
          {!orders.length && <p className="qw-empty">{busy || "暂无订单"}</p>}
          {orders.map(o=><div key={o.id} className="qw-order">
            <div className="qw-meta"><b>{o.state==="local"?"本机模拟完成":o.state==="failed"?"处理失败":o.acked_at?"订单已确认":o.state==="done"?"等待消息确认":"订单已提交"}</b>
              <span className="qw-fine">{new Date(o.created_at).toLocaleString("zh-CN",{hour12:false})}</span></div>
            {o.lines.map(line=>{
              const p=catalog.find(it=>it.sku===line.sku);
              return <div className="qw-line" key={line.sku}>{p&&picture(p)}<div className="qw-desc">{line.name}<span>{money(line.price)} × {line.qty}</span></div></div>})}
            <div className="qw-meta"><span>合计</span><strong>{money(o.total)}</strong></div>
            {o.state!=="local"&&<details>
              <summary>订单处理详情</summary>
              <p>Supabase · 修订 {o.revision}</p><code>{o.id}</code>
              <p>MNS · 发布</p><code>{o.topic_id||"等待发布"}</code>
              <p>MNS · 消费 {o.deliveries || 0} 次</p><code>{o.received_id||"等待接收"}</code>
              <p>{o.acked_at?"删除确认 · HTTP 204 · "+new Date(o.acked_at).toLocaleString("zh-CN"):"未确认删除"}</p>
              {o.detail && <p>{o.detail}</p>}
            </details>}
            {(o.state==="failed" || (pending(o)&&o.state!=="done"&&Date.now()-Date.parse(o.updated_at)>120000)) &&
              <button disabled={!!busy} className="qw-link" onClick={()=>processOrders(false,o.id)}>重新发送订单</button>}
          </div>)}
        </>}
      </div>
    </dialog>
  </div>;
}
