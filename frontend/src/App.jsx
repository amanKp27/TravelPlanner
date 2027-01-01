import Tickets from "./Tickets";
import { TravelMode, LiveTrips, DemoGate } from "./TravelMode";
import { Boards, TripTools, TripNav, Journal } from "./TripTools.jsx";
import { sections } from "./toolsContext";
import { Group } from "./Group";
import { Analytics } from "./BookingTools";
import { HeaderTools, Assistant, Explore, Preferences } from "./Rovia";
import { Compass, Map, Luggage, Search as SearchIcon } from "lucide-react";
const icons = { search: SearchIcon, explore: Compass, planner: Map, trips: Luggage };
import { useEffect, useState } from "react";
import Travelers from "./Travelers";
import AccountPanel from "./AccountPanel";
import TripChat from "./TripChat";
import MyBookings from "./MyBookings";
import Search from "./Search";
import Review from "./Review";
import Itinerary from "./Itinerary";
import { api } from "./toolsContext";

const gatewayUrl = import.meta.env.VITE_GATEWAY_URL || (import.meta.env.PROD ? location.origin : "http://localhost:4000");
import { money } from "./travel";
const pages = { search: "Search", explore: "Explore", planner: "Plan a Trip", trips: "My Trips" };
function saved(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}
function currentPage() { return location.hash.slice(1) || "search"; }

function PreparedTrip({id,token,...props}) {
  const [plan,setPlan]=useState(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    api(gatewayUrl,token,"/assistant/options/"+encodeURIComponent(id)).then(setPlan).catch(e=>setError(e.message));
  },[token,id]);
  return <div className="page narrow"><h1>Review your trip</h1>
    {error ? <p role="alert">{error}</p> : plan ?
      <Itinerary {...props} token={token} active plan={plan} inventory={plan.inventory} selection={plan.selection}/> :
      <p role="status">Loading booking options…</p>}
  </div>;
}

