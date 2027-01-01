import { resolvePlace } from "./catalog.js";
import { todayInIndia } from "../../shared/stays.mjs";

function externalLink(value) {
  if (!URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
}

async function search(key, params) {
  if (typeof key === "function") return key(params);
  const url = new URL("https://serpapi.com/search.json");
  url.search = new URLSearchParams({ hl: "en", gl: "in", ...params, api_key: key });
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(18000) });
  if (!response.ok) {
    const messages = {
      401: "SerpApi rejected the API key.",
      403: "SerpApi access denied. Check your account.",
      429: "SerpApi quota or rate limit reached. Check your search allowance.",
    };
    throw new SearchError(messages[response.status] ?? "SerpApi could not process the search. Check dates and locations.");
  }
  const body = await response.json();
  if (body.error || body.search_metadata?.status === "Error") throw new SearchError("SerpApi returned an error. Try another search.");
  return body;
}

export class SearchError extends Error {}

function coordinates(item) {
  const point = item.gps_coordinates;
  if (Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude)) return [point.latitude, point.longitude];
  return null;
}

async function attractions(input, key) {
  const place = await resolvePlace(input.destination);
  const result = await search(key, { engine: "google_maps", type: "search",
    q: "Top tourist attractions in " + (place?.city ?? input.destination) });
  return (result.local_results ?? []).slice(0, 12).map((item,i) => ({
    id: item.place_id ?? String(i), name: item.title, rating: item.rating, category: item.type,
    description: item.description, address: item.address, photo: externalLink(item.thumbnail),
    coordinates: coordinates(item), website: externalLink(item.website), hours: item.operating_hours ?? null,
  }));
}

async function trains(input, key) {
  if (input.departure < todayInIndia() || input.origin.toLowerCase() === input.destination.toLowerCase()) {
    throw new SearchError("Choose a valid travel date and two different stations.");
  }
  const timestamp = Date.parse(input.departure + "T06:00:00+05:30") / 1000;
  const result = await search(key, {
    engine: "google_maps_directions", travel_mode: "3", prefer: "train",
    start_addr: input.origin, end_addr: input.destination, time: "depart_at:" + timestamp,
  });
  return (result.directions ?? []).filter(route => route.travel_mode === "Transit").map((route,i) => ({
    id: String(i), start: route.start_time, end: route.end_time, duration: route.formatted_duration,
    fare: route.fare ?? route.price ?? null,
    legs: (route.trips ?? []).map(leg => ({
      title: leg.title || leg.travel_mode, duration: leg.formatted_duration,
      from: leg.start_stop?.name, to: leg.end_stop?.name,
      start: leg.start_stop?.time, end: leg.end_stop?.time,
    })),
  }));
}

