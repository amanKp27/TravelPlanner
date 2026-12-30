import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { parse } from "dotenv";
import { chromium } from "playwright-core";

const inbox = "http://127.0.0.1:8025/api/v1";

// Run against the local development stack. Each run reserves one available Goa room.
export async function checkCheckout(page, { viaChat = false } = {}) {
  const config = parse(await readFile(new URL("../services/payment-service/.env", import.meta.url)));
  assert.ok((process.env.RAZORPAY_KEY_ID || config.RAZORPAY_KEY_ID)?.startsWith("rzp_test_"),
    "The checkout check requires a Razorpay Test Mode key");
  assert.ok((await fetch(inbox + "/info", { signal: AbortSignal.timeout(5000) })).ok, "Start Mailpit first");
  await page.goto("http://localhost:5173");
  await page.waitForFunction(() => typeof window.Razorpay === "function", null, { timeout: 20000 });

  const email = "checkout-" + randomUUID() + "@example.test";
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(randomUUID());
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByRole("button", { name: "Account", exact: true }).waitFor();
  let options = page;
  let hotel;
  if (viaChat) {
    await page.getByRole("link", { name: "Plan a Trip" }).click();
    await page.getByRole("button", { name: "Booking sandbox" }).click();
    const findFlights = async (city) => {
      const r = await fetch("http://localhost:4000/search?destination=" + city);
      assert.ok(r.ok, "Cannot read demo flight dates");
      return (await r.json()).flights;
    };
    const [goa, mumbai] = await Promise.all([findFlights("Goa"), findFlights("Mumbai")]);
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" });
    const pairs = goa.filter(f => f.origin === "BOM" && f.seatsAvailable > 0).map(f => {
      const start = date.format(new Date(f.departureTime));
      const end = new Date(Date.parse(start) + 3 * 86400000).toISOString().slice(0, 10);
      return { start, end };
    });
    const trip = pairs.find(({ end }) => mumbai.some(f => f.origin === "GOI" && f.seatsAvailable > 0 && date.format(new Date(f.departureTime)) === end));
    assert.ok(trip, "Run demo:refresh to seed a three-night round trip");
    await page.getByLabel("Your trip request").fill(
      `Plan Mumbai to Goa from ${trip.start} to ${trip.end} under INR 30000 with Seaside Inn. Search inventory and quote my trip.`);
    const reply = page.waitForResponse(r => r.url().endsWith("/assistant/chat") && r.request().method() === "POST", { timeout: 75000 });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const response = await reply;
    assert.ok(response.ok(), "Assistant returned HTTP " + response.status());
    const first = await response.json();
    await page.locator("aside").getByText("Seaside Inn").waitFor();
    await page.getByLabel("Your trip request").fill("Keep the flights and dates, choose a cheaper hotel.");
    const revision = page.waitForResponse(r => r.url().endsWith("/assistant/chat") && r.request().method() === "POST", { timeout: 75000 });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const { inventory, selection } = await (await revision).json();
    assert.equal(selection.outboundId, first.selection.outboundId);
    assert.equal(selection.inboundId, first.selection.inboundId);
    assert.equal(inventory?.checkIn, trip.start);
    assert.equal(inventory.checkOut, trip.end);
    hotel = inventory.hotelOptions.find(h => h.name === "Budget Stay");
    assert.ok(hotel, "Budget Stay is unavailable");
    assert.equal(selection.hotelId, hotel.id);
    options = page.locator("aside");
    await options.getByText("Budget Stay").waitFor();
  } else {
    await page.getByRole("button", { name: "Hotels", exact: true }).click();
    const inventory = page.getByRole("combobox", { name: "Inventory" });
    if (await inventory.isVisible()) await inventory.selectOption("sandbox");
    await page.getByLabel("Destination city").fill("Goa");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    options = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "Budget Stay", exact: true }) });
  }
  await options.getByRole("button", { name: viaChat ? "Review hotel" : "Review booking", exact: true }).click();
  const reserve = page.getByRole("button", { name: "Confirm reservation" });
  await reserve.waitFor();
  const bookingResponse = page.waitForResponse(r =>
    r.url() === "http://localhost:4000/bookings" && r.request().method() === "POST");
  await reserve.click();
  const booked = await bookingResponse;
  assert.equal(booked.status(), 201, "Reservation failed");
  const { booking } = await booked.json();
  if (viaChat) {
    assert.equal(booking.itemId, hotel.id);
    assert.equal(booking.totalPriceInr, hotel.pricePerNightInr * 3);
  }
  assert.equal(booking.totalPriceInr,2700);
  assert.equal((Date.parse(booking.checkOut) - Date.parse(booking.checkIn)) / 86400000,3);
  console.log("Reserved booking", booking.id, "for INR", booking.totalPriceInr);
  const confirmation = page.getByText("Booking ID: " + booking.id, { exact: true }).locator("..");
  const orderResponse = page.waitForResponse(r =>
    r.url() === "http://localhost:4000/payments" && r.request().method() === "POST");
  await confirmation.getByRole("button", { name: "Pay for booking" }).click();
  const order = await orderResponse;
  assert.ok(order.ok(), "Payment order HTTP " + order.status());
  const orderData = await order.json();
  assert.equal(orderData.payment.amountInr, booking.totalPriceInr);
  assert.ok(orderData.razorpayKeyId?.startsWith("rzp_test_") && orderData.razorpayOrderId, "Expected a sandbox order");
  console.log("In Razorpay Test Mode, choose Netbanking, select a bank, and click Success on the mock bank page.");
  await verifyConfirmation(page, booking.id, email);
  await page.goto("http://localhost:5173/#trips/" + booking.id);
  await page.reload();
  await page.getByText("Booking status: CONFIRMED", { exact: true }).waitFor();
  await page.getByText("Paid", { exact: true }).waitFor();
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
    await checkCheckout(await browser.newPage(), { viaChat: process.argv.includes("--chat") });
  } finally {
    await browser.close();
  }
}
