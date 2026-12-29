import express from "express";
import dotenv from "dotenv";
import { z } from "zod";
import { prisma } from "./db.js";
import {createPaymentHandler} from "./createPayment.js";
import { requireAuth } from "./requireAuth.js";
import crypto from "node:crypto";
import Razorpay from "razorpay";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 4004;
const BOOKING_SERVICE_URL =
  process.env.BOOKING_SERVICE_URL || "http://localhost:4003";

const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});

function asyncHandler(fn) {
  return (req, res, next) => fn(req, res, next).catch(next);
}

async function markPaymentSucceeded(payment) {
  let updated = payment;

  if(payment.status !== "SUCCEEDED"){
    updated = await prisma.payment.update({
      where:{id:payment.id},
      data:{status:"SUCCEEDED"},
    });
  }

  const confirmation = await fetch(
    `${BOOKING_SERVICE_URL}/internal/bookings/${encodeURIComponent(payment.bookingId)}/confirm`,
    {
      method:"PATCH",
      headers:{
        "x-service-token":process.env.BOOKING_SERVICE_TOKEN,
      },
    },
  );

  if(!confirmation.ok){
    throw new Error(
      `Booking confirmation failed with HTTP ${confirmation.status}`,
    );
  }

  return updated;
}

app.post(
  "/webhooks/razorpay",
  express.raw({ type: "*/*" }),
  asyncHandler(async (req, res) => {
    const signature = req.headers["x-razorpay-signature"];
    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(req.body)
      .digest("hex");

    if (signature !== expectedSignature) {
      return res.status(400).json({ error: "invalid webhook signature" });
    }

    const event = JSON.parse(req.body);

    if (event.event === "payment.captured") {
      const orderId = event.payload?.payment?.entity?.order_id;
      if(typeof orderId !== "string" || !orderId){
        return res.json({received:true});
      }

      const payment = await prisma.payment.findFirst({
        where: { gatewayReference: orderId },
      });

      if (payment) {
        await markPaymentSucceeded(payment);
      }
    }

    res.json({ received: true });
  }),
);

app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "payment-service" });
});

const paymentSchema = z.object({
  bookingId: z.string().min(1),
  idempotencyKey: z.string().min(1),
});

const LOCK_TTL_MS = 30_000;
const RESULT_TTL_MS = 24 * 60 * 60 * 1000;

app.post(
  "/payments",
  requireAuth,
  asyncHandler(
    createPaymentHandler({
      keyId: process.env.RAZORPAY_KEY_ID,

      fetchBooking: (bookingId, authorization) =>
        fetch(`${BOOKING_SERVICE_URL}/bookings/${encodeURIComponent(bookingId)}`, {
          headers: { Authorization: authorization },
          signal: AbortSignal.timeout(10000),
        }),

      createOrder: (options) => razorpay.orders.create(options),
    }),
  ),
);

const verifySchema = z.object({
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

app.post(
  "/payments/:id/verify",
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = verifySchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0].message });
    }

    const payment = await prisma.payment.findUnique({
      where: { id: req.params.id },
    });

    if (!payment || payment.userId !== req.user.id) {
      return res.status(404).json({ error: "Payment not found" });
    }

    if(!payment.gatewayReference){
      return res.status(409).json({
        code:"ORDER_PENDING",
        error:"The provider order is not ready for verification",
      });
    }

    const { razorpay_payment_id, razorpay_signature } = parsed.data;

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${payment.gatewayReference}|${razorpay_payment_id}`)
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      return res
        .status(400)
        .json({ error: "payment signature verification failed" });
    }

    const providerPayment = await razorpay.payments.fetch(razorpay_payment_id);

    if (
      providerPayment.order_id !== payment.gatewayReference ||
      providerPayment.currency !== "INR" ||
      Number(providerPayment.amount) !== Math.round(payment.amountInr * 100)
    ) {
      return res.status(400).json({ error: "Payment details do not match this booking" });
    }

    if (providerPayment.status === "authorized") {
      return res.status(202).json({
        code: "CAPTURE_PENDING",
        message: "Payment was authorized. Waiting for capture.",
      });
    }

    if (providerPayment.status !== "captured") {
      return res.status(409).json({
        error: `Payment status is ${providerPayment.status}`,
      });
    }

    const updated = await markPaymentSucceeded(payment);

    res.json({ payment: updated });
  }),
);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
});

app.listen(PORT, () => {
  console.log("payment-service listening on port " + PORT);
});
