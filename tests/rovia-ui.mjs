import assert from "node:assert/strict";
import {chromium} from "playwright-core";
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
const base="http://localhost:5173";
const page=await browser.newPage({viewport:{width:390,height:844}});
page.setDefaultTimeout(4800);
const errors=[];
page.on("pageerror",e=>errors.push(e.message));
const hotel={id:"hotel",name:"Rococo Pelton Beach Resort, Palolem Beach Goa",amount:6000,currency:"INR",rating:4.5,cost:6000};
const other={...hotel,id:"second",name:"Pine Inn",amount:3000,cost:3000};
const flight={id:"air",name:"Indigo",currency:"INR",amount:2500,duration:60,link:"https://www.google.com/travel/flights",
  segments:[{origin:"BOM",destination:"GOI",number:"6E 12",departure:"2030-01-01 10:00",arrival:"2030-01-01 11:00"}]};
const plan={id:"trip",revision:"v1",title:"Mumbai → Goa · 2030-01-01",
  inventory:{from:"Mumbai",to:"Goa",checkIn:"2030-01-01",checkOut:"2030-01-02",adults:1,budget:22000},
  choice:{hotel,out:flight,back:{...flight,name:"Air India Express"},total:11000,complete:true,allowance:0},
  schedule:["2030-01-01","2030-01-02"].map(date=>({date,stops:[{time:"12:00",place:"Goa Beach",notes:"Swim"}]})),
  messages:[{author:"Planner",text:"Your Goa itinerary"}],presentation:{view:"Stays"},
  research:{checkedAt:"2029-12-15",hotels:[hotel,other],outbound:[flight],inbound:[],places:[],weather:[{date:"2030-01-01",low:23,high:29,rain:20}]}};
