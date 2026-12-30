import { useEffect, useState } from "react";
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
  return <section className="surface live-trips">
    <h2>Saved itineraries</h2>
    <p>Check your provider’s confirmation for tickets and reservations made on other websites.</p>
    {error ? <p role="alert">{error}</p> : !plans ? <p role="status">Loading your trips…</p> :
      plans.length ? plans.map(plan=><button key={plan.id} className="saved-plan" onClick={()=>open(plan.id)}>
        {plan.title}<ArrowUpRight size={18}/></button>) : <p>Your first itinerary will appear here.</p>}
    <button className="primary" onClick={()=>open(null)}>Plan a new trip</button>
  </section>;
}

export function DemoGate({enter}) {
  return <section className="page narrow"><div className="surface live-trips">
    <h1>Demo reservation</h1>
    <p>This link opens a simulated booking. You can try checkout without buying a ticket or reserving a real room.</p>
    <button className="primary" onClick={enter}>Enter Demo Mode</button>
    <a className="back" href="#search">Return to search</a>
  </div></section>;
}
