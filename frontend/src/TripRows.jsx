import {ArrowUpRight, BedDouble, PlaneLanding, PlaneTakeoff} from "lucide-react";
import {money} from "./travel";

function localTime(value){
  const [date,time]=value.split(/[ T]/);
  return new Date(date+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",timeZone:"UTC"})+" · "+time.slice(0,5);
}

export function TripRows({choice,expanded=false}){
  const rows=[["Outbound",choice.out,PlaneTakeoff],["Return",choice.back,PlaneLanding],["Stay",choice.hotel,BedDouble]];
  return <div className="trip-rows">
    {rows.map(([label,item,Icon])=>item && <article className="trip-row" key={label}>
      <div className="row-icon"><Icon size={19} aria-hidden="true"/></div>
      <div className="row-title"><small>{label}</small><strong>{item.name}</strong>{item.rooms>1 && <small>{item.rooms} rooms · combined estimate</small>}</div>
      <strong className="row-amount">{money(item.cost ?? item.amount)}</strong>
      {item.link && <a className="row-link" aria-label={"Check "+label.toLowerCase()+" with "+item.name}
        href={item.link} target="_blank" rel="noreferrer">Provider <ArrowUpRight size={15}/></a>}
      {expanded && <div className="row-info">
        {item.segments?.map((s,i)=><div className="flight-info" key={i}>
          <span>{s.number}</span><span>{s.origin} · {localTime(s.departure)}</span><span>→ {s.destination} · {localTime(s.arrival)}</span>
        </div>)}
        {label==="Stay" && <div className="stay-info">
          {item.photo && <img src={item.photo} loading="lazy" alt={item.name} onError={e=>{
            if(item.thumbnail && e.target.src!==item.thumbnail)e.target.src=item.thumbnail;
            else e.target.hidden=true;
          }}/>}
          <span>{item.rooms>1?"Confirm availability for all rooms":"1 room"} · Full stay{item.rating?" · "+item.rating+"/5 guest rating":""}</span>
        </div>}
      </div>}
    </article>)}
  </div>;
}
