import {useRef, useState} from "react";
import {History, Trash2, Search, X, ChevronRight, CalendarDays, Plus} from "lucide-react";
import "./chatHistory.css";

const dateFormat = new Intl.DateTimeFormat("en-IN", {day:"numeric",month:"short",year:"numeric"});
const editedFormat = new Intl.DateTimeFormat("en-IN", {dateStyle:"medium",timeStyle:"short"});

function describe(item) {
  const [,route,date] = item.title.match(/^(.*) · (\d{4}-\d{2}-\d{2})$/) || [];
  const start = new Date(date+"T00:00:00");
  const edited = new Date(item.updated);
  return {
    ...item,
    route:route || item.title,
    departure:Number.isFinite(start.getTime()) ? dateFormat.format(start) : "",
    edited:Number.isFinite(edited.getTime()) ? editedFormat.format(edited) : ""
  };
}

export function ChatHistory({plans, current, busy, onSelect, onNew, onDelete}) {
  const dialog = useRef(null);
  const [removing,setRemoving] = useState(null);
  const [failure,setFailure] = useState("");
  const [notice,setNotice] = useState("");
  async function confirmDelete(){
    if(busy)return;
    setFailure("");
    try{
      await onDelete(removing.id);
      setNotice("Deleted "+removing.route+" from chat history and My Trips.");
      setRemoving(null);
      setQuery("");
    }catch(err){
      setFailure(err.name==="Error"?err.message:"Could not confirm deletion. Check your connection and retry.");
    }
  }
  const [query,setQuery] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = plans.map(describe).filter(item=>{
    const text = (item.title+" "+item.departure).toLowerCase();
    return terms.every(term=>text.includes(term));
  });
  return <div className="chat-actions">
    <button className="secondary" aria-haspopup="dialog" disabled={busy}
      onClick={()=>dialog.current.showModal()}><History size={17}/>Chat history</button>
    {current && <button className="primary" disabled={busy} onClick={onNew}><Plus size={17}/>New trip</button>}
    <dialog className="chat-history" ref={dialog} aria-labelledby="chat-heading"
      onCancel={e=>{if(busy)e.preventDefault();}}
      onClose={()=>{setQuery("");setRemoving(null);setFailure("");setNotice("");}}
      onClick={e=>{if(!busy && e.target===dialog.current)dialog.current.close();}}>
      <div className="history-body">
        <header>
          <h2 id="chat-heading">Chat history</h2>
          <button className="icon-btn" disabled={busy} aria-label="Close history" onClick={()=>dialog.current.close()}><X size={19}/></button>
        </header>
        {removing ? <div className="confirm-chat">
          <strong>Delete {removing.route}{removing.departure && " · "+removing.departure}?</strong>
          {removing.edited && <small>Updated {removing.edited}</small>}
          <p>This permanently deletes the chat and its saved itinerary from My Trips. Bookings, shared links and group expenses stay intact.</p>
          {failure && <p role="alert">{failure}</p>}
          <div className="chat-actions">
            <button className="secondary" disabled={busy} onClick={()=>{setFailure("");setRemoving(null);}}>Cancel</button>
            <button className="primary" disabled={busy} onClick={confirmDelete}>{busy?"Deleting…":"Delete chat"}</button>
          </div>
        </div> : <>
        {notice && <p className="history-notice" role="status">{notice}</p>}
        {plans.length>0 && <label className="history-search">
          <Search size={17}/>
          <input type="search" autoFocus aria-label="Search chat history" placeholder="Search by city or travel date"
            value={query} onChange={e=>setQuery(e.target.value)}/>
        </label>}
        <small role="status">{!plans.length ? "Your trips will appear here after Mira creates a plan." :
          !matches.length ? "No matching trips. Try a different city or date." :
          query.trim() ? matches.length+" matching "+(matches.length===1?"trip":"trips") : "Most recently updated"}</small>
        <div className="history-list">
          {matches.map(item=><div className="history-row" key={item.id}>
            <button className="history-open" aria-current={current===item.id ? "true" : undefined}
            onClick={()=>{dialog.current.close();onSelect(item.id);}}>
            <span>
              <strong>{item.route}</strong>
              {item.departure && <span className="history-date"><CalendarDays size={14}/>{item.departure}</span>}
              {item.edited && <small>Updated {item.edited}</small>}
            </span>
            {current===item.id ? <b>Open</b> : <ChevronRight size={18}/>}
            </button>
            <button className="history-remove" aria-label={"Delete chat for "+item.title} title="Delete chat"
              onClick={()=>{setNotice("");setRemoving(item);}}><Trash2 size={16}/></button>
          </div>)}
        </div>
        </>}
      </div>
    </dialog>
  </div>;
}
