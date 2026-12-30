import { randomUUID } from "node:crypto";
import prisma from "../src/db.js";
import { elastic, inventoryAlias } from "../src/inventoryIndex.js";

const prefix = inventoryAlias + "-build-";
const index = prefix + randomUUID();
async function write(path, method, body, options) {
  try {
    return await elastic(path, { method, body, timeout: 65000, ...options });
  } catch (cause) {
    throw new Error(`Inventory indexing failed at ${method} ${path}`, { cause });
  }
}

async function rebuild() {
  const [flights, hotels] = await prisma.$transaction([
    prisma.flight.findMany({ where: { departureTime: { gt: new Date() } },
      select: { id: true, destinationCity: true, priceInr: true, departureTime: true } }),
    prisma.hotel.findMany({ select: { id: true, city: true, pricePerNightInr: true } }),
  ], { isolationLevel: "RepeatableRead" });
  const items = [
    ...flights.map(f => ({ id: f.id, kind: "flight", city: f.destinationCity, price: f.priceInr, departure: f.departureTime })),
    ...hotels.map(h => ({ id: h.id, kind: "hotel", city: h.city, price: h.pricePerNightInr })),
  ];
  await write("/" + index, "PUT", {
    settings: { number_of_shards: 1, number_of_replicas: 0 },
    mappings: { dynamic: "strict", properties: {
      key: { type: "keyword" }, id: { type: "keyword" }, kind: { type: "keyword" },
      city: { type: "text" }, cityKey: { type: "keyword" }, price: { type: "double" }, departure: { type: "date" },
    } },
  });
  try {
    for (let i = 0; i < items.length; i += 500) {
      const lines = [];
      for (const item of items.slice(i, i + 500)) {
        const key = item.kind + ":" + item.id;
        lines.push(JSON.stringify({ index: { _id: key } }), JSON.stringify({ ...item, key, cityKey: item.city.toLowerCase() }));
      }
      const result = await write("/" + index + "/_bulk", "POST", lines.join("\n") + "\n", { bulk: true });
      if (result.errors) throw new Error("Elasticsearch rejected inventory documents");
    }
    await write("/" + index + "/_refresh", "POST");
  } catch (err) {
    await write("/" + index, "DELETE");
    throw err;
  }
  const previous = await elastic("/_alias/" + inventoryAlias, { allowMissing: true, timeout: 30000 });
  await write("/_aliases", "POST", { actions: [
    ...Object.keys(previous || {}).filter(name=>name.startsWith(prefix)).map(name=>({
      remove: { index: name, alias: inventoryAlias, must_exist: false }
    })),
    { add: { index, alias: inventoryAlias } },
  ] });
  for (const old of Object.keys(previous || {})) {
    if (old.startsWith(prefix)) await write("/" + old, "DELETE", undefined, { allowMissing: true });
  }
  console.log(`Indexed ${flights.length} future flights and ${hotels.length} hotels.`);
}

try { await rebuild(); } finally { await prisma.$disconnect(); }
