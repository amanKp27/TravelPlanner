const normalize = value => value.normalize("NFKD").replace(/\p{M}/gu,"")
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();

function matchVenue(place, candidates) {
  const title = normalize(place);
  let length = 0;
  let match;
  for (const venue of candidates) {
    const name = normalize(venue?.name ?? "");
    if (!name) continue;
    if (title === name) return venue;
    if (name.length > Math.max(length, 3) && (" "+title+" ").includes(" "+name+" ")) {
      match = venue;
      length = name.length;
    }
  }
  return match;
}

const categories = [
  [/\b(railway|train|metro|rail station|platform)\b/i,"Rail","train"],
  [/\b(hotel|hostel|lodge|inn|guesthouse|accommodation)\b/i,"Stay","room"],
  [/\bresort\b/i,"Stay","hotel"],
  [/\b(caf[eé]|coffee|breakfast|bakery|tea house)\b/i,"Café","cafe"],
  [/\b(lunch|dinner|food|restaurant|dining|bistro|brunch|hawker)\b/i,"Dining","meal"],
  [/\b(bazaar|market)\b/i,"Market","market"],
  [/\b(mall|shopping|shops|boutique)\b/i,"Shopping","shopping"],
  [/\b(beach|shore|coast|seaside)\b/i,"Beach","beach"],
  [/\b(park|gardens?|forest|botanical|nature reserve)\b/i,"Nature","park"],
  [/\b(hike|hiking|trek|mountain|trail)\b/i,"Outdoors","sky"],
  [/\b(lake|boat|cruise|ferry|river)\b/i,"Waterfront","walk"],
  [/\baquarium\b/i,"Aquarium","wing"],
  [/\b(gallery|exhibition)\b/i,"Art","gallery"],
  [/\b(museum|art)\b/i,"Museum","museum"],
  [/\b(bar|nightlife|nightclub|night walk)\b/i,"Nightlife","city"],
  [/\b(street|district|neighbou?rhood|downtown|city centre)\b/i,"Explore","street"],
];

function classify({place,notes},venue,hotel,destination) {
  if (hotel) return ["Stay","room"];
  if (/\b(airport|airfield|international terminal)\b/i.test(place) || /\([A-Z]{3}\)/.test(place)
      || /^(?:arrive|depart|transit|connect|board|fly|flight|layover).{0,55}\b(?:flight|airport|terminal|[A-Z]{2}\s?\d{2,4})\b/i.test(notes)) {
    if (/transit|layover|connect/i.test(notes)) return ["Transit","terminal"];
    if (/arriv|land(?:ing)?\b/i.test(notes)) return ["Arrival","arrival"];
    if (/depart|take.?off/i.test(notes)) return ["Departure","departure"];
    if (/boarding|board flight/i.test(notes)) return ["Boarding","plane"];
    return ["Flight","airport"];
  }
  if (/^(check[ -]?(in|out)|hotel check)/i.test(notes)) return ["Stay","room"];
  if (/^(?:taxi|cab|drive|car transfer|road trip)\b/i.test(place)) return ["Transfer","taxi"];
  if (/singapore/i.test(destination) && /merlion|marina bay/i.test(place)) return ["Landmark","singapore"];
  for (const text of [place,venue?.category,notes]) {
    if (!text) continue;
    const found=categories.find(([pattern])=>pattern.test(text));
    if (found) return found.slice(1);
  }
  return ["Sightseeing","airportHall"];
}

export function stopDetails(stop, destination, date, research, chosenHotel) {
  const venue=matchVenue(stop.place,research?.places ?? []);
  const hotel=matchVenue(stop.place,[chosenHotel,...(research?.hotels ?? [])]);
  const [category,asset]=classify(stop,venue,hotel,destination);
  const airport=["Departure","Transit","Arrival","Flight","Boarding"].includes(category);
  const query=airport ? (/\bairport\b/i.test(stop.place)?stop.place:stop.place+" airport")
    : stop.place+", "+destination;
  const weekday=new Date(date).toLocaleDateString("en-US",{weekday:"long",timeZone:"UTC"}).toLowerCase();
  const hours=venue?.hours?.[weekday];
  const info=airport ? "Airport info" : category==="Stay" ? "Stay details" :
    category==="Rail" ? "Train times" : "Hours & tickets";
  const keywords=airport ? "official airport information" : category==="Stay" ? "official hotel" :
    category==="Rail" ? "train timetable" : "official opening hours tickets";
  return {...stop,category,asset,query,info,coordinates:hotel?.coordinates ?? venue?.coordinates,photo:hotel?.photo || hotel?.gallery?.[0] || venue?.photo,
    hours:typeof hours==="string"?hours:null,
    mapUrl:"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(query),
    infoUrl:"https://www.google.com/search?q="+encodeURIComponent(query+" "+keywords+" "+date)};
}
