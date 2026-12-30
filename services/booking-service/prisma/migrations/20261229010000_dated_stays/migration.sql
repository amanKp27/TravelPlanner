ALTER TABLE "bookings" ADD COLUMN "checkIn" DATE, ADD COLUMN "checkOut" DATE,
  ADD COLUMN "unitPriceInr" DOUBLE PRECISION, ADD COLUMN "requestId" TEXT,
  ADD CONSTRAINT "valid_stay" CHECK (
    ("checkIn" IS NULL AND "checkOut" IS NULL) OR
    ("itemType" = 'HOTEL' AND "checkIn" IS NOT NULL AND "checkOut" IS NOT NULL AND "checkOut" > "checkIn")
  );
CREATE UNIQUE INDEX "bookings_userId_requestId_key" ON "bookings" ("userId","requestId");
CREATE INDEX "bookings_itemId_checkIn_checkOut_idx" ON "bookings" ("itemId","checkIn","checkOut");
