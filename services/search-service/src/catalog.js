import {DatabaseSync} from "node:sqlite";
const index=process.env.CITY_INDEX ? new DatabaseSync(process.env.CITY_INDEX,{readOnly:true}) : null;
const cities=index ? [] : (await import("all-the-cities")).default;
import { getAirportByIata, findNearbyAirports, calculateDistance } from "airport-data-js/lite";
import prisma from "./db.js";
import { dayMs, todayInIndia } from "../../shared/stays.mjs";

const normalize = value => value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
const countries = new Intl.DisplayNames(["en"], { type: "region" });
const aliases = new Map(Object.entries({
  bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", calcutta: "Kolkata",
  madras: "Chennai", "new york": "New York City", banaras: "Varanasi", gurgaon: "Gurugram",
}));
const local = new Map([["Mumbai","BOM"],["Delhi","DEL"],["Goa","GOI"],["Manali","KUU"]]);
// Longitude, latitude for city-centred accommodation searches.
const centres = { BOM: [72.8777,19.076], DEL: [77.209,28.6139], GOI: [73.8278,15.4909], KUU: [77.1887,32.2432] };
const destinations = cities.map(c => ({ ...c, key: normalize(c.name) })).sort((a,b) => b.population - a.population);
const cityCount=index ? index.prepare("SELECT count(*) AS n FROM cities").get().n : destinations.length;
const byName = new Map();
for (const city of destinations) {
  if (!byName.has(city.key)) byName.set(city.key, []);
  byName.get(city.key).push(city);
}

export function suggest(req, res) {
  const prefix = normalize(String(req.query.q ?? "")).slice(0, 80);
  const matches = new Set();
  if (prefix.length >= 2) {
    for (const name of [...local.keys(), ...aliases.keys()]) {
      if (normalize(name).startsWith(prefix)) matches.add(aliases.get(name) ?? name);
    }
    for (const city of (index ? index.prepare("SELECT name,country,key FROM cities WHERE key>=? AND key<? ORDER BY population DESC LIMIT 24").all(prefix,prefix+"\u{10ffff}") : destinations)) {
      if (city.key.startsWith(prefix)) matches.add(city.name + ", " + city.country);
      if (matches.size >= 10) break;
    }
  }
  res.json({ destinations: [...matches], count: cityCount });
}

export async function resolvePlace(input) {
  if (!input) return null;
  const [raw, country] = input.split(",").map(normalize);
  const key = normalize(aliases.get(raw) ?? raw);
  if (!country || ["in","india"].includes(country)) {
    for (const [city, code] of local) {
      if (normalize(city) === key || code.toLowerCase() === key) return { city, code, coordinates: centres[code] };
    }
  }
  const matches = index ? index.prepare("SELECT * FROM cities WHERE key=? ORDER BY population DESC").all(key) : byName.get(key) ?? [];
  const city = matches.find(c => !country || c.country.toLowerCase() === country ||
    normalize(countries.of(c.country) ?? "") === country);
  if (city) {
    const [lon, lat] = index ? [city.lon,city.lat] : city.loc.coordinates;
    const airports = await findNearbyAirports(lat, lon, 200);
    const candidates = airports.filter(a => a.country_code === city.country && a.scheduled_service === "TRUE" &&
      a.iata && a.runway_length && ["large_airport","medium_airport"].includes(a.type));
    const closest = candidates.find(a => a.type === "large_airport" && a.distance <= 45) ?? candidates[0];
    return { city: city.name + ", " + city.country, code: closest?.iata, coordinates: [lon, lat] };
  }
  if (!country && /^[a-z]{3}$/.test(key)) {
    const [airport] = await getAirportByIata(key.toUpperCase());
    if (airport?.city && airport.runway_length && airport.scheduled_service === "TRUE") {
      return { city: airport.city + ", " + airport.country_code, code: airport.iata, coordinates: [airport.longitude, airport.latitude] };
    }
  }
  return null;
}

// The sandbox persists a route once. Subsequent searches see actual remaining
// capacity, even after a sellout, server restart, or concurrent first search.
export async function ensureRoute(from, to, date) {
  if (!from?.code || !to?.code || from.code === to.code || !date) return;
  const midnight = Date.parse(date + "T00:00:00+05:30");
  if (midnight > Date.parse(todayInIndia()) + 366 * dayMs) return;
  const existing = await prisma.flight.findFirst({
    where: { origin: from.code, destination: to.code, departureTime: {
      gte: new Date(midnight), lt: new Date(midnight + dayMs),
    } }, select: { id: true },
  });
  if (existing) return;
  const km = await calculateDistance(from.code, to.code);
  if (!Number.isFinite(km)) return;
  const minutes = 45 + Math.ceil(km / 750 * 12) * 5;
  const fare = Math.round((1350 + km * 3.3) / 50) * 50;
  const data = [8, 14, 21].map((hour, i) => ({
    id: ["sim", from.code, to.code, date, i].join("-"),
    airline: "TravelPlanner Demo", flightNumber: "TP-" + (100 + Math.round(km) % 800 + i),
    origin: from.code, destination: to.code, destinationCity: to.city,
    departureTime: new Date(midnight + hour * 3600000),
    arrivalTime: new Date(midnight + hour * 3600000 + minutes * 60000),
    priceInr: fare + [0, 550, 250][i], seatsAvailable: 12,
  }));
  await prisma.flight.createMany({ data, skipDuplicates: true });
}

export async function ensureStays(place) {
  if (!place || await prisma.hotel.findFirst({ where: { city: place.city }, select: { id: true } })) return;
  const data = ["City Lodge", "Garden Suites", "Grand Retreat"].map((name, i) => ({
    id: "sim-hotel-" + encodeURIComponent(place.city) + "-" + i,
    name: place.city.split(",")[0] + " " + name, city: place.city,
    pricePerNightInr: [1200, 2450, 4600][i], roomsAvailable: [10, 7, 4][i],
  }));
  await prisma.hotel.createMany({ data, skipDuplicates: true });
}
