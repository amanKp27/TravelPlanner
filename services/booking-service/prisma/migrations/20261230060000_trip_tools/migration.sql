ALTER TABLE "bookings" ADD COLUMN "holdUntil" TIMESTAMP(3), ADD COLUMN "cancelReason" TEXT;
CREATE INDEX "bookings_status_holdUntil_idx" ON "bookings" ("status","holdUntil");
CREATE TABLE "refunds" (
  "paymentId" TEXT PRIMARY KEY,
  "bookingId" TEXT NOT NULL REFERENCES "bookings"("id"),
  "state" TEXT NOT NULL DEFAULT 'REQUESTED',
  "reference" TEXT,
  "nextCheck" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX "refunds_bookingId_idx" ON "refunds" ("bookingId");