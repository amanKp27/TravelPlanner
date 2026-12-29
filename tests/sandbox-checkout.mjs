import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { parse } from "dotenv";
import { chromium } from "playwright-core";

const inbox = "http://127.0.0.1:8025/api/v1";

// Run against the local development stack. Each run reserves one available Goa room.
export async function checkCheckout(page) {
  const config = parse(await readFile(new URL("../services/payment-service/.env", import.meta.url)));
  assert.ok((process.env.RAZORPAY_KEY_ID || config.RAZORPAY_KEY_ID)?.startsWith("rzp_test_"),
    "The checkout check requires a Razorpay Test Mode key");
  assert.ok((await fetch(inbox + "/info", { signal: AbortSignal.timeout(5000) })).ok, "Start Mailpit first");
  await page.goto("http://localhost:5173");
  await page.waitForFunction(() => typeof window.Razorpay === "function", null, { timeout: 20000 });

  const email = "checkout-" + randomUUID() + "@example.test";
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(randomUUID());
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByText(email, { exact: true }).waitFor();
  await page.getByLabel("Destination city").fill("Goa");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const reserve = page.getByRole("button", { name: "Reserve 1 room", exact: true }).first();
  await reserve.waitFor();
  const bookingResponse = page.waitForResponse(r =>
    r.url() === "http://localhost:4000/bookings" && r.request().method() === "POST");
  await reserve.click();
  const booked = await bookingResponse;
  assert.equal(booked.status(), 201, "Reservation failed");
  const { booking } = await booked.json();
  console.log("Reserved booking", booking.id, "for INR", booking.totalPriceInr);
  const confirmation = page.getByText("Booking ID: " + booking.id, { exact: true }).locator("..");
  const orderResponse = page.waitForResponse(r =>
    r.url() === "http://localhost:4000/payments" && r.request().method() === "POST");
  await confirmation.getByRole("button", { name: "Pay for booking" }).click();
  const order = await orderResponse;
  assert.ok(order.ok(), "Payment order HTTP " + order.status());
  const orderData = await order.json();
  assert.ok(orderData.razorpayKeyId?.startsWith("rzp_test_") && orderData.razorpayOrderId, "Expected a sandbox order");
  console.log("In Razorpay Test Mode, choose Netbanking, select a bank, and click Success on the mock bank page.");
  await verifyConfirmation(page, booking.id, email);
}

export async function verifyConfirmation(page, bookingId, email) {
  const confirmation = page.getByText("Booking ID: " + bookingId, { exact: true }).locator("..");
  const deadline = Date.now() + 5 * 60 * 1000;
  const confirmed = confirmation.getByText("Booking status: CONFIRMED", { exact: true });
  while (Date.now() < deadline && !await confirmed.isVisible()) {
    const retry = confirmation.getByRole("button", { name: "Check payment status" });
    if (await retry.isVisible() && await retry.isEnabled()) await retry.click();
    await sleep(2500);
  }
  assert.ok(await confirmed.isVisible(), "Browser booking did not reach CONFIRMED");
  const search = inbox + "/search?query=" + encodeURIComponent("to:" + email);
  for (let i = 0; i < 30; i++) {
    const response = await fetch(search, { signal: AbortSignal.timeout(5000) });
    assert.ok(response.ok, "Cannot read Mailpit");
    const messages = (await response.json()).messages.filter(m => m.Subject === "Booking confirmed " + bookingId);
    if (messages.length) {
      assert.equal(messages.length, 1);
      assert.equal(messages[0].To[0].Address, email);
      console.log("CONFIRMED in the browser. Matching email in Mailpit for booking", bookingId);
      return;
    }
    await sleep(1000);
  }
  assert.fail("No confirmation email arrived for booking " + bookingId);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const browser = await chromium.launch({ channel: "msedge", headless: false });
  try {
    await checkCheckout(await browser.newPage());
  } finally {
    await browser.close();
  }
}
