import { CalendarDays, UserRound } from "lucide-react";
import { flightOffer, hotelOffer, money } from "./travel";
import { useBookings } from "./useBookings";
import BookingApproval from "./BookingApproval";

const dates = new Intl.DateTimeFormat("en-GB", {day:"numeric",month:"short",year:"numeric", timeZone:"UTC"});

export default function Itinerary({ user, gatewayUrl, token, active, inventory, selection, onReview, plan, busy }) {
  const { bookings, loading, error, refresh } = useBookings(gatewayUrl, token, active && !!inventory);
  if (!inventory || !selection) return <aside className="surface itinerary">
    <h2>Your itinerary</h2>
    <p>Share your departure city, destination, dates and budget to see flights and a stay here.</p>
  </aside>;
  const { checkIn, checkOut, from, to } = inventory;
  const hotel = inventory.hotelOptions.find(h => h.id === selection.hotelId);
  const outbound = inventory.outbound.find(f => f.id === selection.outboundId);
  const inbound = inventory.inbound.find(f => f.id === selection.inboundId);
  const parts = [
    ["Outbound", outbound && flightOffer(outbound)],
    ["Stay", hotel && hotelOffer({ ...hotel, city: to }, checkIn, checkOut)],
    ["Return", inbound && flightOffer(inbound)],
  ];
  const available = [];
  const reserved = [];
  for (const [leg,offer] of parts) {
    if (!offer) continue;
    const matches = bookings.filter(b => b.itemType === offer.itemType && b.itemId === offer.itemId &&
      b.status !== "CANCELLED" && (offer.itemType === "FLIGHT" ||
        (b.checkIn?.slice(0,10) === checkIn && b.checkOut?.slice(0,10) === checkOut)));
    const booked = matches.find(b => b.status === "CONFIRMED") ?? matches[0];
    const item = plan.proposal?.parts.find(p => p.itemId === offer.itemId && p.itemType === offer.itemType);
    if (booked) reserved.push({leg,offer,booked});
    else if (item) available.push({...item,tripLeg:leg});
  }
  const missing = parts.filter(([,offer]) => !offer).map(([leg])=>leg.toLowerCase());
  return <aside className="surface itinerary reservation-panel">
    <header className="reservation-cover">
      <span>Demo reservation</span>
      <h2>{from} → {to}</h2>
      <div><CalendarDays size={15}/>{dates.formatRange(new Date(checkIn),new Date(checkOut))}
        <UserRound size={15}/>1 traveler</div>
    </header>
    <div className="reservation-body">
      {error && <p role="alert">{error} <button onClick={refresh}>Retry</button></p>}
      {reserved.map(({leg,offer,booked})=><a className="held-leg" key={leg} href={"#trips/"+booked.id}>
        <strong>{leg} · {offer.name}</strong><span>{booked.status} →</span>
      </a>)}
      {missing.length>0 && <p className="agent-note">Not included: {missing.join(", ")}. Train tickets are booked separately.</p>}
      {plan.proposal ? <BookingApproval {...{user,plan,available,parts,refresh,onReview}} busy={busy || loading || !!error}/> :
        <p>No local reservations for this route. Use the live search links below.</p>}
      <div className="print-itinerary">
        {parts.map(([leg,offer])=>offer && <p key={leg}>{leg} · {offer.name} · {money(offer.total)}</p>)}
      </div>
    </div>
  </aside>;
}