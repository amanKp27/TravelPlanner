import { test } from "node:test";
import assert from "node:assert/strict";
import { searchSerpApi } from "./src/serpapi.js";

const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const departure = day(15);
const returnDate = day(19);

function fixture(t, responses) {
  const queries = [];
  t.mock.method(globalThis, "fetch", async url => {
    queries.push(url.searchParams);
    return Response.json(responses.shift());
  });
  return queries;
}

test("round trip uses the selected outbound and sends only the booking token to sellers", async t => {
  const leg = { airline: "Test", flight_number: "XX 12", departure_airport: { id: "BOM", time: departure + " 10:00" },
    arrival_airport: { id: "GOI", time: departure + " 11:00" } };
  const queries = fixture(t, [
    { best_flights: [{ flights: [leg], price: 9000, departure_token: "chosen" }] },
    { other_flights: [{ flights: [leg], price: 9000, booking_token: "pair" }] },
    { booking_options: [{ together: { book_with: "Seller", price: 9000,
      booking_request: { url: "https://www.google.com/travel/clk/f", post_data: "u=example" } } }] },
  ]);
  const [out] = await searchSerpApi({ kind: "flight", origin: "Mumbai", destination: "Goa", departure, returnDate, adults: 2 }, "fixture");
  const [back] = await searchSerpApi(out.next, "fixture");
  const [seller] = await searchSerpApi(back.booking, "fixture");
  assert.equal(seller.postData, "u=example");
  assert.equal(queries[1].get("departure_token"), "chosen");
  assert.equal(queries[2].has("departure_token"), false);
  assert.equal(queries[2].get("booking_token"), "pair");
  for (const params of queries) {
    assert.equal(params.get("type"), "1");
    assert.equal(params.get("return_date"), returnDate);
    assert.equal(params.get("adults"), "2");
  }
});

test("hotel search preserves a pool constraint, stay total and map coordinates", async t => {
  const queries = fixture(t, [{ properties: [{ name: "Stay", images:[{original_image:"https://example.org/full.jpg",thumbnail:"https://example.org/small.jpg"}], total_rate: { extracted_lowest: 5600 },
    gps_coordinates: { latitude: 15, longitude: 73 }, amenities: ["Outdoor pool"] }] }]);
  const [stay] = await searchSerpApi({ kind: "hotel", destination: "Goa", checkIn: departure,
    checkOut: returnDate, adults: 2, amenity: "6" }, "fixture");
  assert.equal(queries[0].get("amenities"), "6");
  assert.deepEqual(stay.coordinates, [15,73]);
  assert.equal(stay.photo,"https://example.org/full.jpg");
  assert.equal(stay.thumbnail,"https://example.org/small.jpg");
  assert.equal(stay.amount, 5600);
  assert.equal(stay.nightly, false);
});
