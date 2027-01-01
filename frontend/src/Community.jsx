import {Lightbulb} from "lucide-react";
import {reviewTip,reviewPlaceId,planningTip} from "./reviewTips";
import {useContext,useState,useEffect,useCallback} from "react";
import {Tools,root} from "./toolsContext";
import {places} from "./places";

const regions=new Intl.DisplayNames(["en"],{type:"region"});
function cityKey(city){
  const [name,region]=city.trim().split(/,\s*/);
  const country=/^[a-z]{2}$/i.test(region)?regions.of(region.toUpperCase()):region;
  const featured=places.find(p=>p[0].toLowerCase()===name.toLowerCase());
  if(featured && (!country||country.toLowerCase()===featured[1].toLowerCase()))return featured[0];
  return country?name+", "+country:name;
}
import {thumbnail} from "./thumbnail";

export function Community({city,place,placeId,add,seed,fallback}){
  const {request,token,signIn}=useContext(Tools);
  const key=cityKey(city);
  const [posts,set]=useState([]),[more,remaining]=useState(false),[page,go]=useState(0);
  const [error,warn]=useState(""),[busy,wait]=useState(false),[ready,loaded]=useState(false);
  const [version,reload]=useState(0);
  const path=root+"/posts";
  const {reviews,unavailable}=useProviderReviews(placeId);
  const tip=place && reviewTip([...posts,...(reviews||[])]);
  const highlight=tip && [...posts,...(reviews||[])].find(p=>p.alias===tip.author && p.notes.includes(tip.advice));
  useEffect(()=>{
    let current=true;
    request(path+"?"+new URLSearchParams({city:key,page,...(place && {place})})).then(data=>{
      if(!current)return;
      set(data.items||[]);remaining(data.more);loaded(true);warn("");
    }).catch(e=>{if(current)warn(e.message);});
    return ()=>{current=false;};
  },[key,page,path,request,version,place]);
  const refresh=useCallback(()=>{go(0);reload(v=>v+1);},[]);
  async function publish(e){
    e.preventDefault();
    const form=e.currentTarget, data=Object.fromEntries(new FormData(form));
    wait(true);
    try{
      await request(path,"POST",{...data,city:key,photo:await thumbnail(data.photo)||seed?.photo,rating:Number(data.rating)||undefined});
      form.reset();form.closest("details").open=false;refresh();
    }catch(err){warn(err.message);}finally{wait(false);}
  }
  return <section className="community">
    {!place && <><h3>Traveler tips & hidden gems · {city}</h3>
    <small>Public contributions from travelers. Experiences and ratings are self-reported.</small></>}
    {fallback && !highlight && <aside className="review-advice planning-tip">
      <strong><Lightbulb size={17} aria-hidden="true"/>Rovia planning tip</strong>
      <p>{fallback}</p>
    </aside>}
    {unavailable && <small>Google Maps reviews are unavailable right now.</small>}
    {placeId && !unavailable && !reviews && <p role="status">Loading traveler reviews…</p>}
    {place && ready && !posts.length && (!placeId || reviews?.length===0) && <p>No traveler reviews available for this stop yet.</p>}
    {highlight && <ReviewQuote post={highlight} source={posts.includes(highlight)?"Rovia":"Google Maps via SerpApi"} place={place} advice={tip.advice}/>}
    {reviews?.map((post,i)=>post!==highlight && <ReviewQuote key={i} post={post} source="Google Maps via SerpApi" place={place}/> )}
    {token?<details open={!!seed} key={seed?.id}><summary>{place?"Write a review for "+place:"Share a place or review"}</summary>
      <form className="brief" onSubmit={publish}>
        <label>Display name<input name="alias" maxLength={40} required/></label>
        {place?<input type="hidden" name="place" value={place}/>:<label>Place<input name="place" required maxLength={140} defaultValue={seed?.place}/></label>}
        <label>Rating<select name="rating"><option value="">No rating</option>{[5,4,3,2,1].map(n=><option key={n} value={n}>{n} / 5</option>)}</select></label>
        <label>Your photo<input type="file" name="photo" accept="image/jpeg,image/png,image/webp"/></label>
        {seed?.photo && <img src={seed.photo} alt="Draft photo to publish"/>}
        <label className="span-all">Experience or travel advice<textarea name="notes" maxLength={750} defaultValue={seed?.notes} required placeholder="What did you enjoy? How did you get around?"/></label>
        <small className="span-all">Your name above, tip and optional photo will be visible to everyone. Only post your own content and leave out private details.</small>
        <button disabled={busy} className="primary">Publish to Explore</button>
      </form></details>:<button className="back" onClick={()=>signIn("explore")}>Sign in to contribute</button>}
    {error && <p role="alert">{error} <button className="back" onClick={refresh}>Retry</button></p>}
    {!place && ready && !posts.length && <p>No tips yet for this city. Be the first to share one.</p>}
    {posts.map(p=>p===highlight && !p.mine && !p.photo ? null : <article className="leg" key={p.id}>
      {p.photo && <img src={p.photo} loading="lazy" alt={p.place}/>}
      {place?(p!==highlight && <ReviewQuote post={p} source="Rovia" place={place}/>):<>
        <strong>{p.place}{p.rating?" · "+p.rating+"/5":""}</strong>
        <p>{p.notes}</p><small>{p.alias} · {p.created.slice(0,10)}</small>
      </>}
      {(add||p.mine) && <div className="trip-tools">{add && <button className="back" onClick={()=>add({city,place:p.place,notes:p.notes,photo:p.photo})}>Add to my itinerary</button>}
      {p.mine && <button className="back" onClick={async()=>{if(confirm("Delete this public post?"))try{await request(path+"/"+p.id,"DELETE");refresh();}catch(e){warn(e.message);}}}>Delete my post</button>}</div>}
    </article>)}
    {page>0 && <button className="secondary" onClick={()=>go(page-1)}>Previous tips</button>}
    {more && <button className="secondary" onClick={()=>go(page+1)}>More tips</button>}
  </section>;
}

