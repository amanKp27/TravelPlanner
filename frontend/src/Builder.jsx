import {useState,useRef,useEffect} from "react";
import {CalendarDays,Download,MapPin,Plus,Pencil,Trash2,Compass,ImagePlus,Check} from "lucide-react";
import {dateAfter} from "./travel";
import {guidePdf} from "./pdf";
import {CityField} from "./Fields";
import {thumbnail} from "./thumbnail";
import "./builder.css";

const blank=()=>({id:crypto.randomUUID(),title:"My trip",start:dateAfter(7),days:[[]]});
const shortDate=new Intl.DateTimeFormat("en-GB",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"});
const sortStops=(a,b)=>a.time.localeCompare(b.time);
const scrollTo=id=>requestAnimationFrame(()=>document.getElementById(id)?.scrollIntoView({block:"nearest"}));
function read(storage){
  try{
    const trips=JSON.parse(localStorage.getItem(storage));
    if(Array.isArray(trips)&&trips.length&&trips.every(t=>t?.days?.length))return trips;
  }catch{/* Storage may be unavailable. */}
  return [blank()];
}
function storedNumber(key,max){
  try{
    const n=Number(sessionStorage.getItem(key));
    return Number.isInteger(n)&&n>=0&&n<max?n:0;
  }catch{return 0;}
}
function remember(key,n){try{sessionStorage.setItem(key,String(n));}catch{/* Keep the current selection in memory. */}}
function nextTime(stops){
  if(!stops.length)return "10:00";
  const [hour,minute]=stops.at(-1).time.split(":").map(Number);
  return new Date(Math.min(1439,hour*60+minute+120)*60000).toISOString().slice(11,16);
}

function StopEditor({gatewayUrl,initialCity,source,editing,day,stops,save,cancel,dirty}){
  const [photo,setPhoto]=useState(source?.photo),[busy,wait]=useState(false),[error,warn]=useState("");
  const file=useRef(null);
  async function upload(e){
    const selected=e.target.files[0];
    if(!selected)return;
    wait(true);
    try{setPhoto(await thumbnail(selected));warn("");}
    catch{warn("Choose a JPEG, PNG or WebP photo smaller than 10 MB.");}
    finally{wait(false);}
  }
  function submit(e){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    const city=fields.city.trim(),place=fields.place.trim();
    if(!city||!place)return warn("Enter a city and a place.");
    if(stops.some(s=>s.time===fields.time&&s.id!==source?.id))return warn("Another stop starts at this time. Choose a different time.");
    save({...fields,city,place,photo,id:source?.id||crypto.randomUUID()});
  }
  return <form id="stop-editor" className="stop-editor" onSubmit={submit} onChange={()=>{dirty.current=true;warn("");}}>
    <h3>{editing?"Edit stop":source?"From Explore":"Add a stop"}</h3>
    <div className="stop-when">
      <CityField gatewayUrl={gatewayUrl} label="City" name="city" initial={source?.city||initialCity} placeholder="e.g. Jaipur"/>
      <label>Time<input required type="time" name="time" defaultValue={source?.time||nextTime(stops)}/></label>
    </div>
    <label>Place<input required name="place" maxLength={140} defaultValue={source?.place} placeholder="A sight, café or hidden gem"/></label>
    <label>Notes (optional)<textarea name="notes" rows={2} maxLength={750} defaultValue={source?.notes} placeholder="Things to do, tickets or directions"/></label>
    <div className="builder-actions">
      {photo && <img width="64" src={photo} alt="Stop preview"/>}
      <input ref={file} hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={upload}/>
      <button type="button" className="back" disabled={busy} onClick={()=>file.current.click()}><ImagePlus size={16}/>{busy?"Preparing photo…":photo?"Replace photo":"Add a photo"}</button>
      {photo && <button type="button" className="back" onClick={()=>{setPhoto(null);file.current.value="";dirty.current=true;}}>Remove photo</button>}
    </div>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} className="primary">{editing?"Save changes":"Add stop to day "+(day+1)}</button>
    {source && <button type="button" className="back" onClick={cancel}>Cancel</button>}
  </form>;
}

