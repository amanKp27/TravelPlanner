import { test } from "node:test";
import assert from "node:assert/strict";
import { searchDuffel } from "./src/duffel.js";

test("Duffel requests preserve route, hotel dates, currency and offer IDs", async t => {
  const date = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
  const checkIn = date(20);
  const checkOut = date(23);
  const offer = {
    id: "off_example", owner: { name: "Example" }, total_amount: "200.50", total_currency: "GBP",
    slices: [{ segments: [{
      marketing_carrier: { iata_code: "ZZ" }, marketing_carrier_flight_number: "42",
      origin: { iata_code: "BOM" }, destination: { iata_code: "GOI" },
      departing_at: checkIn + "T08:00:00", arriving_at: checkIn + "T09:00:00",
    }] }],
  };
  const hotel = { id: "srr_example", cheapest_rate_total_amount: "453.00", cheapest_rate_currency: "USD",
    accommodation: { name: "Example Inn", rooms: [{ name: "Single", rates: [
      { id: "rat_example", total_amount: "453.00", total_currency: "USD" },
    ] }] } };
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.headers.Authorization, "Bearer fixture");
    assert.equal(options.headers["Duffel-Version"], "v2");
    calls.push({ url, options });
    const data = [{ offers: [offer] }, offer, { results: [hotel] }, hotel][calls.length - 1];
    return Response.json({ data });
  });
  const flight = await searchDuffel({ kind: "flight", origin: "Mumbai", destination: "Goa", departure: checkIn }, "fixture");
  assert.deepEqual(JSON.parse(calls[0].options.body).data.slices, [{ origin: "BOM", destination: "GOI", departure_date: checkIn }]);
  assert.equal(flight[0].currency, "GBP");
  assert.equal(flight[0].segments[0].number, "ZZ42");
  await searchDuffel({ kind: "refresh", id: flight[0].id }, "fixture");
  assert.equal(calls[1].url, "https://api.duffel.com/air/offers/off_example");
  assert.equal(calls[1].options.method, "GET");
  const stays = await searchDuffel({ kind: "hotel", destination: "Goa", checkIn, checkOut }, "fixture");
  const body = JSON.parse(calls[2].options.body).data;
  assert.equal(body.check_in_date, checkIn);
  assert.equal(body.check_out_date, checkOut);
  assert.equal(body.location.geographic_coordinates.latitude, 15.4909);
  assert.equal(stays[0].amount, "453.00");
  const rates = await searchDuffel({ kind: "rates", id: stays[0].id }, "fixture");
  assert.equal(calls[3].url, "https://api.duffel.com/stays/search_results/srr_example/actions/fetch_all_rates");
  assert.equal(rates[0].currency, "USD");
});

test("supplier failures surface without exposing the token or returning demo offers", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("private", { status: 401 }));
  await assert.rejects(searchDuffel({ kind: "refresh", id: "off_example" }, "private"), /Duffel rejected the configured token/);
});
