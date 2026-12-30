import { randomUUID } from "node:crypto";

export function parseGuide(text, inventory) {
  const days = new Map();
  const summary = [];
  let rail = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim().replace(/^[-* ]+/, "").replaceAll("**", "");
    if (line.startsWith("RAIL|")) {
      rail = [rail, line.slice(5).trim()].filter(Boolean).join(" · ");
      continue;
    }
    const [kind, date, time, place, ...notes] = line.split("|").map(s => s.trim());
    if (kind !== "STOP" || !inventory || !place || !notes.length ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
        date < inventory.checkIn || date > inventory.checkOut) {
      summary.push(raw);
      continue;
    }
    if (!days.has(date)) days.set(date, []);
    days.get(date).push({ time, place, notes: notes.join(" ") });
  }
  const schedule = [...days].sort(([a],[b]) => a.localeCompare(b)).map(([date, stops]) => ({
    date, stops: stops.sort((a,b) => a.time.localeCompare(b.time)),
  }));
  return { reply: summary.join("\n").trim() || "Your travel plan is ready to review.", schedule, rail };
}

export function makeProposal(items, selection) {
  if (!items || !selection) return null;
  const parts = [];
  for (const leg of ["outbound", "inbound"]) {
    const flight = items[leg].find(f => f.id === selection[leg + "Id"]);
    if (flight) parts.push({ tripLeg: leg==="outbound"?"Outbound":"Return", itemType: "FLIGHT", itemId: flight.id, expectedTotalInr: flight.priceInr });
  }
  const hotel = items.hotelOptions.find(h => h.id === selection.hotelId);
  if (hotel) {
    const { checkIn, checkOut } = items;
    const nights = (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000;
    parts.push({ tripLeg:"Stay", itemType: "HOTEL", itemId: hotel.id, checkIn, checkOut,
      expectedTotalInr: Math.round(hotel.pricePerNightInr * nights * 100) / 100 });
  }
  if (!parts.length) return null;
  return { id: randomUUID(), parts: parts.map(part => ({ ...part, quantity: 1, requestId: randomUUID() })) };
}
