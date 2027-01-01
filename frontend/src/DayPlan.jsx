import {DayTips} from "./Community";
import {useRef,useState} from "react";
import {
  ArrowUpRight, BedDouble, Camera, CarFront, ChevronDown, Clock3, CloudRain,
  Coffee, MapPin, Plane, PlaneLanding, PlaneTakeoff, Route, ShoppingBag,
  Thermometer, TrainFront, Trees, Utensils, Waves, X
} from "lucide-react";
import { RoutePreview } from "./RoutePreview";
import {stopDetails} from "./stopDetails";
import "./dayPlan.css";

const calendar=new Intl.DateTimeFormat("en-GB",{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"});
const icons={
  Flight:Plane, Departure:PlaneTakeoff, Boarding:Plane, Transit:Plane, Arrival:PlaneLanding,
  Rail:TrainFront, Transfer:CarFront, Stay:BedDouble, Dining:Utensils, Café:Coffee,
  Shopping:ShoppingBag, Market:ShoppingBag, Nature:Trees, Outdoors:Trees,
  Waterfront:Waves, Beach:Waves, Aquarium:Waves
};

function Thumbnail({stop}) {
  const dialog=useRef(null);
  const [failed,setFailed]=useState(null);
  const local="/stops/"+stop.asset+".jpg";
  const exact=stop.photo && stop.photo!==failed && failed!==local;
  if(failed===local) return <div className="stop-image"><MapPin aria-hidden="true"/></div>;
  const src=exact?stop.photo:local;
  const caption=exact?"Venue photo":"Illustrative photo · "+stop.category;
  return <div className="stop-image">
    <img width="128" height="96" loading="lazy" decoding="async" src={src}
      referrerPolicy="no-referrer" alt="" onError={()=>setFailed(src)}/>
    <button type="button" aria-label={"Enlarge photo for "+stop.place} title={caption} onClick={()=>dialog.current.showModal()}/>
    <dialog className="photo-preview" aria-label={stop.place} ref={dialog}>
      <button type="button" aria-label="Close photo" onClick={()=>dialog.current.close()}><X size={20}/></button>
      <img loading="lazy" src={src} referrerPolicy="no-referrer" alt={caption}/>
      <footer><strong>{stop.place}</strong>{caption}</footer>
    </dialog>
  </div>;
}

function Activity({stop,onTips}) {
  const Icon=icons[stop.category] ?? Camera;
  return <li className="activity">
    <time dateTime={stop.time}>{stop.time}</time>
    <span className="activity-marker" data-category={stop.category} aria-hidden="true"><Icon size={17}/></span>
    <Thumbnail stop={stop}/>
    <div className="activity-copy">
      <span className="activity-category">{stop.category}</span>
      <h4><a href={stop.mapUrl} target="_blank" rel="noreferrer">{stop.place} <ArrowUpRight size={16}/></a></h4>
      <p>{stop.notes}</p>
      {onTips && <button className="back activity-tips" onClick={()=>onTips(stop.place)} aria-label={"Tips and reviews for "+stop.place}>Tips & reviews</button>}
      {stop.hours && <span className="listed-hours"><Clock3 size={14}/>Listed hours · {stop.hours}</span>}
    </div>
    <a className="activity-info" href={stop.infoUrl} target="_blank" rel="noreferrer"
      aria-label={stop.info+" for "+stop.place}>{stop.info}<ArrowUpRight size={14}/></a>
  </li>;
}

export default function DayPlan({day,index,destination,research,hotel,revise,busy}) {
  const {date,stops}=day;
  const panel=useRef(null);
  const [chosen,choose]=useState("");
  function openTips(place){
    choose(place);
    if(!panel.current)return;
    panel.current.open=true;
    panel.current.querySelector("summary").focus({preventScroll:true});
    panel.current.scrollIntoView({block:"start"});
  }
  const forecast=research?.weather?.find(w=>w.date===date);
  const activities=stops.map(stop=>stopDetails(stop,destination,date,research,hotel));
  const mapped=activities.filter(s=>s.coordinates);
  const locations=activities.map(s=>s.query);
  const directions=new URLSearchParams({api:"1",origin:locations[0],destination:locations.at(-1)});
  if(locations.length>2) directions.set("waypoints",locations.slice(1,-1).join("|"));
  const number=index+1;
  return <article className="surface day-plan">
    <header className="day-heading">
      <h3><span>Day {number}</span><time dateTime={date}>{calendar.format(new Date(date))} {date.slice(0,4)}</time></h3>
      <div className="day-meta">
        <span>{stops.length} {stops.length===1?"stop":"stops"}</span>
        {forecast && <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" title="Weather by Open-Meteo">
          <span><Thermometer size={15}/>{forecast.low}–{forecast.high} °C</span>
          {forecast.rain!=null && <span><CloudRain size={16}/>{forecast.rain}% chance of rain</span>}
          <span className="weather-credit">Open-Meteo</span>
        </a>}
      </div>
      {locations.length>1 && <a className="day-route" href={"https://www.google.com/maps/dir/?"+directions}
        target="_blank" rel="noreferrer" aria-label={"View the day’s route and travel times for day "+number}>
        <Route size={17}/>View route<ArrowUpRight size={15}/>
      </a>}
    </header>
    {mapped.length>=2 && mapped.length<=11 && <details className="route-builder">
      <summary>Route preview · {mapped.length} mapped stops</summary>
      <p>Only mapped stops are included. This preview leaves your schedule unchanged.</p>
      <RoutePreview points={mapped}/>
    </details>}
    <ol className="activity-list">{activities.map((stop,i)=>
      <Activity key={stop.time+stop.place+i} stop={stop} onTips={destination?openTips:null}/>)}</ol>
    {destination && <DayTips city={destination} panel={panel} chosen={chosen} choose={choose} stops={activities} places={research?.places} key={date+destination}/>}
    {revise && <details className="edit-day">
      <summary>Change day {number}<ChevronDown size={16}/></summary>
      <form className="day-change" onSubmit={event=>{
        event.preventDefault();
        const request=event.currentTarget.elements.request.value.trim();
        if(request) revise(request,{day:date});
      }}>
        <input aria-label={"Changes for day "+number} name="request" required maxLength={1200} placeholder="Swap the afternoon for a heritage walk"/>
        <button disabled={busy} className="secondary">Revise day {number}</button>
      </form>
    </details>}
  </article>;
}