export default function App() {
  const [page, setPage] = useState(currentPage);
  const [session, setSession] = useState(() => saved("travel.session"));
  const [selection, setSelection] = useState(() => saved("travel.review"));
  const [returnTo, setReturnTo] = useState("search");
  const [supplierMode, setSupplierMode] = useState(null);
  const [preferred,setPreferred]=useState(()=>sessionStorage.getItem("travel.mode"));
  const [plannerKey,setPlannerKey]=useState(0);
  const demo=preferred ? preferred==="demo" : ["offline","test"].includes(supplierMode);
  useEffect(() => {
    const controller = new AbortController();
    fetch(new URL("/search/supplier", gatewayUrl), { signal: AbortSignal.any([controller.signal,AbortSignal.timeout(6000)]) })
      .then(response => response.ok ? response.json() : {})
      .then(data => setSupplierMode(data.mode ?? "unavailable"))
      .catch(() => { if (!controller.signal.aborted) setSupplierMode("unavailable"); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const change = () => { setPage(currentPage()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  function saveReview(value) {
    setSelection(value);
    sessionStorage.setItem("travel.review", JSON.stringify(value));
  }
  function review(item) {
    if(!demo) return;
    saveReview({ ...item, requestId: crypto.randomUUID() });
    location.hash = "review";
  }
  function changeSession(value) {
    setSession(value);
    sessionStorage.setItem("travel.session", JSON.stringify(value));
    if (!value) {
      setPrompt("");
      saveReview(null);
      sessionStorage.removeItem("travel.plan");
    }
    location.hash = value ? returnTo : "search";
  }
  function signIn(target) { setReturnTo(target); location.hash = "account"; }
  const common = { user: session?.user, gatewayUrl, token: session?.token, formatPrice: money };
  const [destination,setDestination]=useState(null);
  const group=page.startsWith("group/");
  const trips = Object.hasOwn(sections,page) || page.startsWith("trips/");
  const batchId = page.startsWith("trips/batch/") && page.split("/")[2];
  const bookingId = trips && !batchId && page.split("/")[1];
  const proposal=page.startsWith("proposal/");
  const gated = !session && (page === "planner" || trips || proposal);
  const demoOnly=proposal || page==="review" || page.startsWith("trips/") || page==="admin";
  function changeMode(next, keepPage=false) {
    const value=next?"demo":"live";
    sessionStorage.setItem("travel.mode",value);
    setPreferred(value);
    if(!keepPage && !next && demoOnly) location.hash=trips?"trips":"search";
    if(!next && page==="account" && (returnTo==="review" || returnTo.startsWith("trips/")))setReturnTo("search");
  }
  function openTrip(id){
    const key="travel.active."+session.user.id;
    if(id)sessionStorage.setItem(key,id);else sessionStorage.removeItem(key);
    setPrompt("");setPlannerKey(n=>n+1);
    location.hash="planner";
  }
  const [prompt,setPrompt]=useState("");
  function startPlan(message){
    setPrompt(message);
    if(session) sessionStorage.removeItem("travel.active."+session.user.id);
    setPlannerKey(k=>k+1);
    location.hash="planner";
  }
  function visit(name){
    setDestination({name,key:crypto.randomUUID()});
    location.hash="search";
    requestAnimationFrame(()=>document.querySelector(".search-box")?.scrollIntoView({block:"center"}));
  }
  if(!supplierMode && !preferred) return <main className="page" role="status">Loading Rovia…</main>;
  return <TripTools demo={demo} key={(session?.user.id ?? "guest")+demo} {...common} page={page} signIn={signIn}>
    <a className="skip" href="#content" onClick={e=>{e.preventDefault();document.getElementById("content").focus();}}>Skip to content</a>
    <header className="mast"><div className="mast-inner">
      <a href="#search" className="wordmark">Rov<em>ia</em></a>
      <nav aria-label="Main navigation">{Object.entries(pages).map(([id, name]) => { const Icon = icons[id]; return <a key={id} href={"#" + id} aria-current={(page === id || (trips && id === "trips")) ? "page" : undefined}><Icon size={18} />{name}</a>;})}{page!=="planner" && <button className="mobile-mira" onClick={()=>document.querySelector(".mira-dialog")?.showModal()}><Compass size={18}/>Mira</button>}</nav>
      <TravelMode demo={demo} change={changeMode}/>
      <HeaderTools session={session} signIn={()=>signIn(page==="account"?"search":page)} page={page}/>
    </div></header>
    {demo && <div className="demo-strip" role="status">Demo Mode · Simulated reservations and test payments only. No tickets are issued.</div>}
    <main id="content" tabIndex={-1}>
      {page==="explore" && <Explore visit={visit} startPlan={startPlan} gatewayUrl={gatewayUrl}/>}
      {page!=="planner" && <Assistant startPlan={startPlan}/>}

      {demoOnly && !demo ? <DemoGate enter={()=>changeMode(true,true)} /> : <>
      <div hidden={page !== "search"}><Search startPlan={startPlan} visit={visit} demo={demo} key={destination?.key} initialDestination={destination?.name} supplierMode={supplierMode} gatewayUrl={gatewayUrl} onReview={review} active={page === "search"} /></div>
      {session && <div className="page" hidden={page !== "planner"}><TripChat initialPrompt={prompt} consumePrompt={()=>setPrompt("")} demo={demo} key={plannerKey} userId={session.user.id} {...common} active={page === "planner"} onReview={review} /></div>}
      {trips && session && <div className="page"><h1>{batchId ? "Trip checkout" : bookingId ? "Booking details" : "My Trips"}</h1><TripNav page={bookingId || batchId?"trips":page}/>
        {(page==="trips"||page==="expenses") && <Boards/>}
        {page==="trips" && !demo ? <><LiveTrips {...common} open={openTrip}/><Tickets/></> : page==="admin"?<Analytics/>:batchId || bookingId || page==="trips"?<MyBookings {...common} key={page} bookingId={bookingId} batchId={batchId}/>:
          <Journal key={page} page={page} openDestination={name=>{setDestination({name,key:crypto.randomUUID()});location.hash="search";}}/>}</div>}
      {proposal && session && <PreparedTrip key={page} {...common} id={page.slice(9)} onReview={review}/>}
      {page==="account" && session && <Preferences/>}
      {(page === "account" || gated) && <div className="page narrow"><h1>{proposal?"Review your trip":gated ? pages[trips ? "trips" : page] : "Your account"}</h1>
        {gated && <p className="intro">Sign in to {page === "planner" ? "plan your trip" : demo ? "see your reservations" : "see your saved trips"}.</p>}
        <AccountPanel gatewayUrl={gatewayUrl} session={session} onSessionChange={value => {
          changeSession(value); if (gated && value) location.hash = page;
        }} />{demo && session && <Travelers {...common} />}</div>}
      {page === "review" && <div className="page narrow"><a className="back" href="#search">← Search</a><h1>Booking review</h1>
        {selection ? <Review key={selection.requestId} {...common} selection={selection} save={saveReview} signIn={() => signIn("review")} />
          : <p>Select a flight or hotel to review its price and dates.</p>}</div>}
      {group && <Group key={page} code={page.slice(6)}/>}
      {!proposal && !group && !trips && !(page in pages) && !["account","review"].includes(page) && <div className="page"><h1>Page unavailable</h1><a href="#search">Return to search</a></div>}
      </>}
    </main>
  </TripTools>;
}
