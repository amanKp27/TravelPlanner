import {randomUUID} from "node:crypto";
import {requireServiceToken} from "./internalAuth.mjs";

const categories=new Set(["signup","login","me","search","bookings","payments","webhooks","assistant","internal"]);
export function metricPath(path){
  const part=path.split(/[/?]/)[1];
  return categories.has(part)?part:"other";
}

export function monitor(app,service){
  app.disable("x-powered-by");
  const recent=[];
  const since=new Date().toISOString();
  let requests=0,errors=0;
  if(process.env.OPS_TOKEN){
    app.get("/internal/telemetry",requireServiceToken("OPS_TOKEN"),(_req,res)=>{
      const sorted=recent.map(x=>x.ms).sort((a,b)=>a-b);
      res.set("Cache-Control","no-store").json({service,since,requests,errors,
        p95:sorted[Math.ceil(sorted.length*.95)-1]??null,recent:recent.slice(-30)});
    });
  }
  app.use((req,res,next)=>{
    res.set("X-Content-Type-Options","nosniff");
    res.set("Cache-Control","no-store");
    if(req.path==="/health") return next();
    const incoming=req.get("x-request-id");
    const id=service!=="gateway" && /^[\da-f-]{36}$/i.test(incoming) ? incoming : randomUUID();
    req.headers["x-request-id"]=id;
    res.set("X-Request-Id",id);
    const start=performance.now();
    const path=metricPath(req.path);
    res.once("close",()=>{
      const code=res.writableFinished?res.statusCode:499;
      const event={at:new Date().toISOString(),id,service,method:req.method,path,code,ms:Math.round(performance.now()-start)};
      requests++;
      if(code>=500)errors++;
      recent.push(event);
      if(recent.length>200)recent.shift();
      if(process.env.OPS_TOKEN) console.log(JSON.stringify(event));
    });
    next();
  });
}