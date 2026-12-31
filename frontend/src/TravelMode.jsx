import {cover} from "./places";
import {dateAfter,money,nights} from "./travel";
import {Tools} from "./toolsContext";
import {useContext, useEffect, useState } from "react";
import { ArrowUpRight, Compass, FlaskConical } from "lucide-react";
import { api } from "./toolsContext";
import "./travelMode.css";

export function TravelMode({demo, change}) {
  return <div className="travel-mode" role="group" aria-label="Travel mode">
    <button type="button" aria-pressed={!demo} onClick={()=>change(false)}><Compass size={15}/>Live</button>
    <button type="button" aria-pressed={demo} onClick={()=>change(true)}><FlaskConical size={15}/>Demo Mode</button>
  </div>;
}

export function LiveTrips({token,gatewayUrl,open}) {
  const [plans,setPlans]=useState(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    api(gatewayUrl,token,"/assistant/plans").then(data=>{
      if(active)setPlans(data.plans);
    }).catch(err=>{if(active)setError(err.message);});
    return ()=>{active=false;};
  },[gatewayUrl,token]);
  const {entries}=useContext(Tools);
  const tickets=entries.filter(e=>e.kind==="ticket");
  const upcoming=tickets.filter(t=>t.date>=dateAfter(0)).sort((a,b)=>a.date.localeCompare(b.date));
  const past=[...new Set(tickets.filter(t=>(t.end||t.date)<dateAfter(0)).map(t=>t.trip))];
  const total=entries.filter(e=>e.kind==="expense").reduce((n,e)=>n+e.amount,0);
  const [preview,setPreview]=useState(null);
  const [issue,message]=useState("");
  async function peek(id){
    message("");setPreview(null);
    try{setPreview(await api(gatewayUrl,token,"/assistant/plans/"+id));}
    catch(err){message(err.message);}
  }
  return <>
    {upcoming.length>0 && <div className="next-trip" style={{backgroundImage:"linear-gradient(90deg,#18172edb,transparent),url("+cover(upcoming[0].trip)+")"}}>
      <small>Next reservation · {upcoming[0].date}</small><h2>{upcoming[0].trip}</h2>
      <strong>{upcoming[0].date===dateAfter(0)?"Today":"In "+nights(dateAfter(0),upcoming[0].date)+" days"} · {upcoming[0].name}</strong>
    </div>}
    <div className="stat-grid">
      <div>Saved plans<strong>{plans?.length ?? "…"}</strong></div>
      <div>Upcoming records<strong>{upcoming.length}</strong></div>
      <div>Past destinations<strong>{past.length}</strong></div>
      <a href="#expenses">Logged expenses ↗<strong>{money(total)}</strong></a>
    </div>
    {past.length>0 && <p>From past reservations · {past.join(" · ")}</p>}
    <section className="surface live-trips">
    <h2>Saved itineraries</h2>
    <p>Check your provider’s confirmation for tickets and reservations made on other websites.</p>
    {error ? <p role="alert">{error}</p> : !plans ? <p role="status">Loading your trips…</p> :
      plans.length ? plans.map(plan=><article key={plan.id} className="plan-row">
        <img alt="" loading="lazy" src={cover(plan.title.split("→").at(-1))}/>
        <button className="saved-plan" onClick={()=>open(plan.id)}>{plan.title}<ArrowUpRight size={18}/></button>
        <button className="back" onClick={()=>preview?.id===plan.id?setPreview(null):peek(plan.id)}>{preview?.id===plan.id?"Close":"Preview"}</button>
        {preview?.id===plan.id && <div className="plan-preview">{preview.schedule.map((day,i)=><details key={day.date}>
          <summary>Day {i+1} · {day.date}</summary>{day.stops.map(s=><p key={s.time+s.place}>{s.time} · {s.place}</p>)}</details>)}</div>}
      </article>) : <p>Your first itinerary will appear here.</p>}
    {issue && <p role="alert">{issue}</p>}
    <button className="primary" onClick={()=>open(null)}>Plan a new trip</button>
  </section></>;
}

export function DemoGate({enter}) {
  return <section className="page narrow"><div className="surface live-trips">
    <h1>Demo reservation</h1>
    <p>This link opens a simulated booking. You can try checkout without buying a ticket or reserving a real room.</p>
    <button className="primary" onClick={enter}>Enter Demo Mode</button>
    <a className="back" href="#search">Return to search</a>
  </div></section>;
}
