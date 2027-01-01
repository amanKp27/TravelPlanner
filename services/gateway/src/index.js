import jwt from "jsonwebtoken";
import {parseEnv} from "node:util";
import {readFileSync,existsSync} from "node:fs";
import {monitor} from "../../shared/monitor.mjs";
import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import rateLimit from "express-rate-limit";
import {createProxyMiddleware} from "http-proxy-middleware";

dotenv.config();

const app = express();
monitor(app,"gateway");
const authFile=new URL("../../auth-service/.env",import.meta.url);
const secret=process.env.JWT_SECRET || (existsSync(authFile) && parseEnv(readFileSync(authFile,"utf8")).JWT_SECRET);
if(!secret) throw Error("Set the gateway JWT_SECRET to the auth service signing secret");
if(process.env.TRUST_EDGE==="1") app.set("trust proxy",1);
const PORT = process.env.PORT || 4000;

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://localhost:4001";
const SEARCH_SERVICE_URL = process.env.SEARCH_SERVICE_URL || "http://localhost:4002";
const BOOKING_SERVICE_URL = process.env.BOOKING_SERVICE_URL || "http://localhost:4003";
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL || "http://localhost:4004";
const AI_SERVICE_URL = process.env.AI_SERVICE_URL || "http://localhost:4005";

app.use(
    cors({
        origin : process.env.FRONTEND_URL || "http://localhost:5173",
    }),
);

app.use(
    rateLimit({
        windowMs : 60*1000,
        max : 100,
        skip: req=>req.path==="/health" || req.path.startsWith("/assets/"),
        standardHeaders : true,
        legacyHeaders : false,
    }),
);

app.post("/search/supplier",rateLimit({windowMs:60000,limit:12,standardHeaders:true,legacyHeaders:false,
  message:{error:"Too many searches. Try again in a minute."}}));

app.get("/health",(_req,res) => {
    res.json({status : "ok",service : "gateway"});
});

app.use(["/signup","/login"],rateLimit({windowMs:60000,limit:15,standardHeaders:true,legacyHeaders:false,
  message:{error:"Too many authentication attempts. Try again shortly."}}));
app.use((req,res,next)=>{
  const path=req.path;
  if(req.method==="OPTIONS" || (req.method==="GET" && path==="/assistant/tools/posts") || (req.method==="POST" && path==="/bookings/quote") ||
    (req.method==="GET" && /^\/assistant\/tools\/group\/[a-f0-9-]{36}$/i.test(path))) return next();
  if(!/^\/(me|assistant|bookings|payments)(?:\/|$)/.test(path)) return next();
  try {
    const header=req.get("authorization") || "";
    if(!header.startsWith("Bearer ")) throw Error();
    const user=jwt.verify(header.slice(7),secret,{algorithms:["HS256"]});
    if(typeof user.sub!=="string" || !user.sub) throw Error();
    next();
  } catch {
    res.status(401).json({error:"Your session expired. Sign in again."});
  }
});

if (process.env.PUBLIC_DIR) {
  app.use(express.static(process.env.PUBLIC_DIR,{dotfiles:"deny",index:"index.html"}));
}

const routes = [
  { prefix: "/signup", target: AUTH_SERVICE_URL },
  { prefix: "/login", target: AUTH_SERVICE_URL },
  { prefix: "/me", target: AUTH_SERVICE_URL },
  { prefix: "/search", target: SEARCH_SERVICE_URL },
  { prefix: "/bookings", target: BOOKING_SERVICE_URL },
  { prefix: "/payments", target: PAYMENT_SERVICE_URL },
  { prefix: "/webhooks", target: PAYMENT_SERVICE_URL },
  { prefix: "/assistant", target: AI_SERVICE_URL },
];

for(const {prefix,target} of routes){
    app.use(createProxyMiddleware({target,changeOrigin:true,proxyTimeout:210000,pathFilter:path=>path===prefix || path.startsWith(prefix+"/")}));
}

app.use((req, res) => {
  res.status(404).json({ error: "No route for " + req.path });
});

app.listen(PORT, () => {
  console.log("gateway listening on port " + PORT);
});
