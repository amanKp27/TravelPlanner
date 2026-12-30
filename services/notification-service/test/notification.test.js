import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import { brokerUrl, createMailer, createPool, databaseUrl } from "../src/config.js";
import { consumeNext, enqueue, openBroker, publishNext } from "../src/worker.js";

async function eventually(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await sleep(100);
  }
  assert.fail("Timed out waiting for local service");
}

test("confirmed booking reaches the local inbox", async (t) => {
  const key = randomUUID().replaceAll("-", "");
  const dbName = "notification_test_" + key;
  const queue = "travelplanner.test." + key;
  const recipient = key + "@example.test";
  const dbUrl = new URL(databaseUrl);
  dbUrl.pathname = "/" + dbName;
  const admin = createPool();
  const pool = createPool(dbUrl.href);
  const mailer = createMailer();
  let broker, server, created;
  t.after(async () => {
    try {
      if (server && server.exitCode === null && server.signalCode === null) {
        const stopped = once(server, "exit");
        server.kill();
        await stopped;
      }
      if (broker) {
        for (const suffix of [".retry", ".failed", ""]) await broker.channel.deleteQueue(queue + suffix);
        await broker.connection.close();
      }
    } finally {
      mailer.close();
      await pool.end();
      try {
        if (created) await admin.query("DROP DATABASE " + dbName);
      } finally {
        await admin.end();
      }
    }
  });
  await admin.query("CREATE DATABASE " + dbName);
  created = true;
  for (const service of ["auth", "booking"]) {
    dbUrl.searchParams.set("schema", service);
    await promisify(execFile)(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
      cwd: new URL("../../" + service + "-service/", import.meta.url),
      env: { ...process.env, DATABASE_URL: dbUrl.href },
    });
  }
  await pool.query(await readFile(new URL("../schema.sql", import.meta.url), "utf8"));
  await pool.query('INSERT INTO auth.users (id,email,"passwordHash") VALUES ($1,$2,$3)', [key, recipient, "unused"]);
  await pool.query(`INSERT INTO booking.bookings (id,"userId","itemType","itemId",quantity,"totalPriceInr")
    VALUES ($1,$2,'HOTEL','seaside-inn',1,1800)`, [key, key]);
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  const base = "http://127.0.0.1:" + port;
  server = spawn(process.execPath, ["src/index.js"], {
    cwd: new URL("../../booking-service/", import.meta.url), stdio: "ignore", windowsHide: true,
    env: { ...process.env, DATABASE_URL: dbUrl.href, BOOKING_SERVICE_TOKEN: key, PORT: String(port) },
  });
  await eventually(() => fetch(base + "/health").then(r => r.ok, () => false));
  const confirm = () => fetch(base + "/internal/bookings/" + key + "/confirm", {
    method: "PATCH", headers: { "x-service-token": key },
  });
  const confirmations = await Promise.all([confirm(), confirm(), confirm()]);
  assert.deepEqual(confirmations.map(r => r.status), [200, 200, 200]);
  const events = await pool.query("SELECT id FROM booking.outbox_events");
  assert.equal(events.rowCount, 1);
  const eventId = events.rows[0].id;
  const receipts = () => pool.query("SELECT event_id FROM notification.email_receipts").then(r => r.rowCount);
  const inbox = async () => {
    const response = await fetch("http://127.0.0.1:8025/api/v1/search?query=" + encodeURIComponent("to:" + recipient));
    assert.ok(response.ok);
    return (await response.json()).messages;
  };
  broker = await openBroker(brokerUrl, queue, 200);

  await t.test("unroutable events stay pending and can be published once routing recovers", async () => {
    await assert.rejects(publishNext(pool, broker.channel, queue + ".missing"), /could not route/);
    assert.equal((await pool.query('SELECT "publishedAt" FROM booking.outbox_events')).rows[0].publishedAt, null);
    assert.equal(await publishNext(pool, broker.channel, queue), true);
    assert.equal(await publishNext(pool, broker.channel, queue), false);
  });

  await t.test("an unacknowledged delivery survives disconnect and an ambiguous SMTP result can be retried", async () => {
    assert.ok(await broker.channel.get(queue, { noAck: false }));
    await broker.connection.close();
    broker = await openBroker(brokerUrl, queue, 200);
    const interrupted = { async sendMail(message) {
      await mailer.sendMail(message);
      throw new Error("simulated interruption after SMTP acceptance");
    } };
    assert.equal(await consumeNext(pool, broker.channel, queue, interrupted), true);
    assert.equal(await receipts(), 0);
    await eventually(async () => (await inbox()).length === 1);
    await eventually(() => consumeNext(pool, broker.channel, queue, mailer));
    assert.equal(await receipts(), 1);
  });

  await t.test("duplicate event after worker reconnect leaves one addressed confirmation in Mailpit", async () => {
    await broker.connection.close();
    broker = await openBroker(brokerUrl, queue, 200);
    await enqueue(broker.channel, queue, eventId);
    let sends = 0;
    const mustSkip = { async sendMail() { sends++; } };
    assert.ok(await consumeNext(pool, broker.channel, queue, mustSkip));
    assert.equal(sends, 0);
    assert.equal((await broker.channel.checkQueue(queue + ".retry")).messageCount, 0);
    const messages = await inbox();
    assert.equal(messages.length, 1);
    assert.equal(messages[0].Subject, "Booking confirmed " + key);
    assert.equal(messages[0].To[0].Address, recipient);
    assert.equal(await receipts(), 1);
  });

  await t.test("an undeliverable event is retained in the failed queue after five attempts", async () => {
    const missing = randomUUID();
    await enqueue(broker.channel, queue, missing);
    for (let attempt = 0; attempt < 5; attempt++) {
      await eventually(() => consumeNext(pool, broker.channel, queue, mailer));
    }
    const failed = await broker.channel.get(queue + ".failed", { noAck: true });
    assert.equal(failed.content.toString(), missing);
    assert.equal(failed.properties.headers.attempt, 5);
    assert.equal(await receipts(), 1);
  });

  await t.test("the worker entry point resumes an outstanding booking after a process restart", async () => {
    const workQueue = queue + ".restart";
    const transport = await openBroker(brokerUrl, workQueue);
    let worker;
    function startWorker() {
      return spawn(process.execPath, ["src/index.js"], {
        cwd: new URL("../", import.meta.url), stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
        env: { ...process.env, DATABASE_URL: dbUrl.href, NOTIFICATION_QUEUE: workQueue, WORKER_HEALTH_PORT: "0" },
      });
    }
    async function stopWorker() {
      if (!worker || worker.exitCode !== null || worker.signalCode !== null) return;
      const stopped = once(worker, "exit");
      worker.kill();
      await stopped;
    }
    try {
      worker = startWorker();
      let ready = false;
      worker.stdout.on("data", data => { if (data.toString().includes("Listening")) ready = true; });
      await eventually(() => ready);
      await stopWorker();
      const secondId = randomUUID();
      await pool.query(`INSERT INTO booking.bookings (id,"userId","itemType","itemId","totalPriceInr")
        VALUES ($1,$2,'FLIGHT','test-flight',3600)`, [secondId, key]);
      const url = base + "/internal/bookings/" + secondId + "/confirm";
      const response = await fetch(url, { method: "PATCH", headers: { "x-service-token": key } });
      assert.equal(response.status, 200);
      worker = startWorker();
      await eventually(async () => (await receipts()) === 2);
      const delivered = (await inbox()).filter(m => m.Subject === "Booking confirmed " + secondId);
      assert.equal(delivered.length, 1);
    } finally {
      await stopWorker();
      for (const suffix of [".retry", ".failed", ""]) await transport.channel.deleteQueue(workQueue + suffix);
      await transport.connection.close();
    }
  });
});
