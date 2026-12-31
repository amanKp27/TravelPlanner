import { stayNights, todayInIndia } from "../shared/stays.mjs";

const searchUrl = process.env.SEARCH_SERVICE_URL || "http://localhost:4002";
async function supplier(query) {
  const response = await fetch(new URL("/search/supplier", searchUrl), {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query), signal: AbortSignal.timeout(34000),
  });
  const data = await response.json();
  if (!response.ok || !["serpapi","searchapi"].includes(data.mode)) throw new Error(data.error || "Live search unavailable");
  return data.offers.filter(o => !o.currency || o.currency === "INR").slice(0, 12);
}

async function location(city) {
  const url = new URL("/search/location", searchUrl);
  url.searchParams.set("city", city);
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  return response.ok ? response.json() : { city };
}

async function forecast(target, dates) {
  if (!target.coordinates || stayNights(todayInIndia(), dates.checkIn) > 15) return [];
  const [longitude, latitude] = target.coordinates;
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({ longitude, latitude, timezone: "auto", forecast_days: 16,
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max" });
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!response.ok) return [];
  const { daily } = await response.json();
  return daily.time.map((date, i) => ({
    date, high: daily.temperature_2m_max[i], low: daily.temperature_2m_min[i], rain: daily.precipitation_probability_max[i],
  })).filter(d => d.date >= dates.checkIn && d.date <= dates.checkOut && d.high != null);
}

export async function research(trip) {
  const { from, to, checkIn, checkOut, mode, adults } = trip;
  const [origin, destination] = await Promise.all([location(from), location(to)]);
  const queries = {
    hotels: supplier({ kind: "hotel", destination: to, checkIn, checkOut, adults }),
    places: supplier({ kind: "places", destination: to }),
    weather: forecast(destination, trip),
  };
  if (mode !== "train") {
    queries.outbound = supplier({ kind: "flight", origin: from, destination: to, departure: checkIn, adults });
    queries.inbound = supplier({ kind: "flight", origin: to, destination: from, departure: checkOut, adults });
  }
  if (mode !== "fly") {
    queries.railOut = supplier({ kind: "train", origin: origin.city, destination: destination.city, departure: checkIn });
    queries.railBack = supplier({ kind: "train", origin: destination.city, destination: origin.city, departure: checkOut });
  }
  const results = await Promise.allSettled(Object.values(queries));
  const data = { checkedAt: new Date().toISOString(), missing: [], destination: destination.city };
  Object.keys(queries).forEach((key, i) => {
    const result = results[i];
    data[key] = result.status === "fulfilled" ? result.value : [];
    if (!data[key].length) data.missing.push(key);
  });
  return data;
}

function suitableFlights(offers, date) {
  return offers?.filter(o => o.segments.at(-1).arrival.startsWith(date)) ?? [];
}

export function choose(trip, data, previous, change = "",stayId) {
  const nights = stayNights(trip.checkIn, trip.checkOut);
  const hotels = data.hotels.map(h => ({ ...h, cost: Number(h.amount) * (h.nightly ? nights : 1) }))
    .sort((a,b) => a.cost - b.cost);
  const outbound = suitableFlights(data.outbound, trip.checkIn);
  const inbound = data.inbound ?? [];
  const combos = [];
  for (const out of outbound) {
    for (const back of inbound) {
      const fare = Number(out.amount) + Number(back.amount);
      const travel = (out.duration + back.duration) || 0;
      combos.push({ out, back, fare, travel });
    }
  }
  combos.sort((a,b) => a.fare - b.fare || a.travel - b.travel);
  const hasRail = data.railOut?.length && data.railBack?.length;
  const byTrain = trip.mode === "train" || (hasRail && (!combos.length ||
    (trip.railBudget > 0 && trip.railBudget < combos[0].fare)));
  const flights = byTrain ? null : combos[0];
  const railCost = byTrain && hasRail ? trip.railBudget || 0 : 0;
  const allowance = (nights + 1) * trip.daily;
  const affordable = hotels.filter(h => !trip.budget || h.cost + (flights?.fare ?? railCost) + allowance <= trip.budget);
  const named = stayId ? hotels.find(h=>h.id===stayId) : hotels.find(h => change.toLowerCase().includes(h.name.toLowerCase()));
  const prior = hotels.find(h => h.id === previous?.hotel?.id);
  const best = affordable.toSorted((a,b) => (b.rating || 0) - (a.rating || 0))[0];
  const cheap = /cheaper|cheapest|save money|lower.*budget/i.test(change);
  const hotel = named ?? (cheap ? hotels[0] : (affordable.includes(prior) && prior) || best || hotels[0]);
  const out = byTrain ? null : flights?.out ?? outbound[0];
  const back = byTrain ? null : flights?.back ?? inbound[0];
  const total = Math.round(((hotel?.cost ?? 0) + Number(out?.amount ?? 0) + Number(back?.amount ?? 0) + allowance + railCost) * 100) / 100;
  return { hotel, out, back, total, allowance, byTrain: !!byTrain, railCost, cheapestAir: combos[0]?.fare,
    complete: !!((flights || railCost) && hotel),
    cheapest: hotels[0]?.cost, combinations: combos.length * hotels.length };
}

export function evidence(data, choice) {
  const flight = offer => offer?.segments.map(s => [s.number, s.origin, s.departure, s.destination, s.arrival]);
  return {
    hotel: choice.hotel?.name, hotelLocation: choice.hotel?.coordinates, hotelCost: choice.hotel?.cost,
    selectedTransport: choice.byTrain ? "train" : "flights", railAllowance: choice.railCost,
    outbound: flight(choice.out), inbound: flight(choice.back),
    railOut: data.railOut?.[0], railBack: data.railBack?.[0], weather: data.weather,
    sights: data.places.map(p => ({ name: p.name, coordinates: p.coordinates, hours: p.hours, category: p.category })),
    subtotalInr: choice.total, complete: choice.complete, missing: data.missing,
  };
}
