import { DatabaseSync } from "node:sqlite";
import cities from "all-the-cities";

// A read-only local index keeps city lookups independent of Neon and avoids
// retaining the entire world catalog on the free web instance's heap.
const db=new DatabaseSync("cities.sqlite");
db.exec("BEGIN; DROP TABLE IF EXISTS cities; CREATE TABLE cities(key TEXT,name TEXT,country TEXT,lon REAL,lat REAL,population INTEGER)");
const insert=db.prepare("INSERT INTO cities VALUES(?,?,?,?,?,?)");
for(const city of cities){
  const key=city.name.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase();
  insert.run(key,city.name,city.country,...city.loc.coordinates.slice(0,2),city.population);
}
db.exec("CREATE INDEX city_key ON cities(key,population DESC); COMMIT");
db.close();
