import { closeSync, existsSync, openSync, unlinkSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

if (!process.env.TRAVEL_DATABASE_URL) throw new Error("Set TRAVEL_DATABASE_URL to your PostgreSQL database URL.");
const database = new URL(process.env.TRAVEL_DATABASE_URL);
if (!["postgresql:", "postgres:"].includes(database.protocol) || database.pathname.length < 2) {
  throw new Error("TRAVEL_DATABASE_URL must name a PostgreSQL database.");
}
function databaseUrl(schema) {
  const url = new URL(database);
  url.searchParams.set("schema", schema);
  return url.href;
}
const secret = () => randomBytes(32).toString("hex");
const JWT_SECRET = secret();
const BOOKING_SERVICE_TOKEN = secret();
const INVENTORY_SERVICE_TOKEN = secret();
const configs = {
  "services/auth-service": { DATABASE_URL: databaseUrl("auth"), JWT_SECRET },
  "services/search-service": { DATABASE_URL: databaseUrl("search"), INVENTORY_SERVICE_TOKEN },
  "services/booking-service": { DATABASE_URL: databaseUrl("booking"), JWT_SECRET, INVENTORY_SERVICE_TOKEN, BOOKING_SERVICE_TOKEN },
  "services/payment-service": { DATABASE_URL: databaseUrl("payment"), JWT_SECRET, BOOKING_SERVICE_TOKEN,
    RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "", RAZORPAY_WEBHOOK_SECRET: "" },
  "services/ai-assistant-service": { JWT_SECRET, GOOGLE_API_KEY: "", GEMINI_MODEL: "",
    LANGSMITH_TRACING: "false", LANGSMITH_API_KEY: "", LANGSMITH_PROJECT: "travelplanner" },
  tests: { SEARCH_DATABASE_URL: databaseUrl("search"), JWT_SECRET, BOOKING_SERVICE_TOKEN },
};
const files = Object.entries(configs).map(([dir, values]) => ({
  path: new URL("../" + dir + "/.env", import.meta.url),
  body: Object.entries(values).map(([key, value]) => key + "=" + value).join("\n") + "\n",
}));
if (files.some(file => existsSync(file.path))) throw new Error("Existing service or test .env found. Run init-env only in a fresh checkout.");
const created = [];
try {
  for (const file of files) {
    const fd = openSync(file.path, "wx", 0o600);
    created.push(file.path);
    try { writeFileSync(fd, file.body); } finally { closeSync(fd); }
  }
} catch (err) {
  for (const path of created) unlinkSync(path);
  throw err;
}
console.log("Local settings created. Fill in the payment and assistant provider settings before starting those services.");
