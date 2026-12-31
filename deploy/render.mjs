import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createHmac} from "node:crypto";
import {createRequire} from "node:module";
import {schemas,historyQuery,pendingSchemas} from "../services/shared/migrationStatus.mjs";

const env=process.env;
const port=env.PORT || "10000";
if(!env.COMPACT_STACK || !env.DATABASE_URL || !env.JWT_SECRET || env.JWT_SECRET.length<32)
  throw Error("Set DATABASE_URL and a random JWT_SECRET of at least 32 characters");
const database=new URL(env.DATABASE_URL);
if(database.hostname.includes("-pooler."))throw Error("Use Neon's direct connection for schema migrations.");
if(database.hostname.endsWith(".neon.tech"))database.searchParams.set("sslmode","verify-full");
// Avoid starting four separate Prisma CLIs every time Render wakes the app.
async function migrationsNeeded() {
  const {Client}=createRequire(new URL("../services/ai-assistant-service/package.json",import.meta.url))("pg");
  const client=new Client({connectionString:database.href,connectionTimeoutMillis:10000,query_timeout:5000});
  try {
    await client.connect();
    const {rows}=await client.query(historyQuery);
    return pendingSchemas(rows);
  } catch {
    console.info("Migration history unavailable. Running Prisma for all services.");
    return schemas;
  } finally {
    await client.end().catch(()=>{});
  }
}
function urlFor(schema){
  const url=new URL(database);
  url.searchParams.set("schema",schema);
  return url.href;
}
function run(service,args) {
  const cwd=fileURLToPath(new URL("../services/"+service+"-service/",import.meta.url));
  const result=spawnSync(process.execPath,args,{cwd,stdio:"inherit",
    env:{...env,DATABASE_URL:urlFor(service),PRISMA_HIDE_UPDATE_MESSAGE:"true"}});
  if(result.status!==0) throw Error("Database preparation failed for "+service);
}
const pending=await migrationsNeeded();
if(!pending.length)console.info("All service migrations verified. Skipping Prisma CLI startup.");
for(const service of pending)run(service,["node_modules/prisma/build/index.js","migrate","deploy"]);
run("search",["prisma/seed.js"]);

env.INTERNAL_HOST="127.0.0.1";
env.TRUST_EDGE="1";
env.FRONTEND_URL=env.RENDER_EXTERNAL_URL || env.FRONTEND_URL || "http://localhost:"+port;
env.PLANS_DATABASE_URL=database.href;
for(const key of ["BOOKING_SERVICE_TOKEN","INVENTORY_SERVICE_TOKEN"])
  env[key]=createHmac("sha256",env.JWT_SECRET).update(key).digest("hex");
const names=[...schemas,"ai"];
const ports=names.map((_,i)=> (Number(port)>=4001 && Number(port)<=4005 ? 4101 : 4001)+i);
for(const [i,name] of names.entries())env[name.toUpperCase()+"_SERVICE_URL"]="http://127.0.0.1:"+ports[i];
// Each module captures its own port and connection string at initialization.
// Only the public gateway binds outside loopback.
for(const [i,name] of names.entries()){
  env.PORT=String(ports[i]);
  env.DATABASE_URL=urlFor(name);
  await import(name==="ai" ? "../services/ai-assistant-service/server.js" : "../services/"+name+"-service/src/index.js");
}
env.PORT=port;
env.DATABASE_URL=database.href;
await import("../services/gateway/src/index.js");
