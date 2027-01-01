import {useEffect,useId,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {MapPin,UsersRound,ChevronDown} from "lucide-react";
import {money} from "./travel";

function Floating({anchor,children,close}) {
  const box=useRef(null);
  useEffect(()=>{
    const place=()=>{
      if(!anchor.current || !box.current)return;
      const r=anchor.current.getBoundingClientRect(), el=box.current;
      const width=Math.min(innerWidth-24,Math.max(300,r.width));
      const up=r.bottom+275>innerHeight && r.top>innerHeight-r.bottom;
      Object.assign(el.style,{width:width+"px",left:Math.max(12,Math.min(r.left,innerWidth-width-12))+"px",
        top:up?"auto":r.bottom+6+"px",bottom:up?innerHeight-r.top+6+"px":"auto",
        maxHeight:Math.max(100,Math.min(420,(up?r.top:innerHeight-r.bottom)-18))+"px"});
    };
    const outside=e=>{if(!anchor.current?.contains(e.target)&&!box.current?.contains(e.target))close();};
    const escape=e=>{if(e.key==="Escape"){close();anchor.current.focus();}};
    place();
    document.addEventListener("pointerdown",outside);
    document.addEventListener("focusin",outside);
    document.addEventListener("keydown",escape);
    window.addEventListener("resize",place);
    window.addEventListener("scroll",place,true);
    return ()=>{
      document.removeEventListener("pointerdown",outside);document.removeEventListener("focusin",outside);
      document.removeEventListener("keydown",escape);window.removeEventListener("resize",place);
      window.removeEventListener("scroll",place,true);
    };
  },[anchor,close]);
  return createPortal(<div className="field-pop" ref={box}>{children}</div>,document.body);
}

export function CityField({gatewayUrl,name,label,initial="",onPick,onText,placeholder,required=true}) {
  const id=useId(),input=useRef(null);
  const [query,set]=useState(""),[items,list]=useState([]),[index,highlight]=useState(-1);
  const [status,note]=useState("");
  const close=()=>{set("");highlight(-1);list([]);};
  useEffect(()=>{
    if(query.length<2)return;
    const abort=new AbortController();
    const timer=setTimeout(async()=>{
      try{
        const url=new URL("/search/destinations",gatewayUrl);
        url.searchParams.set("q",query);
        const r=await fetch(url,{signal:abort.signal});
        const data=await r.json();
        if(!abort.signal.aborted){
          list(data.destinations||[]);
          note(r.ok?"No match. You can still enter this place.":"Suggestions unavailable. Type the full name.");
        }
      }catch{if(!abort.signal.aborted)note("Type the full city name.");}
    },170);
    return ()=>{clearTimeout(timer);abort.abort();};
  },[query,gatewayUrl]);
  function choose(value){
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input.current,value);
    input.current.dispatchEvent(new Event("change",{bubbles:true}));
    close();onPick?.(value);
  }
  function key(e){
    if(e.key==="Enter" && items[index]){e.preventDefault();choose(items[index]);}
    if(!items.length || !["ArrowUp","ArrowDown"].includes(e.key))return;
    e.preventDefault();
    const next=e.key==="ArrowDown"?(index+1)%items.length:index<=0?items.length-1:index-1;
    highlight(next);document.getElementById(id+next)?.scrollIntoView({block:"nearest"});
  }
  const open=query.length>=2;
  return <><label className="city-field">{label}
    <input name={name} ref={input} placeholder={placeholder} required={required} maxLength={100} autoComplete="off"
      defaultValue={initial} role="combobox" aria-autocomplete="list" aria-expanded={open}
      aria-controls={open?id:undefined} aria-activedescendant={index>=0?id+index:undefined}
      onKeyDown={key} onChange={e=>{list([]);highlight(-1);set(e.target.value.trim());note("Finding cities…");onText?.(e.target.value);}}/>
  </label>
  {open && <Floating anchor={input} close={close}><div role="listbox" id={id} aria-label="City suggestions">
    {items.map((item,i)=><button type="button" key={item} id={id+i} role="option" aria-selected={i===index} tabIndex={-1}
      onPointerDown={e=>e.pointerType==="mouse" && e.preventDefault()} onClick={()=>choose(item)}><MapPin size={17}/>{item}</button>)}
    {!items.length && <small role="status">{status}</small>}
  </div></Floating>}</>;
}

