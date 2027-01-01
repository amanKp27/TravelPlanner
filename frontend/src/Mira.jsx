import {useState} from "react";
import {TripRows} from "./TripRows";
import {CloudRain,MapPin} from "lucide-react";
import {money,nights} from "./travel";
import {Discovery} from "./Discovery";
import {SupplierOffers} from "./SupplierOffers";
import DayPlan from "./DayPlan";

const tabs=["Days","Flights","Stays","Budget","Map","Weather","Review"];
export function Budget({plan}){
  const {choice:c,inventory:t,presentation}=plan;
  const parts=[["Flights",Number(c.out?.amount||0)+Number(c.back?.amount||0)],["Rail allowance",c.railCost],["Hotel",c.hotel?.cost],["Daily spending",c.allowance]];
  const before=presentation?.previousTotal;
  return <section className="budget-view">
    <small className="kicker">{c.complete?"Estimated total":"Known costs only"}</small>
    <h2>{money(c.total)}</h2>
    {Number.isFinite(before) && c.complete && before!==c.total && <p>Previously {money(before)} · {money(Math.abs(before-c.total))} {before>c.total?"less":"more"}</p>}
    {parts.map(([label,value])=>value>0?<div key={label}><div className="trip-tools"><strong>{label}</strong><span>{money(value)}</span></div>
      <progress aria-label={label} max={c.total || 1} value={value}/></div>:null)}
    {t.budget>0 && <p>{money(Math.abs(t.budget-c.total))} {t.budget>=c.total?"remaining":"over budget"}</p>}
    {!c.complete && <p>Unpriced travel or accommodation is excluded.</p>}
    {!c.allowance && <p>Meals, activities and local transport are extra.</p>}
  </section>;
}
export function Mira({plan,send,busy,gatewayUrl,view,setView}){
  const {inventory:t,research:r,choice:c,schedule}=plan;
  const [day,setDay]=useState(()=>Math.max(0,schedule.findIndex(d=>d.date===plan.presentation?.day)));
  const [leg,setLeg]=useState("outbound");
  const flights=r[leg] || [];
  const hotelNights=nights(t.checkIn,t.checkOut);
  const hotels=r.hotels || [];
  const date=schedule[day];
  return <section className="surface mira-board">
    <div className="trip-tools"><div><small className="kicker">Mira · Trip planner</small><h2>{t.from} → {t.to}</h2></div>
      <button className="secondary" onClick={()=>setView("Budget")}>{money(c.total)} · {c.complete?"estimate":"partial"}</button></div>
    <div className="picks" aria-label="Plan views">{tabs.map(tab=><button key={tab} aria-pressed={view===tab} onClick={()=>setView(tab)}>{tab}</button>)}</div>
    <div className="mira-content" key={view}>
      {view==="Budget" && <Budget plan={plan}/>}
      {view==="Weather" && <><h3>Forecast for {t.to}</h3>
        {!r.weather.length && <p>No forecast for these dates yet. Refresh closer to departure.</p>}
        {r.weather.map(w=><div className="trip-tools" key={w.date}><CloudRain/><strong>{w.date}</strong><span>{w.low}–{w.high} °C</span><span>{w.rain!=null?w.rain+"% chance of rain":"Rain forecast unavailable"}</span></div>)}
        <a className="back" href="https://open-meteo.com" target="_blank" rel="noreferrer">Open-Meteo ↗</a></>}
      {view==="Map" && <Discovery gatewayUrl={gatewayUrl} destination={t.to} hotels={hotels} initialPlaces={r.places ?? []}/>}
      {view==="Days" && <><label>Choose day<select value={day} onChange={e=>setDay(Number(e.target.value))}>
        {schedule.map((d,i)=><option key={d.date} value={i}>Day {i+1} · {d.date}</option>)}</select></label>
        {date && <DayPlan day={date} index={day} destination={t.to} hotel={c.hotel} research={r} revise={send} busy={busy}/>}</>}
      {view==="Flights" && <><div className="picks">{["outbound","inbound"].map(l=><button key={l} aria-pressed={leg===l} onClick={()=>setLeg(l)}>{l==="outbound"?"Outbound":"Return"}</button>)}</div>
        <SupplierOffers key={leg} gatewayUrl={gatewayUrl} data={{mode:"serpapi",title:leg==="outbound"?t.to:t.from,criteria:{adults:t.adults,childAges:t.childAges?.join(',')},offers:flights}}/></>}
      {view==="Stays" && <><p>{hotelNights} {hotelNights===1?"night":"nights"} · {t.adults+(t.childAges?.length||0)} {t.adults===1&&!t.childAges?.length?"traveler":"travelers"} · choose a stay to revise the itinerary</p>
        {hotels[0]?.rooms>1 && <p>Estimates combine {hotels[0].rooms} separate room quotes. Confirm all rooms and prices together with the hotel.</p>}
        {!hotels.length && <p>{t.adults+(t.childAges?.length||0)>4?"No matching quotes for the whole group. Check room availability directly with a hotel.":"No priced stays available. Try refreshing prices."}</p>}
        <div className="stay-reel">{hotels.map(h=><article key={h.id}>
          {h.photo && <img loading="lazy" src={h.photo} alt="" onError={e=>{if(h.thumbnail && e.target.src!==h.thumbnail)e.target.src=h.thumbnail;else e.target.hidden=true;}}/>}
          <h3>{h.name}</h3><p>{money(Number(h.amount)*(h.nightly?hotelNights:1))} total {h.rating && " · "+h.rating+"/5"}</p>
          <button className="secondary" disabled={busy || h.id===c.hotel?.id} onClick={()=>send("Use "+h.name+" for this trip.",{stayId:h.id})}>{h.id===c.hotel?.id?"Selected":"Choose stay"}</button>
        </article>)}</div></>}
      {view==="Review" && <><h3>Review before booking</h3><p>{t.checkIn} → {t.checkOut} · {t.adults+(t.childAges?.length||0)} {t.adults===1&&!t.childAges?.length?"traveler":"travelers"}</p>
        <p>Confirm details and pay with each provider. Nothing is booked yet.</p>
        <TripRows choice={c}/>
        {c.byTrain && <a className="back" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Check IRCTC ↗</a>}
        <a className="back block" href="#trips">Import a confirmation in My Trips →</a></>}
    </div>
    <button className="back full-link" onClick={()=>document.getElementById("full-guide")?.scrollIntoView()}><MapPin size={16}/> Full itinerary & travel options ↓</button>
  </section>;
}
