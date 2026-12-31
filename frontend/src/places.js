import {useState,useContext} from "react";
import {Tools} from "./toolsContext";
export const places=[
  ["Goa","India","Beaches","Nov – Feb",6500,"/destinations/goa.webp","Palm-lined coves and the Latin Quarter of Panaji."],
  ["Jaipur","India","Heritage","Oct – Mar",5500,"/destinations/jaipur.webp","Amber Fort and block printing in the old city."],
  ["Kyoto","Japan","Culture","Mar – May",18000,"/destinations/kyoto.webp","Garden temples and a sunset walk through Gion."],
  ["Paris","France","Culture","Apr – Jun",26000,"/destinations/paris.webp","Gallery mornings and bookstalls along the Seine."],
  ["Singapore","Singapore","City","Feb – Apr",16000,"/destinations/singapore.webp","Hawker centres and the lights of Marina Bay."],
  ["Udaipur","India","Heritage","Oct – Mar",6000,"/destinations/udaipur.webp","Courtyards and a sunset boat ride on Lake Pichola."],
  ["Mumbai","India","City","Nov – Feb",8500,"/destinations/mumbai.webp","Art Deco walks and a ferry from the Gateway of India."],
  ["Delhi","India","Heritage","Oct – Mar",7000,"/destinations/delhi.webp","Old Delhi kitchens and a walk through Lodhi Garden."],
  ["Bangkok","Thailand","City","Nov – Feb",10000,"/destinations/bangkok.webp","Riverside temples and Chinatown night markets."],
  ["Manali","India","Mountains","Mar – Jun",6000,"/destinations/manali.webp","Pine forests and cafés beside the Beas."],
  ["London","United Kingdom","City","May – Sep",28000,"/destinations/london.webp","Museum afternoons and markets on the South Bank."],
  ["Dubai","UAE","City","Nov – Mar",18000,"/destinations/dubai.webp","Creek crossings, spice souks and desert evenings."],
  ["Varanasi","India","Culture","Oct – Mar",4800,"/destinations/varanasi.webp","Dawn boats and weaving workshops near the ghats."],
  ["Tokyo","Japan","City","Mar – May",20000,"/destinations/tokyo.webp","Asakusa lanes and Shibuya after dark."],
  ["Rome","Italy","Heritage","Apr – Jun",22000,"/destinations/rome.webp","Ancient ruins and a long lunch in Trastevere."],
  ["Istanbul","Türkiye","Heritage","Apr – Jun",14000,"/destinations/istanbul.webp","Bosphorus ferries and the Grand Bazaar."],
  ["Bengaluru","India","City","Oct – Feb",6500,"/destinations/bengaluru.webp","Cubbon Park and neighbourhood coffee roasters."],
  ["Agra","India","Heritage","Nov – Feb",4500,"/destinations/agra.webp","The Taj Mahal at sunrise and Mughal gardens."],
  ["Kolkata","India","Culture","Oct – Feb",5200,"/destinations/kolkata.webp","College Street bookshops and the Hooghly riverfront."],
  ["Kochi","India","Beaches","Nov – Feb",5400,"/destinations/kochi.webp","Fort Kochi galleries and harbour sunsets."],
  ["Leh","India","Mountains","Jun – Sep",7800,"/destinations/leh.webp","Hilltop monasteries and the high desert of Ladakh."],
  ["Rishikesh","India","Mountains","Sep – Mar",4700,"/destinations/rishikesh.webp","River walks and yoga in the Himalayan foothills."],
  ["Amritsar","India","Culture","Oct – Mar",4900,"/destinations/amritsar.webp","Golden Temple reflections and old-city food stalls."],
  ["Jodhpur","India","Heritage","Oct – Mar",5300,"/destinations/jodhpur.webp","Blue lanes under the ramparts of Mehrangarh Fort."],
  ["Darjeeling","India","Mountains","Mar – May",5500,"/destinations/darjeeling.webp","Tea gardens and a ride on the Himalayan railway."],
  ["Shimla","India","Mountains","Apr – Jun",5800,"/destinations/shimla.webp","Ridge walks and cedar forests above the valley."],
  ["Srinagar","India","Mountains","Apr – Oct",7900,"/destinations/srinagar.webp","Houseboats on Dal Lake and terraced gardens."],
  ["Phuket","Thailand","Beaches","Nov – Mar",12000,"/destinations/phuket.webp","Island boat trips and colourful old-town façades."],
  ["Hanoi","Vietnam","Culture","Oct – Apr",8500,"/destinations/hanoi.webp","Old Quarter cafés and mornings at Hoan Kiem Lake."],
  ["Kathmandu","Nepal","Heritage","Oct – Apr",6900,"/destinations/kathmandu.webp","Carved courtyards and hilltop stupas."],
  ["Seoul","South Korea","City","Sep – Nov",17000,"/destinations/seoul.webp","Palace gardens and street food at Gwangjang Market."],
  ["Hong Kong","China","City","Oct – Dec",19500,"/destinations/hong-kong.webp","Harbour ferries and skyline views from the Peak."],
  ["Kuala Lumpur","Malaysia","City","May – Jul",9500,"/destinations/kuala-lumpur.webp","Night markets and the towers around KLCC."],
  ["Barcelona","Spain","Beaches","May – Sep",21500,"/destinations/barcelona.webp","Modernist architecture and Mediterranean afternoons."],
  ["Amsterdam","Netherlands","Culture","Apr – Sep",24500,"/destinations/amsterdam.webp","Canal paths and galleries around Museumplein."],
  ["Prague","Czechia","Heritage","May – Sep",15500,"/destinations/prague.webp","Castle walks and a quiet morning on Charles Bridge."],
  ["Lisbon","Portugal","Culture","Apr – Oct",17500,"/destinations/lisbon.webp","Tram rides through Alfama and riverside bakeries."],
  ["Vienna","Austria","Culture","Apr – Sep",21000,"/destinations/vienna.webp","Coffee houses and an evening of chamber music."],
  ["New York","USA","City","May – Oct",34000,"/destinations/new-york.webp","Central Park, the High Line and Brooklyn waterfronts."],
  ["Sydney","Australia","Beaches","Nov – Mar",23500,"/destinations/sydney.webp","Harbour ferries and the Bondi coastal walk."],
  ["Cape Town","South Africa","Beaches","Nov – Mar",17000,"/destinations/cape-town.webp","Table Mountain trails and Atlantic coves."],
  ["Cairo","Egypt","Heritage","Oct – Apr",10000,"/destinations/cairo.webp","Pyramids at Giza and an evening on the Nile."],
  ["Marrakech","Morocco","Culture","Mar – May",12000,"/destinations/marrakech.webp","Garden courtyards and winding souk lanes."],
  ["Reykjavik","Iceland","City","Jun – Aug",31000,"/destinations/reykjavik.webp","Geothermal pools and a walk by the old harbour."],
  ["Zermatt","Switzerland","Mountains","Jun – Sep",33000,"/destinations/zermatt.webp","Alpine lakes and walks beneath the Matterhorn."],
  ["Positano","Italy","Beaches","May – Sep",29500,"/destinations/positano.webp","Clifftop terraces and a swim on the Amalfi Coast."],
  ["Santorini","Greece","Beaches","May – Sep",24000,"/destinations/santorini.webp","Caldera views and the coastal path to Oia."],
  ["Edinburgh","United Kingdom","Heritage","May – Sep",22000,"/destinations/edinburgh.webp","The Royal Mile and views from Arthur’s Seat."]
];
const seasons=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
export function inSeason(place,month=new Date().getMonth()){
  const [start,end]=place[3].split(" – ").map(m=>seasons.indexOf(m));
  return start<=end?month>=start && month<=end:month>=start || month<=end;
}
export function cover(name){
  return places.find(p=>name.toLowerCase().includes(p[0].toLowerCase()))?.[5] || "/destinations/amalfi-wide.webp";
}
function recent(key){
  try {const a=JSON.parse(sessionStorage.getItem(key));return Array.isArray(a)?a.filter(n=>typeof n==="string").slice(0,5):[];}
  catch{return [];}
}
export function useRecent(){
  const {userId}=useContext(Tools);
  const key="rovia.recent."+(userId || "guest");
  const [items,set]=useState(()=>recent(key));
  function update(names){sessionStorage.setItem(key,JSON.stringify(names));set(names);}
  return {items,add:name=>update([name,...items.filter(n=>n!==name)].slice(0,5)),clear:()=>update([])};
}
