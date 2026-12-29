import "dotenv/config";

const endpoint = process.env.ELASTICSEARCH_URL || "http://127.0.0.1:9200";
export const inventoryAlias = process.env.ELASTICSEARCH_INDEX || "travelplanner-inventory";
if (!/^[a-z][a-z0-9_-]*$/.test(inventoryAlias)) throw new Error("Invalid ELASTICSEARCH_INDEX");

export async function elastic(path, { method = "GET", body, bulk = false, allowMissing = false, timeout = 2500 } = {}) {
  const headers = { "Content-Type": bulk ? "application/x-ndjson" : "application/json" };
  if (process.env.ELASTICSEARCH_API_KEY) headers.Authorization = "ApiKey " + process.env.ELASTICSEARCH_API_KEY;
  const response = await fetch(new URL(path, endpoint), {
    method, headers, body: bulk ? body : JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  if (allowMissing && response.status === 404) return null;
  if (!response.ok) throw new Error("Elasticsearch HTTP " + response.status + " on " + path);
  const data = await response.json();
  if (data.timed_out || data._shards?.failed) throw new Error("Incomplete Elasticsearch response");
  return data;
}

export async function matchInventory({ destination, maxFlightPrice, maxHotelPrice }) {
  const path = "/" + inventoryAlias + "/_search";
  const normalized = destination.toLowerCase();
  const match = await elastic(path, { method: "POST", body: {
    size: 1, _source: ["city"], track_total_hits: false,
    query: { bool: { should: [
      { term: { cityKey: { value: normalized, boost: 100 } } },
      { match: { city: { query: destination, fuzziness: "AUTO", operator: "and" } } },
    ] } },
    sort: ["_score", "cityKey", "key"],
  } });
  const best = match.hits.hits[0];
  if (!best) return null;
  const city = best._source.city;
  const flight = [{ term: { kind: "flight" } }, { range: { departure: { gt: new Date().toISOString() } } }];
  const hotel = [{ term: { kind: "hotel" } }];
  if (maxFlightPrice !== undefined) flight.push({ range: { price: { lte: maxFlightPrice } } });
  if (maxHotelPrice !== undefined) hotel.push({ range: { price: { lte: maxHotelPrice } } });
  const query = { bool: {
    filter: [{ term: { cityKey: city.toLowerCase() } }],
    should: [{ bool: { filter: flight } }, { bool: { filter: hotel } }], minimum_should_match: 1,
  } };
  const flights = [];
  const hotels = [];
  let cursor;
  // Read a single index generation even if a rebuild switches the alias mid-search.
  for (;;) {
    const page = await elastic("/" + best._index + "/_search", { method: "POST", body: {
      query, size: 250, sort: ["key"], search_after: cursor, _source: ["kind", "id"], track_total_hits: false,
    } });
    const hits = page.hits.hits;
    for (const { _source: item } of hits) {
      const ids = item.kind === "flight" ? flights : hotels;
      ids.push(item.id);
    }
    if (hits.length < 250) break;
    cursor = hits.at(-1).sort;
  }
  return { city, flights, hotels };
}
