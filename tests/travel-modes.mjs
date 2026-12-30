import assert from "node:assert/strict";
import {chromium} from "playwright-core";

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || "msedge"});
const page=await browser.newPage();
const origin=process.env.WEB_URL || "http://localhost:5173";
const errors=[], unexpected=[];
const button=name=>page.getByRole("button",{name,exact:true});
const click=name=>button(name).click();
const status=async name=>assert.equal(await button(name).getAttribute("aria-pressed"),"true");
page.setDefaultTimeout(8000);
page.on("pageerror",e=>errors.push(e.message));
let provider="serpapi",fail=false,demo=false;
await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url());
  const reply=(data,status=200)=>route.fulfill({json:data,status,headers:{"access-control-allow-origin":"*","access-control-allow-headers":"authorization,content-type"}});
  if(req.method()==="OPTIONS")return reply({});
  if(url.hostname==="checkout.razorpay.com" || /^\/(payments|bookings)(\/|$)/.test(url.pathname))unexpected.push(url.pathname);
  if(url.pathname==="/search/supplier"){
    if(req.method()==="GET")return reply({mode:provider});
    if(demo)unexpected.push("supplier in demo");
    if(fail)return reply({mode:"test",offers:[{name:"Test fare"}]});
    const kind=req.postDataJSON().kind;
    const offers=kind==="hotel"?[{name:"Sample seaside stay",id:"h",amount:3000,currency:"INR",link:"https://example.com/stay",photo:"/goa.jpg"}]:
      kind==="flight"?[{name:"Sample carrier",amount:4000,currency:"INR",id:"f",link:"https://www.google.com/travel/flights",segments:[{number:"AB123",origin:"BOM",destination:"GOI",departure:"2030-02-01T12:00",arrival:"2030-02-01T13:10"}]}]:[];
    return reply({mode:provider,offers});
  }
  if(url.pathname==="/search"){
    if(!demo)unexpected.push("demo search in live");
    return reply({destination:"Goa",hotels:[{name:"Demo lodge",city:"Goa",pricePerNightInr:900,roomsAvailable:5,id:"d"}]});
  }
  if(url.pathname==="/assistant/tools")return reply({entries:[],shares:[]});
  if(url.pathname==="/assistant/plans")return reply({plans:[{id:"saved",title:"Weekend on the coast"}],preferences:""});
  if(url.pathname==="/search/destinations")return reply({destinations:[]});
  return route.continue();
});
try{
  await page.goto(origin);
  await status("Live");
  await click("Search");
  await page.getByRole("heading",{name:"Sample carrier"}).waitFor();
  await click("Hotels");await click("Search");
  await page.locator('a[href="https://example.com/stay"]:visible').first().waitFor();
  assert.equal(await button("Review booking").count(),0);
  await click("Trains");await click("Search");
  await page.locator('a[href*="irctc.co.in"]').waitFor();
  fail=true;
  await click("Flights");await click("Search");
  await page.getByText(/Check Google Flights/).waitFor();
  assert.equal(await page.getByText("Test fare").count(),0);
  demo=true;
  await click("Demo Mode");await click("Hotels");await click("Search");
  await button("Review booking").waitFor();
  await page.reload();await status("Demo Mode");
  demo=false;
  await click("Live");
  await page.evaluate(()=>{sessionStorage.setItem("travel.session",JSON.stringify({token:"fixture",user:{id:"sample"}}));});
  await page.reload();
  await page.getByRole("link",{name:"My Trips"}).click();
  await page.getByText("Weekend on the coast").waitFor();
  await page.goto(origin+"/#review");
  await button("Enter Demo Mode").waitFor();
  await page.goto(origin+"/#search");
  await page.evaluate(()=>sessionStorage.clear());
  provider="offline";demo=true;
  await page.reload();await status("Demo Mode");
  await page.setViewportSize({width:375,height:800});
  await click("Live");demo=false;
  await click("Hotels");await click("Search");
  const url=new URL(await page.getByRole("link",{name:/Check Booking.com/}).getAttribute("href"));
  assert.ok(url.searchParams.get("checkout")>url.searchParams.get("checkin"));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(errors,[]);
  console.log("Passed live offers, rail, provider mismatch, demo checkout separation, saved plans, refresh, offline dates and mobile layout");
} finally { await browser.close(); }
