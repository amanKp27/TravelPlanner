import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import pg from "pg";
import nodemailer from "nodemailer";

function readEnv(relativePath) {
  const path = new URL(relativePath, import.meta.url);
  return existsSync(path) ? parse(readFileSync(path)) : {};
}

const env = { ...readEnv("../.env"), ...process.env };
// Local services share one PostgreSQL database with separate schemas.
export const databaseUrl = env.DATABASE_URL || readEnv("../../booking-service/.env").DATABASE_URL;
export const brokerUrl = env.RABBITMQ_URL || "amqp://127.0.0.1";
export const queue = env.NOTIFICATION_QUEUE || "travelplanner.booking-confirmations";

export function createPool(connectionString = databaseUrl) {
  if (!connectionString) throw new Error("Set DATABASE_URL in notification-service/.env");
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
  pool.on("error", (err) => console.error("Idle PostgreSQL connection failed", err.message));
  return pool;
}

export function createMailer() {
  return nodemailer.createTransport({
    host: env.SMTP_HOST || "127.0.0.1", port: 1025, secure: false,
    allowInternalNetworkInterfaces: true,
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10000,
  });
}
