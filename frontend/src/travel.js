export const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 }).format;
const localDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" });
const localTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
export const dateAfter = days => localDate.format(new Date(Date.now() + days * 86400000));
export const flightTime = value => localTime.format(new Date(value)) + " IST";
export const nights = (start, end) => (Date.parse(end) - Date.parse(start)) / 86400000;
export function flightOffer(f) {
  return { itemType: "FLIGHT", itemId: f.id, name: f.flightNumber, route: f.origin + " → " + f.destination,
    start: f.departureTime, end: f.arrivalTime, unit: f.priceInr, total: f.priceInr };
}
export function hotelOffer(h, start, end) {
  return { itemType: "HOTEL", itemId: h.id, name: h.name, route: h.city, start, end,
    unit: h.pricePerNightInr, total: Math.round(h.pricePerNightInr * nights(start, end) * 100) / 100 };
}