import { useEffect, useRef, useState } from "react";
import { flightOffer, hotelOffer, money, nights, dateAfter } from "./travel";
import Itinerary from "./Itinerary";
import { TripBrief, Guide } from "./Guide";
import LivePlanner from "./LivePlanner";

const departure = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});

export default function TripChat(props) {
  const [initialPrompt]=useState(props.initialPrompt);
  const {active,initialPrompt:pending,consumePrompt}=props;
  useEffect(()=>{if(active && pending)consumePrompt();},[active,pending,consumePrompt]);
  if(!props.demo) return <LivePlanner {...props} initialPrompt={initialPrompt}/>;
  return <DemoPlanner {...props} initialPrompt={initialPrompt}/>;
}

function DemoDates({nights, send, busy}) {
  const [arrival, setArrival] = useState("");
  const [departure, setDeparture] = useState("");
  function plusDays(date, days) {
    return new Date(Date.parse(date) + days * 86400000).toISOString().slice(0,10);
  }
  return <form className="brief" onSubmit={event => {
    event.preventDefault();
    send("Arrival " + arrival + ", return " + departure + ". Plan my original trip for these dates.");
  }}>
    <label>Arrival<input type="date" required min={dateAfter(0)} value={arrival} onChange={event => {
      const value = event.target.value;
      setArrival(value);
      setDeparture(value && nights ? plusDays(value, nights) : "");
    }}/></label>
    <label>Return<input type="date" required min={arrival ? plusDays(arrival, 1) : dateAfter(1)}
      value={departure} onChange={event => setDeparture(event.target.value)}/></label>
    <button className="primary" disabled={busy}>Use these dates</button>
  </form>;
}

function DemoPlanner(props) {
  const [finding,setFinding]=useState(false);
  const [issue,setIssue]=useState("");
  const [prepared,setPrepared]=useState(null);
  async function options(trip, fallback = false) {
    setFinding(true);setIssue("");
    try {
      const response=await fetch(new URL("/assistant/options",props.gatewayUrl),{
        method:"POST",headers:{Authorization:"Bearer "+props.token,"Content-Type":"application/json"},
        body:JSON.stringify(trip),signal:AbortSignal.timeout(14000)
      });
      const plan=await response.json();
      if(!response.ok) throw new Error(plan.error);
      if (fallback) plan.reply = "AI itinerary unavailable. These are demo prices for your route and dates only. Your budget and preferences haven’t been applied. " + plan.reply;
      const snapshot={plan,userId:props.userId,messages:[{author:"Planner",text:plan.reply}]};
      setPrepared(snapshot);
    } catch(err){setIssue(err.message);}
    finally{setFinding(false);}
  }
  return <>
    {finding && <p role="status">Checking demo availability...</p>}
    {issue && <p role="alert">{issue}</p>}
    <SandboxPlanner {...props} key={prepared?.plan.chatId} initial={prepared} options={options} finding={finding} clear={()=>setPrepared(null)} />
  </>;
}

