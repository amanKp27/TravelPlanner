// SearchAPI uses separate date/time fields and different hotel rate keys.
export async function backupSearch(key, params) {
  const { type, ...query } = params;
  if (type) query.flight_type = type === "1" ? "round_trip" : "one_way";
  const url = new URL("https://www.searchapi.io/api/v1/search");
  url.search = new URLSearchParams({...query,gl:"in",hl:"en"});
  const response = await fetch(url,{redirect:"error",headers:{Authorization:"Bearer "+key},
    signal:AbortSignal.timeout(12000)});
  if (!response.ok) throw new Error("Backup search unavailable.");
  const data = await response.json();
  if (data.error) throw new Error("Backup search failed.");
  if (type) {
    const stamp = a => ({...a,time:[a.date,a.time].filter(Boolean).join(" ")});
    return {best_flights:[...(data.best_flights ?? []), ...(data.other_flights ?? [])]
      .filter(o=>o.flights?.length).map(o=>({
        price:o.price,total_duration:o.total_duration,
        flights:o.flights.map(f=>({...f,departure_airport:stamp(f.departure_airport),
          arrival_airport:stamp(f.arrival_airport)}))
      }))};
  }
  return {properties:(data.properties ?? []).map(p=>({...p,overall_rating:p.rating,
    total_rate:{extracted_lowest:p.total_price?.extracted_price},
    rate_per_night:{extracted_lowest:p.price_per_night?.extracted_price},
    images:p.images?.map(i=>({...i,original_image:i.original}))
  }))};
}
