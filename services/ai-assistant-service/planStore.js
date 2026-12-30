import { DatabaseSync } from "node:sqlite";
import pg from "pg";

export async function openPlanStore() {
  if (!process.env.PLANS_DATABASE_URL) {
    return new DatabaseSync(process.env.PLANS_DB || new URL("./plans.sqlite", import.meta.url));
  }
  const pool = new pg.Pool({
    connectionString:process.env.PLANS_DATABASE_URL, max:3,
    connectionTimeoutMillis:15000, options:"-c search_path=assistant"
  });
  pool.on("error",()=>console.error("Idle trip database connection closed"));
  await pool.query("CREATE SCHEMA IF NOT EXISTS assistant");
  // The fixed application statements use positional ? parameters in SQLite.
  return {
    postgres:true,
    exec: sql=>pool.query(sql),
    prepare(sql) {
      let index=0;
      const text=sql.replaceAll("?",()=>"$"+(++index));
      return {
        async get(...args){return (await pool.query(text,args)).rows[0];},
        async all(...args){return (await pool.query(text,args)).rows;},
        async run(...args){return {changes:(await pool.query(text,args)).rowCount};},
      };
    }
  };
}
