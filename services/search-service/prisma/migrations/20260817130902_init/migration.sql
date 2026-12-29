-- CreateTable
CREATE TABLE "flights" (
    "id" TEXT NOT NULL,
    "airline" TEXT NOT NULL,
    "flightNumber" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "departureTime" TIMESTAMP(3) NOT NULL,
    "arrivalTime" TIMESTAMP(3) NOT NULL,
    "priceInr" DOUBLE PRECISION NOT NULL,
    "seatsAvailable" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "hotels" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "pricePerNightInr" DOUBLE PRECISION NOT NULL,
    "roomsAvailable" INTEGER NOT NULL,
    "rating" DOUBLE PRECISION,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hotels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "flights_destination_idx" ON "flights"("destination");

-- CreateIndex
CREATE INDEX "hotels_city_idx" ON "hotels"("city");

-- AlterTable
ALTER TABLE "flights" ADD COLUMN "destinationCity" TEXT NOT NULL DEFAULT '';
ALTER TABLE "flights" ALTER COLUMN "destinationCity" DROP DEFAULT;

DROP INDEX IF EXISTS "flights_destination_idx";
CREATE INDEX "flights_destinationCity_idx" ON "flights"("destinationCity");