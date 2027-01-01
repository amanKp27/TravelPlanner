import {money} from "./travel";

const clay="#a54225";
const clean=value=>String(value).replaceAll("₹","INR ");
async function save(name,title,content){
  try{
    const [{default:pdf},{default:fonts}]=await Promise.all([import("pdfmake/build/pdfmake"),import("pdfmake/build/vfs_fonts")]);
    pdf.addVirtualFileSystem(fonts);
    await pdf.createPdf({
      pageSize:"A4",pageMargins:[44,66,44,58],info:{title},
      defaultStyle:{fontSize:11,color:"#382c27",lineHeight:1.28},
      header:{text:"R O V I A    /    TRAVEL JOURNAL",margin:[44,30],bold:true,color:clay},
      footer:(p,n)=>({text:"Rovia     /     "+p+" of "+n,alignment:"right",margin:[44,15],color:"#79655d",fontSize:9}),
      content:[{text:clean(title),fontSize:23,bold:true,margin:[0,0,0,12]},...content]
    }).download("Rovia-"+name+".pdf");
  }catch(error){console.error(error);alert("Could not create the PDF. Please try again.");}
}
export function expensePdf({total,balances,debts,expenses,name}){
  const cash=n=>"INR "+(n/100).toFixed(2);
  const title=text=>({text,margin:[0,16,0,7],color:clay,fontSize:16,bold:true});
  return save("expenses","Group expenses",[
    "Total spent   "+cash(total),title("Member balances"),
    ...Object.entries(balances).map(([id,n])=>name(id)+(n<0?" owes ":" gets back ")+cash(Math.abs(n))),
    title("Who owes whom"),...(debts.length?debts.map(d=>name(d.from)+" owes "+name(d.to)+"   "+cash(d.amount)):["All settled up"]),
    title("Activity"),...expenses.map(e=>({margin:[0,6],stack:[
      {text:[e.date,e.payment?"Repayment":e.name,cash(e.amount)].join("    "),bold:true},
      e.paid.map(p=>name(p.id)+" paid "+cash(p.amount)).join(" · "),
      e.people.map((id,i)=>name(id)+(e.payment?" received ":" share ")+cash(e.shares[i])).join(" · "),e.notes||""
    ]}))
  ]);
}

export function confirmation(id,lines){
  return save(id,"Booking confirmation",lines.filter(Boolean).map((line,i)=>({
    text:clean(line),margin:[0,5],bold:i<2,color:i===0?clay:"#382c27"
  })));
}
export function guidePdf(plan){
  const t=plan.inventory||plan,c=plan.choice||{},hotel=c.hotel?.name||plan.hotel;
  const flights=plan.flights||[c.out,c.back].flatMap(f=>f?.segments||[]);
  const content=[[
    [t.checkIn,t.checkOut].filter(Boolean).join("   —   "),plan.reply,
    plan.demo && "Demo itinerary • simulated availability",
    plan.research?.checkedAt && "Prices checked "+plan.research.checkedAt,
    c.total!=null && (c.complete?"Estimate   ":"Partial estimate   ")+money(c.total),
    ...flights.map(s=>[s.number,s.origin,s.departure,"→",s.destination,s.arrival].join("   ")),
    plan.rail || ((plan.train||c.byTrain) && "Train • confirm fares with the operator"),
    hotel && "Stay   /   "+hotel+(c.hotel?.rooms>1?" · "+c.hotel.rooms+" rooms estimated":"")+(c.hotel?.cost?"    "+money(c.hotel.cost):""),
    "Check availability, opening hours and local times before you travel."
  ].filter(Boolean).map(line=>({text:clean(line),margin:[0,0,0,6]}))];
  if(/^https:\/\//.test(c.hotel?.link))content.push({text:"View hotel",link:c.hotel.link,color:clay});
  for(const [i,d] of plan.schedule.entries()){
    const weather=plan.research?.weather?.find(w=>w.date===d.date);
    content.push({text:"Day "+(i+1)+"    /    "+(d.date||"")+(weather?"     "+weather.low+"–"+weather.high+" °C · Open-Meteo":""),
      bold:true,fontSize:15,color:clay,margin:[0,18,0,8]});
    for(const stop of d.stops){
      content.push({unbreakable:true,margin:[0,5,0,7],columns:[
        {text:stop.time||"•",width:59,bold:true,color:clay},
        {stack:[{text:clean(stop.place),bold:true,link:"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(stop.place+", "+(stop.city||t.to))},
          {text:clean(stop.notes||""),margin:[0,3,0,0]},...(stop.photo?[{image:stop.photo,fit:[180,110]}]:[])]}
      ]});
    }
  }
  return save(t.checkIn||"itinerary",plan.title||[t.from,t.to].filter(Boolean).join(" to ")||"My itinerary",content);
}
