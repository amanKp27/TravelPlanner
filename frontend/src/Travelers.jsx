import { useState, useEffect } from "react";
import { readTravelers } from "./travelerStore";

export default function Travelers({ user, gatewayUrl, token }) {
  const [list, setList] = useState(() => readTravelers(user.id));
  const [notice,setNotice] = useState("");
  const [preferences,setPreferences] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  useEffect(()=>{
    const controller = new AbortController();
    fetch(new URL("/assistant/plans",gatewayUrl),{headers:{Authorization:"Bearer "+token},signal:controller.signal})
      .then(async response=>{
        if(!response.ok) throw new Error();
        setPreferences((await response.json()).preferences ?? "");
      }).catch(()=>{if(!controller.signal.aborted) setMessage("Could not load preferences.");});
    return ()=>controller.abort();
  },[gatewayUrl,token]);
  async function savePreferences() {
    setBusy(true);
    try {
      const response = await fetch(new URL("/assistant/preferences",gatewayUrl),{
        method:"PUT",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
        body:JSON.stringify({details:preferences}), signal:AbortSignal.timeout(10000)
      });
      if(!response.ok) throw new Error();
      window.dispatchEvent(new CustomEvent("travel:preferences",{detail:preferences}));
      setMessage("Preferences saved.");
    } catch {setMessage("Could not save preferences. Try again.");}
    finally {setBusy(false);}
  }
  function update(next, message) {
    try {
      localStorage.setItem("travel.travelers."+user.id, JSON.stringify(next));
      setList(next);
      setNotice(message);
      return true;
    } catch { setNotice("Browser storage unavailable."); return false; }
  }
  return <>
    <section className="surface">
      <h2>Saved travelers</h2>
      <p>Saved on this browser for sandbox checkout. Avoid shared devices.</p>
      {list.map((t,i)=><div className="trip-tools" key={i}>
        <div><strong>{t.name}</strong><p>{t.email}</p></div>
        <button className="back" onClick={()=>update(list.filter((_,j)=>i!==j),"Traveler removed.")}>Remove</button>
      </div>)}
      <form className="brief" onSubmit={event=>{
        event.preventDefault();
        const form = event.currentTarget;
        const name = form.elements.fullName.value.trim();
        const email = form.elements.email.value.trim();
        if(!name || list.some(t=>t.name===name && t.email===email)) return setNotice("Enter a new traveler name.");
        if(update([...list,{name,email}],"Traveler saved.")) form.reset();
      }}>
        <label>Full name<input name="fullName" required maxLength={100}/></label>
        <label>Contact email<input name="email" type="email" required maxLength={254} defaultValue={user.email}/></label>
        <button className="primary">Save traveler</button>
      </form>
      <p role="status">{notice}</p>
    </section>
    <section className="surface travel-preferences">
      <h2>Travel preferences</h2>
      {preferences!==null && <><label>What should the planner remember?
        <textarea rows={3} disabled={busy} maxLength={600} value={preferences} onChange={e=>{setPreferences(e.target.value);setMessage("");}}/>
      </label><button className="secondary" disabled={busy} onClick={savePreferences}>Save preferences</button></>}
      <p role="status">{message}</p>
    </section>
  </>;
}