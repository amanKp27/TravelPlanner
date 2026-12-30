// Run npm test from tests/ with search-service and booking-service on a test DB.
// Leave the notification worker off for these synthetic users and failure fixtures.
// Set JWT_SECRET and BOOKING_SERVICE_TOKEN to the values used by booking-service.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import pg from "pg";
import dotenv from "dotenv";

dotenv.config();

const BOOKING_URL = process.env.BOOKING_SERVICE_URL || "http://localhost:4003";
const JWT_SECRET = process.env.JWT_SECRET;
const SEATS = 3;
const CONCURRENT_REQUESTS = 8;

assert.ok(process.env.SEARCH_DATABASE_URL, "Set SEARCH_DATABASE_URL to the test database");
const pool = new pg.Pool({
  connectionString: process.env.SEARCH_DATABASE_URL,
  options: "-c search_path=search",
});

let testFlightId;

test("dated stays quote the full price and serialize overlapping last-room requests", async t => {
  const itemId = randomUUID();
  const userId = randomUUID();
  const token = jwt.sign({ sub: userId }, JWT_SECRET);
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  const date = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const input = { itemType: "HOTEL", itemId, quantity: 1, checkIn: date(7), checkOut: date(10), expectedTotalInr: 2700 };
  const post = (path, body) => fetch(BOOKING_URL + path, { method: "POST", headers, body: JSON.stringify(body) });
  await pool.query('INSERT INTO hotels (id, name, city, "pricePerNightInr", "roomsAvailable") VALUES ($1,$2,$3,900,1)', [itemId,"Race Inn","Race City"]);
  t.after(async () => {
    await pool.query('DELETE FROM booking.bookings WHERE "itemId" = $1',[itemId]);
    await pool.query('DELETE FROM hotels WHERE id = $1',[itemId]);
  });
  const quote = await post("/bookings/quote", input);
  assert.equal(quote.status, 200);
  assert.equal((await quote.json()).quote.totalPriceInr, 2700);
  assert.equal((await post("/bookings", { ...input, expectedTotalInr: 900 })).status, 409);
  const contenders = [
    { ...input, requestId: randomUUID() },
    { ...input, checkIn: date(8), checkOut: date(11), requestId: randomUUID() },
  ];
  const replies = await Promise.all(contenders.map(body => post("/bookings",body)));
  assert.deepEqual(replies.map(r => r.status).sort(), [201,409]);
  const winner = replies.findIndex(r => r.status === 201);
  const first = (await replies[winner].json()).booking;
  assert.equal(first.totalPriceInr, 2700);
  assert.equal(first.unitPriceInr, 900);
  const replay = await post("/bookings",contenders[winner]);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).booking.id,first.id);
  assert.equal((await post("/bookings/quote", input)).status, 409);
  const next = await post("/bookings",{ ...input, checkIn: first.checkOut.slice(0,10), checkOut: date(14), expectedTotalInr: undefined });
  assert.equal(next.status, 201);
  assert.equal((await post("/bookings",{ ...input, checkOut: input.checkIn })).status, 400);
});

before(async () => {
  // A dedicated test flight, not one of the real seeded ones -- so this
  // test is self-contained and repeatable without depending on (or
  // trampling) whatever's currently in the regular seed data.
  assert.ok(JWT_SECRET, "Set JWT_SECRET in the test environment");
  assert.ok(process.env.BOOKING_SERVICE_TOKEN, "Set BOOKING_SERVICE_TOKEN in the test environment");
  const r = await pool.query(
    `INSERT INTO flights
       (id, airline, "flightNumber", origin, destination, "destinationCity",
        "departureTime", "arrivalTime", "priceInr", "seatsAvailable")
     VALUES
       (gen_random_uuid()::text, 'TestAir', 'TA-000', 'XXX', 'YYY',
        'Concurrencyville', now() + interval '1 day', now() + interval '1 day 2 hours', 1000, $1)
     RETURNING id`,
    [SEATS],
  );
  testFlightId = r.rows[0].id;
});

after(async () => {
  try {
    if (testFlightId) {
      await pool.query(
        `DELETE FROM booking.outbox_events WHERE "bookingId" IN
           (SELECT id FROM booking.bookings WHERE "itemId" = $1)`,
        [testFlightId],
      );
      await pool.query(`DELETE FROM booking.bookings WHERE "itemId" = $1`, [testFlightId]);
      await pool.query(`DELETE FROM flights WHERE id = $1`, [testFlightId]);
    }
  } finally {
    await pool.end();
  }
});

