export function readTicket(source) {
  const text=source.includes("BEGIN:VEVENT") ? source.replace(/\r?\n[ \t]/g,"") : source.trim().replace(/^[ \t]+/gm,"");
  if((text.match(/BEGIN:VEVENT/g) || []).length>1) throw new Error("Choose a calendar file with one reservation.");
  const field=names=>text.match(new RegExp("^(?:"+names+")(?:;[^:\\r\\n]+)?[ \\t]*[:#][ \\t]*(.+)$","im"))?.[1]?.trim().replace(/\\,/g,",") || "";
  const date=value=>value.match(/^(\d{4})-?(\d{2})-?(\d{2})/)?.slice(1).join("-") || "";
  const name=field("SUMMARY|flight|train|hotel|provider|name");
  const trip=field("LOCATION|route|destination|trip");
  const start=date(field("DTSTART|departure|date|check.in"));
  if(!name && !trip && !start) throw new Error("No recognizable travel fields. Fill in the details below.");
  const type=field("type")+" "+name+" "+text.slice(0,2000);
  const reference=field("PNR|booking (?:id|reference)|confirmation|reference");
  return {name:name.slice(0,120),trip:trip.slice(0,120),date:start,
    end:date(field("DTEND|arrival|check.out")),category:/hotel|stay|check.in/i.test(type)?"Hotel":
      /train|railway/i.test(type)?"Train":"Flight",suffix:reference.replace(/[^a-z0-9]/gi,"").slice(-4)};
}
