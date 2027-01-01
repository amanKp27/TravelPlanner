import { ChatHistory } from "./ChatHistory";
import { RailCompare } from "./RailCompare";
import {inspectRequest} from "./inspect";
import {places} from "./places";
import {ComparePlaces} from "./Rovia";
import {TripRows} from "./TripRows";
import { Mira } from "./Mira";
import { SharePlan } from "./Group";
import {Tools} from "./toolsContext";
import { Fragment, useContext, useEffect, useRef, useState } from "react";
import { TripBrief, Guide } from "./Guide";
import { Discovery } from "./Discovery";
import { SupplierOffers } from "./SupplierOffers";
import { money } from "./travel";

import {guidePdf} from "./pdf";

function Costs({ plan, send, busy }) {
  const { choice, inventory, research } = plan;
  const { hotel, allowance, total, complete } = choice;
  const margin = inventory.budget - total;
  const nights=(Date.parse(inventory.checkOut)-Date.parse(inventory.checkIn))/86400000;
  const options=(research.hotels||[]).map(h=>({...h,cost:h.amount*(h.nightly?nights:1)})).sort((a,b)=>a.cost-b.cost);
  const upgrade=hotel && options.find(h=>h.id!==hotel.id && h.cost>hotel.cost && (h.stars>=4 || h.rating>=4.5) &&
    (h.stars>Number(hotel.stars||0) || h.rating>Number(hotel.rating||0)));
  return <aside className="surface itinerary trip-summary">
    <div className="summary-heading"><div>
    <h2>{inventory.from} → {inventory.to}</h2>
    <p>{inventory.checkIn} to {inventory.checkOut} · {inventory.party?
      Object.entries(inventory.party).filter(([,n])=>n).map(([k,n])=>n+" "+(n===1?{adults:"adult",women:"woman",men:"man",seniors:"senior"}[k]:k)).join(", "):
      inventory.adults+" adult"+(inventory.adults>1?"s":"")}{inventory.childAges?.length>0 && " · Children aged "+inventory.childAges.join(", ")}</p>
    </div><small>Prices checked {new Date(research.checkedAt).toLocaleString("en-IN",{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"})}</small></div>
    <div className="summary-layout"><div><TripRows choice={choice} expanded/>
    {choice.byTrain && <div className="leg"><strong>Rail and local transit</strong>
      <p>{choice.railCost ? money(choice.railCost) + " · your return fare estimate" : "Operator fare required"}</p>
      {choice.cheapestAir && <p>Lowest flight pair · {money(choice.cheapestAir)}</p>}
    </div>}
    {!research.weather.length && <p>Forecast unavailable for these dates. Refresh closer to departure.</p>}
    </div><div className="summary-total">
      {allowance>0 && <p>Daily spending allowance · {money(allowance)} total</p>}
      <div className="trip-tools"><strong>{complete ? "Estimated cost" : "Known costs only"}</strong><strong>{money(total)}</strong></div>
      {inventory.budget > 0 && <progress aria-label="Budget used" max={inventory.budget} value={Math.min(total,inventory.budget)}/>}
      {inventory.budget > 0 && <p>{money(Math.abs(margin))} {margin < 0 ? "over budget" : "remaining before unpriced costs"}</p>}
      {!complete && <p>Missing fares or accommodation are excluded.</p>}
      {!allowance && <p>Meals, activities and local travel are extra.</p>}
      {choice.combinations > 0 && <small>{choice.combinations} flight and stay combinations compared</small>}
    </div></div>
    <div className="summary-actions">
    {hotel && hotel.cost > choice.cheapest && <button className="secondary" disabled={busy}
      onClick={() => send("Keep the route, dates and flights. Choose the cheapest hotel.",{stayId:options[0]?.id})}>
      Save {money(hotel.cost - choice.cheapest)} with a cheaper stay</button>}
    {upgrade && <button className="secondary" disabled={busy}
      onClick={()=>send("Upgrade my stay to "+upgrade.name,{stayId:upgrade.id})}>
      Upgrade to {upgrade.name} · {upgrade.stars?upgrade.stars+" star":upgrade.rating+"/5"} · +{money(upgrade.cost-hotel.cost)}
      {inventory.budget>0 && upgrade.cost-hotel.cost>margin && " · over budget"}</button>}
    <div className="travel-links">
      <button className="secondary" disabled={busy} onClick={() => send("Refresh travel options and update the guide.", { refresh: true })}>Refresh prices</button>
      <button className="primary" onClick={() => guidePdf(plan)}>Download guide</button>
    </div></div>
  </aside>;
}

function Transport({ plan, gatewayUrl }) {
  const { research, choice, inventory } = plan;
  return <section className="transport">
    <h2>Travel options</h2>
    <RailCompare key={plan.revision || plan.id} origin={inventory.from} destination={inventory.to} date={inventory.checkIn}
      flight={research.outbound?.[0]} adults={inventory.adults}/>
    <RailCompare origin={inventory.to} destination={inventory.from} date={inventory.checkOut}
      flight={research.inbound?.[0]} adults={inventory.adults}/>
    <p>Prices are search quotes. Confirm availability and pay with the seller.</p>
    {[["Outbound",research.railOut],["Return",research.railBack]].map(([label,routes]) => routes && <div key={label} className="leg">
      <strong>{label} by rail and local transit</strong>
      {routes.length === 0 && <p>No route returned for this date.</p>}
      {routes.slice(0,3).map(route => <details key={route.id}>
        <summary>{route.start} → {route.end} · {route.duration} · {route.legs.find(l => l.from)?.title}</summary>
        {route.legs.map((leg,i) => <p key={i}>{leg.title} · {leg.from} {leg.start} → {leg.to} {leg.end} · {leg.duration}</p>)}
      </details>)}
    </div>)}
    {research.railOut && <p>Station transfers may be included. Rail fares require operator confirmation. <a className="back" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Indian Railways ↗</a></p>}
    {[choice.out,choice.back].some(Boolean) && <details>
      <summary>Review selected flights and booking options</summary>
      <SupplierOffers gatewayUrl={gatewayUrl} data={{ mode:"serpapi", criteria:{ adults: inventory.adults, childAges:inventory.childAges?.join(','), kind:"flight" },
        title:"Outbound and return fares", offers:[choice.out,choice.back].filter(Boolean).map((o,i) => ({...o,id:"leg-"+i})) }} />
    </details>}
  </section>;
}

export default function LivePlanner({ initialPrompt,gatewayUrl, token, active, userId }) {
  const [plan, setPlan] = useState(null);
  const {load:refreshBoards} = useContext(Tools);
  const [plans, setPlans] = useState([]);
  const [preferences, setPreferences] = useState("");
  const [formOpen,setFormOpen]=useState(!initialPrompt);
  const [draft, setDraft] = useState(initialPrompt || "");
  const [compare,setCompare]=useState([]);
  const [view,setView]=useState("Days");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    function sync(event) { setPreferences(event.detail); setSaved(true); }
    window.addEventListener("travel:preferences",sync);
    return () => window.removeEventListener("travel:preferences",sync);
  }, []);
  const initialized = useRef(false);
  const storageKey = "travel.active." + userId;
  const messages = useRef(null);
  useEffect(() => {
    if (active && messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [active, plan]);
  useEffect(() => {
    if (!active || initialized.current) return;
    const controller = new AbortController();
    const options = { headers: { Authorization: "Bearer " + token }, signal: controller.signal };
    async function load() {
      setBusy(true);
      try {
        const response = await fetch(new URL("/assistant/plans", gatewayUrl), options);
        if (!response.ok) throw new Error("Could not load saved trips. Check your sign-in.");
        const data = await response.json();
        setPlans(data.plans);
        setPreferences(data.preferences);
        const id = initialPrompt ? null : sessionStorage.getItem(storageKey);
        if (data.plans.some(item => item.id === id)) {
          const current = await fetch(new URL("/assistant/plans/" + id, gatewayUrl), options);
          if (current.ok) {
            const existing=await current.json();
            if(!controller.signal.aborted){setPlan(existing);setView(existing.presentation?.view || "Days");}
          }
        }
        initialized.current = true;
      } catch (err) { if (!controller.signal.aborted) setError(err.message); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }
    load();
    return () => controller.abort();
  }, [active, gatewayUrl, token, storageKey,initialPrompt]);

  async function request(path, body, method = "POST") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(new URL("/assistant/" + path, gatewayUrl), {
        method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: body && JSON.stringify(body), signal: AbortSignal.timeout(200000),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Please retry.");
      return result;
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  function show(next) {
    if(!next)setFormOpen(true);
    setCompare([]);
    setDraft("");
    setError("");
    setPlan(next);
    setView(next?.presentation?.view || "Days");
    if (next) sessionStorage.setItem(storageKey, next.id);
    else sessionStorage.removeItem(storageKey);
  }
  async function send(message, options = {}) {
    if (busy || !message.trim()) return;
    if(!Object.keys(options).length && /^compare /i.test(message.trim())){
      const matches=places.filter(p=>message.toLowerCase().includes(p[0].toLowerCase()));
      if(matches.length===2){
        setCompare(matches);setDraft("");setError("");return;
      }
    }
    setCompare([]);
    const tab=plan && !Object.keys(options).length && inspectRequest(message);
    if(typeof tab==="string"){
      setView(tab);setDraft("");setError("");
      document.querySelector(".mira-board")?.scrollIntoView({block:"nearest"});
      return;
    }
    const next = await request("plans", { message, id: plan?.id, revision: plan?.revision, ...options });
    if (!next) return;
    show(next);
    const { from, to, checkIn } = next.inventory;
    setPlans(current => [{ id: next.id, updated:new Date().toISOString(), title: from + " → " + to + " · " + checkIn }, ...current.filter(p => p.id !== next.id)]);
  }

  return <>
    <div className="trip-tools plan-actions">
      <h1>Plan a Trip</h1>
      {active && <ChatHistory plans={plans} current={plan?.id} busy={busy} onNew={()=>show(null)}
        onDelete={async id=>{
          setBusy(true);
          const options={headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(20000),cache:"no-store"};
          try{
            const response=await fetch(new URL("/assistant/plans/"+encodeURIComponent(id),gatewayUrl),{...options,method:"DELETE"});
            if(response.status===401)throw new Error("Sign in again to delete this chat.");
            if(response.status===429)throw new Error("Too many requests. Wait a minute and try again.");
            if(!response.ok && response.status!==404)throw new Error("Could not delete this chat. Please try again.");
            // A previous attempt may have completed even if its response was lost.
            const list=await fetch(new URL("/assistant/plans",gatewayUrl),options);
            const saved=list.ok && (await list.json()).plans;
            if(!Array.isArray(saved))throw new Error("Could not verify deletion. Refresh your history to check.");
            if(saved.some(item=>item.id===id))throw new Error("This chat is still saved. Please retry.");
            setPlans(saved);
            if(plan?.id===id)show(null);
            else if(sessionStorage.getItem(storageKey)===id)sessionStorage.removeItem(storageKey);
            refreshBoards();
          }finally{setBusy(false);}
        }}
        onSelect={async id=>{
          if(id===plan?.id && !error)return;
          const next = await request("plans/" + id, undefined, "GET");
          if(next)show(next);
        }}/>}
    </div>
    <details className="travel-preferences"><summary>Travel preferences</summary>
      <label>Remember across trips<textarea disabled={busy} maxLength={600} value={preferences}
        placeholder="Vegetarian, prefer slower mornings, avoid stairs" onChange={e => {setPreferences(e.target.value); setSaved(false);}} /></label>
      <button className="secondary" disabled={busy} onClick={async () => {
        if (await request("preferences", {details: preferences}, "PUT")) setSaved(true);
      }}>{saved ? "Saved" : "Save preferences"}</button>
    </details>
    {plan && <SharePlan plan={plan} key={plan.id}/>}
    <div className="planner-layout">
      <section className="surface conversation">
        {!plan && <details className="trip-entry" open={formOpen} onToggle={e=>setFormOpen(e.currentTarget.open)}><summary>Trip details</summary><TripBrief live gatewayUrl={gatewayUrl} submit={send} busy={busy} /></details>}
        <div ref={messages} aria-live="polite" className="messages">{plan?.messages.map((entry,i) =>
          <div key={i} className={entry.author === "You" ? "question" : "answer"}><strong>{entry.author==="Planner"?"Mira":entry.author}</strong><p>{entry.text}</p></div>)}</div>
        <form className="mt-4 grid gap-2" onSubmit={e => {e.preventDefault(); send(draft);}}>
          <div className="prompt-heading">
            <label htmlFor="live-request">{plan ? "Revise your trip" : "Or describe your trip"}</label>
            {!plan && <button type="button" className="back" disabled={busy} onClick={()=>send("Compare Goa and Jaipur")}>Compare Goa and Jaipur →</button>}
          </div>
          <textarea id="live-request" value={draft} disabled={busy} maxLength={2000} onChange={e => setDraft(e.target.value)}
            placeholder={plan ? "Keep the dates and lower the budget to ₹20,000" : "Mumbai to Goa, 6–9 January 2027, under ₹30,000"} />
          <button disabled={busy || !draft.trim()} className="primary">Send</button>
        </form>
        {busy && <div className="mira-working" role="status">Working on your trip<span aria-hidden="true"><i/><i/><i/></span></div>}
        {error && <p role="alert">{error}</p>}
      </section>
      {compare.length===2?<div><ComparePlaces selected={compare}/><button className="back" onClick={()=>setCompare([])}>Back to planner</button></div>:plan ? <Mira key={plan.revision} {...{plan,send,busy,gatewayUrl,view,setView}}/> :
        <aside className="surface itinerary welcome"><img src="/destinations/amalfi-wide.webp" alt=""/><h2>Your itinerary</h2>
          <p>Compare travel options, choose a stay and plan each day around nearby sights. Your plans are saved to your account.</p>
          <p>Check final prices and book flights, rooms and trains with the provider.</p>
        </aside>}
    </div>
    {plan && <Fragment key={plan.id+":"+plan.revision}>
      <div id="full-guide"><Costs plan={plan} send={send} busy={busy}/></div>

      <Transport plan={plan} gatewayUrl={gatewayUrl} />
      <Guide plan={plan} revise={send} busy={busy} gatewayUrl={gatewayUrl} token={token} />
      <Discovery gatewayUrl={gatewayUrl} destination={plan.inventory.to}
        hotels={plan.research.hotels} initialPlaces={plan.research.places} />
    </Fragment>}
  </>;
}
