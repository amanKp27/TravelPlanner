import {noteDestination} from "./trends.js";
import { pooled } from "./providerPool.js";
import { backupSearch } from "./searchApi.js";
import { readFile } from "node:fs/promises";
import dotenv from "dotenv";
import { z } from "zod";
import { resolvePlace } from "./catalog.js";
import { searchSerpApi, SearchError } from "./serpapi.js";
import { stayNights, todayInIndia } from "../../shared/stays.mjs";

const envFile = new URL("../.env", import.meta.url);
async function credentials() {
  const config = dotenv.parse(await readFile(envFile).catch(() => ""));
  const key = config.SERPAPI_KEY || process.env.SERPAPI_KEY;
  const backup = config.SEARCHAPI_KEY || process.env.SEARCHAPI_KEY;
  if (key || backup) return { mode: key ? "serpapi" : "searchapi", token:key, backup };
  const token = config.DUFFEL_ACCESS_TOKEN ?? process.env.DUFFEL_ACCESS_TOKEN;
  const mode = token?.startsWith("duffel_test_") ? "test" : token?.startsWith("duffel_live_") ? "live" : "offline";
  return { token, mode };
}

class ProviderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(token, path, data, method = "POST") {
  const response = await fetch("https://api.duffel.com" + path, {
    method, redirect: "error", signal: AbortSignal.timeout(30000),
    headers: {
      Accept: "application/json", "Content-Type": "application/json",
      Authorization: "Bearer " + token, "Duffel-Version": "v2",
    },
    body: data ? JSON.stringify({ data }) : undefined,
  });
  if (!response.ok) {
    const errors = {
      401: "Duffel rejected the configured token.",
      403: "This Duffel account needs access to the requested product.",
      404: "This offer is no longer available. Search again.",
      422: "Duffel could not process these dates or this route. Try a different search.",
      429: "Duffel search limit reached. Please try again later.",
    };
    throw new ProviderError(response.status === 429 ? 429 : 502, errors[response.status] ?? "Duffel is unavailable.");
  }
  const body = await response.json();
  if (!body.data) throw new Error("Missing provider response");
  return body.data;
}

function flight(offer) {
  const segments = offer.slices[0].segments;
  return {
    id: offer.id, name: offer.owner.name, amount: offer.total_amount, currency: offer.total_currency,
    expires: offer.expires_at,
    segments: segments.map(s => ({
      number: s.marketing_carrier.iata_code + s.marketing_carrier_flight_number,
      origin: s.origin.iata_code, destination: s.destination.iata_code,
      departure: s.departing_at, arrival: s.arriving_at,
    })),
  };
}

function stay(result) {
  return {
    id: result.id, name: result.accommodation.name,
    amount: result.cheapest_rate_total_amount, currency: result.cheapest_rate_currency,
    address: result.accommodation.location?.address?.line_one,
  };
}

const place = z.string().trim().min(1).max(120);
const childAges=z.string().regex(/^(?:[2-9]|1[01])(?:,(?:[2-9]|1[01])){0,7}$/).optional();
const adults = z.coerce.number().int().min(1).max(9).default(1);
const token = z.string().min(1).max(12000).optional();
const query = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("flight"), origin: place, destination: place, departure: z.iso.date(),
    returnDate: z.iso.date().optional(), adults, childAges, bookingToken: token, departureToken: token }),
  z.object({ kind: z.literal("hotel"), destination: place, checkIn: z.iso.date(), checkOut: z.iso.date(), adults, childAges,
    amenity: z.enum(["3","6","7","10","19","35"]).optional() }),
  z.object({ kind: z.literal("train"), origin: place, destination: place, departure: z.iso.date() }),
  z.object({ kind: z.literal("places"), destination: place }),
  z.object({ kind: z.literal("reviews"), placeId:z.string().regex(/^[A-Za-z0-9_-]{10,256}$/) }),
  z.object({ kind: z.enum(["rates", "refresh"]), id: z.string().regex(/^[a-zA-Z0-9_-]{1,160}$/) }),
]);

