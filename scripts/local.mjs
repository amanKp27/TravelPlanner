import { spawn } from "node:child_process";
import {randomBytes} from "node:crypto";
import {existsSync,readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {parseEnv} from "node:util";
import { connect } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

const apps = ["gateway","auth-service","search-service","booking-service","payment-service",
  "ai-assistant-service","notification-service","frontend","operations"];
const dependencies = { PostgreSQL:5432, Redis:6379, RabbitMQ:5672, Mailpit:8025, SMTP:1025, Elasticsearch:9200 };
const children = new Set();
const checkOnly = process.argv.includes("--check");
const file=new URL("../.runtime/native-token",import.meta.url);
if(!checkOnly && !existsSync(file)){
  mkdirSync(new URL("../.runtime/",import.meta.url),{recursive:true,mode:0o700});
  writeFileSync(file,randomBytes(32).toString("hex"),{flag:"wx",mode:0o600});
}
const opsToken=checkOnly?"":readFileSync(file,"utf8");
let stopping = false;

function listening(port) {
  return new Promise(resolve => {
    const socket = connect({port,host:"127.0.0.1"});
    function done(ok) { socket.destroy(); resolve(ok); }
    socket.setTimeout(1500,()=>done(false));
    socket.once("error",()=>done(false));
    socket.once("connect",()=>done(true));
  });
}

async function status(name, port) {
  const web = name === "frontend";
  try {
    const host = ["notification-service","operations"].includes(name) ? "127.0.0.1" : "localhost";
    const response = await fetch("http://" + host + ":" + port + (web ? "/" : "/health"), {
      signal: AbortSignal.timeout(2000), redirect:"error"
    });
    if (web) return response.ok && (await response.text()).includes("TravelPlanner") ? "ready" : "port in use";
    const data = await response.json();
    if (data.service !== name) return "port in use";
    return response.ok && data.status === "ok" ? "ready" : "waiting";
  } catch {
    return await listening(port) ? "unhealthy or port in use" : "offline";
  }
}

function stop() {
  stopping = true;
  for (const child of children) child.kill();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);

async function ensure(name,index) {
  const web = name === "frontend";
  const ops = name==="operations";
  const port = web ? 5173 : ops ? 4010 : 4000 + index;
  let state = await status(name,port);
  if (!checkOnly && state === "offline" && !stopping) {
    const args = web ? ["node_modules/vite/bin/vite.js","--port","5173","--strictPort"]
      : ops ? ["ops.mjs"] : name === "ai-assistant-service" ? ["--env-file=.env","server.js"] : ["src/index.js"];
    const env={...process.env};
    if(!web)env.OPS_TOKEN=opsToken;
    if(ops){
      const path=new URL("../services/ai-assistant-service/.env",import.meta.url);
      if(existsSync(path)) env.LANGSMITH_API_KEY??=parseEnv(readFileSync(path,"utf8")).LANGSMITH_API_KEY ?? "";
    }
    const child = spawn(process.execPath,args,{
      env,cwd:new URL(web ? "../frontend/" : "../services/"+(ops?"ai-assistant-service":name)+"/",import.meta.url),
      windowsHide:true,stdio:["ignore","inherit","inherit"]
    });
    children.add(child);
    child.on("error",err=>console.error(name,err.message));
    child.on("close",()=>{
      children.delete(child);
      if (!stopping) { console.error(name,"stopped unexpectedly"); process.exitCode = 1; }
    });
    const until = Date.now()+30000;
    while (!stopping && children.has(child) && Date.now()<until && state !== "ready") {
      await sleep(500);
      state = await status(name,port);
    }
  }
  console.log(name,port,state);
  return state === "ready";
}

const dependenciesReady = await Promise.all(Object.entries(dependencies).map(async ([name,port])=>{
  const ok = await listening(port);
  console.log(name,port,ok ? "listening" : "offline");
  return ok;
}));
const results = await Promise.all(apps.map(ensure));
if (!stopping) {
  if ([...dependenciesReady,...results].every(Boolean)) console.log("TravelPlanner is ready at http://localhost:5173");
  else { console.error("Check the services reported above. Run node scripts/local.mjs --check to retry."); process.exitCode = 1; }
  if (children.size) console.log("Operations: http://127.0.0.1:4010 · Ctrl+C stops only the services started here.");
}
