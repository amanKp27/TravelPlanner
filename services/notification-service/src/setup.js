import { readFile } from "node:fs/promises";
import { createPool } from "./config.js";

const pool = createPool();
try {
  await pool.query(await readFile(new URL("../schema.sql", import.meta.url), "utf8"));
  console.log("Notification receipt table is ready.");
} finally {
  await pool.end();
}
