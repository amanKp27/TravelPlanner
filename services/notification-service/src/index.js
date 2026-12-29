import { setTimeout as sleep } from "node:timers/promises";
import { brokerUrl, createMailer, createPool, queue } from "./config.js";
import { consumeNext, openBroker, publishNext } from "./worker.js";

const pool = createPool();
const mailer = createMailer();
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => { stopping = true; });

try {
  // Fail on missing setup before handling queued mail.
  await pool.query("SELECT event_id FROM notification.email_receipts LIMIT 0");
  while (!stopping) {
    let broker;
    try {
      broker = await openBroker(brokerUrl, queue);
      console.log("Listening for booking confirmations");
      while (!stopping) {
        const sent = await publishNext(pool, broker.channel, queue);
        const handled = await consumeNext(pool, broker.channel, queue, mailer);
        if (!sent && !handled) await sleep(500);
      }
    } catch (err) {
      console.error("Notification worker will reconnect", err.message);
    } finally {
      if (broker) await broker.connection.close().catch(() => {});
    }
    if (!stopping) await sleep(2000);
  }
} finally {
  await pool.end();
  mailer.close();
}
