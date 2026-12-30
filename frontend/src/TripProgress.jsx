import {useContext,useState} from "react";
import { PlaneTakeoff, PlaneLanding, BedDouble, CheckCircle2 } from "lucide-react";
import {Tools} from "./toolsContext";
import {money} from "./travel";

const icons={Outbound:PlaneTakeoff,Stay:BedDouble,Return:PlaneLanding};
const amount=rows=>money(rows.reduce((sum,row)=>sum+row.totalPriceInr,0));

export default function TripProgress({rows,refresh}) {
  const {request}=useContext(Tools);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const confirmed=rows.filter(r=>r.status==="CONFIRMED");
  const pending=rows.filter(r=>r.status==="PENDING" && r.paymentStatus!=="SUCCEEDED");
  const processing=rows.filter(r=>r.status==="PENDING" && r.paymentStatus==="SUCCEEDED");
  const closed=rows.filter(r=>r.status==="CANCELLED");
  const all=confirmed.length===rows.length;
  async function release(){
    setBusy(true);
    try {
      const result=await request("/bookings/trips/"+rows[0].tripId+"/release","POST",{});
      setMessage(result.released+" pending reservation(s) released.");
      setConfirm(false);
    } catch(err) {setMessage(err.message);}
    finally {setBusy(false);refresh();}
  }
  return <section className="surface trip-progress">
    <div className="trip-tools">
      <h2>{all?"Trip confirmed":pending.length?"Complete your booking":processing.length?"Confirming payment":confirmed.length?"Partially confirmed":"Reservations closed"}</h2>
      <strong>{confirmed.length} of {rows.length} confirmed</strong>
    </div>
    <p>Sandbox · {rows[0].travelerName} · {rows[0].travelerEmail}</p>
    <div className="agent-steps">
      {rows.map(b=>{
        const Icon=b.status==="CONFIRMED"?CheckCircle2:icons[b.tripLeg];
        return <div key={b.id} data-status={b.status}>
          <Icon size={22}/><strong>{b.tripLeg}</strong>
          <span>{b.cancelReason==="EXPIRED"?"Expired":processing.includes(b)?"Confirming":b.status==="PENDING"?"Awaiting payment":b.status==="CANCELLED"?"Cancelled":"Confirmed"}</span>
          <strong>{money(b.totalPriceInr)}</strong>
        </div>;
      })}
    </div>
    <div className="trip-tools"><strong>Confirmed · {amount(confirmed)}</strong><strong>Pending · {amount(pending)}</strong></div>
    {!!processing.length && <p>Payment received · {amount(processing)} awaiting confirmation. Do not pay again.</p>}
    {!!pending.length && <>
      <p>Approve each payment separately in Razorpay Test Mode. If checkout closes, resume here before the hold expires. Paid reservations remain confirmed.</p>
      {confirm?<div className="cancel-box">
        <p>Release all {pending.length} unpaid holds? A later captured payment on a released hold will be queued for a test refund.</p>
        <button className="secondary" disabled={busy} onClick={release}>Yes, release holds</button>
        <button className="back" disabled={busy} onClick={()=>setConfirm(false)}>Keep holds</button>
      </div>:<button className="back" onClick={()=>setConfirm(true)}>Release remaining holds</button>}
    </>}
    {!!closed.length && <p>Cancelled or expired items require a new quote. <a className="back" href="#planner">Return to planner →</a></p>}
    {all && <p>Download your individual sandbox confirmations below. No real tickets have been issued.</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
