import { setTimeout as sleep } from "node:timers/promises";
import { createServer } from "node:http";
import { brokerUrl, createMailer, createPool, queue } from "./config.js";
import { consumeNext, openBroker, publishNext } from "./worker.js";

const pool = createPool();
const mailer = createMailer();
let stopping = false;
let lastPoll = 0;
const health = createServer((req, res) => {
  if (req.url !== "/health") return res.writeHead(404).end();
  const ready = !stopping && Date.now() - lastPoll < 30000;
  res.writeHead(ready ? 200 : 503, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ service: "notification-service", status: ready ? "ok" : "waiting" }));
});
health.listen(Number(process.env.WORKER_HEALTH_PORT ?? 4006), process.env.WORKER_HOST || "127.0.0.1");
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
        lastPoll = Date.now();
        if (!sent && !handled) await sleep(500);
      }
    } catch (err) {
      console.error("Notification worker will reconnect", err.message);
    } finally {
      lastPoll = 0;
      if (broker) await broker.connection.close().catch(() => {});
    }
    if (!stopping) await sleep(2000);
  }
} finally {
  health.close();
  await pool.end();
  mailer.close();
}