export async function searchDuffel(input, token) {
  if (["train","places","reviews"].includes(input.kind)) throw new ProviderError(503,"SerpApi access required.");
  if (input.kind === "refresh") {
    return [flight(await request(token, "/air/offers/" + input.id, null, "GET"))];
  }
  if (input.kind === "rates") {
    const result = await request(token, "/stays/search_results/" + input.id + "/actions/fetch_all_rates");
    return result.accommodation.rooms.flatMap(room => room.rates.map(rate => ({
      id: rate.id, name: room.name, amount: rate.total_amount, currency: rate.total_currency,
      payment: rate.payment_type, board: rate.board_type,
    })));
  }
  const destination = await resolvePlace(input.destination);
  if ((input.departure ?? input.checkIn) < todayInIndia()) throw new ProviderError(400, "Select future travel dates.");
  if (input.kind === "flight") {
    const origin = await resolvePlace(input.origin);
    if (!destination?.code || !origin?.code || destination.code === origin.code) {
      throw new ProviderError(400, "Choose two different airports or cities with scheduled flights.");
    }
    const result = await request(token, "/air/offer_requests?return_offers=true&supplier_timeout=20000", {
      slices: [{ origin: origin.code, destination: destination.code, departure_date: input.departure }],
      passengers: [{ type: "adult" }], cabin_class: "economy",
    });
    return result.offers.map(flight);
  }
  const nights = stayNights(input.checkIn, input.checkOut);
  if (nights < 1 || nights > 99 || stayNights(todayInIndia(), input.checkIn) > 330) {
    throw new ProviderError(400, "Choose 1–99 nights with check-in within 330 days.");
  }
  if (!destination?.coordinates) throw new ProviderError(400, "Choose a city from the destination suggestions.");
  const [longitude, latitude] = destination.coordinates;
  const result = await request(token, "/stays/search", {
    location: { geographic_coordinates: { longitude, latitude }, radius: 10 },
    check_in_date: input.checkIn, check_out_date: input.checkOut, rooms: 1, guests: [{ type: "adult" }],
  });
  return result.results.map(stay);
}

export async function googleOffers(input, token, backup) {
  const canSwitch = !input.childAges && backup && ["flight","hotel"].includes(input.kind) &&
    !input.departureToken && !input.bookingToken && !input.amenity;
  if (token) {
    try {
      const result = await pooled("serpapi",token,input,Number(process.env.SERPAPI_DAILY_LIMIT || 25),
        ()=>searchSerpApi(input,token));
      if (result.offers.length || !canSwitch) return result;
    } catch (error) {
      if (!canSwitch) throw error;
    }
  }
  if (!canSwitch) throw new ProviderError(503,"This search requires SerpApi.");
  return pooled("searchapi",backup,input,Number(process.env.SEARCHAPI_DAILY_LIMIT || 10),
    ()=>searchSerpApi(input,params=>backupSearch(backup,params)));
}

export async function supplier(req, res) {
  res.set("Cache-Control", "no-store");
  const { mode, token, backup } = await credentials();
  if (req.method === "GET") return res.json({ mode });
  if (mode === "offline") return res.status(503).json({ error: "Set SERPAPI_KEY in the search service to enable supplier results." });
  const parsed = query.safeParse(req.body);
  if(parsed.success && parsed.data.adults){
    const total=parsed.data.adults+(parsed.data.childAges?.split(",").length||0);
    const limit=parsed.data.kind==="hotel"?4:9;
    const groupSupported=mode==="serpapi" || (mode==="searchapi" && !parsed.data.childAges);
    if(total>(groupSupported?limit:1))
      return res.status(400).json({error:"This provider cannot quote that group."});
  }
  if (!parsed.success)  return res.status(400).json({ error: "Check the search fields and dates." });
  try {
    const result = ["serpapi","searchapi"].includes(mode)
      ? await googleOffers(parsed.data,token,backup)
      : {provider:mode, checkedAt:new Date().toISOString(),offers:await searchDuffel(parsed.data, token)};
    if (["train","places","reviews"].includes(parsed.data.kind)) return res.json({mode,...result});
    const { offers } = result;
    const sorted = offers.filter(o => o.id && o.amount != null && Number.isFinite(Number(o.amount)) && /^[A-Z]{3}$/.test(o.currency))
      .sort((a,b) => a.currency.localeCompare(b.currency) || Number(a.amount) - Number(b.amount));
    if(sorted.length && ["serpapi","searchapi"].includes(mode))noteDestination(parsed.data);
    res.json({ mode, ...result, offers: sorted.slice(0, 40) });
  } catch (err) {
    if (err.status===429) return res.status(429).json({error:err.message});
    if (err instanceof SearchError) return res.status(502).json({ error: err.message });
    if (err instanceof ProviderError) return res.status(err.status).json({ error: err.message });
    res.status(502).json({ error: "Could not retrieve supplier offers. Please try again." });
  }
}
