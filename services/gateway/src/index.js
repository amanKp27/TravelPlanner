import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import rateLimit from "express-rate-limit";
import {createProxyMiddleware} from "http-proxy-middleware";

dotenv.config();

const app = express();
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
        standardHeaders : true,
        legacyHeaders : false,
    }),
);

app.get("/health",(_req,res) => {
    res.json({status : "ok",service : "gateway"});
});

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
    app.use(createProxyMiddleware({target,changeOrigin:true,pathFilter:prefix}));
}

app.use((req, res) => {
  res.status(404).json({ error: "No route for " + req.path });
});

app.listen(PORT, () => {
  console.log("gateway listening on port " + PORT);
});