export function Builder({storage,gatewayUrl,city,incoming,publish,consume,dirty,browse}){
  const [trips,set]=useState(()=>read(storage));
  const [index,select]=useState(()=>storedNumber(storage+".index",trips.length));
  const trip=trips[index];
  const dayKey=storage+".day."+trip.id;
  const [day,choose]=useState(()=>storedNumber(dayKey,trip.days.length));
  const [edit,show]=useState(null),[version,reset]=useState(0);
  const [error,warn]=useState(""),[notice,tell]=useState("");
  const stops=trip.days[day],count=trip.days.reduce((n,d)=>n+d.length,0);
  const date=i=>trip.start?new Date(Date.parse(trip.start)+i*86400000).toISOString().slice(0,10):"";
  const label=i=>date(i)?shortDate.format(new Date(date(i))):"";
  const source=incoming||edit;
  const current=useRef(null);
  useEffect(()=>{current.current?.scrollIntoView({block:"nearest",inline:"nearest"});},[day,index]);
  function store(next){
    try{localStorage.setItem(storage,JSON.stringify(next));set(next);warn("");return true;}
    catch{warn("Unable to save in this browser. Check free space or remove a photo.");return false;}
  }
  function update(patch){return store(trips.map((t,i)=>i===index?{...t,...patch}:t));}
  function resetForm(){
    show(null);consume();dirty.current=false;reset(v=>v+1);
  }
  function canLeave(){return !dirty.current||confirm("Discard your unsaved stop changes?");}
  function switchTrip(i,existing=false){
    remember(storage+".index",i);select(i);
    choose(existing?storedNumber(storage+".day."+trips[i].id,trips[i].days.length):0);
    resetForm();tell("");
  }
  function selectDay(i){
    remember(dayKey,i);choose(i);tell("");
  }
  function changeDay(i){
    if(i===day)return;
    if(edit&&!incoming){if(!canLeave())return;resetForm();}
    if(!dirty.current&&!incoming)reset(v=>v+1);
    selectDay(i);
  }
  function save(item){
    const list=[...stops.filter(s=>s.id!==item.id),item].sort(sortStops);
    if(!update({days:trip.days.map((d,i)=>i===day?list:d)}))return;
    tell(item.place+" "+(edit&&!incoming?"updated":"added")+" on day "+(day+1)+".");
    resetForm();scrollTo("day-timeline");
  }
  function removeDay(){
    if(!confirm("Remove day "+(day+1)+" and its stops? Later days will move up."))return;
    if(update({days:trip.days.filter((_,i)=>i!==day)})){
      resetForm();selectDay(Math.max(0,day-1));
    }
  }
  function move(item,to){
    if(trip.days[to].some(s=>s.time===item.time)){warn("That time is taken on day "+(to+1)+". Edit the stop time before moving it.");return;}
    if(!canLeave())return;
    const days=trip.days.map((d,i)=>i===to?[...d,item].sort(sortStops):i===day?d.filter(s=>s.id!==item.id):d);
    if(update({days})){resetForm();selectDay(to);tell(item.place+" moved to day "+(to+1)+".");}
  }
  function download(){
    guidePdf({title:trip.title||"My trip",checkIn:trip.start,checkOut:date(trip.days.length-1),
      schedule:trip.days.map((items,i)=>({date:date(i),stops:items.map(s=>({...s,place:s.place+" · "+s.city}))}))});
  }
  const lastCity=stops.at(-1)?.city||trip.days.slice(0,day).flat().at(-1)?.city||city;
  return <section className="surface trip-builder" id="builder">
    <div className="builder-head">
      <div><h2>My itinerary</h2><small>{count} {count===1?"stop":"stops"} · {trip.days.length} {trip.days.length===1?"day":"days"} · Private to this browser</small></div>
      <div className="builder-actions">
        <button className="secondary" onClick={()=>{if(canLeave()&&store([...trips,blank()]))switchTrip(trips.length);}}><Plus size={16}/>New draft</button>
        <button className="primary" disabled={!count} onClick={download}><Download size={16}/>Download PDF</button>
      </div>
    </div>
    <div className="trip-settings">
      <label>Trip name<input value={trip.title} maxLength={80} placeholder="Name your trip" onChange={e=>update({title:e.target.value})}/></label>
      <label>Start date<input type="date" value={trip.start} max="9998-12-31" onChange={e=>update({start:e.target.value})}/></label>
      {trips.length>1 && <label>Saved drafts<select value={index} onChange={e=>{if(canLeave())switchTrip(+e.target.value,true);}}>
        {trips.map((t,i)=><option value={i} key={t.id}>{t.title||"Untitled"} · {t.start}</option>)}</select></label>}
    </div>
    <div className="builder-days">
      <div className="day-picker">{trip.days.map((d,i)=><button key={i} ref={i===day?current:null} aria-pressed={day===i} onClick={()=>changeDay(i)}>
        Day {i+1}<small>{label(i)}</small></button>)}</div>
      <div className="day-actions">
        <button className="secondary" onClick={()=>{if(edit&&!incoming&&!canLeave())return;if(update({days:[...trip.days,[]]})){if(edit&&!incoming)resetForm();else if(!dirty.current&&!incoming)reset(v=>v+1);selectDay(trip.days.length);}}}><Plus size={16}/>Add day</button>
        <button className="secondary remove-day" disabled={trip.days.length===1} title={trip.days.length===1?"Keep at least one day":"Remove the selected day"} onClick={removeDay}><Trash2 size={15}/>Remove day {day+1}</button>
      </div>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="builder-workspace">
      <StopEditor key={source?.id||version} {...{gatewayUrl,source,dirty,day,stops,save}} initialCity={lastCity} editing={!!edit&&!incoming} cancel={resetForm}/>
      <section id="day-timeline">
        <div className="builder-head"><h3><CalendarDays size={19}/>Day {day+1} · {label(day)}</h3>
          <button className="back" onClick={browse}><Compass size={16}/>Browse places</button></div>
        {notice && !source && <p role="status"><Check size={15}/>{notice}</p>}
        {!stops.length?<div className="empty-day"><MapPin size={26}/><strong>Where will you go?</strong>
          <p>Add a stop or pick a place in Explore. Your day will appear here in time order.</p></div>:
          <ol>{stops.map(s=><li key={s.id}>
            <div className="builder-stop">
              {s.photo && <img src={s.photo} alt=""/>}
              <div><strong>{s.time} · {s.place}</strong><small>{s.city}</small>{s.notes && <p>{s.notes}</p>}</div>
            </div>
            <div className="builder-actions">
              <button className="back" onClick={()=>{if(canLeave()){consume();dirty.current=false;show(s);scrollTo("stop-editor");}}}><Pencil size={14}/>Edit</button>
              {trip.days.length>1 && <select value="" aria-label={"Move "+s.place+" to day"} onChange={e=>move(s,Number(e.target.value))}>
                <option value="" disabled>Move to…</option>
                {trip.days.map((_,i)=>i!==day && <option key={i} value={i}>Day {i+1}</option>)}
              </select>}
              <button className="back" onClick={()=>publish(s)}>Share on Explore</button>
              <button className="back" aria-label={"Remove "+s.place} onClick={()=>{
                if(confirm("Remove "+s.place+" from day "+(day+1)+"?")&&update({days:trip.days.map((d,i)=>i===day?d.filter(x=>x.id!==s.id):d)})){
                  if(edit===s&&!incoming)resetForm();tell("");
                }
              }}><Trash2 size={15}/>Remove</button>
            </div>
          </li>)}</ol>}
      </section>
    </div>
    <div className="builder-footer"><small>Trip changes save on this device. Add each stop before leaving.</small>
        <button className="back" onClick={()=>{if(confirm("Delete this draft and all of its stops?")&&store(trips.length===1?[blank()]:trips.filter(t=>t!==trip)))switchTrip(0);}}><Trash2 size={15}/>Delete draft</button>
    </div>
  </section>;
}
