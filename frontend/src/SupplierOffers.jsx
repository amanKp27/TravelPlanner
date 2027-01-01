import {Plane,SlidersHorizontal} from "lucide-react";
import { Currency } from "./Currency";
import { RailCompare } from "./RailCompare";
import { Watch } from "./TripTools.jsx";
import { useRef, useState } from "react";
import { lookup } from "./supplier";
import { Discovery } from "./Discovery";

function price(offer) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: offer.currency, currencyDisplay: "code" }).format(offer.amount);
}

function HotelDetails({ offer, criteria }) {
  const dialog = useRef(null);
  const [opened,setOpened] = useState(false);
  const photos = offer.gallery?.length ? offer.gallery : [offer.photo].filter(Boolean);
  const location = offer.coordinates?.join(",") || [offer.name,criteria.destination].join(" ");
  return <>
    <button className="back" onClick={()=>{setOpened(true);dialog.current.showModal();}}>Hotel details</button>
    <dialog ref={dialog} aria-label={offer.name} className="hotel-details">
      <div className="trip-tools"><h2>{offer.name}</h2><button className="secondary" onClick={()=>dialog.current.close()}>Close</button></div>
      {opened && photos.length>0 && <div className="gallery" tabIndex={0} aria-label="Hotel photos">{photos.map((src,i)=>
        <img key={i} src={src} alt={offer.name+" "+(i+1)} onError={e=>{e.currentTarget.hidden=true;}}/>)}</div>}
      <p>{offer.address || criteria.destination}</p>
      <a className="back" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(location)} target="_blank" rel="noreferrer">View on map</a>
      <dl className="breakdown">
        <div><dt>Stay</dt><dd>{criteria.checkIn} to {criteria.checkOut}</dd></div>
        <div><dt>1 room</dt><dd>{Number(criteria.adults || 1)} {Number(criteria.adults || 1) === 1 ? "adult" : "adults"}{criteria.childAges && " · Children aged "+criteria.childAges}</dd></div>
        {offer.rating && <div><dt>Guest rating</dt><dd>{offer.rating}/5</dd></div>}
        {offer.amenities?.length>0 && <div className="amenities"><dt>Amenities</dt><dd>{offer.amenities.join(", ")}</dd></div>}
        <div><dt>{offer.nightly ? "Per night" : "Full stay"}</dt><dd>{price(offer)}</dd></div>
      </dl>
      {offer.link && <a className="primary" target="_blank" rel="noreferrer" href={offer.link}>See rooms with provider</a>}
    </dialog>
  </>;
}

