// Count only known featured destinations. No account IDs, raw queries or routes.
const featured=["Goa","Jaipur","Singapore","Paris","Kyoto","Udaipur"];
const counts=new Map();
function prune(hour){
  for(const key of counts.keys()) if(key<=hour-24) counts.delete(key);
}
export function noteDestination(query,now=Date.now()){
  if(!["flight","hotel"].includes(query.kind) || query.departureToken || query.bookingToken)return;
  const city=featured.find(c=>c.toLowerCase()===query.destination.split(",")[0].trim().toLowerCase());
  if(!city)return;
  const hour=Math.floor(now/3600000);
  prune(hour);
  if(!counts.has(hour))counts.set(hour,new Map());
  const bucket=counts.get(hour);
  bucket.set(city,(bucket.get(city)||0)+1);
}
export function popular(now=Date.now()){
  prune(Math.floor(now/3600000));
  const totals=new Map();
  for(const bucket of counts.values()) for(const [city,n] of bucket) totals.set(city,(totals.get(city)||0)+n);
  return [...totals].filter(([,n])=>n>=3).sort((a,b)=>b[1]-a[1]).map(([city])=>city);
}
