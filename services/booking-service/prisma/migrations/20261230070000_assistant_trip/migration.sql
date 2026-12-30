ALTER TABLE "bookings" ADD COLUMN "tripId" TEXT, ADD COLUMN "tripLeg" TEXT,
  ADD COLUMN "travelerName" TEXT, ADD COLUMN "travelerEmail" TEXT;
CREATE UNIQUE INDEX "bookings_userId_tripId_tripLeg_key" ON "bookings" ("userId","tripId","tripLeg");