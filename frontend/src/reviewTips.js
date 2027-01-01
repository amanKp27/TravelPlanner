// Prefer a concrete instruction in the traveler's own words over a generic
// recommendation. The same evidence must never be rewritten as a new fact.
const topics=[
  /\b(?:best time to visit|best visited|less crowded|shorter queues?|quietest|easiest to reach)\b.{0,55}\b(?:at|by|before|after|on|morning|evening|weekday|sunrise|sunset)\b/i,

  /\b(?:book|reserve|purchase|buy|get)\b.{0,40}\b(?:tickets?|online|in advance|ahead|entry)\b/i,
  /\b(?:take|use|took|used|catch|ride|board|enter|exit)\b.{0,35}\b(?:metro|tram|bus|ferry|shuttle|gate|entrance|train|station|taxi|rickshaw)\b/i,
  /\b(?:go|leave|arrive|visit|come|reach|start|get there|head)\b.{0,35}\b(?:early|late|before|after|by|morning|afternoon|evening|sunset|sunrise|weekdays?|weekends?)\b/i,
  /\b(?:bring|carry|wear|pack|take|need(?:ed)?)\b.{0,35}\b(?:water|shoes|sunscreen|hat|cash|scarf|umbrella|layers|jacket)\b/i,
  /\b(?:allow|budget|plan for|spend|set aside|leave)\b.{0,35}\b(?:hours?|minutes?|hrs?|mins?)\b/i,
  /\b(?:try|visit|ask for|look for|stop at|make time for|check out|head to|walk to|make sure to see|recommend visiting|don['’]t miss)\s+(?:\S+\s+){1,}\S+/i,
  /\b(?:recommend|hire|hired|take|get|worth getting) (?:a |the )?(?:local |audio |tour |guided )?(?:guide|tour)\b/i,
];
const detail=/\b(?:\d+|before|after|online|advance|via|from|near|towards?|opposite|next to|beside|because|instead|for the|to avoid|to beat|at the)\b/i;
const negative=/\b(?:not|never|avoid going|skip|don['’]t(?! miss)|didn['’]t|wouldn['’]t|wasn['’]t|hardly|no need|no longer|without|bad idea|waste of|regret|shouldn['’]t|couldn['’]t|isn['’]t)\b/i;

export function reviewTip(posts){
  const candidates=[];
  const authors=topics.map(()=>new Set());
  for(const {notes,alias} of posts){
    if(!notes||!alias)continue;
    for(const part of notes.split(/(?<=[.!?])\s+|\n+/)){
      const text=part.trim();
      if(text.length>220 || /[?…]$|\.{3}$|https?:|www\./i.test(text) || negative.test(text))continue;
      const topic=topics.findIndex(pattern=>pattern.test(text));
      if(topic<0)continue;
      authors[topic].add(alias);
      const score=(detail.test(text)?4:0)+Math.min(3,Math.floor(text.split(/\s+/).length/5));
      candidates.push({text,alias,topic,score});
    }
  }
  const rank=c=>c.score+Math.min(3,authors[c.topic].size-1);
  const best=candidates.sort((a,b)=>rank(b)-rank(a))[0];
  return best?{advice:best.text,author:best.alias}:null;
}

const clean = name=>name.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu," ").trim();

export function reviewPlaceId(place,city,places=[]){
  const name=clean(place), suffix=" "+clean(city.split(",")[0]);
  const plain=name.replace(/^(?:visit|explore|tour|walk around|stop at|lunch at|dinner at) /,"");
  const short=plain.endsWith(suffix)?plain.slice(0,-suffix.length):plain;
  const candidates=places.filter(p=>p?.name);
  for(const title of new Set([name,plain,short,short+suffix])){
    if(!title)continue;
    const matches=candidates.filter(p=>clean(p.name)===title);
    if(matches.length){
      const id=matches[0].id;
      return matches.length===1 && typeof id==="string" && /^[A-Za-z0-9_-]{10,256}$/.test(id)?id:null;
    }
  }
  return null;
}

// Planning prompts are kept separate from attributed traveler quotes.
const prompts={
  Stay:"Confirm check-in and luggage storage before arranging your transfer.",
  Transit:"Check the onward gate and terminal before deciding how much of the layover is free.",
  Arrival:"Find your pickup point on the terminal map before requesting a ride.",
  Rail:"Match the station code to your ticket and check the departure board for your platform.",
  Dining:"Check the kitchen’s last order time and ask which regional dish is in season.",
  "Café":"Ask about a local specialty to pair with your drink.",
  Shopping:"Check the return policy and keep a receipt for anything you take home.",
  Market:"Walk the first few stalls to compare prices before buying.",
  Beach:"Check the tide times before planning a shoreline walk.",
  Nature:"Choose a trail that brings you back to the right exit for your next stop.",
  Outdoors:"Check the trail conditions and set a turnaround time before heading out.",
  Waterfront:"Look up the nearest public access point before picking a drop-off spot.",
  Aquarium:"Check the feeding schedule before choosing which exhibits to see first.",
  Art:"Check which temporary exhibitions are open during your visit.",
  Museum:"Pick one collection to see first and check whether it needs a separate ticket.",
  Nightlife:"Check the last ride back to your accommodation before heading out.",
  Transfer:"Agree on a pickup landmark and confirm the fare before setting off."
};

export function planningTip(stop,next){
  const {category,place,hours,time}=stop;
  let idea=prompts[category];
  if(!idea && ["Boarding","Flight","Departure"].includes(category))
    idea="Check your airline’s terminal and bag drop deadline before leaving for the airport.";
  if(!idea && /\b(temple|mosque|church|cathedral|shrine|gurdwara|monastery)\b/i.test(place))
    idea="Check visitor hours around services and ask about dress and photography rules.";
  if(!idea && /\b(fort|palace|castle|citadel)\b/i.test(place))
    idea="Check which entrance is closest to the section you want to see first.";
  if(!idea && hours)idea="Compare the listed hours ("+hours+") with your planned arrival and check last admission.";
  if(!idea && next)return "Check the travel time from "+place+" to "+next.place+" so you can leave in time for "+next.time+".";
  return (time?"For your "+time+" stop at "+place+", ":"At "+place+", ")+
    (idea?idea[0].toLowerCase()+idea.slice(1):"pin a pickup point for the journey back before exploring.");
}
