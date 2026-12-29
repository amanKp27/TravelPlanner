import dotenv from "dotenv";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

dotenv.config();

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL;

const pool = new Pool({ connectionString });
const schema = connectionString ? new URL(connectionString).searchParams.get("schema") || undefined : undefined;
const adapter = new PrismaPg(pool, { schema });
const prisma = new PrismaClient({ adapter });

export default prisma;
