import {TrainFront,Plane,BedDouble,ArrowUpRight} from "lucide-react";
import DayPlan from "./DayPlan";
import { useEffect, useState } from "react";
import { dateAfter } from "./travel";

const cityNames = { BOM: "Mumbai", DEL: "Delhi", KUU: "Manali", GOI: "Goa" };
const city = value => Object.hasOwn(cityNames, value) ? cityNames[value] : value;

export function CityField({ gatewayUrl, name, label, initial = "" }) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState([]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      if (query.trim().length < 2) return setOptions([]);
      try {
        const url = new URL("/search/destinations", gatewayUrl);
        url.searchParams.set("q", query);
        const response = await fetch(url, { signal: controller.signal });
        if (response.ok) setOptions((await response.json()).destinations);
      } catch { /* Free text works without suggestions. */ }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, gatewayUrl]);
  return <label>{label}
    <input name={name} list={"cities-" + name} defaultValue={initial} required maxLength={100}
      onChange={event => setQuery(event.target.value)} autoComplete="off" />
    <datalist id={"cities-" + name}>{options.map(value => <option key={value} value={value} />)}</datalist>
  </label>;
}

export function TripBrief({ gatewayUrl, submit, busy, live = false, options }) {
  return <form className="brief" onSubmit={event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const message = "Plan a trip from " + data.origin + " to " + data.place + " from " + data.start + " to " + data.end +
      ". Travel preference: " + data.mode + ". " + data.preferences;
    if (options && event.nativeEvent.submitter?.value==="options") {
      return options({from:data.origin,to:data.place,checkIn:data.start,checkOut:data.end,railOnly:data.mode==="Train only"});
    }
    if (!live) return submit(message, {from:data.origin,to:data.place,checkIn:data.start,checkOut:data.end,railOnly:data.mode==="Train only"});
    submit(message, { trip: {
      from: data.origin, to: data.place, checkIn: data.start, checkOut: data.end,
      mode: data.mode === "Fly" ? "fly" : data.mode === "Train only" ? "train" : "compare",
      budget: Number(data.budget), daily: Number(data.daily), adults: Number(data.adults), interests: data.preferences,
      railBudget: Number(data.railBudget),
    } });
  }}>
    <CityField gatewayUrl={gatewayUrl} name="origin" label="Leaving from" initial="Mumbai" />
    <CityField gatewayUrl={gatewayUrl} name="place" label="Going to" initial="Goa" />
    <label>Arrival<input type="date" name="start" min={dateAfter(0)} defaultValue={dateAfter(7)} required /></label>
    <label>Return<input type="date" name="end" min={dateAfter(1)} defaultValue={dateAfter(10)} required /></label>
    <label>Travel by<select name="mode"><option>Compare flights and trains</option><option>Train only</option><option>Fly</option></select></label>
    {live && <>
      <label>Adults · one room<input name="adults" type="number" min="1" max="4" defaultValue="1" required /></label>
      <label>Trip budget (₹)<input name="budget" type="number" min="0" placeholder="Optional" /></label>
      <label>Daily group expenses (₹)<input name="daily" type="number" min="0" placeholder="Meals, activities, taxis" /></label>
      <label>Return rail cost for group (₹)<input name="railBudget" type="number" min="0" placeholder="Optional estimate" /></label>
    </>}
    <label>{live ? "Interests" : "Budget and interests"}<input name="preferences" maxLength={500} placeholder="Food, beaches, museums" /></label>
    <button className="primary" disabled={busy}>Build my itinerary</button>
    {options && <button className="secondary" disabled={busy} value="options">Find demo reservations</button>}
    {options && <small className="span-all">For a quick quote, find the lowest available demo fares and stay using just the route, dates and travel mode.</small>}
    <small>City suggestions from <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a> · You can also type a region or landmark.</small>
  </form>;
}

export function Guide({ plan, gatewayUrl, token, revise, busy }) {
  const [check, setCheck] = useState(null);
  const [checking, setChecking] = useState(false);
  async function verify() {
    setChecking(true);
    try {
      const response = await fetch(new URL("/assistant/check", gatewayUrl), {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: plan.chatId, revision: plan.revision }),
        signal: AbortSignal.timeout(65000),
      });
      setCheck(await response.json());
    } catch {
      setCheck({ error: "Could not reach live sources. Try again." });
    } finally {
      setChecking(false);
    }
  }
  const { inventory, schedule, rail } = plan;
  if (!inventory) return null;
  const from = city(inventory.from);
  const to = city(inventory.to);
  const route = encodeURIComponent(from + " to " + to + " " + inventory.checkIn + " return " + inventory.checkOut);
  const expected = (Date.parse(inventory.checkOut) - Date.parse(inventory.checkIn)) / 86400000 + 1;
  return <section className="guide">
    <h2>{to} day by day</h2>
    <button className="secondary print-plan" onClick={() => window.print()}>Print or save as PDF</button>
    <p>Suggested local times. Check opening hours, tickets and travel times before departure.</p>
    {!plan.research && <button className="example" disabled={checking} onClick={verify}>{checking ? "Checking sources…" : "Check venues and rail with Google Search"}</button>}
    {check?.error && <p role="alert">{check.error}</p>}
    {check?.text && <div className="surface"><p className="whitespace-pre-wrap">{check.text}</p>
      <div className="travel-links">{check.sources.map((source,i) => <a key={i} href={source.uri} target="_blank" rel="noreferrer">{source.title} ↗</a>)}</div>
    </div>}
    {(!plan.research || inventory.mode !== "fly") && <section className="provider-panel" aria-label="Travel options">
      <h3>Travel options</h3>
      <p>{rail || "Check rail connections and transfers for your dates."}</p>
      <div className="provider-links">
        <a href={"https://www.google.com/search?q=trains+" + route} target="_blank" rel="noreferrer"><TrainFront/>Train schedules<ArrowUpRight/></a>
        <a href={"https://www.google.com/travel/flights?q=" + route} target="_blank" rel="noreferrer"><Plane/>Live flights<ArrowUpRight/></a>
        <a href={"https://www.booking.com/searchresults.html?ss=" + encodeURIComponent(to) + "&checkin=" + inventory.checkIn + "&checkout=" + inventory.checkOut} target="_blank" rel="noreferrer"><BedDouble/>Hotel availability<ArrowUpRight/></a>
      </div>
    </section>}
    {schedule.length !== expected && <p role="alert">The schedule covers {schedule.length} of {expected} days. Ask the planner to complete missing dates.</p>}
    {schedule.map((day,index)=><DayPlan key={day.date} day={day} index={index} destination={to}
      research={plan.research} hotel={plan.choice?.hotel} revise={revise} busy={busy}/>)}
  </section>;
}
