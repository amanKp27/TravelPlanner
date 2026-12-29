import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import jwt from "jsonwebtoken";

import { createPaymentHandler, paymentCacheKey } from "../src/createPayment.js";
import { requireAuth } from "../src/requireAuth.js";
import { prisma } from "../src/db.js";
import { redis } from "../src/redis.js";

test("payment retries reuse one provider order, including after Redis eviction", async () => {
  const userId = randomUUID();
  const otherUserId = randomUUID();
  const bookingId = randomUUID();
  const otherBookingId = randomUUID();
  const key = randomUUID();
  const uncertainKey = randomUUID();

  const owners = new Map([
    [bookingId, userId],
    [otherBookingId, otherUserId],
  ]);

  const providerStarted = Promise.withResolvers();
  const releaseProvider = Promise.withResolvers();
  let providerCalls = 0;
  let simulateTimeout = false;

  const app = express();
  app.use(express.json());
  app.post(
    "/payments",
    requireAuth,
    createPaymentHandler({
      keyId: "test-key",

      async fetchBooking(id) {
        return Response.json({
          booking: {
            id,
            userId: owners.get(id),
            status: "PENDING",
            totalPriceInr: 1800,
          },
        });
      },

      async createOrder({ amount, currency, receipt }) {
        providerCalls++;
        assert.equal(amount, 180000);
        assert.equal(currency, "INR");

        if (simulateTimeout) throw new Error("simulated provider timeout");

        providerStarted.resolve();
        await releaseProvider.promise;
        return { id: `order_${receipt}` };
      },
    }),
  );

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/payments`;

  async function post(owner, id, idempotencyKey) {
    const token = jwt.sign({ sub: owner }, process.env.JWT_SECRET, {
      expiresIn: "5m",
    });

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ bookingId: id, idempotencyKey }),
      signal: AbortSignal.timeout(10000),
    });

    return { status: response.status, body: await response.json() };
  }

  try {
    const firstRequest = post(userId, bookingId, key);

    // Fail promptly if the first request exits before reaching the provider.
    await Promise.race([
      providerStarted.promise,
      firstRequest.then(({ status }) => {
        throw new Error(`First request returned ${status} before creating an order`);
      }),
    ]);

    const overlapping = await post(userId, bookingId, key);
    assert.equal(overlapping.status, 409);
    assert.equal(overlapping.body.code, "ORDER_PENDING");
    assert.equal(providerCalls, 1);

    releaseProvider.resolve();
    const first = await firstRequest;
    assert.equal(first.status, 201);
    assert.equal(overlapping.body.paymentId, first.body.payment.id);

    const cacheKey = paymentCacheKey(userId, key);
    assert.equal(await redis.get(cacheKey), first.body.payment.id);
    await redis.del(cacheKey);

    const replay = await post(userId, bookingId, key);
    assert.equal(replay.status, 200);
    assert.equal(replay.body.payment.id, first.body.payment.id);
    assert.equal(replay.body.razorpayOrderId, first.body.razorpayOrderId);
    assert.equal(providerCalls, 1);
    assert.equal(
      await prisma.payment.count({ where: { userId, idempotencyKey: key } }),
      1,
    );

    // The same user cannot apply that key to a different booking.
    const mismatch = await post(userId, otherBookingId, key);
    assert.equal(mismatch.status, 409);
    assert.equal(providerCalls, 1);

    // Another user can independently use the same key for their own booking.
    const other = await post(otherUserId, otherBookingId, key);
    assert.equal(other.status, 201);
    assert.notEqual(other.body.payment.id, first.body.payment.id);
    assert.equal(providerCalls, 2);

    // An ambiguous provider failure must not trigger a second provider call.
    simulateTimeout = true;
    const timedOut = await post(userId, bookingId, uncertainKey);
    assert.equal(timedOut.status, 503);
    assert.equal(timedOut.body.code, "ORDER_PENDING");

    const uncertainReplay = await post(userId, bookingId, uncertainKey);
    assert.equal(uncertainReplay.status, 409);
    assert.equal(uncertainReplay.body.paymentId, timedOut.body.paymentId);
    assert.equal(providerCalls, 3);
  } finally {
    releaseProvider.resolve();
    await new Promise((resolve) => server.close(resolve));
    try {
      await redis.del([
        paymentCacheKey(userId, key),
        paymentCacheKey(otherUserId, key),
        paymentCacheKey(userId, uncertainKey),
      ]);
      await prisma.payment.deleteMany({
        where: { userId: { in: [userId, otherUserId] } },
      });
    } finally {
      await redis.close();
      await prisma.$disconnect();
    }
  }
});