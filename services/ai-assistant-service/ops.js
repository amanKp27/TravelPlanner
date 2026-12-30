const get=id=>document.getElementById(id);
function el(tag,value,cls=""){
  const node=document.createElement(tag);
  node.textContent=value;
  node.className=cls;
  return node;
}
function table(id,head,rows){
  const header=el("tr","");
  header.append(...head.map(text=>el("th",text)));
  get(id).replaceChildren(header,...rows.map(values=>{
    const tr=el("tr","");
    tr.append(...values.map(v=>el("td",v)));
    return tr;
  }));
}
let logs=[];
function renderLogs(){
  const filter=get("filter").value.toLowerCase();
  table("events",["Time","Service","Method","Endpoint","Status","ms","Request ID"],
    logs.filter(e=>Object.values(e).join(" ").toLowerCase().includes(filter)).slice(0,60)
      .map(e=>[new Date(e.at).toLocaleTimeString(),e.service,e.method,e.path,e.code,e.ms,e.id]));
}
get("filter").oninput=renderLogs;
async function load(){
  try {
    const {services,recent,evaluations:e}=await (await fetch("/data")).json();
    get("services").replaceChildren(...services.map(s=>{
      const card=el("article","");
      card.append(el("strong",s.name),el("b",s.status,s.status==="ready"?"good":"bad"));
      if(s.requests!=null)card.append(el("small",s.requests+" calls · "+s.errors+" 5xx"),el("small","p95 "+(s.p95==null?"—":s.p95+" ms")));
      return card;
    }));
    get("sync").textContent=e.dataset+" · "+e.status+(e.updated?" "+new Date(e.updated).toLocaleString():"")+" · — means ungraded";
    table("eval",["Experiment","Runs",...e.checks.map(k=>k.replaceAll("_"," "))],
      e.rows.map(r=>[r.name,r.runs,...r.scores.map(v=>v==null?"—":Math.round(v*100)+"%")]));
    logs=recent;renderLogs();
    get("time").textContent="Updated "+new Date().toLocaleTimeString();
  }catch{get("time").textContent="Disconnected · Retrying…";}
  setTimeout(load,5000);
}
load();