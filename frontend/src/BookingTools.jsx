import {useContext,useEffect,useState} from "react";
import {money,dateAfter} from "./travel";
import {Tools} from "./toolsContext";

export function Hold({booking,refresh}) {
  const [now,setNow]=useState(Date.now);
  const until=Date.parse(booking.holdUntil);
  useEffect(()=>{
    if(!until || booking.status!=="PENDING") return;
    const id=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(id);
  },[until,booking.status]);
  const left=Math.max(0,Math.ceil((until-now)/1000));
  useEffect(()=>{
    if(!until || left || booking.status!=="PENDING") return;
    const id=setTimeout(refresh,16000);
    return ()=>clearTimeout(id);
  },[until,left,refresh,booking.status]);
  if(booking.cancelReason==="EXPIRED") return <p>Hold expired · inventory released</p>;
  if(!until || booking.status!=="PENDING") return null;
  return <p className="hold">{left?"Held for "+Math.floor(left/60)+":"+String(left%60).padStart(2,"0"):"Hold expired · refresh for the latest status"}</p>;
}

export function Cancellation({booking:b,refresh}) {
  const {request}=useContext(Tools);
  const [confirming,setConfirming]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const paid=b.status==="CONFIRMED";
  if(b.status==="CANCELLED") return b.refunds?.map((r,i)=><p key={r.reference || i}>
    Test refund · {r.state}{r.reference && " · "+r.reference}
    {["FAILED","REVIEW"].includes(r.state) && " · Contact support with the booking ID."}
  </p>);
  if(paid && !(b.flight ? Date.parse(b.flight.departureTime)>Date.now() : b.checkIn?.slice(0,10)>dateAfter(0)))return null;
  async function cancel(){
    setBusy(true);
    try{await request("/bookings/"+b.id+"/cancel","POST",{});setConfirming(false);refresh();}
    catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return confirming?<div className="cancel-box">
    <p>Release this reservation? {paid?"A full test refund of "+money(b.totalPriceInr)+" will be requested.":"Any later captured test payment will be queued for refund."}</p>
    <button disabled={busy} className="secondary" onClick={cancel}>Yes, cancel booking</button>
    <button disabled={busy} className="back" onClick={()=>setConfirming(false)}>Keep booking</button>
    {error && <p role="alert">{error}</p>}
  </div>:<button className="back" onClick={()=>setConfirming(true)}>Cancel booking</button>;
}

export function Analytics() {
  const {request}=useContext(Tools);
  const [rows,setRows]=useState([]);
  const [days,setDays]=useState("30");
  const [error,setError]=useState("");
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    request("/bookings/analytics").then(data=>{setRows(data.rows);setError("");}).catch(e=>setError(e.message));
  },[request,revision]);
  if(error)return <p role="alert">{error}</p>;
  const visible=rows.filter(r=>!days || r.day.slice(0,10)>=dateAfter(1-Number(days)));
  const sum=(key,status)=>visible.filter(r=>!status || r.status===status).reduce((s,r)=>s+r[key],0);
  const byDay=new Map();
  for(const r of visible) {
    const key=r.day.slice(0,10);
    byDay.set(key,(byDay.get(key)??0)+r.gross-r.refunded);
  }
  const max=Math.max(1,...byDay.values());
  const metrics={"Total bookings":sum("count"),Confirmed:sum("count","CONFIRMED"),Pending:sum("count","PENDING"),Cancelled:sum("count","CANCELLED"),
    Captured:money(sum("gross")),Refunded:money(sum("refunded")),"Unsettled refunds":money(sum("outstanding")),"Net received":money(sum("gross")-sum("refunded"))};
  return <section className="surface">
    <div className="trip-tools"><h2>Sandbox analytics</h2><select aria-label="Booking period" value={days} onChange={e=>setDays(e.target.value)}>
      <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="">All time</option>
    </select><button className="secondary" onClick={()=>setRevision(x=>x+1)}>Refresh</button></div>
    <div className="metrics">{Object.entries(metrics).map(([key,value])=><div key={key}>{key}<strong>{value}</strong></div>)}</div>
    <h3>Net receipts by booking date</h3>
    <p>Test payments only. Net receipts subtract processed refunds. External provider purchases are excluded.</p>
    {[...byDay].map(([date,value])=><div key={date} className="chart-row"><span>{date}</span><progress max={max} value={value}/><strong>{money(value)}</strong></div>)}
  </section>;
}