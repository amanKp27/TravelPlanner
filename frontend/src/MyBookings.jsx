import TripProgress from "./TripProgress";
import { Cancellation, Hold } from "./BookingTools";
import { useEffect, useState } from "react";
import PayButton from "./PayButton";
import { dateAfter, flightTime, money } from "./travel";
import { useBookings } from "./useBookings";

function group(booking) {
  if (booking.flight) return Date.parse(booking.flight.arrivalTime) <= Date.now() ? "Past" : "Upcoming";
  if (booking.checkOut) return booking.checkOut.slice(0,10) <= dateAfter(0) ? "Past" : "Upcoming";
  return "Undated";
}

const paymentLabels = { SUCCEEDED: "Paid", PENDING: "Payment pending", FAILED: "Payment failed", UNPAID: "Unpaid", UNKNOWN: "Payment status unavailable" };

function download(b) {
  const lines = [
    "TravelPlanner | Sandbox confirmation - not valid for travel",
    b.itemName || b.itemType, "Booking ID: " + b.id, "Booking status: " + b.status,
    b.flight && [b.flight.origin,flightTime(b.flight.departureTime),"-",b.flight.destination,flightTime(b.flight.arrivalTime)].join(" "),
    b.checkIn && "Stay: " + b.checkIn.slice(0,10) + " to " + b.checkOut.slice(0,10),
    b.travelerName && "Traveler: "+b.travelerName, b.tripId && "Trip ID: "+b.tripId,
    "Quantity: " + b.quantity, "Total: " + money(b.totalPriceInr), paymentLabels[b.paymentStatus],
  ];
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([lines.filter(Boolean).join("\n")], {type:"text/plain;charset=utf-8"}));
  link.download = "TravelPlanner-" + b.id + ".txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),1000);
}

export default function MyBookings({ gatewayUrl, token, bookingId, batchId }) {
  const { bookings, loading, error, refresh } = useBookings(gatewayUrl, token);
  const [filter, setFilter] = useState("All");
  const watching=batchId && bookings.some(b=>b.tripId===batchId && b.status==="PENDING");
  useEffect(()=>{
    if(!watching) return;
    const timer=setInterval(()=>{if(!document.hidden)refresh();},15000);
    return ()=>clearInterval(timer);
  },[watching,refresh]);
  const rows = bookings.filter(b => batchId ? b.tripId===batchId : bookingId ? b.id === bookingId :
    filter === "All" || (filter === "Pending" ? b.status === "PENDING" : group(b) === filter));
  if (batchId) {
    const order=["Outbound","Stay","Return"];
    rows.sort((a,b)=>order.indexOf(a.tripLeg)-order.indexOf(b.tripLeg));
  }
  return <section>
    <div className="trip-tools">
      {bookingId || batchId ? <a className="back" href="#trips">← All trips</a> :
        <div className="modes">{["All","Upcoming","Past","Pending"].map(label =>
          <button key={label} aria-pressed={filter === label} onClick={() => setFilter(label)}>{label}</button>)}</div>}
      <button className="secondary" disabled={loading} onClick={refresh}>{loading ? "Loading…" : "Refresh bookings"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {!loading && !error && !rows.length && <div className="surface">
      <p>{bookingId || batchId ? "Reservation unavailable." : "No reservations in this view."}</p>
      <a className="back" href="#search">Find a flight or stay →</a>
    </div>}
    {batchId && rows.length>0 && <TripProgress rows={rows} refresh={refresh}/>}
    {rows.map(b => <article className="offer" key={b.id}>
      <div>
        <small>{group(b)} · {b.itemType === "HOTEL" ? "Hotel" : "Flight"}</small>
        {b.tripId && !batchId && <div><a className="back" href={"#trips/batch/"+b.tripId}>View whole trip and payments</a></div>}
        <h3>{b.itemName || "Reservation"}</h3>
        {b.flight && <p>{b.flight.origin} → {b.flight.destination}<br/>{flightTime(b.flight.departureTime)} → {flightTime(b.flight.arrivalTime)}</p>}
        {b.checkIn && <p>{b.checkIn.slice(0,10)} to {b.checkOut.slice(0,10)}</p>}
        <p>Booking status: {b.status}</p>
        <Hold booking={b} refresh={refresh}/>
        <Cancellation booking={b} refresh={refresh}/>
        {bookingId || batchId ? <>
          <p>Booking ID: {b.id}</p>
          <p>Reserved {flightTime(b.createdAt)} · Quantity {b.quantity}</p>
          {b.unitPriceInr != null && <p>{money(b.unitPriceInr)} per {b.checkIn ? "room per night" : "seat"}</p>}
        </> : <a className="back" href={"#trips/" + b.id}>Booking details →</a>}
      </div>
      <div className="offer-price">
        <strong>{money(b.totalPriceInr)}</strong>
        <span>{b.refunds?.length ? "Payment captured" : b.status==="CANCELLED" && b.paymentStatus==="PENDING" ? "Order closed" : paymentLabels[b.paymentStatus]}</span>
        {b.status === "CONFIRMED" && <button className="secondary" onClick={()=>download(b)}>Download confirmation</button>}
        {b.status === "PENDING" && b.paymentStatus!=="SUCCEEDED" && group(b) !== "Past" &&
          <PayButton traveler={b.travelerName ? {name:b.travelerName,email:b.travelerEmail}:undefined} gatewayUrl={gatewayUrl} token={token} booking={b} onBookingChange={refresh} />}
      </div>
    </article>)}
  </section>;
}