function Offer({ convert, offer, trackable, criteria, selected, toggle, gatewayUrl, hotel, roundTrip, onReturn }) {
  const [details, setDetails] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function check() {
    setBusy(true);
    setError("");
    setDetails(null);
    try {
      const data = await lookup(gatewayUrl, offer.next ?? offer.booking ?? { kind: hotel ? "rates" : "refresh", id: offer.id });
      if (offer.next) {
        onReturn(offer, data.offers);
        return;
      }
      setDetails(data.offers);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return <article className="offer">
    <div className="offer-body">
      {offer.photo && <img className="hotel-photo" loading="lazy" alt={offer.name} src={offer.photo} onError={e=>{const img=e.currentTarget;if(offer.thumbnail && img.src!==offer.thumbnail)img.src=offer.thumbnail;else img.hidden=true;}} />}
      <div><h3>{!hotel && offer.logo && <img className="air-logo" alt="" src={offer.logo} loading="lazy" referrerPolicy="no-referrer" onError={e=>e.target.hidden=true}/>}{offer.name}</h3>
      {offer.rating && <p><strong>{offer.rating} / 5</strong> guest rating {offer.stars && " · " + offer.stars + " star"}</p>}
      {offer.nearby?.length > 0 && <p>Near {offer.nearby.slice(0,2).join(" · ")}</p>}
      {offer.amenities?.length > 0 && <p>{offer.amenities.slice(0,5).join(" · ")}</p>}
      {offer.segments?.length>0 && <div className="flight-line"><strong>{offer.segments[0].origin}</strong><Plane size={18}/><strong>{offer.segments.at(-1).destination}</strong></div>}
      {offer.duration && <p>{Math.floor(offer.duration / 60)}h {offer.duration % 60}m · {offer.segments.length === 1 ? "Nonstop" : (offer.segments.length - 1) + " stop(s)"}</p>}
      {offer.address && <p>{offer.address}</p>}
      {offer.segments?.map((s,i) => <p key={i}>{s.number} · {s.origin} {s.departure.replace("T"," ")} → {s.destination} {s.arrival.replace("T"," ")}</p>)}
      {offer.expires && <p>Offer expires {new Date(offer.expires).toLocaleString("en-IN")}</p>}
      {details?.map(item => item.link && !item.postData ? <a key={item.id} className="secondary" href={item.link} target="_blank" rel="noreferrer">Continue with {item.name} / {price(item)}</a> : item.link ? <form key={item.id} method={item.postData ? "post" : "get"}
        action={item.link} target="_blank" rel="noopener noreferrer">
        {[...new URLSearchParams(item.postData)].map(([name,value],i) => <input type="hidden" key={i} name={name} value={value} />)}
        <button className="secondary">Continue with {item.name} · {price(item)} ↗</button>
      </form> : <p key={item.id}>{hotel ? [item.name,item.board,item.payment].filter(Boolean).join(" · ") : "Updated fare"} · {price(item)}</p>)}
      {details?.length === 0 && <p>No rates available. Search again.</p>}
      {error && <p role="alert">{error}</p>}
    </div></div>
    <div className="offer-price"><strong>{price(offer)}</strong>{convert && offer.currency==="INR" && <small>{convert(offer.amount)}</small>}<span>{offer.nightly ? "Per night" : hotel ? "From · full stay" : roundTrip ? "Round trip" : "One-way fare"}</span>
      {trackable && <Watch offer={offer} criteria={criteria}/>}
      {hotel && <HotelDetails offer={offer} criteria={criteria}/>}
      <label className="compare"><input type="checkbox" checked={selected.includes(offer)} disabled={selected.length>=3 && !selected.includes(offer)} onChange={()=>toggle(offer)}/> Compare</label>
      {offer.link && <a className="back" href={offer.link} target="_blank" rel="noreferrer">{hotel ? "View hotel" : "Google Flights"} ↗</a>}
      {(!offer.link || offer.booking || offer.next) && <button className="secondary" disabled={busy} onClick={check}>{busy ? "Checking…" : offer.next ? "Choose return" : offer.booking ? "Booking options" : hotel ? "Check room rates" : "Refresh fare"}</button>}
    </div>
  </article>;
}

export function SupplierOffers({ gatewayUrl, data, hotel }) {
  const [convert,setConvert]=useState(null);
  const [returnLeg, setReturnLeg] = useState(null);
  const comparison = useRef(null);
  const [selected,setSelected] = useState([]);
  function toggle(offer) {
    setSelected(current=>current.includes(offer) ? current.filter(item=>item!==offer) : [...current,offer]);
  }
  const [filters, setFilters] = useState({});
  const criteria = data.criteria ?? {};
  const adults = Number(criteria.adults || 1);
  const offers = returnLeg?.offers ?? data.offers;
  function changeLeg(outbound, flights) {
    setFilters({});
    setSelected([]);
    setReturnLeg(outbound ? { outbound, offers: flights } : null);
    document.querySelector(".results")?.scrollIntoView({ block: "start" });
  }
  function filter(name) {
    return { value: filters[name] ?? "", onChange: e => setFilters({ ...filters, [name]: e.target.value }) };
  }
  const rows = offers.filter(o => {
    if (filters.price && Number(o.amount) > Number(filters.price)) return false;
    if (hotel) {
      if (filters.rating && !(o.rating >= Number(filters.rating))) return false;
      return [o.name, o.address, ...(o.nearby ?? [])].join(" ").toLowerCase().includes((filters.location ?? "").toLowerCase().trim());
    }
    if (filters.airline && o.name !== filters.airline) return false;
    if (filters.stops && o.segments.length - 1 > Number(filters.stops)) return false;
    const hour = Number(o.segments[0].departure.slice(11,13));
    return !filters.time || Math.floor(hour / 6) === Number(filters.time);
  });
  if (filters.sort==="best") {
    const score=o=>Number(o.amount)+(hotel ? (5-(o.rating || 0))*800 : (o.duration || 0)*3+(o.segments.length-1)*600);
    rows.sort((a,b)=>score(a)-score(b));
  }
  if (filters.sort === "fast") rows.sort((a,b) => a.duration - b.duration);
  if (filters.sort === "rating") rows.sort((a,b) => (b.rating || 0) - (a.rating || 0));
  if (filters.sort === "early") rows.sort((a,b) => a.segments[0].departure.localeCompare(b.segments[0].departure));
  return <section className="results">
    <h2>{returnLeg ? "Return to " + criteria.origin : data.title}{criteria.returnDate && " · " + criteria.returnDate}</h2>
    {returnLeg && <div className="trip-tools surface">
      <p>Outbound · {returnLeg.outbound.segments.map(s => s.number + " " + s.departure).join(" → ")}</p>
      <button className="secondary" onClick={() => changeLeg(null)}>Change outbound</button>
    </div>}
    <p role="status">{data.provider==="searchapi" ? "Google Travel via SearchAPI" : data.mode==="serpapi" ? "Google Travel" : "Live offers"}{data.checkedAt && " · "+(data.cached?"Cached ":"Checked ")+new Date(data.checkedAt).toLocaleTimeString()} / Confirm prices with the provider · {adults} {adults === 1 ? "adult" : "adults"}{criteria.childAges && " · Children aged "+criteria.childAges} · {hotel ? "1 room" : "Economy · Airport local times"}</p>
    {data.provider==="searchapi" && criteria.returnDate && <p>Choose the return and confirm the round-trip price on Google Flights.</p>}
    {offers[0]?.currency==="INR" && <Currency onChange={setConvert}/>}
    {!hotel && criteria.origin && !criteria.returnDate && offers[0]?.currency==="INR" &&
      <RailCompare origin={criteria.origin} destination={criteria.destination} date={criteria.departure} flight={offers[0]} adults={adults}/>}
    <div className="result-grid"><details className="filter-box" open={window.innerWidth>=1000}>
      <summary><SlidersHorizontal size={18}/> Filters & sort</summary>
      <div className="filters">
      {hotel ? <>
        <label>Guest rating<select {...filter("rating")}><option value="">Any rating</option><option value="3">3+</option><option value="4">4+</option><option value="4.5">4.5+</option></select></label>
        <label>Hotel or landmark<input {...filter("location")} placeholder="Name or nearby place" /></label>
      </> : <>
        <label>Airline<select {...filter("airline")}><option value="">All airlines</option>{[...new Set(offers.map(o => o.name))].map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Stops<select {...filter("stops")}><option value="">Any stops</option><option value="0">Nonstop</option><option value="1">Up to 1 stop</option></select></label>
        <label>Departure time<select {...filter("time")}><option value="">Any time</option>{["00–06","06–12","12–18","18–24"].map((label,i) => <option key={i} value={i}>{label}</option>)}</select></label>
      </>}
      <label>Max price {offers[0]?.currency}<input type="number" min="1" placeholder="Any price" {...filter("price")} /></label>
      <label>Sort by<select {...filter("sort")}><option value="">Lowest price</option><option value="best">Recommended</option>
        {hotel ? <option value="rating">Guest rating</option> : <><option value="early">Earliest</option><option value="fast">Shortest</option></>}
      </select></label>
      <button className="back" onClick={() => setFilters({})}>Clear filters</button>
    </div>
    {filters.sort==="best" && <small>Balances price with {hotel?"rating":"duration and stops"}.</small>}</details>
    <div className="result-list"><strong>{rows.length} of {offers.length} options</strong>
    {!offers.length && <p>No supplier offers for these dates. Try another date or destination.</p>}
    {offers.length > 0 && !rows.length && <p>Try a different filter or clear all filters.</p>}
    {data.mode === "serpapi" && criteria.destination && <Discovery gatewayUrl={gatewayUrl} destination={criteria.destination} hotels={hotel ? rows : undefined} />}
    {selected.length>0 && <button className="primary compare-link" onClick={()=>comparison.current.scrollIntoView({block:"center"})}>Compare selected ({selected.length})</button>}
    {selected.length>0 && <section ref={comparison} className="comparison" aria-label="Compare offers">
      {selected.map(o=><div className="surface" key={o.id}>
        <strong>{o.name}</strong>
        <p>{price(o)} {convert && o.currency==="INR" && convert(o.amount)} {o.nightly && "per night"}</p>
        {hotel ? <p>{o.rating && o.rating+"/5 "}{o.amenities?.join(", ")}</p> :
          <p>{o.segments[0].departure.replace("T"," ")} &middot; {o.duration} min &middot; {o.segments.length-1} stops</p>}
        <button className="back" onClick={()=>toggle(o)}>Remove</button>
      </div>)}
      {selected.length===1 && <p role="status">Select up to two more options to compare.</p>}
    </section>}
    {rows.map(offer => <Offer convert={convert} trackable={data.provider!=="searchapi" && data.mode==="serpapi" && !!criteria.destination && !returnLeg} key={(returnLeg ? "in" : "out") + offer.id} {...{ offer, gatewayUrl, hotel, criteria, selected, toggle }} roundTrip={!!criteria.returnDate} onReturn={changeLeg} />)}
    </div></div>
  </section>;
}
