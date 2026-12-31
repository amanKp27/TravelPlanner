import { useContext, useState } from "react";
import { Tools } from "./toolsContext";
import { readTicket } from "./ticket";

const empty={name:"",trip:"",date:"",end:"",suffix:"",category:"Flight"};
export default function Tickets(){
  const {entries,mutate,error}=useContext(Tools);
  const [draft,setDraft]=useState(empty);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const tickets=entries.filter(t=>t.kind==="ticket").sort((a,b)=>a.date.localeCompare(b.date));
  const field=name=>({value:draft[name],onChange:e=>setDraft({...draft,[name]:e.target.value})});
  async function importFile(event){
    const file=event.target.files[0];
    if(!file) return;
    event.target.value="";
    setBusy(true);
    setDraft(empty);
    try {
      if(file.size>250000 || !/\.(ics|txt)$/i.test(file.name)) throw new Error("Choose an ICS or TXT file under 250 KB.");
      setDraft(readTicket(await file.text()));
      setMessage("Review each field, including dates, before saving.");
    } catch(err){setMessage(err.message);}
    finally {setBusy(false);}
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await mutate("","POST",{kind:"ticket",...draft,end:draft.end || undefined});
      setDraft(empty);
      setMessage("Saved to My Trips.");
    } catch(err){setMessage(err.message);}
    finally {setBusy(false);}
  }
  async function remove(ticket) {
    if(!window.confirm("Remove this record from My Trips? Your provider booking will stay active.")) return;
    try {await mutate("/entries/"+ticket.id,"DELETE");setMessage("Record removed.");}
    catch(err){setMessage(err.message);}
  }
  return <section className="surface tickets">
    <h2>External reservations</h2>
    <p>Keep flights, trains and stays booked elsewhere here. These records are private and unverified. Manage changes with the seller.</p>
    {tickets.map(t=><article key={t.id} className="trip-tools">
      <div><small>{t.category} · {t.date}{t.end && " → "+t.end}</small>
        <h3>{t.name}</h3><p>{t.trip}{t.suffix && " · Ref ending "+t.suffix}</p></div>
      <button className="back" onClick={()=>remove(t)}>Remove record</button>
    </article>)}
    <details>
      <summary>Import or add a reservation</summary>
      <p>Choose a single calendar event (.ics) or a text confirmation (.txt) with labeled fields such as Flight, Route and Date (YYYY-MM-DD). You can also enter details manually. Only the reviewed fields are saved.</p>
      <input type="file" aria-label="Confirmation file" accept=".ics,.txt" disabled={busy} onChange={importFile}/>
      <form onSubmit={save}>
        <label>Type<select {...field("category")}><option>Flight</option><option>Hotel</option><option>Train</option></select></label>
        <label>Service or hotel<input required maxLength={120} {...field("name")}/></label>
        <label>Route or destination<input required maxLength={120} {...field("trip")}/></label>
        <label>Start date<input required type="date" {...field("date")}/></label>
        <label>End date (optional)<input type="date" min={draft.date} {...field("end")}/></label>
        <label>Last 4 of reference (optional)<input maxLength={4} pattern="[A-Za-z0-9]{1,4}" {...field("suffix")}/></label>
        <button className="primary" disabled={busy}>Save reservation record</button>
      </form>
    </details>
    <p role="status">{message || error}</p>
  </section>;
}