function SandboxPlanner({ initialPrompt,user,initial,options,finding,clear,gatewayUrl, token, formatPrice, onReview, active, userId }) {
  const [saved] = useState(() => {
    try {
      if(initialPrompt && !initial) return null;
      const snapshot = initial ?? JSON.parse(sessionStorage.getItem("travel.plan"));
      return snapshot?.userId === userId ? snapshot : null;
    } catch { return null; }
  });
  const [plan, setPlan] = useState(saved?.plan ?? null);
  const { selection, inventory, chatId } = plan ?? {};
  const [messages, setMessages] = useState(saved?.messages ?? []);
  useEffect(() => {
    if (!plan) return;
    try {
      sessionStorage.setItem("travel.plan", JSON.stringify({ userId, plan, messages }));
    } catch { /* The current page still works if browser storage is full. */ }
  }, [plan, messages, userId]);
  const thread = useRef(null);
  useEffect(() => {
    if (active && thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages, active]);
  const [draft, setDraft] = useState(initialPrompt || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function newChat() {
    clear();
    setPlan(null);
    sessionStorage.removeItem("travel.plan");
    setMessages([]);
    setDraft("");
    setError("");
  }

  async function send(request, trip) {
    const message = request.trim();
    if (!message || busy) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch(new URL("/assistant/chat", gatewayUrl), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ message, ...(chatId ? { chatId } : {}) }),
        signal: AbortSignal.timeout(135000),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (!chatId && trip && [502,503,504].includes(response.status)) {
          await options(trip, true);
          return;
        }
        throw new Error(data.error || `Chat request failed (${response.status}).`);
      }

      setPlan(data);
      setMessages((previous) => [
        ...previous,
        { author: "You", text: message },
        { author: "Planner", text: data.reply },
      ]);
      setDraft("");
    } catch (err) {
      setError(err.message || "Could not reach the planner.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <><h1>Plan a Trip</h1><div className="planner-layout">
    <section className="surface conversation">
      <div className="flex items-center justify-between gap-3">
        <h2>{chatId ? "Refine your trip" : "Where are you going?"}</h2>
        {chatId && (
          <button type="button" onClick={newChat} disabled={busy}
            className="text-sm font-semibold text-pine underline">
            New chat
          </button>
        )}
      </div>

      {!chatId && <TripBrief gatewayUrl={gatewayUrl} submit={send} busy={busy || finding} options={options} />}
      {!chatId && <button className="example" disabled={busy} onClick={() => setDraft(
        "Plan Mumbai to Goa from " + dateAfter(7) + " to " + dateAfter(10) + " under INR 30000 with Seaside Inn. Include return flights and a day-by-day itinerary."
      )}>Try Mumbai to Goa · 4 days under ₹30,000 →</button>}
      <div ref={thread} aria-live="polite" className="messages">
        {messages.map((entry, index) => (
          <div key={index} className={entry.author === "You" ? "question" : "answer"}>
            <strong className="text-sm">{entry.author==="Planner"?"Mira":entry.author}</strong>
            <p className="whitespace-pre-wrap">{entry.text}</p>
          </div>
        ))}
      </div>

      {plan?.needsDates && <DemoDates key={plan.revision} nights={plan.nights} send={send} busy={busy}/>}
      {selection?.hotelId && <button disabled={busy} className="example" onClick={() => setDraft("Keep the flights and dates. Choose a cheaper hotel and update the total.")}>Choose a cheaper hotel →</button>}
      {inventory && (
        <details className="mt-4 rounded-lg border border-ink/15 p-3">
          <summary className="cursor-pointer font-semibold">
            Review booking options · {inventory.from} → {inventory.to} · {inventory.checkIn} to {inventory.checkOut}
          </summary>
          {[...inventory.outbound, ...inventory.inbound].map(flight => (
            <div key={flight.id} className="mt-3 border-t border-ink/15 pt-3">
              <p>{flight.flightNumber} · {flight.origin} → {flight.destination} · {formatPrice(flight.priceInr)}</p>
              <p className="text-sm">{departure.format(new Date(flight.departureTime))} IST</p>
              <button type="button" className="secondary" onClick={() => onReview(flightOffer(flight))}>Review booking</button>
            </div>
          ))}
          {inventory.hotelOptions.length > 0 && <p className="mt-4 text-sm">One room · {nights(inventory.checkIn, inventory.checkOut)} nights</p>}
          {inventory.hotelOptions.map(hotel => (
            <div key={hotel.id} className="mt-3 border-t border-ink/15 pt-3">
              <p>{hotel.name} · {formatPrice(hotel.pricePerNightInr)} / night · {money(hotel.pricePerNightInr * nights(inventory.checkIn,inventory.checkOut))} total</p>
              <button type="button" className="secondary" onClick={() => onReview(hotelOffer({ ...hotel, city: hotel.city ?? inventory.to }, inventory.checkIn, inventory.checkOut))}>Review booking</button>
            </div>
          ))}
          {!inventory.outbound.length && !inventory.inbound.length && !inventory.hotelOptions.length &&
            <p className="mt-3">No booking options for these dates.</p>}
        </details>
      )}

      <form onSubmit={event => { event.preventDefault(); send(draft); }} className="mt-4 grid gap-2">
        <label htmlFor="trip-message" className="text-sm font-semibold">
          Your trip request
        </label>
        <textarea
          id="trip-message"
          rows={2}
          maxLength={2000}
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Plan a four-day trip to Goa under ₹30,000"
          className="rounded-lg border border-ink/30 bg-white px-3 py-2"
        />
        <button type="submit" disabled={busy || !draft.trim()}
          className="justify-self-start rounded-lg bg-pine px-4 py-2 text-white disabled:opacity-60">
          {busy ? "Planning…" : "Send"}
        </button>
      </form>

      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </section>
    <Itinerary key={plan?.proposal?.id ?? chatId} {...{ user,gatewayUrl, token, active, inventory, selection, onReview, plan, busy }} />
    </div>
    {plan && !plan.optionsOnly && <Guide key={plan.revision} plan={plan} gatewayUrl={gatewayUrl} token={token} />}</>
  );
}
