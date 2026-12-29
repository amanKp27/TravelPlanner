CREATE TABLE "outbox_events" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "outbox_events_bookingId_eventType_key"
    ON "outbox_events" ("bookingId", "eventType");

CREATE INDEX "outbox_events_publishedAt_createdAt_idx"
    ON "outbox_events" ("publishedAt", "createdAt");
