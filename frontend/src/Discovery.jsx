import { useEffect, lazy, Suspense, useState, useMemo, useCallback } from "react";
import {Plus} from "lucide-react";
import { RouteBuilder } from "./RoutePreview";
import { lookup } from "./supplier";

import VenueImage from "./VenueImage";
const MapView = lazy(() => import("./MapView.jsx"));

const empty = [];
function mapped({coordinates: c}) {
  return Array.isArray(c) && c.length === 2 && c.every(Number.isFinite) &&
    Math.abs(c[0]) <= 90 && Math.abs(c[1]) <= 180;
}

// The full itinerary and the Map tab can request the same destination together.
const pending = new Map();
async function nearby(url) {
  const response = await fetch(url, {signal: AbortSignal.timeout(7000)});
  if (!response.ok) throw new Error("Unknown destination");
  const city = await response.json();
  // Search returns longitude first. Leaflet and Wikipedia use latitude first.
  const centre = {id:"city-centre", name:city.city, coordinates:city.coordinates?.slice().reverse()};
  if (!mapped(centre)) throw new Error("Invalid destination");
  try {
    const params = new URLSearchParams({action:"query", format:"json", origin:"*", list:"geosearch",
      gscoord:centre.coordinates.join("|"), gsradius:7000, gslimit:12});
    const wiki = await fetch("https://en.wikipedia.org/w/api.php?" + params, {signal:AbortSignal.timeout(5500)});
    if (wiki.ok) {
      const data = await wiki.json();
      const sights = data.query.geosearch.map(p => ({id:"wiki-"+p.pageid, name:p.title,
        coordinates:[p.lat,p.lon], article:"https://en.wikipedia.org/?curid="+p.pageid})).filter(mapped);
      if (sights.length) return sights;
    }
  } catch { /* The local city index still provides a usable map. */ }
  return [centre];
}

function fallbackFor(gatewayUrl, destination) {
  const url = new URL("/search/location", gatewayUrl);
  url.searchParams.set("city", destination);
  const key = url.href;
  if (!pending.has(key)) {
    pending.set(key, nearby(url).finally(() => pending.delete(key)));
  }
  return pending.get(key);
}
export function Discovery({ gatewayUrl, destination, hotels = empty, auto = false, add, initialPlaces = null }) {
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
  const [fallback, setFallback] = useState(null);
  const needsMap = (places !== null || !!error) && !places?.some(mapped);
  useEffect(() => {
    if (!needsMap) return;
    let current = true;
    fallbackFor(gatewayUrl, destination).then(items => {
      if (current) setFallback({destination, items});
    }, () => {
      if (current) setFallback({destination, items:empty});
    });
    return () => { current = false; };
  }, [gatewayUrl, destination, needsMap]);
  const nearbyPlaces = needsMap && fallback?.destination === destination ? fallback.items : null;
  const points = useMemo(() => [...hotels.map(h => ({ ...h, hotel: true })), ...(nearbyPlaces ?? places ?? [])]
    .filter(mapped), [hotels, places, nearbyPlaces]);
  return <section className="explore">
    <div className="trip-tools">
      <h3>{add?"Sights & routes":"Explore "+destination}</h3>
      {!places && <button className="secondary" disabled={busy} onClick={explore}>
        {busy ? "Finding places…" : "Show photos and attractions"}
      </button>}
    </div>
    {needsMap && <p role="status">
      {!nearbyPlaces ? "Finding the destination on the map…" :
        nearbyPlaces[0]?.article ? "Live sights unavailable. Showing nearby places from Wikipedia." :
        nearbyPlaces.length ? "Live sights unavailable. Showing the city centre." :
        "Nearby sights unavailable."}{" "}
      <a className="back" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(destination)}
        target="_blank" rel="noreferrer">Open in Google Maps ↗</a>
    </p>}
    {points.length >= 2 && <RouteBuilder points={points}/>}
    {points.length > 0 && <div className="geo">
      <Suspense fallback={<p role="status">Loading map...</p>}><MapView points={points} selected={selected} /></Suspense>
      <div className="map-list">
        <small>Green · Hotels &nbsp; Orange · Places</small>
        {points.map(item => <button key={item.id} onClick={() => setSelected(item)}>{item.name}</button>)}
      </div>
    </div>}
    {nearbyPlaces?.[0]?.article && <SightCards items={nearbyPlaces} destination={destination} add={add}/>}
    {places?.length > 0 && <SightCards items={places} destination={destination} add={add}/>}
  </section>;
}

function SightCards({items,destination,add}){
  return <section className="sight-strip" aria-label="Nearby places">
    {items.map(item=><article key={item.id}>
      <div className="sight-image"><VenueImage key={item.name} name={item.name} photo={item.photo}/></div>
      <div className="sight-copy">
        <strong>{item.name}</strong>
        {(item.category||item.rating) && <small>{[item.category,item.rating && "★ "+item.rating+" / 5"].filter(Boolean).join(" · ")}</small>}
        {(item.description||item.address) && <p>{item.description || item.address}</p>}
        <div className="sight-links">
          <a className="back" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(item.name+" "+destination)} target="_blank" rel="noreferrer">Directions ↗</a>
          {item.website && <a className="back" href={item.website} target="_blank" rel="noreferrer">Website ↗</a>}
          {item.article && <a className="back" href={item.article} target="_blank" rel="noreferrer">Wikipedia ↗</a>}
        </div>
        {add && <button className="secondary" onClick={()=>add({city:destination,place:item.name})}><Plus size={16}/>Add to itinerary</button>}
      </div>
    </article>)}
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
