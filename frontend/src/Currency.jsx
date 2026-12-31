import { useState } from "react";

const rates = new Map();
export function Currency({onChange}) {
  const [state,setState]=useState("");
  async function select(currency) {
    onChange(null);
    setState("");
    if(currency==="INR") return;
    setState("Loading…");
    try {
      let row=rates.get(currency);
      if(!row || row.expires<Date.now()){
        const response=await fetch("https://api.frankfurter.dev/v2/rate/INR/"+currency,{signal:AbortSignal.timeout(6000)});
        if(!response.ok) throw new Error();
        const data=await response.json();
        if(data.quote!==currency || data.base!=="INR" || !(data.rate>0)) throw new Error();
        row={...data,expires:Date.now()+3600000};
        rates.set(currency,row);
      }
      const format=new Intl.NumberFormat("en-IN",{style:"currency",currency,currencyDisplay:"code"});
      onChange(()=>amount=>"≈ "+format.format(amount*row.rate));
      setState("Indicative · Frankfurter · "+row.date);
    } catch { setState("Rate unavailable. Showing INR."); }
  }
  return <div className="trip-tools">
    <label>Also show prices in<select disabled={state==="Loading…"} defaultValue="INR" onChange={e=>select(e.target.value)}>
      {["INR","USD","EUR","GBP","SGD","AED","THB","JPY","AUD","CAD"].map(c=><option key={c}>{c}</option>)}
    </select></label><small role="status">{state}</small>
  </div>;
}
