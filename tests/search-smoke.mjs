import assert from "node:assert/strict";
import test from "node:test";

// Dated searches can populate sandbox inventory. These checks never reserve it.
const gateway = process.env.GATEWAY_URL || "http://localhost:4000";

test("dated searches and the trip planner share stable sandbox inventory", async () => {
  const indiaDate = days => new Date(Date.now() + days * 86400000 + 19800000).toISOString().slice(0, 10);
  const checkIn = indiaDate(24);
  const checkOut = indiaDate(27);
  const route = { origin: "Delhi, IN", departure: checkIn };
  const [first, second] = await Promise.all([search("Jaipur, IN", route), search("Jaipur", route)]);
  assert.ok(first.flights.length);
  assert.deepEqual(first.flights.map(f => f.id), second.flights.map(f => f.id));
  assert.ok(first.flights.every(f => f.origin === "DEL" && f.destination === "JAI"));
  const stays = await search("Jaipur", { checkIn, checkOut });
  assert.ok(stays.hotels.length);
  const response = await fetch(gateway + "/search/trip?" + new URLSearchParams({ from: "DEL", to: "Jaipur", checkIn, checkOut }));
  assert.ok(response.ok);
  const plan = await response.json();
  assert.equal(plan.outbound[0].id, first.flights[0].id);
  assert.equal(plan.hotelOptions[0].id, stays.hotels[0].id);
  assert.equal(plan.hotelOptions[0].stayInr, stays.hotels[0].pricePerNightInr * 3);
  const capped = await search("Jaipur", { ...route, maxFlightPrice: 1 });
  assert.deepEqual(capped.flights, []);
});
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
