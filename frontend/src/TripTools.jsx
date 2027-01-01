import { useCallback, useContext, useEffect, useState } from "react";
import { Heart, Bell, Trash2 } from "lucide-react";
import { Tools, root, api, matchKey, sections } from "./toolsContext";
import { dateAfter, money } from "./travel";

function sameQuery(a,b) {
  return [...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>String(a[k]??"")===String(b[k]??""));
}

export function TripTools({children,user,gatewayUrl,token,signIn,page,demo}) {
  const [data,setData]=useState({entries:[],shares:[]});
  const [admin,setAdmin]=useState(false);
  const [error,setError]=useState("");
  const request=useCallback((path,method,body)=>api(gatewayUrl,token,path,method,body),[gatewayUrl,token]);
  const load=useCallback(async()=>{
    if(!token) return;
    try { setData(await request(root));setError(""); }
    catch(err){setError(err.message);}
  },[token,request]);
  useEffect(()=>{
    if(!token) return;
    if(demo) request("/bookings/access").then(r=>setAdmin(r.admin)).catch(()=>setAdmin(false));
    load();
    const id=setInterval(()=>{if(!document.hidden) load();},60000);
    return ()=>clearInterval(id);
  },[load,request,token,demo]);
  async function mutate(path,method,body) {
    if(!token){signIn(page);return;}
    const value=await request(root+path,method,body);
    await load();
    return value;
  }
  const entries=token ? data.entries.filter(e=>e.kind!=="watch" || (demo ? e.source==="sandbox" : e.source==="serpapi")) : [];
  async function observe(criteria,offers) {
    let updated=false;
    for(const e of entries.filter(e=>e.source==="serpapi" && sameQuery(e.query,criteria))) {
      const match=offers.find(o=>matchKey(o)===e.match && !!o.nightly===e.nightly && o.currency==="INR");
      if(!match?.amount) continue;
      try {
        await request(root+"/entries/"+e.id,"PATCH",{latest:Number(match.amount)});
        updated=true;
      } catch { setError("Could not update price alerts. Try again."); }
    }
    if(updated) await load();
  }
  useEffect(()=>{
    if(!token) return;
    if(!demo)return;
    const due=data.entries.filter(e=>e.source==="sandbox" && (!e.checked || Date.now()-Date.parse(e.checked)>300000)
      && (e.query.departure || e.query.checkIn)>=dateAfter(0)).slice(0,8);
    if(!due.length) return;
    const timer=setTimeout(async()=>{
      for(const e of due) {
        try{ await refreshPrice(e,request,(path,method,body)=>request(root+path,method,body)); }
        catch { /* An unavailable offer is never a price drop. */ }
      }
      // The next regular poll also retries unavailable items.
      const updates=await request(root).catch(()=>null);
      if(updates) setData(current=>JSON.stringify(current)===JSON.stringify(updates)?current:updates);
    },1500);
    return ()=>clearTimeout(timer);
  },[data,request,token,demo]);
  const drops=entries.filter(e=>e.kind==="watch" && e.latest<e.amount);
  return <Tools.Provider value={{userId:user?.id,demo,entries,boards:data.boards||[],shares:data.shares,admin,mutate,request,error,load,token,signIn,observe}}>
    {children}
    {drops.length>0 && page!=="alerts" && <a className="drop-alert" role="status" href="#alerts"><Bell size={17}/>{drops.length} lower {drops.length===1?"price":"prices"} · View alerts</a>}
  </Tools.Provider>;
}

export function Save({name,watch}) {
  const {entries,mutate,token}=useContext(Tools);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const item=entries.find(e=>watch ? e.kind==="watch" && e.source===watch.source && e.match===watch.match &&
    sameQuery(e.query,watch.query)
    : e.kind==="destination" && e.name.toLowerCase()===name.toLowerCase());
  const Icon=watch ? Bell : Heart;
  const title=watch ? (item?"Watching price":"Watch price") : (item?"Saved":"Save "+name);
  return <span className="save-item">
    <button type="button" disabled={busy} className="back" aria-pressed={!!item} title={token ? title : "Sign in to save"} onClick={async()=>{
      setBusy(true);setError("");
      try {await (item ? mutate("/entries/"+item.id,"DELETE") : mutate("","POST",watch ?? {kind:"destination",name}));}
      catch(err){setError(err.message);}
      finally{setBusy(false);}
    }}><Icon size={16} fill={item?"currentColor":"none"}/>{title}</button>
    {error && <small role="alert">{error}</small>}
  </span>;
}

