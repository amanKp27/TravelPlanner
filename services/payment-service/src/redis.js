import dotenv from "dotenv";
import {createClient} from "redis";

dotenv.config();

export const redis = createClient({url : process.env.REDIS_URL || "redis://localhost:6379"});
redis.on("error", (err) => console.error("Redis error : ",err));
await redis.connect();