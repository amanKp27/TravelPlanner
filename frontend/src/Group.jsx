import DayPlan from "./DayPlan";
import {useContext,useState,useEffect,useCallback} from "react";
import {Tools,root} from "./toolsContext";

export function SharePlan({plan}) {
  const {shares,mutate}=useContext(Tools);
  const share=shares.find(s=>s.plan===plan.id);
  const link=share && location.href.split("#")[0]+"#group/"+share.code;
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  async function publish(method){
    setBusy(true);
    try{
      await mutate("/shares/"+plan.id,method,{revision:plan.revision});
      setNotice(method==="DELETE"?"Link and group suggestions removed.":"The latest itinerary is shared.");
    }catch(err){setNotice(err.message);}
    finally{setBusy(false);}
  }
  return <details className="surface sharing" open={!!share || !!notice}>
    <summary>Share itinerary & plan together</summary>
    <p>Anyone with the link can see the route, dates, selected transport, hotel and daily activities below. Review the notes for personal details first. Chat, payment details and expenses stay private.</p>
    <div className="travel-links">
      <button className="primary" disabled={busy} onClick={()=>publish("PUT")}>{share?"Update shared version":"Create share link"}</button>
      {share && <><a className="secondary" href={link}>Group board</a>
        <button className="back" onClick={async()=>{try{await navigator.clipboard.writeText(link);setNotice("Link copied.");}catch{setNotice("Select and copy the link below.");}}}>Copy link</button>
        <button className="back" disabled={busy} onClick={()=>{if(confirm("Disable this link and delete its group suggestions?"))publish("DELETE");}}>Revoke link</button></>}
    </div>
    {share && <input aria-label="Share link" readOnly value={link} onFocus={e=>e.target.select()}/>}
    <p role="status">{notice}</p>
  </details>;
}

export function Group({code}) {
  const {request,token,signIn}=useContext(Tools);
  const path=root+"/group/"+encodeURIComponent(code);
  const [plan,setPlan]=useState(null);
  const [ideas,setIdeas]=useState([]);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const load=useCallback(async()=>{
    try{
      setPlan(await request(path));
      if(token)setIdeas(await request(path+"/ideas"));
      setError("");
    }catch(err){setError(err.message);setPlan(null);}
  },[request,path,token]);
  useEffect(()=>{ load(); },[load]);
  async function change(suffix,method,body){
    setBusy(true);
    try{await request(path+"/ideas"+suffix,method,body);await load();return true;}
    catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return <div className="page">
    {error && <p role="alert">{error}</p>}
    {!plan && !error && <p role="status">Loading itinerary…</p>}
    {plan && <><h1>{plan.from} → {plan.to}</h1>
      <p>{plan.checkIn} to {plan.checkOut} · Shared itinerary · Check current availability before booking</p>
      <div className="planner-layout">
        <section>
          <div className="surface"><h2>Travel & stay</h2>
            {plan.train && <p>Travel by train</p>}
            {plan.flights.map((f,i)=><p key={i}>{f.number} · {f.origin} {f.departure} → {f.destination} {f.arrival}</p>)}
            {plan.hotel && <p>Stay at {plan.hotel}</p>}
          </div>
          {plan.schedule.map((day,index)=><DayPlan key={day.date} day={day} index={index} destination={plan.to}/>)}
        </section>
        <aside className="surface itinerary">
          <div className="trip-tools"><h2>Group ideas</h2><button className="back" onClick={load}>Refresh</button></div>
          {!token?<button className="primary" onClick={()=>signIn("group/"+code)}>Sign in to suggest and vote</button>:<>
            <p>Everyone signed in with this link can suggest changes and vote. The organizer updates the itinerary.</p>
            <form className="brief" onSubmit={async event=>{
              event.preventDefault();
              const form=event.currentTarget;
              if(await change("","POST",Object.fromEntries(new FormData(form))))form.reset();
            }}>
              <label className="span-all">Display name<input name="alias" required maxLength={120}/></label>
              <label className="span-all">Suggestion<input name="idea" required maxLength={400} placeholder="Try the sunset cruise on day two"/></label>
              <button disabled={busy} className="primary span-all">Add idea</button>
            </form>
            {ideas.map(i=><div className="leg" key={i.id}><strong>{i.alias}</strong><p>{i.idea}</p>
              <div className="trip-tools"><button className="secondary" aria-pressed={!!i.voted} disabled={busy} onClick={()=>change("/"+i.id,"PUT",{vote:!i.voted})}>{i.voted?"Undo vote":"Vote"} · {i.votes}</button>
              {!!i.removable && <button className="back" disabled={busy} onClick={()=>change("/"+i.id,"DELETE")}>Remove</button>}</div>
            </div>)}
          </>}
        </aside>
      </div>
    </>}
  </div>;
}