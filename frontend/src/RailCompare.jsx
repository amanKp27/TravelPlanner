import { useState } from "react";
import { indianRail, running } from "./rail";
import { money, dateAfter } from "./travel";

export function Credit() {
  return <a className="back" href="https://loko.devh.in" target="_blank" rel="noreferrer">Train data by Loko</a>;
}

function Train({train,date}) {
  const [info,setInfo]=useState("");
  const [busy,setBusy]=useState(false);
  return <article className="offer">
    <div><h3>{train.id} · {train.name}</h3>
      <p>{train.from} {train.start} → {train.to} {train.end} · {train.duration}</p>
      {info && <p role="status">{info}</p>}
    </div>
    {date<=dateAfter(0) && <button className="secondary" disabled={busy} onClick={async()=>{
      setBusy(true);
      try {setInfo(await running(train,date));} catch {setInfo("Live position unavailable. Check with Indian Railways.");}
      finally {setBusy(false);}
    }}>Live status</button>}
  </article>;
}

export function RailPanel({rail,date,flight,adults=1}) {
  const [fare,setFare]=useState("");
  if(rail.hint) return <p>{rail.hint} <Credit/></p>;
  const fastest=rail.trains.filter(t=>t.minutes>0).sort((a,b)=>a.minutes-b.minutes)[0];
  return <section className="rail-panel">
    <div className="trip-tools"><h3>{rail.from} → {rail.to} · {date}</h3><Credit/></div>
    <p>Indian Railways schedules in IST, including nearby stations. Verify the boarding station, fare and seats on IRCTC.</p>
    <div className="travel-links"><a href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noreferrer">Check fares & book on IRCTC ↗</a></div>
    {!rail.trains.length && <p>No direct trains found. Try a nearby station or a different day.</p>}
    {flight && fastest && <div className="surface">
      <h3>One-way comparison · {adults} {Number(adults)===1?"adult":"adults"}</h3>
      <p>Lowest flight · {flight.name} · {money(flight.amount)} {flight.duration && " · "+flight.duration+" min"}</p>
      <p>Fastest train · {fastest.name} · {fastest.duration}</p>
      <label>Enter total train fare from IRCTC (₹)<input type="number" min="1" value={fare} onChange={e=>setFare(e.target.value)}/></label>
      {Number(fare)>0 && <strong>{Number(fare)===Number(flight.amount)?"Equal fares":
        (fare<Number(flight.amount)?"Train":"Flight")+" saves "+money(Math.abs(flight.amount-fare))} · excludes local transfers</strong>}
    </div>}
    {rail.trains.map(t=><Train key={t.id} train={t} date={date}/>)}
  </section>;
}

export function RailCompare(props) {
  return <Compare key={[props.origin,props.destination,props.date].join("|")} {...props}/>;
}

function Compare({origin,destination,date,flight,adults}) {
  const [rail,setRail]=useState(null);
  const [busy,setBusy]=useState(false);
  return <div className="surface">
    <button className="secondary" disabled={busy} onClick={async()=>{
      setBusy(true);
      try {setRail(await indianRail(origin,destination,date));}
      catch {setRail(false);}
      finally {setBusy(false);}
    }}>{busy?"Finding trains…":"Compare Indian trains · "+origin+" → "+destination+" · "+date}</button>
    {rail===false && <p role="status">No schedule available. Try the Trains tab with station codes.</p>}
    {rail && <RailPanel rail={rail} date={date} flight={flight} adults={adults}/>}
  </div>;
}
