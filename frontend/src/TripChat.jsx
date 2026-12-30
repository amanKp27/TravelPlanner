import { useEffect, useRef, useState } from "react";
import { flightOffer, hotelOffer, money, nights, dateAfter } from "./travel";
import Itinerary from "./Itinerary";
import { TripBrief, Guide } from "./Guide";
import { TripOffers } from "./SupplierOffers";
import LivePlanner from "./LivePlanner";

const departure = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
});

export default function TripChat(props) {
  const [sandbox, setSandbox] = useState(false);
  const [finding,setFinding]=useState(false);
  const [issue,setIssue]=useState("");
  const [prepared,setPrepared]=useState(null);
  async function options(trip) {
    setFinding(true);setIssue("");
    try {
      const response=await fetch(new URL("/assistant/options",props.gatewayUrl),{
        method:"POST",headers:{Authorization:"Bearer "+props.token,"Content-Type":"application/json"},
        body:JSON.stringify(trip),signal:AbortSignal.timeout(14000)
      });
      const plan=await response.json();
      if(!response.ok) throw new Error(plan.error);
      const snapshot={plan,userId:props.userId,messages:[{author:"Planner",text:plan.reply}]};
      setPrepared(snapshot);
      setSandbox(true);
    } catch(err){setIssue(err.message);}
    finally{setFinding(false);}
  }
  return <>
    <div className="modes">
      <button aria-pressed={!sandbox} disabled={finding} onClick={() => {setPrepared(null);setSandbox(false);setIssue("");}}>Live planner</button>
      <button aria-pressed={sandbox} disabled={finding} onClick={() => setSandbox(true)}>Booking sandbox</button>
    </div>
    {finding && <p role="status">Checking sandbox inventory...</p>}
    {issue && <p role="alert">{issue}</p>}
    {sandbox ? <SandboxPlanner {...props} key={prepared?.plan.chatId} initial={prepared} options={options} finding={finding} clear={()=>setPrepared(null)} /> :
      <LivePlanner {...props} options={options} finding={finding} />}
  </>;
}

function SandboxPlanner({ user,initial,options,finding,clear,gatewayUrl, token, formatPrice, onReview, active, userId, supplierMode }) {
  const [saved] = useState(() => {
    try {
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
  const [draft, setDraft] = useState("");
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

  async function send(request) {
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
            <strong className="text-sm">{entry.author}</strong>
            <p className="whitespace-pre-wrap">{entry.text}</p>
          </div>
        ))}
      </div>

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
    {inventory && ["test","live","serpapi"].includes(supplierMode) && <TripOffers key={plan.revision} inventory={inventory} gatewayUrl={gatewayUrl} />}
    {plan && !plan.optionsOnly && <Guide key={plan.revision} plan={plan} gatewayUrl={gatewayUrl} token={token} />}</>
  );
}
