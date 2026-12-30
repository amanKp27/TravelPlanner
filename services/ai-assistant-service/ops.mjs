import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {Client} from "langsmith";

const container=process.env.OPS_CONTAINER==="1";
const names=["gateway","auth","search","booking","payment","assistant","worker"];
const assets=new Map(["html","js","css"].map(ext=>[ext,readFileSync(new URL("./ops."+ext,import.meta.url))]));
const checks=["used_inventory","initial_quote_correct","preserved_flights","hotel_revision_correct","itinerary_covers_each_day","itinerary_keeps_selected_trip"];
const dataset="travel-planner-goa-v1";
let evaluations={dataset,checks,rows:[],status:"Loading"};
let refreshing=false;
async function evaluateHistory() {
  if(refreshing)return;
  if(!process.env.LANGSMITH_API_KEY){ evaluations.status="No LangSmith key configured";return; }
  refreshing=true;
  try{
    const rows=[];
    const client=new Client({timeout_ms:10000});
    for await(const p of client.listProjects({referenceDatasetName:dataset,includeStats:true})){
      const scores=checks.map(k=>p.feedback_stats?.[k]?.avg ?? null);
      rows.push({name:p.name,at:p.start_time,runs:p.run_count,scores});
      if(rows.length>=20)break;
    }
    evaluations={dataset,checks,rows,status:rows.length?"Synced":"No experiments yet",updated:new Date().toISOString()};
  } catch { evaluations.status="LangSmith unavailable. Check key and dataset."; }
  finally{refreshing=false;}
}
const worker=6;
async function inspect(name,i) {
  const base="http://"+(container?name:"127.0.0.1")+":"+(4000+i);
  try{
    const response=await fetch(base+(i===worker?"/health":"/internal/telemetry"),{
      headers:{"x-service-token":process.env.OPS_TOKEN},signal:AbortSignal.timeout(2000),redirect:"error"});
    if(response.ok)return {...await response.json(),name,status:"ready"};
    if(i!==worker && (await fetch(base+"/health",{signal:AbortSignal.timeout(1500)})).ok)
      return {name,status:"no metrics"};
  }catch{ /* Show failed probes without internal details. */ }
  return {name,status:"offline"};
}
let services=[],recent=[];
const seen=new Set();
async function collect(){
  services=await Promise.all(names.map(inspect));
  for(const svc of services){
    for(const event of svc.recent??[]){
      const key=event.id+":"+event.service;
      if(seen.has(key))continue;
      seen.add(key);
      recent.push(event);
    }
    delete svc.recent;
  }
  recent.sort((a,b)=>b.at.localeCompare(a.at));
  if(recent.length>500)for(const e of recent.splice(500))seen.delete(e.id+":"+e.service);
  setTimeout(collect,4000).unref();
}
createServer((req,res)=>{
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Content-Security-Policy","default-src 'self'; frame-ancestors 'none'; base-uri 'none'");
  if(!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host??"") || req.method!=="GET")
    return res.writeHead(403).end();
  if(req.url==="/health" || req.url==="/data"){
    res.setHeader("Content-Type","application/json");
    return res.end(JSON.stringify(req.url==="/health"?{status:"ok",service:"operations"}:{services,recent,evaluations}));
  }
  const ext={"/":"html","/ops.css":"css","/ops.js":"js"}[req.url];
  if(!assets.has(ext))return res.writeHead(404).end();
  res.setHeader("Content-Type",({html:"text/html",css:"text/css",js:"text/javascript"})[ext]+"; charset=utf-8");
  res.end(assets.get(ext));
}).listen(4010,container?"0.0.0.0":"127.0.0.1");
collect();
evaluateHistory();
setInterval(evaluateHistory,300000).unref();