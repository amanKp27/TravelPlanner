import amqp from "amqplib";

// The worker sends one message at a time on its own confirm channel.
export async function openBroker(url, queue, retryDelay = 30000) {
  const connection = await amqp.connect(url, { timeout: 5000 });
  const report = (err) => console.error("RabbitMQ", err.message);
  connection.on("error", report);
  try {
    const channel = await connection.createConfirmChannel();
    channel.on("error", report);
    await channel.assertQueue(queue, { durable: true });
    await channel.assertQueue(queue + ".failed", { durable: true });
    await channel.assertQueue(queue + ".retry", {
      durable: true,
      arguments: {
        "x-message-ttl": retryDelay,
        "x-dead-letter-exchange": "",
        "x-dead-letter-routing-key": queue,
        "x-queue-type": "quorum",
        "x-dead-letter-strategy": "at-least-once",
        "x-overflow": "reject-publish",
      },
    });
    return { connection, channel };
  } catch (err) {
    await connection.close().catch(() => {});
    throw err;
  }
}

export async function enqueue(channel, target, eventId, attempt = 0) {
  let returned = false;
  const onReturn = () => { returned = true; };
  channel.once("return", onReturn);
  try {
    await new Promise((resolve, reject) => {
      channel.sendToQueue(target, Buffer.from(eventId), {
        persistent: true, mandatory: true, messageId: eventId, headers: { attempt },
      }, (err) => err ? reject(err) : resolve());
    });
    if (returned) throw new Error("RabbitMQ could not route message to " + target);
  } finally {
    channel.off("return", onReturn);
  }
}

async function transaction(pool, work) {
  const db = await pool.connect();
  let broken;
  try {
    await db.query("BEGIN");
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (err) {
    try { await db.query("ROLLBACK"); } catch (rollbackError) { broken = rollbackError; }
    throw err;
  } finally {
    db.release(broken);
  }
}

export function publishNext(pool, channel, queue) {
  return transaction(pool, async (db) => {
    const { rows } = await db.query(`
      SELECT id FROM booking.outbox_events
      WHERE "publishedAt" IS NULL AND "eventType" = 'BookingConfirmed'
      ORDER BY "createdAt", id LIMIT 1 FOR UPDATE SKIP LOCKED`);
    if (!rows.length) return false;
    const { id } = rows[0];
    await enqueue(channel, queue, id);
    await db.query('UPDATE booking.outbox_events SET "publishedAt" = now() WHERE id = $1', [id]);
    return true;
  });
}

async function deliver(pool, mailer, eventId) {
  await transaction(pool, async (db) => {
    // Concurrent redeliveries wait here. SMTP failure rolls back this receipt.
    const receipt = await db.query(`
      INSERT INTO notification.email_receipts (event_id) VALUES ($1)
      ON CONFLICT DO NOTHING RETURNING event_id`, [eventId]);
    if (!receipt.rowCount) return;
    const { rows } = await db.query(`
      SELECT e.payload, u.email FROM booking.outbox_events e
      JOIN auth.users u ON u.id = e.payload->>'userId'
      WHERE e.id = $1 AND e."eventType" = 'BookingConfirmed'`, [eventId]);
    if (!rows.length) throw new Error("Booking event or account email unavailable");
    const { payload, email } = rows[0];
    await mailer.sendMail({
      from: "TravelPlanner <bookings@travelplanner.test>",
      to: { address: email, name: "" },
      messageId: "<" + eventId + "@travelplanner.test>",
      subject: "Booking confirmed " + payload.bookingId,
      text: [
        "Your " + payload.itemType.toLowerCase() + " booking is confirmed.",
        "Booking ID: " + payload.bookingId,
          ...(payload.tripId ? ["Trip ID: " + payload.tripId + " · " + payload.tripLeg, "Sandbox confirmation only. Not valid for travel."] : []),
        ...(payload.checkIn ? ["Stay: " + payload.checkIn + " to " + payload.checkOut] : []),
          ...(payload.flight ? [
            payload.flight.flightNumber + " " + payload.flight.origin + " to " + payload.flight.destination,
            ...["departureTime", "arrivalTime"].map((key, index) =>
              (index ? "Arrival: " : "Departure: ") + new Date(payload.flight[key]).toLocaleString("en-IN", {
                dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
              }) + " IST"),
          ] : []),
          "Quantity: " + payload.quantity,
        "Total: INR " + payload.totalPriceInr,
      ].join("\n"),
    });
  });
}

export async function consumeNext(pool, channel, queue, mailer) {
  const message = await channel.get(queue, { noAck: false });
  if (!message) return false;
  const id = message.content.toString();
  try {
    await deliver(pool, mailer, id);
  } catch (err) {
    const attempt = Number(message.properties.headers?.attempt || 0) + 1;
    const target = attempt >= 5 ? queue + ".failed" : queue + ".retry";
    await enqueue(channel, target, id, attempt);
    console.error("Email delivery", id, "attempt", attempt, "moved to", target, err.message);
  }
  channel.ack(message);
  return true;
}
