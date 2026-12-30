import { prisma } from "./db.js";
import { redis } from "./redis.js";
import { z } from "zod";

const paymentSchema = z.object({
  bookingId: z.string().min(1),
  idempotencyKey: z.string().min(1),
});

export function paymentCacheKey(userId, idempotencyKey) {
  return `payment:v2:${JSON.stringify([userId, idempotencyKey])}`;
}

export function createPaymentHandler({ fetchBooking, createOrder, keyId }) {
  return async function createPayment(req, res) {
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const { bookingId, idempotencyKey } = parsed.data;
    const userId = req.user.id;
    const cacheKey = paymentCacheKey(userId, idempotencyKey);
    const uniqueKey = { userId_idempotencyKey: { userId, idempotencyKey } };

    function replyWithPayment(payment, httpStatus) {
      if (payment.bookingId !== bookingId) {
        return res.status(409).json({
          error: "This idempotency key already belongs to another booking",
        });
      }

      if (!payment.gatewayReference) {
        return res.status(409).json({
          code: "ORDER_PENDING",
          paymentId: payment.id,
          error: "The order is still being created or awaiting reconciliation",
        });
      }

      return res.status(httpStatus).json({
        payment,
        razorpayOrderId: payment.gatewayReference,
        razorpayKeyId: keyId,
      });
    }

    // Cache only the ID. Read the current payment status from PostgreSQL.
    const cachedId = await redis.get(cacheKey).catch(() => null);
    let existing = null;

    if (cachedId) {
      existing = await prisma.payment.findFirst({
        where: { id: cachedId, userId, idempotencyKey },
      });
    }

    if (!existing) {
      existing = await prisma.payment.findUnique({ where: uniqueKey });
    }

    if (existing) {
      if (existing.status === "PENDING" && existing.bookingId === bookingId) {
        const response = await fetchBooking(bookingId, req.get("authorization"));
        if (!response.ok) return res.status(response.status).json({error:"Could not check booking."});
        const { booking } = await response.json();
        if (booking.status !== "PENDING" || Date.parse(booking.holdUntil) <= Date.now())
          return res.status(409).json({error:"This reservation is no longer payable."});
      }
      return replyWithPayment(existing, 200);
    }

    // A new attempt needs an owned booking that is still awaiting payment.
    let bookingResponse;
    try {
      bookingResponse = await fetchBooking(bookingId, req.get("authorization"));
    } catch {
      return res.status(503).json({ error: "Booking service is unavailable" });
    }

    if (bookingResponse.status === 404) {
      return res.status(404).json({ error: "Booking not found" });
    }
    if (bookingResponse.status === 401) {
      return res.status(401).json({ error: "Please sign in again" });
    }
    if (!bookingResponse.ok) {
      return res.status(503).json({ error: "Could not check booking status" });
    }

    const { booking } = await bookingResponse.json();

    if (booking.userId !== userId) {
      return res.status(404).json({ error: "Booking not found" });
    }
    if (booking.status !== "PENDING" || Date.parse(booking.holdUntil) <= Date.now()) {
      return res.status(409).json({ error: "Booking is not awaiting payment" });
    }

    // Concurrent inserts compete on the database uniqueness constraint.
    // Only the request that inserted the row may contact the provider.
    const inserted = await prisma.payment.createMany({
      data: [{
        userId,
        bookingId,
        idempotencyKey,
        amountInr: booking.totalPriceInr,
        status: "PENDING",
      }],
      skipDuplicates: true,
    });

    const payment = await prisma.payment.findUniqueOrThrow({ where: uniqueKey });

    if (inserted.count === 0) {
      return replyWithPayment(payment, 200);
    }

    let updated;
    try {
      const order = await createOrder({
        amount: Math.round(payment.amountInr * 100),
        currency: "INR",
        receipt: payment.id,
      });

      if (!order?.id) {
        throw new Error("Provider returned no order ID");
      }

      updated = await prisma.payment.update({
        where: { id: payment.id },
        data: { gatewayReference: order.id },
      });
    } catch (err) {
      // A timeout can happen after the provider accepted the request.
      // Keep the row and its receipt so the outcome can be reconciled.
      console.error("Could not finalize order for payment", payment.id, err.message);
      return res.status(503).json({
        code: "ORDER_PENDING",
        paymentId: payment.id,
        error: "Could not verify the order outcome. Keep the same idempotency key.",
      });
    }

    await redis.set(cacheKey, updated.id, { EX: 86400 }).catch(() => {});
    return replyWithPayment(updated, 201);
  };
}
