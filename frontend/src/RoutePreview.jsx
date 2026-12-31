import { distance, optimize } from "./route";
import { useState } from "react";
export function RoutePreview({points}) {
  if(points.length<2 || points.length>11) return null;
  const best=optimize(points);
  const coords=best.map(p=>p.coordinates.join(","));
  const query=new URLSearchParams({api:"1",origin:coords[0],destination:coords.at(-1)});
  if(coords.length>2) query.set("waypoints",coords.slice(1,-1).join("|"));
  const saved=distance(points)-distance(best);
  return <div className="route-preview">
    <strong>{best.map(p=>p.name || p.place).join(" → ")}</strong>
    <p>{distance(best).toFixed(1)} km straight-line estimate{saved>0.05 && " · "+saved.toFixed(1)+" km shorter"}. First and last stops stay fixed. Check roads and opening times before leaving.</p>
    <a className="back" href={"https://www.google.com/maps/dir/?"+query} target="_blank" rel="noreferrer">Open route in Google Maps ↗</a>
  </div>;
}
export function RouteBuilder({points}) {
  const [selected,setSelected]=useState([]);
  const picks=selected.filter(p=>points.includes(p));
  return <details className="surface route-builder">
    <summary>Plan a shorter sightseeing route</summary>
    <p>Pick 2–5 stops in travel order. The preview can rearrange the middle stops.</p>
    <div className="trip-tools">{points.map(p=><button key={p.id} className={picks.includes(p)?"primary":"secondary"}
      aria-pressed={picks.includes(p)} disabled={picks.length===5 && !picks.includes(p)}
      onClick={()=>setSelected(picks.includes(p)?picks.filter(s=>s!==p):[...picks,p])}>{p.name}</button>)}</div>
    <RoutePreview points={picks}/>
  </details>;
}
