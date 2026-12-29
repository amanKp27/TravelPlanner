import dotenv from "dotenv";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

dotenv.config();

const connectionString = process.env.DATABASE_URL;
const schema = connectionString ? (new URL(connectionString).searchParams.get("schema") || "public") : "public";

const pool = new pg.Pool({
  connectionString,
  options: `-c search_path=${schema}`,
});
const adapter = new PrismaPg(pool, { schema });

export const prisma = new PrismaClient({ adapter });