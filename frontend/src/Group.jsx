import {Check,Link2,FileDown,CalendarDays,UsersRound,ArrowUpRight,RefreshCw,ShieldCheck,ChevronDown,Unlink} from "lucide-react";
import {Ledger} from "./Ledger";
import {guidePdf} from "./pdf";
import DayPlan from "./DayPlan";
import {useContext,useState,useEffect,useCallback} from "react";
import {Tools,root} from "./toolsContext";

function InviteButton({link}){
  const [state,change]=useState("idle");
  useEffect(()=>{
    if(state!=="copied")return;
    const timeout=setTimeout(()=>change("idle"),3000);
    return ()=>clearTimeout(timeout);
  },[state]);
  async function copy(){
    try{
      await navigator.clipboard.writeText(link);
      change("copied");
    }catch{change("manual");}
  }
  return <div className="invite-control">
    <button className="secondary" type="button" onClick={copy} aria-live="polite">
      {state==="copied"?<><Check size={17}/>Link copied</>:<><Link2 size={17}/>Copy invite link</>}
    </button>
    {state==="manual" && <div className="invite-fallback">
      <label>Copy the invite manually<input autoFocus readOnly value={link} onFocus={e=>e.target.select()}/></label>
      <button className="back" onClick={()=>change("idle")}>Close</button>
    </div>}
  </div>;
}

const dateLabel=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const formatDay=date=>dateLabel.format(new Date(date));

export function SharePlan({plan}) {
  const {shares,mutate}=useContext(Tools);
  const share=shares.find(s=>s.plan===plan.id);
  const link=share && location.href.split("#")[0]+"#group/"+share.code;
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [expanded,expand]=useState(false);
  useEffect(()=>{
    if(!notice || notice.error)return;
    const timer=setTimeout(()=>setNotice(""),4000);
    return ()=>clearTimeout(timer);
  },[notice]);
  async function publish(method){
    setNotice("");
    setBusy(true);
    try{
      await mutate("/shares/"+plan.id,method,{revision:plan.revision});
      expand(false);
      setNotice({text:method==="DELETE"?"Invite revoked. Group suggestions and expenses deleted.":share?"Shared itinerary updated.":"Invite link created."});
    }catch(err){setNotice({error:true,text:err.message});}
    finally{setBusy(false);}
  }
  return <section className="surface sharing" aria-label="Itinerary sharing">
    <div className="share-header">
      <div className="share-intro">
        <span className="share-icon"><UsersRound size={23}/></span>
        <div>
          <div className="share-title"><h3>Plan together</h3>
            <span>{share?"Link active":"Private"}</span>
          </div>
          <p>{share?"Anyone with the link can view this itinerary. Sign in to join the board.":"Invite friends to view your itinerary, vote on ideas and split bills."}</p>
        </div>
      </div>
      <div className="share-actions">
        {share?<><InviteButton link={link}/><a className="primary" href={link}>Group board <ArrowUpRight size={17}/></a></>:
          <button className="primary" disabled={busy} onClick={()=>publish("PUT")}><Link2 size={17}/>Create share link</button>}
      </div>
    </div>
    <div className="share-controls">
      <button className="share-toggle" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
        <ShieldCheck size={16}/>{share?"Manage access":"What gets shared?"}<ChevronDown size={15}/>
      </button>
      {share && <button disabled={busy} onClick={()=>publish("PUT")}><RefreshCw size={15}/>Update shared version</button>}
    </div>
    {expanded && <div className="share-access">
      <div><strong>Visible with the link</strong>
        <p>Route, dates, transport, stay and daily activities. Check your notes for personal details before sharing.</p>
        <p>Anyone signed in with the link can join and see group expenses.</p>
      </div>
      <div><strong>Only you can see</strong>
        <p>Your chat, booking payments and personal expenses.</p>
        {share && <p>Use “Update shared version” to share itinerary edits with the same link.</p>}
      </div>
      {share && <div className="share-revoke">
        <p>Revoking the link permanently deletes group suggestions and shared expenses.</p>
        <button disabled={busy} onClick={()=>{if(confirm("Disable this link and delete all suggestions and group expenses?"))publish("DELETE");}}><Unlink size={15}/>Revoke link</button>
      </div>}
    </div>}
    {notice && <div className="share-notice" role={notice.error?"alert":"status"}>{!notice.error&&<Check size={16}/>}{notice.text}</div>}
  </section>;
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
    {plan && <>
      <div className="group-intro">
        <div>
          <small className="kicker">{plan.schedule?"Shared itinerary":"Group board"}</small>
          <h1>{plan.title||plan.from+" → "+plan.to}</h1>
          {plan.checkIn && plan.checkOut && <p><CalendarDays size={17}/>{formatDay(plan.checkIn)} – {formatDay(plan.checkOut)}</p>}
        </div>
        <div className="group-invite">
          <div><InviteButton link={location.href}/>
            {plan.schedule && <button className="secondary" onClick={()=>guidePdf(plan)}><FileDown size={17}/>Itinerary PDF</button>}
          </div>
          <small>Share the invite only with your group.</small>
        </div>
      </div>
      {token ? <Ledger key={code} path={path+"/ledger"}/> : <button className="primary" onClick={()=>signIn("group/"+code)}>Sign in to split expenses</button>}
      <div className={plan.schedule?"planner-layout":""}>
        {plan.schedule && <section>
          <div className="surface"><h2>Travel & stay</h2>
            <p>Check current availability before booking.</p>
            {plan.train && <p>Travel by train</p>}
            {plan.flights.map((f,i)=><p key={i}>{f.number} · {f.origin} {f.departure} → {f.destination} {f.arrival}</p>)}
            {plan.hotel && <p>Stay at {plan.hotel}</p>}
          </div>
          {plan.schedule.map((day,index)=><DayPlan key={day.date} day={day} index={index} destination={plan.to}/>)}
        </section>}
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