import { useEffect, lazy, Suspense, useState, useMemo, useCallback } from "react";
import { RouteBuilder } from "./RoutePreview";
import { lookup } from "./supplier";

import VenueImage from "./VenueImage";
const MapView = lazy(() => import("./MapView.jsx"));

const empty = [];
export function Discovery({ gatewayUrl, destination, hotels = empty, auto = false, initialPlaces = null }) {
  const [places, setPlaces] = useState(initialPlaces);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const explore = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const data = await lookup(gatewayUrl, { kind: "places", destination });
      setPlaces(data.offers);
    } catch { setError("Places are temporarily unavailable. Try again later."); }
    finally { setBusy(false); }
  }, [gatewayUrl, destination]);
  useEffect(() => {
    if (!auto) return;
    const timer = setTimeout(explore, 100);
    return () => clearTimeout(timer);
  }, [auto, explore]);
  const points = useMemo(() => [...hotels.map(h => ({ ...h, hotel: true })), ...(places ?? [])]
    .filter(item => item.coordinates), [hotels, places]);
  return <section className="explore">
    <div className="trip-tools">
      <h3>Explore {destination}</h3>
      {!places && <button className="secondary" disabled={busy} onClick={explore}>
        {busy ? "Finding places…" : "Show photos and attractions"}
      </button>}
    </div>
    {error && <p role="alert">{error}</p>}
    {places?.length === 0 && <p>No nearby sights found for this location.</p>}
    {points.length >= 2 && <RouteBuilder points={points}/>}
    {points.length > 0 && <div className="geo">
      <Suspense fallback={<p role="status">Loading map...</p>}><MapView points={points} selected={selected} /></Suspense>
      <div className="map-list">
        <small>Green · Hotels &nbsp; Orange · Attractions</small>
        {points.map(item => <button key={item.id} onClick={() => setSelected(item)}>{item.name}</button>)}
      </div>
    </div>}
    {places?.length > 0 && <div className="sight-strip">
      {places.map(item => <article key={item.id}>
        <VenueImage key={item.name} name={item.name} photo={item.photo}/>
        <div><strong>{item.name}</strong>
          <p>{[item.category, item.rating && item.rating + " / 5"].filter(Boolean).join(" · ")}</p>
          <p>{item.description || item.address}</p>
          <a className="back" href={"https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(item.name + " " + destination)} target="_blank" rel="noreferrer">Directions ↗</a>
          {item.website && <a className="back" href={item.website} target="_blank" rel="noreferrer"> Website ↗</a>}
        </div>
      </article>)}
    </div>}
  </section>;
}

export function RailResults({ result }) {
  return <section className="results">
    <h2>{result.route}</h2>
    <p>Direct Indian Railways results unavailable. Showing train-preferred transit · Departures from 6 am IST · Routes may include bus and walking connections.</p>
    <div className="travel-links">
      <a href={"https://www.google.com/maps/dir/?api=1&travelmode=transit&origin=" + encodeURIComponent(result.origin) + "&destination=" + encodeURIComponent(result.destination)} target="_blank" rel="noreferrer">Check routes ↗</a>
      <a href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Book on IRCTC ↗</a>
      <a href={"https://www.google.com/search?q=trains+" + encodeURIComponent(result.route)} target="_blank" rel="noreferrer">Find schedules and tickets ↗</a>
    </div>
    {!result.routes.length && <p className="surface">{result.issue || "No transit routes returned. Check the operator’s schedule for this date."}</p>}
    {result.routes.map(route => <article key={route.id} className="offer">
      <div><h3>{route.start} → {route.end}</h3>
        {route.legs.map((leg,i) => <div key={i} className="rail-leg">
          <strong>{leg.title} · {leg.duration}</strong>
          {leg.from && <p>{leg.from} {leg.start} → {leg.to} {leg.end}</p>}
        </div>)}
      </div>
      <strong>{route.duration}</strong>
    </article>)}
  </section>;
}
