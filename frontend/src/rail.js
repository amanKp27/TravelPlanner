const base = "https://lokox.devh.in/api/v1/";
let next = 0;
async function loko(path,body) {
  // Space even concurrent station and route searches across this tab.
  const wait = Math.max(0,next-Date.now());
  next = Date.now()+wait+280;
  if(wait) await new Promise(resolve=>setTimeout(resolve,wait));
  const response = await fetch(base+path,{
    ...(body && {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}),
    signal:AbortSignal.timeout(8500),referrerPolicy:"no-referrer"
  });
  if(!response.ok) throw new Error("Train data unavailable");
  return response.json();
}

const hubs = {mumbai:"CSMT",bom:"CSMT",delhi:"NDLS","new delhi":"NDLS",del:"NDLS",
  goa:"MAO",goi:"MAO",kolkata:"HWH",ccu:"HWH",chennai:"MAS",bengaluru:"SBC",bangalore:"SBC",
  hyderabad:"SC",jaipur:"JP",pune:"PUNE",ahmedabad:"ADI",varanasi:"BSB"};
export async function stations(place) {
  const [city,country] = place.split(",").map(s=>s.trim());
  if(country && !/^(in|india)$/i.test(country)) return [];
  const hub = hubs[city.toLowerCase()];
  if(hub) return [{code:hub,name:city}];
  const rows = await loko("search/station?q="+encodeURIComponent(city));
  return rows.filter(s=>/^[A-Z0-9]{1,6}$/.test(s.code) && s.name);
}

export function normalizeRail(data) {
  return data.trains.filter(t=>t.runs_today!==false && t.number && t.dep_time && t.arr_time)
    .map(t=>({
      id:String(t.number), name:t.name, start:t.dep_time, end:t.arr_time,
      from:t.from_stop?.stn_code || t.from_code, to:t.to_stop?.stn_code || t.to_code,
      duration:t.duration, minutes:(t.to_stop?.arr_time ?? 0)-(t.from_stop?.dep_time ?? 0),
      offset:Math.max(0,(t.from_stop?.day_num ?? 1)-1)
    })).sort((a,b)=>a.start.localeCompare(b.start));
}

export async function indianRail(origin,destination,date) {
  const [a,b]=await Promise.all([stations(origin),stations(destination)]);
  const pick=(rows,text)=>{
    const city=text.split(",")[0].trim().toLowerCase();
    return rows.find(s=>s.code.toLowerCase()===city) ?? rows.find(s=>s.name.toLowerCase()===city)
      ?? rows.find(s=>s.name.toLowerCase().startsWith(city+" "));
  };
  const from=pick(a,origin)?.code, to=pick(b,destination)?.code;
  if(!from || !to || from===to) {
    const suggestions=(!from?a:b).slice(0,4).map(s=>s.name+" ("+s.code+")");
    if(suggestions.length) return {trains:[],hint:"Check the station codes and try again. Nearby matches include "+suggestions.join(", ")+".",from,to};
    throw new Error("Choose different stations.");
  }
  return {from,to,trains:normalizeRail(await loko("search/route",{from,to,date}))};
}

export async function running(train,date) {
  const start = new Date(Date.parse(date)-train.offset*86400000).toISOString().slice(0,10);
  const status = await loko("train/live/status",{train_number:train.id,date:start});
  if(!status.curStn && !status.running_status) throw new Error("No status");
  return [status.curStn,status.running_status,Number.isFinite(status.delay) && status.delay+" min delay",
    status.lastUpdated].filter(Boolean).join(" · ");
}
