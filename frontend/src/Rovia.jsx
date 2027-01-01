import {places,inSeason} from "./places";
import {useContext,useEffect,useRef,useState} from "react";
import {MapPlus,Search,ArrowRight,ArrowUpRight,Bell,ChevronLeft,ChevronRight,MessageCircle,Moon,Pause,Play,Sun,UserRound,X} from "lucide-react";
import {Tools} from "./toolsContext";
import {Save} from "./TripTools";
import {MusicButton,DestinationMusic} from "./Soundtrack";
import {Discovery} from "./Discovery";
import {dateAfter,money} from "./travel";

export function HeaderTools({session,signIn,page}){
  const {entries}=useContext(Tools);
  const [dark,setDark]=useState(document.documentElement.dataset.theme==="dark");
  const [menu,setMenu]=useState("");
  const box=useRef(null);
  const alerts=entries.filter(e=>e.kind==="watch" && e.latest<e.amount);
  const tickets=entries.filter(e=>e.kind==="ticket" && e.date>=dateAfter(0) && e.date<=dateAfter(7));
  const count=alerts.length+tickets.length;
  useEffect(()=>{
    function close(e){if(e.key==="Escape" || (e.type==="pointerdown" && !box.current?.contains(e.target)))setMenu("");}
    document.addEventListener("pointerdown",close);document.addEventListener("keydown",close);
    return ()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",close);};
  },[]);
  useEffect(()=>setMenu(""),[page]);
  return <div className="head-tools" ref={box}>
    <MusicButton/>
    <button className="icon-btn" aria-label={dark?"Use light theme":"Use dark theme"} onClick={()=>{
      const theme=dark?"light":"dark";document.documentElement.dataset.theme=theme;
      localStorage.setItem("rovia.theme",theme);setDark(!dark);
    }}>{dark?<Sun size={19}/>:<Moon size={19}/>}</button>
    {session && <button className="icon-btn" aria-label={"Notifications, "+count} aria-expanded={menu==="alerts"} onClick={()=>setMenu(menu==="alerts"?"":"alerts")}><Bell size={19}/>{count>0 && <sup>{count}</sup>}</button>}
    <button className="account-link" onClick={()=>session?setMenu(menu==="profile"?"":"profile"):signIn()}><UserRound size={17}/>{session?"Account":"Sign in"}</button>
    {menu && <section className="surface popover" onClick={()=>setMenu("")}>
      {menu==="profile"?<><strong>{session.user.email}</strong><a href="#account">Account & preferences</a><a href="#saved">Wishlist</a><a href="#expenses">Expenses</a><a href="#alerts">Price alerts</a><button className="back" onClick={signIn}>Manage sign-in</button> </>:
        <><strong>Notifications</strong>{!count && <p>No price drops or reservations in the next week.</p>}
        {alerts.map(e=><a key={e.id} href="#alerts">{e.name} dropped to {money(e.latest)}</a>)}
        {tickets.map(t=><a href="#trips" key={t.id}>{t.date} · {t.name}</a>)}</>}
    </section>}
  </div>;
}
export function Preferences(){
  const {request}=useContext(Tools);
  const [details,set]=useState(null),[note,status]=useState("");
  useEffect(()=>{let active=true;request("/assistant/plans").then(d=>{if(active)set(d.preferences || "");}).catch(()=>status("Preferences unavailable."));return ()=>{active=false;};},[request]);
  return <section className="page narrow"><div className="surface prefs">
    <label>Travel preferences<textarea value={details || ""} disabled={details===null} maxLength={600} placeholder="Food, pace, accessibility and interests" onChange={e=>{set(e.target.value);status("");}}/></label>
    <button className="secondary" disabled={details===null} onClick={async()=>{
      try{await request("/assistant/preferences","PUT",{details});window.dispatchEvent(new CustomEvent("travel:preferences",{detail:details}));status("Saved for future plans.");}
      catch(e){status(e.message);}
    }}>Save preferences</button><span role="status">{note}</span>
  </div></section>;
}

