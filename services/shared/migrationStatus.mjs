import {createHash} from "node:crypto";
import {readdirSync,readFileSync} from "node:fs";

export const schemas = ["auth","search","booking","payment"];

// Only static service names are interpolated. A missing history table on a
// new database sends startup through Prisma's normal initialization path.
export const historyQuery = schemas.map(schema =>
  `SELECT '${schema}' AS service, migration_name, checksum, finished_at
     FROM "${schema}"."_prisma_migrations" WHERE rolled_back_at IS NULL`
).join(" UNION ALL ");

export function pendingSchemas(rows) {
  return schemas.filter(service => {
    const folder = new URL(`../${service}-service/prisma/migrations/`, import.meta.url);
    const expected = readdirSync(folder,{withFileTypes:true}).filter(entry=>entry.isDirectory());
    const applied = rows.filter(row=>row.service===service);
    if (!expected.length || applied.length!==expected.length || applied.some(row=>!row.finished_at)) return true;
    return expected.some(({name})=>{
      const sql = readFileSync(new URL(name+"/migration.sql",folder));
      const checksum = createHash("sha256").update(sql).digest("hex");
      return !applied.some(row=>row.migration_name===name && row.checksum===checksum);
    });
  });
}