export function TravelersField({limit=4,planning=false,onAdjust,childrenAllowed=true}){
  const [open,toggle]=useState(false),anchor=useRef(null);
  const [counts,set]=useState({adults:1,women:0,men:0,seniors:0}),[ages,change]=useState([]);
  const adults=Object.values(counts).reduce((a,b)=>a+b,0),total=adults+ages.length;
  const label=useId();
  return <div className="party">
    {planning && <span id={label}>Travelers</span>}
    <input type="hidden" name="adults" value={adults}/>
    {planning && <input type="hidden" name="party" value={JSON.stringify(counts)}/>}
    {ages.length>0 && <input type="hidden" name="childAges" value={ages.join(",")}/>}
    <button ref={anchor} type="button" aria-labelledby={planning?label+" "+label+"-value":undefined} aria-expanded={open} onClick={()=>toggle(!open)}>
      {!planning && <span><UsersRound size={16}/>Travelers</span>}<strong id={label+"-value"}>{total} {total===1?"person":"people"} <ChevronDown size={15}/></strong>
    </button>
    {open && <Floating anchor={anchor} close={()=>toggle(false)}>
      <div className="party-counts"><strong>Travelers · {total} of {limit}</strong>
        <p>The first woman, man or senior replaces the default adult. Count each person once.</p>
        {Object.entries({adults:"Adult · unspecified",women:"Women",men:"Men",seniors:"Seniors · 60+",children:"Children · 2–11"}).map(([key,title])=>{
          const kids=key==="children", n=kids?ages.length:counts[key];
          function adjust(step){
            onAdjust?.();
            if(step<0&&!kids&&adults===1){set({...counts,adults:1,[key]:0});return;}
            if(kids)change(step>0?[...ages,7]:ages.slice(0,-1));
            else {
              const replace=step>0 && key!=="adults" && adults===1 && counts.adults===1;
              set({...counts,...(replace?{adults:0}:{}),[key]:n+step});
            }
          }
          return <div key={key}><span>{title}</span>
            <button type="button" aria-label={"Remove "+title} disabled={!n||(!kids&&adults===1&&key==="adults")} onClick={()=>adjust(-1)}>−</button>{n}
            <button type="button" aria-label={"Add "+title} disabled={kids&&!childrenAllowed || total>=limit && (kids||key==="adults"||counts.adults!==1||adults!==1)} onClick={()=>adjust(1)}>+</button></div>;
        })}
        {planning && total>4 && <small>{adults>=Math.ceil(total/4)?
          "Hotel estimates will combine "+Math.ceil(total/4)+" rooms. Confirm availability with the hotel.":
          "Hotel pricing needs an adult per room. You can still plan transport and activities."}</small>}
        {ages.map((a,i)=><label key={i}>Age of child {i+1}<select value={a} onChange={e=>change(ages.map((v,j)=>j===i?Number(e.target.value):v))}>
          {Array.from({length:10},(_,j)=><option key={j}>{j+2}</option>)}</select></label>)}
        <small>Seniors use adult fares. {childrenAllowed?"Confirm child ages before searching.":"Child fares unavailable with this provider."}</small>
        <button className="primary" type="button" onClick={()=>{toggle(false);anchor.current.focus();}}>Done</button>
      </div>
    </Floating>}
  </div>;
}

const interests=["Beaches","Food & cafés","History","Art & museums","Nature","Adventure","Shopping","Spiritual sites","Photography","Wildlife","Nightlife","Wellness","Local culture","Family activities","Scenic drives","Slow travel"];

export function InterestsField({live}){
  const [open,toggle]=useState(false),anchor=useRef(null),id=useId();
  const [selected,set]=useState([]),[custom,write]=useState("");
  const values=[...selected,custom.trim()].filter(Boolean);
  const close=()=>{toggle(false);anchor.current?.focus();};
  return <div className="interests">
    <span id={id}>Interests{!live && " · one demo traveler"}</span>
    <input type="hidden" name="preferences" value={values.join(", ")}/>
    <button type="button" ref={anchor} aria-expanded={open} aria-labelledby={id+" "+id+"-summary"} onClick={()=>toggle(!open)}>
      <span id={id+"-summary"}>{values.length?values[0]+(values.length>1?" +"+(values.length-1):""):"Select interests"}</span>
      <ChevronDown size={15}/>
    </button>
    {open && <Floating anchor={anchor} close={()=>toggle(false)}>
      <div className="interest-menu" role="group" aria-label="Trip interests">
        <div><strong>Choose interests</strong><button type="button" className="back" autoFocus onClick={()=>{set([]);write("");}}>Clear</button></div>
        <div className="interest-options">{interests.map(name=>
          <button key={name} type="button" aria-pressed={selected.includes(name)}
            onClick={()=>set(selected.includes(name)?selected.filter(v=>v!==name):[...selected,name])}>{name}</button>)}</div>
        <label>Other interests<input type="text" maxLength={240} placeholder="e.g. pottery, birdwatching" value={custom}
          onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();close();}}} onChange={e=>write(e.target.value)}/></label>
        <button type="button" className="primary" onClick={close}>Done{values.length?" · "+values.length+" selected":""}</button>
      </div>
    </Floating>}
  </div>;
}

export function Budget(){
  const [value,set]=useState("");
  return <div className="budget-input"><label>Trip budget (₹)
    <input name="budget" type="number" min="0" max="100000000" placeholder="No limit" value={value} onChange={e=>set(e.target.value)}/></label>
    <input aria-label="Adjust trip budget" aria-valuetext={Number(value)?money(value):"No limit"} type="range" min="0" max="500000" step="1000"
      value={Math.min(Number(value),500000)} onChange={e=>set(Number(e.target.value)||"")}/>
    <small>No limit <span>₹5 lakh</span></small>
  </div>;
}
