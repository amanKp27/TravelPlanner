import { Hold } from "./BookingTools";
import { readTravelers } from "./travelerStore";
import { useEffect, useState } from "react";
import PayButton from "./PayButton";
import { flightTime, money, nights } from "./travel";

export default function Review({ user, gatewayUrl, token, selection, save, signIn }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { itemType, itemId, name, route, start, end, unit, total, requestId, booking } = selection;
  const travelers = user ? readTravelers(user.id) : [];
  const traveler = selection.traveler ?? {name:"", email:user?.email ?? ""};
  const hotel = itemType === "HOTEL";
  const [quote, setQuote] = useState(selection.attemptQuote ?? null);
  useEffect(() => {
    if (booking?.status !== "PENDING" || !token) return;
    const controller = new AbortController();
    async function syncStatus() {
      try {
        const response = await fetch(new URL("/bookings/" + booking.id, gatewayUrl), {
          headers: { Authorization: "Bearer " + token },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!controller.signal.aborted && data.booking.status !== booking.status) {
          save({ ...selection, booking: data.booking });
        }
      } catch {
        if (!controller.signal.aborted) setError("Could not refresh the reservation. Check My Trips for its latest status.");
      }
    }
    syncStatus();
    return () => controller.abort();
  }, [booking, token, gatewayUrl, save, selection]);
  useEffect(() => {
    if (booking || selection.attemptQuote) return;
    const controller = new AbortController();
    async function load() {
      try {
        const r = await fetch(new URL("/bookings/quote", gatewayUrl), {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemType, itemId, quantity: 1, ...(hotel && { checkIn: start, checkOut: end }) }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        const data = await r.json();
        if (!r.ok) throw new Error(data.error || "Could not quote this reservation.");
        if (!controller.signal.aborted) setQuote(data.quote);
      } catch (err) { if (!controller.signal.aborted) setError(err.message); }
    }
    load();
    return () => controller.abort();
  }, [gatewayUrl, itemType, itemId, hotel, start, end, booking, selection.attemptQuote]);
  async function reserve() {
    setBusy(true); setError("");
    save({ ...selection, attemptQuote: quote });
    try {
      const r = await fetch(new URL("/bookings", gatewayUrl), {
        method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type":"application/json" },
        body: JSON.stringify({ itemType, itemId, quantity: 1, requestId, expectedTotalInr: quote.totalPriceInr,
          ...(hotel && {checkIn:start, checkOut:end}) }), signal: AbortSignal.timeout(15000),
      });
      const body = await r.json();
      if (!r.ok) {
        if (r.status >= 400 && r.status < 500) {
          setQuote(null);
          save({ ...selection, attemptQuote: null });
        }
        throw new Error(body.error || "Reservation failed.");
      }
      save({ ...selection, attemptQuote: null, booking: body.booking });
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <section className="surface"><p>{hotel ? "Hotel stay" : "One-way flight"}</p><h2>{name}</h2><p>{route}</p>
    <p>Sandbox reservation · Test payments only. This does not issue a real ticket or hotel voucher.</p>
    {user && !booking && <form id="traveler" onSubmit={event=>{event.preventDefault();if(quote && !busy) reserve();}}><fieldset className="brief" disabled={busy || !!selection.attemptQuote}>
      <legend>Traveler for test checkout</legend>
      {travelers.length > 0 && <label className="span-all">Saved travelers
        <select value={travelers.findIndex(t => t.name === traveler.name && t.email === traveler.email)}
          onChange={e=>save({...selection, traveler: travelers[e.target.value] ?? null})}>
          <option value="-1">Enter details</option>
          {travelers.map((t,i)=><option key={i} value={i}>{t.name} ({t.email})</option>)}
        </select></label>}
      <label>Full name<input maxLength={100} placeholder="Optional" value={traveler.name} onChange={e=>save({...selection, traveler:{...traveler,name:e.target.value}})}/></label>
      <label>Contact email<input type="email" required value={traveler.email} onChange={e=>save({...selection, traveler:{...traveler,email:e.target.value}})}/></label>
      <small className="span-all">Used to prefill Razorpay. Confirmation goes to your account email.</small>
    </fieldset></form>}
    <dl className="breakdown">
      <div><dt>{hotel ? "Check-in" : "Departure"}</dt><dd>{hotel ? start : flightTime(start)}</dd></div>
      <div><dt>{hotel ? "Check-out" : "Arrival"}</dt><dd>{hotel ? end : flightTime(end)}</dd></div>
      <div><dt>{hotel ? "1 room × " + nights(start,end) + " nights" : "1 seat"}</dt><dd>{money(booking?.unitPriceInr ?? quote?.unitPriceInr ?? unit)}{hotel && " / night"}</dd></div>
      <div><dt>Total payable</dt><dd><strong>{booking || quote ? money(booking?.totalPriceInr ?? quote.totalPriceInr) : "Checking…"}</strong></dd></div>
    </dl>
    {booking ? <div role="status"><p>Booking status: {booking.status}</p><p>Booking ID: {booking.id}</p><Hold booking={booking} refresh={()=>{location.hash="trips/"+booking.id}}/>
      <a className="back" href={"#trips/" + booking.id}>View booking details →</a>
      {booking.status === "PENDING" && <PayButton traveler={traveler} gatewayUrl={gatewayUrl} token={token} booking={booking}
        onBookingChange={next => save({ ...selection, booking: next })} />}</div>
      : <button className="primary" disabled={busy || !quote} form={token ? "traveler" : undefined} onClick={token ? undefined : signIn}>{busy ? "Reserving…" : token ? "Confirm reservation" : "Sign in to reserve"}</button>}
    {quote && !booking && quote.totalPriceInr !== total && <p>The price has changed since your search. The current total is shown above.</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