export async function searchSerpApi(input, key) {
  if(input.kind==="reviews"){
    const result=await search(key,{engine:"google_maps_reviews",place_id:input.placeId,sort_by:"qualityScore"});
    return (result.reviews||[]).flatMap(review=>{
      const text=review.extracted_snippet?.original||review.snippet;
      if(typeof text!=="string"||!text.trim()||!review.user?.name)return [];
      const words=text.trim().split(/\s+/);
      return [{
        alias:review.user.name, rating:review.rating, created:review.iso_date?.slice(0,10),
        notes:words.slice(0,35).join(" ")+(words.length>35?"…":"")
      }];
    }).slice(0,3);
  }
  if (input.kind === "places") return attractions(input, key);
  if (input.kind === "train") return trains(input, key);
  const travelers = { currency: "INR", adults: String(input.adults ?? 1) };
  if(input.childAges){
    travelers.children=String(input.childAges.split(",").length);
    if(input.kind==="hotel") travelers.children_ages=input.childAges;
  }
  if (input.kind === "hotel") {
    if (input.checkIn < todayInIndia() || input.checkOut <= input.checkIn) throw new SearchError("Choose valid stay dates.");
    const place = await resolvePlace(input.destination);
    const destination = place?.city ?? input.destination;
    const result = await search(key, {
      engine: "google_hotels", q: "Hotels in " + destination, ...travelers,
      ...(input.amenity && { amenities: input.amenity }),
      check_in_date: input.checkIn, check_out_date: input.checkOut,
    });
    return (result.properties ?? []).map((property, i) => {
      const fullStay = property.total_rate?.extracted_lowest;
      const query = new URLSearchParams({ q: property.name + " " + destination, dates: input.checkIn + "," + input.checkOut });
      return {
        id: property.property_token || String(i), name: property.name,
        amount: fullStay ?? property.rate_per_night?.extracted_lowest, currency: "INR",
        nightly: fullStay == null,
        rating: property.overall_rating, stars: property.extracted_hotel_class,
        coordinates: coordinates(property), amenities: property.amenities ?? [],
        address: property.address, nearby: (property.nearby_places ?? []).map(p => p.name).filter(Boolean),
        gallery: (property.images ?? []).slice(0, 8).map(image =>
          externalLink(image.original_image) ?? externalLink(image.thumbnail)).filter(Boolean),
        photo: externalLink(property.images?.[0]?.original_image) ?? externalLink(property.images?.[0]?.thumbnail),
        thumbnail: externalLink(property.images?.[0]?.thumbnail),
        link: externalLink(property.link) ?? "https://www.google.com/travel/hotels?" + query,
      };
    });
  }

  if (input.kind !== "flight") throw new SearchError("Start a new flight or hotel search.");
  const [from, to] = await Promise.all([resolvePlace(input.origin), resolvePlace(input.destination)]);
  if (!from?.code || !to?.code || from.code === to.code || input.departure < todayInIndia()) {
    throw new SearchError("Choose two distinct airports and a valid departure date.");
  }
  if (input.returnDate && input.returnDate < input.departure) throw new SearchError("Return must follow departure.");
  const params = {
    engine: "google_flights", type: input.returnDate ? "1" : "2", ...travelers,
    departure_id: from.code, arrival_id: to.code, outbound_date: input.departure,
  };
  if (input.returnDate) params.return_date = input.returnDate;
  if (input.departureToken && !input.bookingToken) params.departure_token = input.departureToken;
  if (input.bookingToken) params.booking_token = input.bookingToken;
  const result = await search(key, params);
  if (input.bookingToken) {
    return (result.booking_options ?? []).flatMap(({ together }, i) => {
      const action = together?.booking_request;
      if (action?.url !== "https://www.google.com/travel/clk/f") return [];
      return [{ id: String(i), name: together.book_with, amount: together.price, currency: "INR",
        link: action.url, postData: action.post_data }];
    });
  }
  const link = externalLink(result.search_metadata?.google_flights_url) ??
    "https://www.google.com/travel/flights?q=" + encodeURIComponent(from.code + " to " + to.code + " " + input.departure + (input.returnDate ? " return " + input.returnDate : "") + " for " + travelers.adults + " adults" + (travelers.children?" and "+travelers.children+" children":""));
  return [...(result.best_flights ?? []), ...(result.other_flights ?? [])].map((option, i) => ({
    id: String(i), logo:externalLink(option.airline_logo ?? option.flights[0].airline_logo), name: option.flights[0].airline, amount: option.price, currency: "INR", link,
    duration: option.total_duration,
    next: option.departure_token && input.returnDate && !input.departureToken
      ? { ...input, departureToken: option.departure_token } : null,
    booking: option.booking_token ? { ...input, departureToken: undefined, bookingToken: option.booking_token } : null,
    segments: option.flights.map(f => ({
      number: f.flight_number, airline: f.airline, origin: f.departure_airport.id, destination: f.arrival_airport.id,
      departure: f.departure_airport.time, arrival: f.arrival_airport.time,
    })),
  }));
}