function ReviewQuote({post,source,place,advice}){
  const start=advice?post.notes.indexOf(advice):-1;
  return <figure className={advice?"stop-quote review-advice":"stop-quote"}>
    {advice && <strong><Lightbulb size={17} aria-hidden="true"/>Traveler tip for {place}</strong>}
    <blockquote>“{start<0?post.notes:<>{post.notes.slice(0,start)}<mark>{advice}</mark>{post.notes.slice(start+advice.length)}</>}”</blockquote>
    <figcaption><strong>{post.alias}</strong>{post.rating && <span>★ {post.rating}/5</span>}
      <span>{source}{post.created && " · "+post.created.slice(0,10)}</span></figcaption>
  </figure>;
}

function useProviderReviews(placeId){
  const {request}=useContext(Tools);
  const [reviews,set]=useState(null),[error,warn]=useState(false);
  useEffect(()=>{
    if(!placeId)return;
    let active=true;
    const timer=setTimeout(()=>{
      request("/search/supplier","POST",{kind:"reviews",placeId}).then(data=>{
        if(active)set(data.offers||[]);
      }).catch(()=>{if(active)warn(true);});
    },250);
    return ()=>{active=false;clearTimeout(timer);};
  },[request,placeId]);
  return {reviews,unavailable:error};
}

const normalizePlace=name=>name.trim().toLowerCase().normalize("NFKC").replace(/\s+/g," ");
export function DayTips({city,stops,places=[],panel,chosen,choose}){
  const [open,toggle]=useState(false);
  const unique=new Map();
  for(const [index,activity] of stops.entries()){
    const {place}=activity;
    const key=normalizePlace(place);
    if(!key||unique.has(key))continue;
    unique.set(key,{place,placeId:reviewPlaceId(place,city,places),fallback:planningTip(activity,stops[index+1])});
  }
  const options=[...unique.values()];
  const stop=options.find(s=>s.place===chosen)||options.find(s=>s.placeId)||options[0];
  if(!stop)return null;
  return <details ref={panel} className="day-tips" onToggle={e=>toggle(e.currentTarget.open)}>
    <summary>Traveler reviews & getting around</summary>
    {open && <>
      <label>Reviews for<select value={stop.place} onChange={e=>choose(e.target.value)}>
        {options.map(s=><option key={s.place}>{s.place}</option>)}
      </select></label>
      <Community city={city} place={stop.place} placeId={stop.placeId} fallback={stop.fallback} key={JSON.stringify([city,stop.place,stop.placeId])}/>
    </>}
  </details>;
}
