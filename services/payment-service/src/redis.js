import dotenv from "dotenv";
import {createClient} from "redis";

dotenv.config();

// Postgres is authoritative for payment idempotency. Caching is optional.
const cache = process.env.COMPACT_STACK && !process.env.REDIS_URL
  ? null : createClient({url:process.env.REDIS_URL || "redis://localhost:6379"});
cache?.on("error",err=>console.error("Redis error",err.message));
if(cache) await cache.connect();
export const redis = cache ?? {async get(){return null;},async set(){}};