function Prompt({startPlan}){
  const [value,set]=useState("");
  return <form className="mira-input" onSubmit={e=>{e.preventDefault();if(value.trim())startPlan(value.trim());else e.currentTarget.elements.request.focus();}}>
    <MessageCircle size={19}/><input name="request" aria-label="Describe your trip to Mira" required maxLength={1800} placeholder="Try “4 days in Goa under ₹30,000”" value={value} onChange={e=>set(e.target.value)}/>
    <button>Ask Mira <ArrowRight size={16}/></button>
  </form>;
}
export function Assistant({startPlan}){
  const ref=useRef(null);
  return <><button aria-label="Open Mira travel assistant" className="mira-launch" onClick={()=>ref.current.showModal()}><MessageCircle size={21}/><span>Mira</span></button>
    <dialog className="surface mira-dialog" ref={ref}>
      <button className="icon-btn" aria-label="Close assistant" onClick={()=>ref.current.close()}><X/></button>
      <small className="kicker">Mira · Rovia’s AI planner</small><h2>Where are you headed?</h2>
      <p>Describe a trip, then review your request in the planner. Include your departure city and dates.</p>
      <Prompt startPlan={startPlan}/>
      <button className="back" onClick={()=>startPlan("Mumbai to Goa, "+dateAfter(14)+" to "+dateAfter(17)+", under ₹30,000 with a quiet beach hotel.")}>Try a Goa escape →</button>
    </dialog></>;
}
const slides=[
  ["amalfi","Positano, Italy"],
  ["kyoto","Kyoto, Japan"],
  ["alps","Zermatt, Switzerland"]
];
export function Hero({startPlan,active}){
  const [i,set]=useState(0);
  const [paused,pause]=useState(()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [typing,setTyping]=useState(false);
  const [hidden,setHidden]=useState(document.hidden);
  const rotate=active && !hidden && !paused && !typing;
  useEffect(()=>{
    const media=window.matchMedia("(prefers-reduced-motion: reduce)");
    const visibility=()=>setHidden(document.hidden);
    const motion=()=>pause(media.matches);
    document.addEventListener("visibilitychange",visibility);
    media.addEventListener("change",motion);
    return ()=>{
      document.removeEventListener("visibilitychange",visibility);
      media.removeEventListener("change",motion);
    };
  },[]);
  useEffect(()=>{
    if(!rotate)return;
    const timer=setTimeout(()=>set((i+1)%slides.length),6000);
    return ()=>clearTimeout(timer);
  },[i,rotate]);
  return <section className="hero" data-scene={slides[i][0]} aria-label="Featured destinations" aria-roledescription="carousel">
    <DestinationMusic active={active} id={slides[i][0]} label={slides[i][1]}/>
    {slides.map(([id],index)=><div className="scene" key={id} data-scene={id} data-active={index===i} aria-hidden="true">
      <img alt="" fetchPriority={index===0?"high":"low"} src={"/destinations/"+id+"-wide.webp"}/>
    </div>)}
    <div className="hero-inner" onFocus={e=>setTyping(!!e.target.closest(".mira-input"))} onBlur={()=>setTyping(false)}>
      <h1>Where to <em>next?</em></h1>
      <p>Search your way, or let Mira plan the whole trip.</p>
      <Prompt startPlan={startPlan}/>
      <div className="slide-controls"><span aria-live={rotate?"off":"polite"}>{slides[i][1]}</span>
        <button aria-label={paused?"Play slideshow":"Pause slideshow"} onClick={()=>pause(!paused)}>{paused?<Play size={16}/>:<Pause size={16}/>}</button>
        <button aria-label="Previous scene" onClick={()=>set((i+slides.length-1)%slides.length)}><ChevronLeft/></button>
        <button aria-label="Next scene" onClick={()=>set((i+1)%slides.length)}><ChevronRight/></button></div>
    </div>
  </section>;
}

export function ComparePlaces({selected,remove}){
  return <section className="surface place-comparison"><h2>Compare destinations</h2>
    <div>{selected.map(p=><article key={p[0]}>
      <img alt="" src={p[5]}/><h3>{p[0]}</h3><p>{p[2]} · {p[3]}</p><strong>{money(p[4])} estimate</strong><p>{p[6]}</p>
      {remove && <button className="back" onClick={()=>remove(p)}>Remove</button>}
    </article>)}</div>
    <small>Two nights for one person, excluding travel to the destination.</small>
    {selected.length===1 && <p>Pick a second destination below.</p>}</section>;
}

import {CityField} from "./Fields";
import {Builder} from "./Builder";
import {Community} from "./Community";

const pilgrimages=["Varanasi","Amritsar","Rishikesh","Haridwar","Tirupati","Bodh Gaya","Shirdi","Ayodhya","Puri","Madurai","Ujjain","Dwarka","Kyoto","Rome","Lourdes","Jerusalem"];
export function Explore({visit,startPlan,gatewayUrl}){
  const [query,search]=useState("");
  const [count,setCount]=useState(12);
  const [filter,set]=useState("All"),[budget,limit]=useState(""),[selected,select]=useState([]),[city,show]=useState("");
  const {entries,userId}=useContext(Tools);
  const [building,build]=useState(false),[incoming,fill]=useState(null),[seed,share]=useState(null);
  const [reset,clear]=useState(0);
  function scroll(id){requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:"start"}));}
  function openCity(name,post=null){show(name.trim());share(post);scroll("sights");}
  const dirty=useRef(false);
  function canReplace(){
    if(dirty.current && !confirm("Discard your unsaved stop changes?"))return false;
    dirty.current=false;
    return true;
  }
  function add(place){
    if(!canReplace())return;
    fill({...place,id:crypto.randomUUID()});build(true);scroll("stop-editor");
  }
  const storage="rovia.builder."+(userId||"guest");
  const senior=filter==="Spiritual & senior";
  const saved=p=>entries.some(e=>e.kind==="destination" && e.name===p[0]);
  const rows=places.filter(p=>(p[0]+" "+p[1]).toLowerCase().includes(query.toLowerCase().trim()) && (!budget || p[4]<=Number(budget)) && (filter==="All" || (filter==="Weekend" && p[1]==="India") || (filter==="In season" && inSeason(p)) || (senior && pilgrimages.includes(p[0])) || p[2]===filter))
    .sort((a,b)=>Number(saved(b))-Number(saved(a)));
  return <section className="page explore-page">
    <div className="explore-intro">
      <div>
        <small className="kicker">The Rovia edit</small>
        <h1>Find your kind of getaway</h1>
        <p>Search worldwide. Estimates cover two nights for one person, excluding travel.</p>
      </div>
      <button className="secondary" aria-expanded={building} onClick={()=>{if(building&&!canReplace())return;fill(null);build(!building);if(!building)scroll("builder");}}>
        {building?<X size={18}/>:<MapPlus size={18}/>}{building?"Close builder":"Build my own itinerary"}
      </button>
    </div>
    {building && <Builder key={storage} storage={storage} dirty={dirty} consume={()=>fill(null)} browse={()=>scroll("explore-search")} gatewayUrl={gatewayUrl} city={city} incoming={incoming} publish={s=>openCity(s.city,s)}/>}
    <form className="city-toolbar" id="explore-search" onSubmit={e=>{e.preventDefault();if(query.trim())openCity(query);}}>
        <CityField key={reset} gatewayUrl={gatewayUrl} name="world" label="Search cities and countries" placeholder="Type a city or country" required={false} onPick={openCity} onText={q=>{search(q);setCount(12);}}/>
        <label>Two-night budget <input aria-label="Maximum getaway budget" type="number" placeholder="Any amount (₹)" min="1" value={budget} onChange={e=>{limit(e.target.value);setCount(12);}}/></label>
        <button className="primary" disabled={!query.trim()}><Search size={18}/>Explore city</button>
    </form>
    {city && <section id="sights" className="surface city-panel">
      <div className="city-heading"><h2>{city}</h2><Save name={city}/><button className="back" onClick={()=>{show("");if(query.trim()===city){search("");clear(reset+1);}}}><X size={16}/>Close city</button></div>
      <div className="city-options"><button className="primary" onClick={()=>visit(city)}><Search size={16}/>Search travel</button>
        <button className="secondary" onClick={()=>startPlan("Plan a trip to "+city+(senior?" for seniors, with spiritual sites, short walks and rest breaks. Check step-free access.":"."))}><MessageCircle size={16}/>Ask Mira</button>
        <button className="secondary" onClick={()=>add({city,place:city})}><MapPlus size={16}/>Add to itinerary</button></div>
      <Community key={city+(seed?.id||"")} city={city} add={add} seed={seed}/>
      <Discovery key={city} gatewayUrl={gatewayUrl} destination={city} auto add={add}/>
    </section>}
    <div className="trip-tools picks"><div className="city-filters" role="group" aria-label="Destination filters">{["All","Spiritual & senior","Weekend","In season","Beaches","Heritage","Culture","City","Mountains"].map(f=><button key={f} aria-pressed={filter===f} onClick={()=>{set(f);setCount(12);}}>{f}</button>)}</div>
      <span role="status">{rows.length} {senior?"featured ":""}{rows.length===1?"destination":"destinations"}</span>
    </div>
    {senior && <section className="surface pilgrimages">
      <h2>Spiritual journeys at a gentler pace</h2>
      <p>Choose one of {pilgrimages.length} pilgrimage cities to plan a slower trip with shorter walks and rest stops.</p>
      <div className="pilgrimage-grid">{pilgrimages.map(name=>
        <button className="secondary" key={name} aria-pressed={city===name} onClick={()=>openCity(name)}>{name}</button>)}</div>
      <small>Check step-free access and seating with each venue. The budget filter applies to the featured cards below.</small>
    </section>}
    {selected.length>0 && <ComparePlaces selected={selected} remove={p=>select(selected.filter(q=>q!==p))}/>}
    {!rows.length && !city && !senior && <p>No featured cards match. Enter a city above to explore it directly. <button className="back" onClick={()=>{set("All");limit("");search("");clear(reset+1);}}>Clear filters</button></p>}
    <div className="explore-grid">{rows.slice(0,count).map(p=><article className="surface" key={p[0]}>
      <div className="city-photo"><div className="city-frame"><img src={p[5]} alt="" loading="lazy"/></div><Save name={p[0]}/></div>
      <div className="city-title"><h2>{p[0]}</h2><span>{p[1]}</span></div>
      <small>{p[3]} · {money(p[4])} estimate</small><p>{p[6]}</p>
      <div className="city-actions"><button className="primary" onClick={()=>visit(p[0])}>Search <ArrowUpRight size={16}/></button>
        <button className="back" onClick={()=>startPlan("Plan two nights in "+p[0]+" for "+p[2].toLowerCase()+". I’m leaving from … on … and returning on …")}>Ask Mira</button>
        <button className="back" onClick={()=>openCity(p[0])}>Sights & tips</button>
      </div>
      <div className="city-actions city-save"><button className="back" onClick={()=>add({city:p[0],place:p[0]})}>Add to itinerary</button>
        <label><input type="checkbox" checked={selected.includes(p)} disabled={selected.length===2&&!selected.includes(p)} onChange={()=>select(selected.includes(p)?selected.filter(q=>q!==p):[...selected,p])}/> Compare</label>
      </div></article>)}</div>
    <div className="city-more">{count<rows.length && <button className="secondary" onClick={()=>setCount(count+12)}>Show {Math.min(12,rows.length-count)} more destinations</button>}
      <a className="back" href="/destinations/credits.txt" target="_blank" rel="noreferrer">Photography credits ↗</a></div>
  </section>;
}
