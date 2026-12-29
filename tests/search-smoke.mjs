import assert from "node:assert/strict";
import test from "node:test";

// Read-only check against the running development gateway and indexed demo inventory.
const gateway = process.env.GATEWAY_URL || "http://localhost:4000";
async function search(destination, filters = {}) {
  const url = new URL("/search", gateway);
  url.search = new URLSearchParams({ destination, ...filters });
  const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.searchMode, "fuzzy", "Start Elasticsearch and rebuild the inventory index");
  return data;
}

test("misspelled destinations and independent price caps through the gateway", async () => {
  const all = await search("Goa");
  assert.ok(all.flights.length && all.hotels.length, "Refresh the Goa demo inventory");
  assert.ok(all.flights.every(f => Date.parse(f.departureTime) > Date.now()));
  const typo = await search("Gao");
  assert.equal(typo.destination, "Goa");
  const ids = rows => rows.map(row => row.id).sort();
  assert.deepEqual(ids(typo.flights), ids(all.flights));
  assert.deepEqual(ids(typo.hotels), ids(all.hotels));
  const fare = Math.min(...all.flights.map(f => f.priceInr));
  const nightly = Math.min(...all.hotels.map(h => h.pricePerNightInr));
  for (const caps of [{ maxFlightPrice: fare }, { maxHotelPrice: nightly }, { maxHotelPrice: nightly, maxFlightPrice: fare }]) {
    const filtered = await search("Gao", caps);
    assert.deepEqual(ids(filtered.flights), ids(all.flights.filter(f => f.priceInr <= (caps.maxFlightPrice ?? Infinity))));
    assert.deepEqual(ids(filtered.hotels), ids(all.hotels.filter(h => h.pricePerNightInr <= (caps.maxHotelPrice ?? Infinity))));
  }
  const unknown = await search("zzzzqqqq");
  assert.deepEqual(unknown.flights, []);
  assert.deepEqual(unknown.hotels, []);
});