test(`exactly ${SEATS} of ${CONCURRENT_REQUESTS} simultaneous bookings succeed, and no seat is oversold`, async (t) => {
  const token = jwt.sign(
    { sub: "concurrency-tester", email: "test@example.com" },
    JWT_SECRET,
    { expiresIn: "1h" },
  );

  // Promise.all, deliberately not a for-loop with await inside it -- the
  // whole point is these fire at the same instant, not one after another.
  // A for-loop would just be re-testing the sequential case from 3.3a.
  const results = await Promise.all(
    Array.from({ length: CONCURRENT_REQUESTS }, () =>
      fetch(`${BOOKING_URL}/bookings`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ itemType: "FLIGHT", itemId: testFlightId, quantity: 1 }),
      }),
    ),
  );

  const succeeded = results.filter((r) => r.status === 201).length;
  const failed = results.filter((r) => r.status === 409).length;

  assert.equal(succeeded, SEATS, `expected exactly ${SEATS} successful bookings`);
  assert.equal(failed, CONCURRENT_REQUESTS - SEATS, "the rest should fail cleanly with 409, not error out some other way");

  const { rows } = await pool.query(`SELECT "seatsAvailable" FROM flights WHERE id = $1`, [testFlightId]);
  assert.equal(rows[0].seatsAvailable, 0, "no seats should be left negative or oversold");

  const { rows: bookings } = await pool.query(
    `SELECT id, status FROM booking.bookings WHERE "itemId" = $1`,
    [testFlightId],
  );
  assert.equal(bookings.length, SEATS, "one booking per reserved seat");
  assert.ok(bookings.every((booking) => booking.status === "PENDING"), "all new bookings await payment");

  const bookingId = bookings[0].id;
  const publicUrl = `${BOOKING_URL}/bookings/${bookingId}`;
  const confirmUrl = `${BOOKING_URL}/internal/bookings/${bookingId}/confirm`;
  const ownerHeaders = { Authorization: `Bearer ${token}` };

  await t.test("only the owner can read the booking", async () => {
    const ownerRead = await fetch(publicUrl, { headers: ownerHeaders });
    assert.equal(ownerRead.status, 200);
    assert.equal((await ownerRead.json()).booking.id, bookingId);

    const anonymousRead = await fetch(publicUrl);
    assert.equal(anonymousRead.status, 401);

    const otherToken = jwt.sign({ sub: "another-test-user" }, JWT_SECRET, { expiresIn: "5m" });
    const otherRead = await fetch(publicUrl, { headers: { Authorization: `Bearer ${otherToken}` } });
    assert.equal(otherRead.status, 404);
  });

  await t.test("the owner's credentials cannot confirm a booking", async () => {
    const request = { method: "PATCH", headers: ownerHeaders };
    const publicConfirmation = await fetch(`${publicUrl}/confirm`, request);
    assert.equal(publicConfirmation.status, 404);

    const internalConfirmation = await fetch(confirmUrl, request);
    assert.equal(internalConfirmation.status, 401);

    const ownerRead = await fetch(publicUrl, { headers: ownerHeaders });
    assert.equal(ownerRead.status, 200);
    assert.equal((await ownerRead.json()).booking.status, "PENDING");
  });

  await t.test("concurrent confirmations and a later retry produce one booking event", async () => {
    const confirm = () => fetch(confirmUrl, {
      method: "PATCH",
      headers: { "x-service-token": process.env.BOOKING_SERVICE_TOKEN },
    });
    const responses = await Promise.all([confirm(), confirm()]);
    responses.push(await confirm());
    for (const confirmed of responses) {
      assert.equal(confirmed.status, 200);
      const { booking } = await confirmed.json();
      assert.equal(booking.id, bookingId);
      assert.equal(booking.status, "CONFIRMED");
    }

    const { rows: events } = await pool.query(
      `SELECT "eventType", payload FROM booking.outbox_events WHERE "bookingId" = $1`,
      [bookingId],
    );
    assert.deepEqual(events, [{
      eventType: "BookingConfirmed",
      payload: {
        bookingId, userId: "concurrency-tester", itemType: "FLIGHT", itemId: testFlightId,
        quantity: 1, totalPriceInr: 1000,
      },
    }]);
  });

  await t.test("an outbox write failure rolls back the booking confirmation", async () => {
    const otherId = bookings[1].id;
    // A conflicting fixture makes the event insert fail after the status update.
    await pool.query(
      `INSERT INTO booking.outbox_events (id, "bookingId", "eventType", payload)
       VALUES (gen_random_uuid()::text, $1, 'BookingConfirmed', '{}'::jsonb)`,
      [otherId],
    );
    const response = await fetch(`${BOOKING_URL}/internal/bookings/${otherId}/confirm`, {
      method: "PATCH",
      headers: { "x-service-token": process.env.BOOKING_SERVICE_TOKEN },
    });
    assert.equal(response.status, 500);
    const { rows } = await pool.query("SELECT status FROM booking.bookings WHERE id = $1", [otherId]);
    assert.equal(rows[0].status, "PENDING");
  });

  await t.test("a stale flight result cannot be booked after departure", async () => {
    await pool.query(
      `UPDATE flights SET "departureTime" = (now() AT TIME ZONE 'UTC') - interval '1 hour',
         "seatsAvailable" = 1 WHERE id = $1`,
      [testFlightId],
    );
    const response = await fetch(`${BOOKING_URL}/bookings`, {
      method: "POST",
      headers: { ...ownerHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ itemType: "FLIGHT", itemId: testFlightId, quantity: 1 }),
    });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "flight has departed");
    const flight = await pool.query('SELECT "seatsAvailable" FROM flights WHERE id = $1', [testFlightId]);
    assert.equal(flight.rows[0].seatsAvailable, 1);
  });
});
