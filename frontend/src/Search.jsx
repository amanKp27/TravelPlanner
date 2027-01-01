import { Hero } from "./Rovia";
import { places,useRecent,inSeason } from "./places";
import { Save, Watch } from "./TripTools.jsx";
import { Plane, BedDouble, TrainFront, ArrowUpRight, Search as Magnifier, LoaderCircle, CalendarDays, MapPin, ArrowLeftRight } from "lucide-react";
const modes = { Flights: Plane, Hotels: BedDouble, Trains: TrainFront };
import { useState, useRef, useEffect, useContext } from "react";
import { Tools } from "./toolsContext";
import { CityField, TravelersField } from "./Fields";
import { SupplierOffers } from "./SupplierOffers";
import { indianRail } from "./rail";
import { RailPanel, Credit } from "./RailCompare";
import { lookup } from "./supplier";
import { Discovery, RailResults } from "./Discovery";
import { dateAfter, flightTime, money, hotelOffer, flightOffer, nights } from "./travel";

export default function Search({ startPlan,visit,demo, initialDestination, gatewayUrl, onReview, active, supplierMode }) {
  const recent=useRecent();
  const { observe, entries } = useContext(Tools);
  const saved = p=>entries.some(e=>e.kind==="destination" && e.name===p[0]);
  const [trend,setTrend]=useState([]);
  const [focus,setFocus]=useState("Featured");
  useEffect(()=>{
    const controller=new AbortController();
    fetch(new URL("/search/popular",gatewayUrl),{signal:controller.signal}).then(r=>r.ok?r.json():{}).then(data=>{
      if(Array.isArray(data.cities))setTrend(data.cities);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[gatewayUrl]);
  const picks=places.filter(p=>focus==="Weekend"?p[1]==="India":focus==="In season"?inSeason(p):
    focus==="Trending"?trend.includes(p[0]):true).sort((a,b)=>focus==="Trending"?trend.indexOf(a[0])-trend.indexOf(b[0]):Number(saved(b))-Number(saved(a))).slice(0,4);
  const supplier = !demo && ["serpapi","searchapi","live"].includes(supplierMode);
  const [type, setType] = useState("Flights");
  const [roundTrip, setRoundTrip] = useState(false);
  const [departure, setDeparture] = useState(() => dateAfter(7));
  const [returnDate, setReturnDate] = useState(() => dateAfter(10));
  const [explore, setExplore] = useState("");
  const google = !demo && supplierMode === "serpapi";
  const [checkIn, setCheckIn] = useState(() => dateAfter(7));
  const [checkOut, setCheckOut] = useState(() => dateAfter(10));
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const serial = useRef(0);
  const formRef = useRef(null);
  const wasActive = useRef(active);
  const hotel = type === "Hotels";
  const train = type === "Trains";
  useEffect(() => {
    if (demo && active && !wasActive.current && result && !train && !result.offers) formRef.current.requestSubmit();
    wasActive.current = active;
  }, [active, result, train, demo]);
  function discover(name) {
    if (!name) return formRef.current.elements.destination.focus();
    setExplore(name);
    requestAnimationFrame(()=>document.querySelector(".inspiration .explore")?.scrollIntoView({block:"start"}));
  }
  function switchType(value) {
    setExplore("");
    serial.current++;
    setType(value); setResult(null); setError(""); setBusy(false);
  }
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const origin = String(form.get("origin") ?? "").trim();
    const destination = String(form.get("destination")).trim();
    const route = origin + " to " + destination + " " + form.get("departure");
    if (!destination || (!hotel && !origin)) {
      setError("Enter a city or airport code.");
      return;
    }
    const params = new URLSearchParams();
    for (const [key, value] of form) if (value.trim()) params.set(key, value.trim());
    if (hotel && params.get("checkOut") <= checkIn) { setError("Check-out must be after check-in."); return; }
    recent.add(destination);
    const request = ++serial.current;
    const criteria = { ...Object.fromEntries(params), kind: hotel ? "hotel" : "flight" };
    const title = hotel ? destination + " / " + checkIn + " to " + checkOut : route;
    const external = { criteria, external:true, title };
    setExplore(""); setBusy(true); setResult(null); setError("");
    try {
      if (train) {
        const rail = await indianRail(origin,destination,departure).catch(()=>null);
        if(request!==serial.current) return;
        if(rail?.trains.length || rail?.hint) {
          setResult({rail,departure});
          return;
        }
        const response = google ? await lookup(gatewayUrl, {kind:"train", origin, destination, departure}) : null;
        if (request === serial.current) setResult({ destination, origin, route, routes: response?.offers ?? [], issue:rail ? "No direct train found for this date." : "No schedule available. Try the station codes or check IRCTC." });
        return;
      }
      if (supplier) {
        const data = await lookup(gatewayUrl, criteria);
        if (request === serial.current) {
          setResult(data.offers.length ? { ...data, title, criteria } : external);
          if (data.mode === "serpapi" && data.provider!=="searchapi") observe(criteria,data.offers);
        }
        return;
      }
      if(!demo) {setResult(external);return;}
      const resp = await fetch(new URL("/search?" + params, gatewayUrl), { signal: AbortSignal.timeout(10000) });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || "Search is unavailable.");
      if (request === serial.current) setResult({ ...data, criteria:{...Object.fromEntries(params),kind:hotel?"hotel":"flight"}, route, start: params.get("checkIn"), end: params.get("checkOut") });
    } catch (err) {
      if (request === serial.current) {
        if (train) setResult({ destination, origin, route, routes: [], issue: "No live schedule available. Check the operator for this date." });
        else if(!demo) setResult({...external,issue:err.message+" Live prices are unavailable here. Confirm your route and dates on the provider website."});
        else setError(err.message);
      }
    }
    finally { if (request === serial.current) setBusy(false); }
  }
  const rows = result && (hotel ? result.hotels : result.flights);
  return <>
    {!result && !busy && <Hero active={active} startPlan={startPlan}/>}
    <div className={"search-body"+(result || busy?" searching":"")}><section className="search-box" aria-label="Travel search">
      <div className="modes">{["Flights","Hotels","Trains"].map(value => { const Icon = modes[value]; return <button key={value} type="button"
        aria-pressed={value === type} onClick={() => switchType(value)}><Icon size={20}/>{value}</button>})}</div>
      <div className="inventory"><small>{train ? "Confirm schedules and tickets with the rail operator" : demo ? "Simulated prices and availability" : supplier ? "Live prices · Book with the provider" : "Search directly with travel providers"}</small></div>
      {train && <p>Enter an Indian city or station code, such as NDLS or HWH. <Credit/></p>}
      <form ref={formRef} key={type} onSubmit={submit} className="search-fields" onChange={() => {
        serial.current++;
        setExplore("");
        setResult(null);
        setError("");
        setBusy(false);
      }}>
        {google && supplier && !hotel && !train && <label><ArrowLeftRight/>Trip type<select value={roundTrip ? "round" : "one"} onChange={e=>setRoundTrip(e.target.value === "round")}>
          <option value="one">One way</option><option value="round">Round trip</option>
        </select></label>}
        {!hotel && <CityField gatewayUrl={gatewayUrl} name="origin" label={<><MapPin/>From</>} initial="Mumbai" />}
        <CityField gatewayUrl={gatewayUrl} name="destination" label={<><MapPin/>Destination city</>} initial={initialDestination || "Goa"} />
        {hotel ? <><label><CalendarDays/>Check-in<input type="date" name="checkIn" min={dateAfter(0)} required value={checkIn} onChange={e => {
          const next = e.target.value;
          setCheckIn(next);
          if (next && next >= checkOut) setCheckOut(new Date(Date.parse(next) + 3 * 86400000).toISOString().slice(0,10));
        }} /></label>
          <label><CalendarDays/>Check-out<input type="date" name="checkOut" min={checkIn} required value={checkOut} onChange={e => setCheckOut(e.target.value)} /></label></>
          : <label><CalendarDays/>Departure<input type="date" name="departure" min={dateAfter(0)} max={train ? undefined : dateAfter(366)} value={departure} onChange={e=>{
            const day = e.target.value;
            setDeparture(day);
            if (day && day > returnDate) setReturnDate(new Date(Date.parse(day) + 3 * 86400000).toISOString().slice(0,10));
          }} required /></label>}
        {google && supplier && !hotel && !train && roundTrip && <label><CalendarDays/>Return<input type="date" name="returnDate" min={departure} required value={returnDate} onChange={e=>setReturnDate(e.target.value)} /></label>}
        {supplier && !train && <TravelersField limit={google||supplierMode==="searchapi"?(hotel?4:9):1} childrenAllowed={google} onAdjust={()=>{serial.current++;setResult(null);setBusy(false);setError("");}}/>}
        {hotel && google && supplier && <label>Amenities<select name="amenity">
          <option value="">Any amenity</option><option value="35">Free Wi-Fi</option><option value="6">Pool</option>
          <option value="3">Parking</option><option value="7">Fitness center</option><option value="10">Spa</option><option value="19">Pet-friendly</option>
        </select></label>}
        {demo && !train && <label>{hotel ? "Max nightly rate (₹)" : "Max flight fare (₹)"}<input type="number" min="0.01" step="0.01"
          name={hotel ? "maxHotelPrice" : "maxFlightPrice"} placeholder="Any price" /></label>}
        <button className="primary" disabled={busy || (!train && !supplierMode)}>{busy ? <LoaderCircle className="search-spinner" aria-hidden="true" size={19}/> : <Magnifier size={19}/>}{busy ? "Searching…" : "Search"}</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
    {busy && <div className="skeleton" role="status" aria-label="Searching"><i/><i/><i/></div>}
    {!result && !busy && <section className="inspiration">
      {recent.items.length>0 && <div className="trip-tools recents"><small>Recent searches</small>{recent.items.map(item=><button key={item} onClick={()=>visit(item)}>{item}</button>)}<button className="back" onClick={recent.clear}>Clear</button></div>}
      <div className="trip-tools"><h2>{focus==="Featured" && picks.some(saved)?"Inspired by your wishlist":"Places worth the trip"}</h2>
        <a href="#explore" className="back">Explore all →</a></div>
      <div className="picks home-filters">{["Featured","Weekend","In season",...(trend.length?["Trending"]:[])].map(f=>
        <button key={f} aria-pressed={focus===f} onClick={()=>setFocus(f)}>{f}</button>)}
        <a className="back" href="#explore">Find by budget →</a></div>
      {focus==="Trending" && <small>Popular Rovia searches over the last day</small>}
      {!picks.length && <p>No seasonal picks for this month. <a className="back" href="#explore">Browse all destinations</a></p>}
      <div className="destinations">{picks.map(([name,country,,,,photo]) =>
        <div key={name}><button aria-label={name} onClick={() => {
          recent.add(name);
          formRef.current.elements.destination.value = name;
          setError("");
          if (google) discover(name);
          else formRef.current.elements.destination.focus();
        }}>
          <img src={photo} alt="" loading="lazy"/>
          <span>{name}<small>{country}</small></span>
          <ArrowUpRight size={20}/>
        </button><Save name={name}/></div>)}
      </div>
      <div className="home-sights">
        {google && <button className="explore-link" onClick={() => discover(formRef.current.elements.destination.value.trim())}>Explore my destination <ArrowUpRight size={17}/></button>}
        <a className="back" href="#saved">View wishlist →</a>
      </div>
      {explore && <Discovery key={explore} gatewayUrl={gatewayUrl} destination={explore} auto />}
    </section>}
    {result?.criteria && <div className="save-result"><Save name={result.criteria.destination}/></div>}
    {result && train && (result.rail ? <RailPanel rail={result.rail} date={result.departure}/> : <RailResults result={result}/>)}
    {result?.offers && <SupplierOffers data={result} hotel={hotel} gatewayUrl={gatewayUrl} />}
    {result?.external && <section className="results surface live-trips">
      <h2>{result.title}</h2>
      <p>{result.issue || "No live prices to display here. Check availability and complete your booking on the provider's website."}</p>
      <a className="primary" target="_blank" rel="noreferrer" href={hotel ?
        "https://www.booking.com/searchresults.html?" + new URLSearchParams({ss:result.criteria.destination,checkin:result.criteria.checkIn,checkout:result.criteria.checkOut,group_adults:result.criteria.adults || 1,no_rooms:1,group_children:result.criteria.childAges?.split(",").length||0}) :
        "https://www.google.com/travel/flights?q="+encodeURIComponent(result.title+(result.criteria.returnDate?" return "+result.criteria.returnDate:"")+" for "+(result.criteria.adults||1)+" adults"+(result.criteria.childAges?" and "+result.criteria.childAges.split(",").length+" children":""))}>
        {hotel ? "Check Booking.com" : "Check Google Flights"} <ArrowUpRight size={17}/>
      </a>
    </section>}
    {demo && result && !train && !result.offers && <section className="results"><h2>{hotel ? "Stays in " : "Flights to "}{result.destination}</h2>
      <p role="status">{rows.length} demo {rows.length === 1 ? "option" : "options"} · Simulated prices and availability · Lowest price first</p>
      <div className="search-links">
        {!rows.length && <p>{!hotel && (!result.originCode || !result.destinationCode)
          ? "Choose a city from the suggestions or try a nearby airport."
          : !hotel && result.originCode === result.destinationCode ? "Both cities use the same airport. Try a train instead."
          : "No available options match these dates and price limit. Try another date or raise the limit."}</p>}
        <div className="travel-links"><a href="#planner">Build an itinerary →</a></div></div>
      {rows.map(item => { const offer = hotel ? hotelOffer(item,result.start,result.end) : flightOffer(item);
        return <article className="offer" key={item.id}><div>
          <h3>{hotel ? item.name : item.airline + " · " + item.flightNumber}</h3>
          <p>{hotel ? item.city + " · " + result.start + " → " + result.end : offer.route}</p>
          <p>{hotel ? money(offer.unit) + " / night · " + nights(result.start,result.end) + " nights" :
            flightTime(offer.start) + " → " + flightTime(offer.end)}</p>
          <p>{hotel ? item.roomsAvailable + " rooms available" : item.seatsAvailable + " seats available"}</p>
          </div>
          <div className="offer-price"><strong>{money(offer.total)}</strong><span>{hotel ? "Stay total" : "One-way fare"}</span>
          <Watch sandbox criteria={result.criteria} offer={{id:item.id,name:hotel?item.name:item.flightNumber,amount:offer.unit,nightly:hotel}}/>
          <button className="secondary" disabled={!hotel && item.seatsAvailable < 1} onClick={() => onReview(offer)}>
            {!hotel && item.seatsAvailable < 1 ? "Sold out" : "Review booking"}</button></div></article>;
      })}</section>}
    </div>
  </>;
}