const requests=[];
let wikiAvailable=true;
await page.route("https://en.wikipedia.org/w/api.php**",route=>route.fulfill({
  status:wikiAvailable?200:503,headers:{"access-control-allow-origin":"*"},
  json:{query:{geosearch:[{pageid:123,title:"Goa Fort",lat:15.5,lon:73.8}]}}
}));
await page.route("http://localhost:4000/**",route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  const send=json=>route.fulfill({json,headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, POST, OPTIONS"}});
  if(req.method()==="OPTIONS")return send({});
  if(path==="/search/location")return send({city:"Goa, IN",coordinates:[73.8,15.5]});
  if(path==="/search/supplier")return send({mode:"serpapi",offers:[flight]});
  if(path==="/assistant/tools")return send({entries:[{kind:"ticket",id:"a",name:"Test flight",date:"2030-01-01",trip:"Goa"}],shares:[]});
  if(path==="/assistant/plans" && req.method()==="POST"){
    const body=req.postDataJSON();
    requests.push(body);
    if(body.stayId==="second")return send({...plan,revision:"v2",choice:{...plan.choice,hotel:other,total:8000},presentation:{view:"Stays",previousTotal:11000}});
    return send(plan);
  }
  if(path==="/assistant/plans/trip")return send(plan);
  if(path==="/assistant/plans")return send({plans:[plan],preferences:""});
  return send({});
});
async function fits(label){
  const extra=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
  assert.ok(extra<=1,label+" overflows by "+extra);
}
try{
  await page.emulateMedia({reducedMotion:"reduce"});
  const musicRequests=[];
  page.on("request",request=>{if(request.url().includes("/music/"))musicRequests.push(request.url().split("/").pop());});
  await page.addInitScript(()=>{
    window.tracks=new Set();
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      start.apply(this,args);
      window.tracks.add(this);
      this.onended=()=>window.tracks.delete(this);
    };
  });
  await page.clock.install();
  await page.goto(base);
  await page.locator(".mast").waitFor();
  for(const width of [360,390,768,1090,1440]){
    await page.setViewportSize({width,height:844});
    await fits("Search at "+width);
  }
  await page.setViewportSize({width:390,height:844});
  assert.deepEqual(musicRequests,[]);
  await page.getByLabel(/Play music.*Positano/).click();
  await page.waitForFunction(()=>window.tracks.size===1);
  const colors=new Set();
  for(let i=0;i<3;i++){
    await page.locator(".scene[data-active=true] img").evaluate(img=>img.decode());
    assert.ok(await page.locator(".scene[data-active=true] img").evaluate(img=>img.naturalWidth>=2400));
    colors.add(await page.locator(".hero h1 em").evaluate(el=>getComputedStyle(el).color));
    await page.getByLabel("Next scene").click();
    await page.waitForFunction(()=>window.tracks.size>=2);
    await page.waitForFunction(()=>window.tracks.size===1);
  }
  assert.deepEqual(musicRequests,["amalfi.mp3","kyoto.mp3","alps.mp3"]);
  assert.equal(colors.size,3);
  await page.getByLabel("Play slideshow").click();
  for(const expected of ["kyoto","alps","amalfi"]){
    await page.clock.fastForward(6100);
    await page.locator(".hero[data-scene="+expected+"]").waitFor({timeout:2500});
  }
  await page.getByLabel("Pause slideshow").click();
  await page.clock.fastForward(6500);
  assert.equal(await page.locator(".hero").getAttribute("data-scene"),"amalfi");
  await page.getByLabel("Use dark theme").click();
  async function checkDark(){
    const panels=await page.locator(".search-box:visible,.surface:visible,.summary-total:visible,.trip-row:visible,.filters:visible,.offer:visible,.travel-preferences:visible").evaluateAll(nodes=>nodes.filter(el=>{
      const [r,g,b,a=1]=getComputedStyle(el).backgroundColor.match(/[\d.]+/g).map(Number);
      return a===1 && Math.min(r,g,b)>160;
    }).map(el=>el.className));
    assert.deepEqual(panels,[]);
  }
  await checkDark();
  await page.locator('a[href="#explore"]').first().click();
  await page.waitForFunction(()=>window.tracks.size===1);
  assert.ok(await page.evaluate(()=>[...window.tracks][0].context.state==="running"));
  await page.getByLabel(/Turn off music.*Positano/).click();
  await page.waitForFunction(()=>window.tracks.size===0);
  const firstCity=page.locator(".explore-grid article").first();
  await firstCity.waitFor();
  const motion=()=>firstCity.evaluate(el=>[getComputedStyle(el).animationName,getComputedStyle(el.querySelector("img")).transitionDuration]);
  assert.deepEqual(await motion(),["none","0s"]);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.setViewportSize({width:1280,height:900});
  await firstCity.hover();
  await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector(".city-photo img")).scale)>1);
  assert.equal((await motion())[0],"arrive");
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:390,height:844});
  const city=page.getByLabel("Search cities and countries");
  await city.fill("Japan");
  assert.equal(await page.locator(".city-title").count(),2);
  await city.fill("");
  while(await page.locator(".city-more button").count())await page.locator(".city-more button").click();
  assert.equal(await page.locator(".city-title").count(),48);
  await page.locator(".city-photo img").evaluateAll(images=>Promise.all(images.map(async img=>{
    img.loading="eager";await img.decode();if(img.naturalWidth<950)throw Error(img.src);
  })));
  await page.getByRole("button",{name:"Weekend",exact:true}).click();
  await page.locator(".explore-grid input").first().check();
  await page.getByText("Compare destinations").waitFor();
  await fits("Explore");await checkDark();
  await page.getByLabel("Use light theme").click();
  await page.evaluate(()=>sessionStorage.setItem("travel.session",JSON.stringify({token:"fixture",user:{id:"local",email:"local@example.test"}})));
  await page.goto(base+"/#search");
  await page.reload();
  await page.locator(".hero input").fill("Mumbai to Goa January 1 to 2 2030");
  await page.locator(".hero form button").click();
  await page.locator("#live-request:enabled").waitFor();
  assert.match(await page.locator("#live-request").inputValue(),/Mumbai to Goa/);
  await page.locator(".conversation form button").last().click();
  await page.locator(".mira-board").waitFor();
  await page.getByLabel("Use dark theme").click();
  await checkDark();
  assert.equal(await page.locator(".provider-links a").count(),3);
  await page.getByText("Choose stay",{exact:true}).click();
  await page.locator(".stay-reel article").last().getByText("Selected").waitFor();
  assert.equal(requests.at(-1).stayId,"second");
  assert.equal(requests.at(-1).revision,"v1");
  await page.locator("#live-request").fill("Show my budget");
  await page.locator(".conversation form button").last().click();
  await page.getByText(/Previously/).waitFor();
  assert.equal(requests.length,2);
  for(const tab of ["Days","Flights","Weather","Review","Map"]){
    await page.locator(".mira-board .picks").first().getByText(tab,{exact:true}).click();
    await fits(tab);await checkDark();
  }
  const map=page.locator(".mira-board .explore");
  await map.getByRole("button",{name:"Goa Fort"}).click();
  await map.locator(".leaflet-popup").waitFor();
  wikiAvailable=false;
  for(const tab of ["Days","Map"])await page.locator(".mira-board .picks").first().getByText(tab,{exact:true}).click();
  await map.getByRole("button",{name:"Goa, IN"}).waitFor();
  await map.locator(".leaflet-container").waitFor();
  await page.locator('nav a[href="#trips"]').click();
  await page.getByText("Preview",{exact:true}).click();
  await page.locator(".plan-preview").waitFor();
  await fits("My Trips");await checkDark();
  await page.locator('a[href="#search"]').first().click();
  await page.locator(".search-fields button.primary").click();
  await page.locator(".result-list .offer").first().waitFor();
  await fits("Flight results");await checkDark();
  assert.deepEqual(errors,[]);
  console.log("Rovia UI checks passed");
} finally {await browser.close();}