export function Watch({offer,criteria,sandbox=false}) {
  const {kind,destination,origin,departure,returnDate,checkIn,checkOut,adults,childAges,amenity}=criteria;
  const query={kind,destination,origin,departure,returnDate,checkIn,checkOut,adults,childAges,amenity};
  if(!destination || !kind || !offer.amount || (offer.currency && offer.currency!=="INR")) return null;
  return <Save watch={{kind:"watch",source:sandbox?"sandbox":"serpapi",name:offer.name,query,
    match:matchKey(offer),amount:Number(offer.amount),nightly:!!offer.nightly}}/>;
}

export function Boards(){
  const {mutate,shares,boards}=useContext(Tools);
  const [error,warn]=useState(""),[busy,wait]=useState(false);
  async function act(path,method,body){
    wait(true);
    try{
      const data=await mutate(path,method,body);
      if(data.code) location.hash="group/"+data.code;
      warn("");
    }catch(e){warn(e.message);}finally{wait(false);}
  }
  return <section className="surface board-callout"><h3>Group boards & split expenses</h3>
    <div className="trip-tools">{[...shares,...boards].map(s=><div key={s.code}>
      <a className="secondary" href={"#group/"+s.code}>{s.title || "Open group plan"} →</a>
      {s.standalone && <button className="back" disabled={busy} onClick={()=>confirm("Permanently delete this group and everyone’s expense records?")&&act("/shares/"+s.plan,"DELETE")}>Delete group</button>}</div>)}</div>
    <details><summary>Create a group without an itinerary</summary>
      <form className="trip-tools" onSubmit={e=>{e.preventDefault();act("/boards","POST",{title:e.currentTarget.elements.title.value});}}>
        <label>Group name<input name="title" required maxLength={120} placeholder="Goa weekend"/></label>
        <button className="primary" disabled={busy}>Create group</button>
      </form></details>
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function TripNav({page}) {
  const {admin,demo}=useContext(Tools);
  return <nav className="trip-nav" aria-label="Trip tools">{Object.entries(sections).map(([id,label])=>
    (id!=="admin" || admin) && <a key={id} aria-current={id===page?"page":undefined} href={"#"+id}>{id==="trips" && !demo ? "Itineraries" : label}</a>)}</nav>;
}

async function refreshPrice(entry,request,mutate) {
  const {query:q,source,nightly}=entry;
  let price;
  if(source==="sandbox"){
    const {destination,origin,departure,checkIn,checkOut}=q;
    const params=new URLSearchParams(Object.entries({destination,origin,departure,checkIn,checkOut}).filter(([,v])=>v));
    const data=await request("/search?"+params);
    const row=(q.kind==="hotel"?data.hotels:data.flights).find(o=>o.id===entry.match);
    if(row && (row.seatsAvailable ?? row.roomsAvailable)>0) price=row.priceInr ?? row.pricePerNightInr;
  } else {
    const data=await request("/search/supplier","POST",q).catch(()=>({}));
    if(data.mode!=="serpapi" || data.provider==="searchapi")throw new Error("Live offers are temporarily unavailable.");
    const row=data.offers.find(o=>matchKey(o)===entry.match && !!o.nightly===nightly && o.currency==="INR");
    price=row?.amount;
  }
  if(!price) throw new Error("No matching offer on these dates.");
  await mutate("/entries/"+entry.id,"PATCH",{latest:Number(price)});
}

function WatchRow({entry}) {
  const {mutate,request}=useContext(Tools);
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const {query:q,source,nightly,amount,latest}=entry;
  async function check(){
    setBusy(true);
    try {
      await refreshPrice(entry,request,mutate);
      setStatus("Checked just now.");
    }catch(err){setStatus(err.message);}
    finally{setBusy(false);}
  }
  return <div>
    <small>{source==="sandbox"?"Sandbox":"Google Travel"} · {q.origin && q.origin+" → "}{q.destination} · {q.checkIn || q.departure} {q.checkOut || q.returnDate}</small>
    <h3>{entry.name}</h3>
    <p>Watching {money(amount)}{nightly?" per night":""}{latest && " · Latest "+money(latest)}</p>
    {entry.checked && <p>Last checked {new Date(entry.checked).toLocaleString()}</p>}
    {latest<amount && <strong>Price down {money(amount-latest)} <button className="back" onClick={()=>mutate("/entries/"+entry.id,"PATCH",{acknowledge:true}).catch(err=>setStatus(err.message))}>Accept new price</button></strong>}
    <div className="travel-links"><button className="secondary" disabled={busy} onClick={check}>{busy?"Checking…":"Check price"}</button></div>
    <p role="status">{status}</p>
  </div>;
}

export function Journal({page,openDestination}) {
  const {entries,mutate,error,load,demo}=useContext(Tools);
  const [trip,setTrip]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const expenses=page==="expenses",saved=page==="saved";
  const all=entries.filter(e=>e.kind===(expenses?"expense":saved?"destination":"watch"));
  const trips=[...new Set(all.map(e=>e.trip))];
  const rows=expenses && trip?all.filter(e=>e.trip===trip):all;
  const categories=["Transport","Stay","Food","Activities","Other"];
  const sum=items=>items.reduce((s,e)=>s+Math.round(e.amount*100),0)/100;
  async function submit(event) {
    event.preventDefault();
    const form=event.currentTarget, values=Object.fromEntries(new FormData(form));
    setBusy(true);
    try {
      await mutate("","POST",expenses?{kind:"expense",...values,amount:Number(values.amount)}:{kind:"destination",...values});
      if(expenses)setTrip(values.trip.trim());
      setNotice(expenses?"Expense recorded.":"Destination saved.");
      form.reset();
    }catch(err){setNotice(err.message);}
    finally{setBusy(false);}
  }
  return <>
    {error && <p role="alert">{error} <button onClick={load}>Retry</button></p>}
    {saved && <div className="surface"><h2>Places to go</h2>
      <form className="brief" onSubmit={submit}><label>Destination<input name="name" required maxLength={120} placeholder="e.g. Udaipur"/></label>
      <button className="primary" disabled={busy}>Save destination</button></form>

    </div>}
    {expenses && <div className="surface">
      <div className="trip-tools"><h2>Personal expenses</h2><select aria-label="Filter trip" value={trip} onChange={e=>setTrip(e.target.value)}>
        <option value="">All trips</option>{trips.map(t=><option key={t}>{t}</option>)}</select></div>
      <strong className="spent">{money(sum(rows))} spent</strong>
      {sum(rows)>0 && <div className="expense-track" aria-label="Expense proportions">{categories.map(c=><span key={c} title={c} style={{width:100*sum(rows.filter(e=>e.category===c))/sum(rows)+"%"}}/>)}</div>}
      <div className="travel-links">{categories.map(c=><span key={c}>{c} · {money(sum(rows.filter(r=>r.category===c)))}</span>)}</div>
      <form className="brief" onSubmit={submit} key={trip}>
        <label>Trip name<input required name="trip" list="expense-trips" defaultValue={trip} maxLength={120} placeholder="Goa weekend"/></label>
        <datalist id="expense-trips">{trips.map(t=><option key={t}>{t}</option>)}</datalist>
        <label>Expense<input name="name" required maxLength={120} placeholder="Taxi to hotel"/></label>
        <label>Category<select name="category">{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Amount (₹)<input name="amount" type="number" required min=".01" step=".01" max="1000000000"/></label>
        <label>Date<input type="date" required name="date" defaultValue={dateAfter(0)}/></label>
        <button className="primary" disabled={busy}>Add expense</button>
      </form>
    </div>}
    {page==="alerts" && <div className="surface"><h2>Price alerts</h2><p>{demo ? "Demo fares refresh while this page is open." : "Repeat a search or choose Check price to refresh a fare."}</p></div>}
    <p role="status">{notice}</p>
    {!rows.length && !error && <p>No entries yet.</p>}
    {rows.map(e=><article className="offer" key={e.id}>
      {saved?<div><h3>{e.name}</h3><button className="back" onClick={()=>openDestination(e.name)}>Search this destination →</button></div>:
        expenses?<div><small>{e.trip} · {e.category} · {e.date}</small><h3>{e.name} · {money(e.amount)}</h3></div>:<WatchRow entry={e}/>}
      <button className="back" aria-label={"Remove "+e.name} onClick={async()=>{
        try {await mutate("/entries/"+e.id,"DELETE");if(rows.length===1)setTrip("");setNotice("Removed.");}
        catch(err){setNotice(err.message);}
      }}><Trash2 size={18}/></button>
    </article>)}
  </>;
}
