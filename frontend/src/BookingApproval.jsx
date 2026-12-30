import {useContext,useEffect,useRef,useState} from "react";
import {CheckCircle2, ArrowUpRight, Clock3, ArrowRight} from "lucide-react";
import {Tools} from "./toolsContext";
import {readTravelers} from "./travelerStore";
import {money,flightTime,nights} from "./travel";

export default function BookingApproval({user,plan,available,parts,busy,refresh,onReview}) {
  const {request}=useContext(Tools);
  const panel=useRef(null);
  const [chosen,setChosen]=useState([]);
  const [traveler,setTraveler]=useState({name:user.name || "",email:user.email});
  const [review,setReview]=useState(null);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [seconds,setSeconds]=useState(0);
  const [completed,setCompleted]=useState("");
  const saved=readTravelers(user.id);
  const selected=available.filter(i=>chosen.includes(i.requestId));
  const base={chatId:plan.chatId,proposalId:plan.proposal.id};
  useEffect(()=>{
    if(!review) return;
    panel.current?.scrollIntoView({block:"nearest"});
    const tick=()=>setSeconds(Math.max(0,Math.ceil((review.expires-Date.now())/1000)));
    tick();
    const id=setInterval(tick,1000);
    return ()=>clearInterval(id);
  },[review]);

  async function prepare(event) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const data=await request("/assistant/quote","POST",{...base,traveler,requestIds:selected.map(i=>i.requestId)});
      setReview(data);
    } catch(err){setError(err.message);refresh();}
    finally{setPending(false);}
  }
  async function commit() {
    setPending(true);
    setError("");
    try {
      const result=await request("/assistant/reserve","POST",{...base,approved:true,tripId:review.tripId,total:review.total});
      setCompleted(result.tripId);
      setChosen([]);
      setReview(null);
      location.hash="trips/batch/"+result.tripId;
    } catch(err){
      setError(err.message+" Check My Trips before approving again.");
      setReview(null);
    } finally {setPending(false);refresh();}
  }
  const describe=item=>parts.find(([label])=>label===item.tripLeg)?.[1];
  async function discard() {
    setPending(true);
    try {
      await request("/assistant/quote/"+review.tripId,"DELETE",base);
      setReview(null);
      setError("");
    } catch(err){setError(err.message);}
    finally {setPending(false);}
  }
  const allSelected=selected.length===available.length;
  const items=review ? parts.flatMap(([leg])=>review.quotes.filter(item=>item.tripLeg===leg)) : available;
  const amount=review ? review.total : (selected.length?selected:available).reduce((sum,item)=>sum+item.expectedTotalInr,0);
  return <div className="agent-box" ref={panel}>
    {completed && <a className="back" href={"#trips/batch/"+completed}><CheckCircle2 size={18}/> View trip and payments →</a>}
    {items.length>0 && <form onSubmit={review ? e=>e.preventDefault() : prepare}>
      <fieldset className="approval" disabled={busy || pending} aria-label={review?"Review before booking":"Select reservations"}>
        <div className="approval-heading">
          <h3>{review?"Review your trip":"Reservations"}</h3>
          {review ? <span role="timer"><Clock3 size={15}/>{seconds ? Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0") : "Expired"}</span> :
            <button type="button" className="back" aria-label={allSelected?"Clear selection":"Select all available items"}
              onClick={()=>setChosen(allSelected?[]:available.map(i=>i.requestId))}>
              {allSelected?"Clear all":"Select all"}
            </button>}
        </div>
        <div className="reservation-list">
          {items.map(item=>{
            const offer=describe(item);
            const stay=item.itemType==="HOTEL";
            const count=stay && nights(offer.start,offer.end);
            const checked=chosen.includes(item.requestId);
            const label=stay?"hotel":item.tripLeg.toLowerCase()+" flight";
            const info=<span className="reservation-info">
              <strong>{stay ? offer.name : offer.route}</strong>
              <span>{stay ? "1 room · "+count+(count===1?" night":" nights") : item.tripLeg+" · "+offer.name}</span>
              {!stay && <span>{flightTime(offer.start)}</span>}
            </span>;
            return <div key={item.requestId} className="reservation-row" data-selected={checked}>
              {review ? info : <label>
                <input type="checkbox" checked={checked} onChange={event=>
                  setChosen(event.target.checked?[...chosen,item.requestId]:chosen.filter(id=>id!==item.requestId))}/>
                {info}
              </label>}
              <div className="reservation-price">
                <strong>{money(item.expectedTotalInr)}</strong>
                {!review && <button type="button" aria-label={"Review "+label} onClick={()=>onReview(offer)}>
                  Review <ArrowUpRight size={14}/>
                </button>}
              </div>
              {review && offer.total!==item.expectedTotalInr && <p role="alert">Price changed from {money(offer.total)} to {money(item.expectedTotalInr)}</p>}
            </div>;
          })}
        </div>
        <div className="selection-total">
          <span>{review?"Verified total":selected.length ? selected.length+" selected" : "Estimated total"}</span>
          <strong>{money(amount)}</strong>
        </div>
        {review ? <>
          <div className="review-contact"><strong>{review.traveler.name}</strong><span>{review.traveler.email}</span></div>
          <p>Approval saves these traveler details and holds your items for 15 minutes. Each test payment needs your authorization.</p>
          {!seconds && <p role="alert">Your quote expired. Return to selection to check prices again.</p>}
          <button type="button" className="primary" disabled={!seconds} onClick={commit}>{pending?"Reserving…":"Approve and reserve · "+money(review.total)}</button>
          <button type="button" className="back" onClick={discard}>Change selection or cancel</button>
        </> : <>
          <h3>Traveler details</h3>
          {saved.length>0 && <label className="contact">Saved travelers
            <select value={saved.findIndex(t=>t.name===traveler.name && t.email===traveler.email)}
              onChange={e=>setTraveler(saved[e.target.value] ?? {name:"",email:user.email})}>
              <option value="-1">Enter traveler details</option>{saved.map((t,i)=><option key={i} value={i}>{t.name} · {t.email}</option>)}
            </select></label>}
          <label className="contact">Traveler name<input required maxLength={100} placeholder="Full name" autoComplete="name" value={traveler.name} onChange={e=>setTraveler({...traveler,name:e.target.value})}/></label>
          <label className="contact">Contact email<input required type="email" maxLength={254} autoComplete="email" value={traveler.email} onChange={e=>setTraveler({...traveler,email:e.target.value})}/></label>
          <p>Confirmations go to your account email. You’ll approve the final prices before any items are held.</p>
          <button className="primary" disabled={!selected.length || !traveler.name.trim()}>{pending?"Checking availability…":"Check prices and review"}<ArrowRight size={17}/></button>
        </>}
      </fieldset>
    </form>}
    {error && <p role="alert">{error} <a className="back" href="#trips">My Trips →</a></p>}
  </div>;
}
