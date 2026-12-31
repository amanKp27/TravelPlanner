import { RailCompare } from "./RailCompare";
import { SharePlan } from "./Group";
import { useEffect, useRef, useState } from "react";
import { TripBrief, Guide } from "./Guide";
import { Discovery } from "./Discovery";
import { SupplierOffers } from "./SupplierOffers";
import { money } from "./travel";

function download(plan) {
  const { inventory: trip, choice, schedule } = plan;
  const lines = [
    trip.from + " → " + trip.to, trip.checkIn + " to " + trip.checkOut, plan.reply,
    "Prices checked " + plan.research.checkedAt,
    "Known costs and allowances: " + money(choice.total),
    ...[choice.out, choice.back].filter(Boolean).flatMap(o => o.segments.map(s =>
      s.number + " · " + s.origin + " " + s.departure + " → " + s.destination + " " + s.arrival)),
    choice.hotel?.name, choice.hotel?.link, plan.rail,
  ];
  for (const day of schedule) {
    lines.push("", day.date);
    const weather = plan.research.weather.find(w => w.date === day.date);
    if (weather) lines.push(weather.low + "–" + weather.high + " °C · Open-Meteo");
    for (const stop of day.stops) {
      lines.push(stop.time + " " + stop.place, stop.notes,
        "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(stop.place + ", " + trip.to));
    }
  }
  const url = URL.createObjectURL(new Blob([lines.join("\n")], {type:"text/plain;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = "TravelPlanner-" + trip.checkIn + ".txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Costs({ plan, send, busy }) {
  const { choice, inventory, research } = plan;
  const { hotel, out, back, allowance, total, complete } = choice;
  const margin = inventory.budget - total;
  return <aside className="surface itinerary">
    <h2>{inventory.from} → {inventory.to}</h2>
    <p>{inventory.checkIn} to {inventory.checkOut} · {inventory.adults} adult{inventory.adults > 1 && "s"}</p>
    <small>Checked {new Date(research.checkedAt).toLocaleString("en-IN")}</small>
    {choice.byTrain && <div className="leg"><strong>Rail and local transit</strong>
      <p>{choice.railCost ? money(choice.railCost) + " · your return fare estimate" : "Operator fare required"}</p>
      {choice.cheapestAir && <p>Lowest flight pair · {money(choice.cheapestAir)}</p>}
    </div>}
    {!research.weather.length && <p>Forecast unavailable for these dates. Refresh closer to departure.</p>}
    {[["Outbound",out],["Return",back]].map(([label,flight]) => flight && <div key={label} className="leg">
      <small>{label}</small>
      <div className="trip-tools"><strong>{flight.name}</strong><strong>{money(flight.amount)}</strong></div>
      {flight.link && <a className="back" href={flight.link} target="_blank" rel="noreferrer">Check {label.toLowerCase()} flights</a>}
      {flight.segments.map((s,i) => <p key={i}>{s.number} · {s.origin} {s.departure} → {s.destination} {s.arrival}</p>)}
    </div>)}
    {hotel && <div className="leg"><small>Full stay · 1 room</small>
      <div className="trip-tools"><strong>{hotel.name}</strong><strong>{money(hotel.cost)}</strong></div>
      {hotel.photo && <img className="hotel-photo" src={hotel.photo} loading="lazy" alt={hotel.name} onError={e=>{e.currentTarget.hidden=true;}}/>}
      <p>{hotel.rating && hotel.rating + "/5 · "}<a href={hotel.link} target="_blank" rel="noreferrer" className="back">Check hotel and dates ↗</a></p>
    </div>}
    <div className="leg">
      <p>Daily expenses · {money(allowance)} allowed for the trip</p>
      <div className="trip-tools"><strong>{complete ? "Estimated cost" : "Known costs only"}</strong><strong>{money(total)}</strong></div>
      {inventory.budget > 0 && <progress aria-label="Budget used" max={inventory.budget} value={Math.min(total,inventory.budget)}/>}
      {inventory.budget > 0 && <p>{money(Math.abs(margin))} {margin < 0 ? "over budget" : "remaining before unpriced costs"}</p>}
      {!complete && <p>Missing fares or accommodation are excluded.</p>}
      {!allowance && <p>Meals, activities and local travel are extra.</p>}
      {choice.combinations > 0 && <small>{choice.combinations} flight and stay combinations compared</small>}
    </div>
    {hotel && hotel.cost > choice.cheapest && <button className="secondary" disabled={busy}
      onClick={() => send("Keep the route, dates and flights. Choose the cheapest hotel.")}>
      Save {money(hotel.cost - choice.cheapest)} with a cheaper stay</button>}
    <div className="travel-links">
      <button className="secondary" disabled={busy} onClick={() => send("Refresh travel options and update the guide.", { refresh: true })}>Refresh prices</button>
      <button className="primary" onClick={() => download(plan)}>Download guide</button>
    </div>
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
      <SupplierOffers gatewayUrl={gatewayUrl} data={{ mode:"serpapi", criteria:{ adults: inventory.adults, kind:"flight" },
        title:"Outbound and return fares", offers:[choice.out,choice.back].filter(Boolean).map((o,i) => ({...o,id:"leg-"+i})) }} />
    </details>}
  </section>;
}

export default function LivePlanner({ gatewayUrl, token, active, userId }) {
  const [plan, setPlan] = useState(null);
  const [plans, setPlans] = useState([]);
  const [preferences, setPreferences] = useState("");
  const [draft, setDraft] = useState("");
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
        const id = sessionStorage.getItem(storageKey);
        if (data.plans.some(item => item.id === id)) {
          const current = await fetch(new URL("/assistant/plans/" + id, gatewayUrl), options);
          if (current.ok) setPlan(await current.json());
        }
        initialized.current = true;
      } catch (err) { if (!controller.signal.aborted) setError(err.message); }
      finally { if (!controller.signal.aborted) setBusy(false); }
    }
    load();
    return () => controller.abort();
  }, [active, gatewayUrl, token, storageKey]);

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
    setDraft("");
    setError("");
    setPlan(next);
    if (next) sessionStorage.setItem(storageKey, next.id);
    else sessionStorage.removeItem(storageKey);
  }
  async function send(message, options = {}) {
    if (busy || !message.trim()) return;
    const next = await request("plans", { message, id: plan?.id, revision: plan?.revision, ...options });
    if (!next) return;
    show(next);
    const { from, to, checkIn } = next.inventory;
    setPlans(current => [{ id: next.id, title: from + " → " + to + " · " + checkIn }, ...current.filter(p => p.id !== next.id)]);
  }

  return <>
    <div className="trip-tools plan-actions">
      <h1>Plan a Trip</h1>
      <select aria-label="Saved trips" value={plan?.id ?? ""} disabled={busy} onChange={async event => {
        const id = event.target.value;
        if (!id) return show(null);
        const next = await request("plans/" + id, undefined, "GET");
        if (next) show(next);
      }}>
        <option value="">New trip</option>
        {plans.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
      {plan && <button className="secondary" disabled={busy} onClick={() => show(null)}>New trip</button>}
    </div>
    <details className="travel-preferences"><summary>Travel preferences</summary>
      <label>Remember across trips<textarea disabled={busy} maxLength={600} value={preferences}
        placeholder="Vegetarian, prefer slower mornings, avoid stairs" onChange={e => {setPreferences(e.target.value); setSaved(false);}} /></label>
      <button className="secondary" disabled={busy} onClick={async () => {
        if (await request("preferences", {details: preferences}, "PUT")) setSaved(true);
      }}>{saved ? "Saved" : "Save preferences"}</button>
    </details>
    <div className="planner-layout">
      <section className="surface conversation">
        {!plan && <TripBrief live gatewayUrl={gatewayUrl} submit={send} busy={busy} />}
        <div ref={messages} className="messages">{plan?.messages.map((entry,i) =>
          <div key={i} className={entry.author === "You" ? "question" : "answer"}><strong>{entry.author}</strong><p>{entry.text}</p></div>)}</div>
        <form className="mt-4 grid gap-2" onSubmit={e => {e.preventDefault(); send(draft);}}>
          <label htmlFor="live-request">{plan ? "Revise your trip" : "Or describe your trip"}</label>
          <textarea id="live-request" value={draft} disabled={busy} maxLength={2000} onChange={e => setDraft(e.target.value)}
            placeholder={plan ? "Keep the dates and lower the budget to ₹20,000" : "Mumbai to Goa, 6–9 January 2027, under ₹30,000"} />
          <button disabled={busy || !draft.trim()} className="primary">Send</button>
        </form>
        {busy && <p role="status">Working on your trip…</p>}
        {error && <p role="alert">{error}</p>}
      </section>
      {plan ? <Costs plan={plan} send={send} busy={busy} /> :
        <aside className="surface itinerary welcome"><img src="/lake.png" alt=""/><h2>Your itinerary</h2>
          <p>Compare travel options, choose a stay and plan each day around nearby sights. Your plans are saved to your account.</p>
          <p>Check final prices and book flights, rooms and trains with the provider.</p>
        </aside>}
    </div>
    {plan && <>

      <SharePlan plan={plan} key={plan.id}/>
      <Transport key={plan.revision} plan={plan} gatewayUrl={gatewayUrl} />
      <Guide key={plan.revision} plan={plan} revise={send} busy={busy} gatewayUrl={gatewayUrl} token={token} />
      <Discovery key={plan.revision + "-map"} gatewayUrl={gatewayUrl} destination={plan.inventory.to}
        hotels={plan.research.hotels} initialPlaces={plan.research.places} />
    </>}
  </>;
}
