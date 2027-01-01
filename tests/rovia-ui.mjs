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
  schedule:["2030-01-01","2030-01-02"].map(date=>({date,stops:[{time:"12:00",place:"Visit Goa Beach",notes:"Swim"},{time:"14:00",place:"Fort Aguada",notes:"Explore the fort"},{time:"17:00",place:"Town Museum",notes:"See the collection"}]})),
  messages:[{author:"Planner",text:"Your Goa itinerary"}],presentation:{view:"Stays"},
  research:{checkedAt:"2029-12-15",hotels:[hotel,other],outbound:[flight],inbound:[],places:[{name:"Goa Beach",id:"ChIJexample123"},{name:"Town Museum",id:"ChIJmuseum123"}],weather:[{date:"2030-01-01",low:23,high:29,rain:20}]}};
const requests=[];
let deleted=false,deleteAttempts=0;
let wikiAvailable=true,shared=false;
await page.route("https://en.wikipedia.org/w/api.php**",route=>route.fulfill({
  status:wikiAvailable?200:503,headers:{"access-control-allow-origin":"*"},
  json:{query:{geosearch:[{pageid:123,title:"Goa Fort",lat:15.5,lon:73.8}]}}
}));
await page.route("http://localhost:4000/**",route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  const send=json=>route.fulfill({json,headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, POST, PUT, DELETE, OPTIONS"}});
  if(req.method()==="OPTIONS")return send({});
  if(path==="/search/destinations")return send({destinations:["Jaipur, IN","Jaisalmer, IN"]});
  if(path==="/search/location")return send({city:"Goa, IN",coordinates:[73.8,15.5]});
  if(path==="/search/supplier" && req.method()==="POST" && req.postDataJSON().placeId==="ChIJmuseum123")return send({offers:[{alias:"Visitor",notes:"Lovely building."}]});
  if(path==="/search/supplier" && req.method()==="POST" && req.postDataJSON().kind==="reviews")return send({offers:[{alias:"Test author",rating:4,notes:"Fixture review text. Arrive early for a quieter visit."}]});
  if(path==="/search/supplier" && req.method()==="POST" && req.postDataJSON().kind==="places" && req.postDataJSON().destination==="Jaipur, IN"){
    return send({mode:"serpapi",offers:["Amber Fort","City Palace","Jantar Mantar","Hawa Mahal","Albert Hall Museum"].map((name,i)=>({
      id:String(i),name,coordinates:[26.9+i/100,75.8],category:"Attraction",rating:4.5,photo:"/destinations/jaipur.webp",website:"https://example.org",description:"A stop on the Jaipur itinerary."
    }))});
  }
  if(path==="/search/supplier")return send({mode:"serpapi",offers:[flight]});
  if(path==="/assistant/tools/shares/trip"){
    shared=req.method()==="PUT";
    return send({code:"fixture"});
  }
  if(path==="/assistant/tools")return send({entries:[{kind:"ticket",id:"a",name:"Test flight",date:"2030-01-01",trip:"Goa"}],shares:shared?[{code:"fixture",plan:"trip"}]:[]});
  if(path==="/assistant/plans" && req.method()==="POST"){
    const body=req.postDataJSON();
    requests.push(body);
    if(body.stayId==="second")return send({...plan,revision:"v2",choice:{...plan.choice,hotel:other,total:8000},presentation:{view:"Stays",previousTotal:11000}});
    return send(plan);
  }
  if(path==="/assistant/plans/trip" && req.method()==="DELETE"){
    if(++deleteAttempts===1)return send({removed:true}); // stale server list
    deleted=true;
    return send({removed:true});
  }
  if(path==="/assistant/plans/trip")return send(plan);
  if(path==="/assistant/plans")return send({plans:deleted?[]:[plan],preferences:""});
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
  await city.fill("Jai");
  await page.getByRole("option",{name:"Jaipur, IN"}).waitFor();
  await city.press("ArrowDown");await city.press("Enter");
  await page.locator("#sights .sight-copy").first().waitFor();
  for(const width of [390,1400]){
    await page.setViewportSize({width,height:844});
    const grid=page.locator("#sights .sight-strip");
    assert.equal(await grid.locator("article").count(),5);
    assert.ok(await grid.evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
      [...el.querySelectorAll(".sight-copy")].every(c=>c.querySelector("button").getBoundingClientRect().top>c.querySelector("strong").getBoundingClientRect().bottom)));
    const signIn=page.getByText("Sign in to contribute",{exact:true});
    assert.ok(await signIn.evaluate(button=>button.getBoundingClientRect().top>button.previousElementSibling.getBoundingClientRect().bottom));
    await fits("City sights "+width);
    if(process.env.ROVIA_CITY_PREVIEW)await page.locator("#sights").screenshot({path:".runtime/city"+width+".png"});
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByText("Close city",{exact:true}).click();
  await page.getByText("Build my own itinerary").click();
  await page.locator('#builder input[name="city"]').fill("Jaipur");
  await page.locator('#builder input[name="place"]').fill("Amber Fort");
  await page.getByText("Add stop to day 1").click();
  await page.getByText(/10:00 · Amber Fort/).waitFor();
  await fits("Manual itinerary");
  await page.getByRole("button",{name:"Add day",exact:true}).click();
  await page.getByRole("button",{name:"Browse places",exact:true}).click();
  await page.locator(".explore-grid article").first().getByText("Add to itinerary",{exact:true}).click();
  await page.getByText("Add stop to day 2").click();
  await page.locator("#day-timeline li").getByText("10:00 · Goa").waitFor();
  await page.locator('#builder input[name="place"]').fill("Beach walk");
  await page.getByText("Add stop to day 2").click();
  await page.locator("#day-timeline li").getByText("12:00 · Beach walk").waitFor();
  await page.getByLabel("Move Beach walk to day").selectOption("0");
  assert.equal(await page.locator("#day-timeline li").count(),2);
  await page.locator("#day-timeline li").last().getByText("Edit",{exact:true}).click();
  await page.locator('#builder input[name="place"]').fill("Lunch");
  await page.locator("#stop-editor").getByText("Save changes",{exact:true}).click();
  await page.getByText("Close builder").click();
  await page.getByText("Build my own itinerary").click();
  await page.locator("#day-timeline li").getByText("12:00 · Lunch").waitFor();
  if(process.env.ROVIA_BUILDER_PREVIEW){
    for(const width of [390,1400]){
      await page.setViewportSize({width,height:1250});
      await page.locator("#builder").screenshot({path:".runtime/builder"+width+".png"});
    }
    await page.setViewportSize({width:390,height:844});
  }
  const downloaded=page.waitForEvent("download",{timeout:20000});
  await page.getByText("Download PDF",{exact:true}).click();
  const guide=await downloaded;
  assert.match(guide.suggestedFilename(),/\.pdf$/);
  const bytes=await (await import("node:fs/promises")).readFile(await guide.path());
  assert.equal(bytes.subarray(0,5).toString(),"%PDF-");
  if(process.env.ROVIA_TEST_PDF)await guide.saveAs(process.env.ROVIA_TEST_PDF);
  const removeDay=page.getByRole("button",{name:"Remove day 1",exact:true});
  assert.ok(await removeDay.isVisible());
  page.once("dialog",dialog=>dialog.accept());
  await removeDay.click();
  await page.locator("#day-timeline li").getByText("10:00 · Goa").waitFor();
  assert.ok(await removeDay.isDisabled());
  await page.getByText("Close builder",{exact:true}).click();
  await city.fill("Japan");
  assert.equal(await page.locator(".city-title").count(),2);
  await city.fill("");
  while(await page.locator(".city-more button").count())await page.locator(".city-more button").click();
  assert.equal(await page.locator(".city-title").count(),48);
  await page.locator(".city-photo img").evaluateAll(images=>Promise.all(images.map(async img=>{
    img.loading="eager";await img.decode();if(img.naturalWidth<950)throw Error(img.src);
  })));
  await page.getByRole("button",{name:"Spiritual & senior",exact:true}).click();
  for(const width of [1250,768,390]){
    await page.setViewportSize({width,height:844});
    const grid=await page.locator(".pilgrimage-grid button").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect()));
    assert.equal(grid.length,16);
    assert.ok(grid.every(r=>Math.abs(r.width-grid[0].width)<1));
    assert.equal(grid.filter(r=>r.top===grid[0].top).length,width===1250?8:width===768?4:2);
    await fits("Pilgrimage cities");
  }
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
  const sharing=page.locator(".sharing");
  async function checkPanel(state){
    for(const width of [390,1400]){
      await page.setViewportSize({width,height:950});
      await fits("Sharing "+state);
      if(process.env.ROVIA_SHARE_PREVIEW)await sharing.screenshot({path:".runtime/share"+state+width+".png"});
    }
    await page.setViewportSize({width:390,height:844});
  }
  await checkPanel("private");
  await sharing.getByText("Create share link").click();
  await sharing.getByText("Link active").waitFor();
  await sharing.getByRole("status").waitFor({state:"hidden",timeout:6500});
  await checkPanel("active");
  await sharing.getByText("Update shared version").click();
  await sharing.getByText("Shared itinerary updated.").waitFor();
  assert.equal(await sharing.getByText("Revoke link").count(),0);
  await sharing.getByText("Manage access").click();
  page.once("dialog",dialog=>dialog.accept());
  await sharing.getByText("Revoke link",{exact:true}).click();
  await sharing.getByText("Private",{exact:true}).waitFor();
  await page.getByLabel("Use light theme").click();
  await checkPanel("light");
  await page.getByLabel("Use dark theme").click();
  const tips=page.locator("#full-guide ~ .guide .day-tips").first();
  await tips.locator(":scope > summary").click();
  await tips.getByText(/Fixture review text/).waitFor();
  await tips.locator(".review-advice").getByText(/Arrive early for a quieter visit/).waitFor();
  await tips.locator(".review-advice figcaption").getByText("Test author").waitFor();
  assert.equal(await tips.locator(".review-advice mark").textContent(),"Arrive early for a quieter visit.");
  assert.equal(await tips.locator("a").count(),0);
  await tips.locator(":scope > summary").click();
  const fullGuide=page.locator("#full-guide ~ .guide").first();
  await fullGuide.getByRole("button",{name:"Tips and reviews for Fort Aguada"}).first().click();
  await tips.locator(".planning-tip").getByText(/entrance/).waitFor();
  assert.equal(await tips.locator("mark").count(),0);
  await tips.locator("select").first().selectOption("Town Museum");
  await tips.getByText(/Lovely building/).waitFor();
  await tips.locator(".planning-tip").getByText(/collection/).waitFor();
  await tips.locator(":scope > summary").click();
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
  await page.locator(".search-fields input[name=origin]").fill("Jai");
  await page.getByRole("option",{name:"Jaipur, IN"}).click();
  assert.equal(await page.locator(".search-fields input[name=origin]").inputValue(),"Jaipur, IN");
  await page.locator(".search-fields .party button").click();
  for(const label of ["Women","Men","Seniors","Children"])await page.getByRole("button",{name:"Add "+label}).click();
  await page.getByLabel("Age of child 1").selectOption("9");
  await page.locator(".party-counts .primary").click();
  const groupRequest=page.waitForRequest(r=>r.url().endsWith("/search/supplier")&&r.method()==="POST");
  await page.locator(".search-fields button.primary").click();
  const party=(await groupRequest).postDataJSON();
  assert.equal(party.adults,"3");assert.equal(party.childAges,"9");
  await page.locator(".result-list .offer").first().waitFor();
  await fits("Flight results");await checkDark();
  await page.locator('nav a[href="#planner"]').click();
  await page.getByText("New trip",{exact:true}).filter({visible:true}).last().click();
  const form=page.locator(".conversation form.brief");
  await form.locator(".party button").click();
  await page.getByRole("button",{name:"Add Seniors"}).click();
  for(let i=0;i<7;i++)await page.getByRole("button",{name:"Add Women"}).click();
  await page.getByRole("button",{name:"Add Children"}).click();
  await page.locator(".party-counts .primary").click();
  await form.locator(".interests button").click();
  const interests=page.locator(".interest-menu");
  await interests.getByText("Beaches",{exact:true}).click();
  await interests.getByText("Art & museums",{exact:true}).click();
  await interests.getByLabel("Other interests").fill("Birdwatching");
  await interests.locator(".primary").click();
  await form.getByLabel("Adjust trip budget").press("ArrowRight");
  assert.equal(await form.locator("input[name=budget]").inputValue(),"1000");
  await form.locator("input[name=budget]").fill("35000");
  await form.getByText("Build my itinerary").click();
  await page.locator(".mira-board").waitFor();
  const {trip}=requests.at(-1);
  assert.equal(trip.budget,35000);
  assert.equal(trip.party.seniors,1);
  assert.equal(trip.adults,8);
  assert.equal(trip.interests,"Beaches, Art & museums, Birdwatching");
  assert.deepEqual(trip.childAges,[7]);
  assert.equal(Object.hasOwn(trip,"railBudget"),false);
  const history=page.getByRole("button",{name:"Chat history",exact:true});
  const modal=page.locator(".chat-history");
  await page.locator("#live-request").fill("Keep my draft");
  for(const width of [1400,390]){
    await page.setViewportSize({width,height:844});
    await history.click();
    await modal.getByText("Open",{exact:true}).waitFor();
    await modal.getByRole("searchbox").fill("Delhi");
    await modal.getByText(/No matching trips/).waitFor();
    await modal.getByRole("searchbox").fill("Goa Jan");
    await modal.locator(".history-open").waitFor();
    assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(process.env.HISTORY_PREVIEW)await modal.screenshot({path:".runtime/history"+width+".png"});
    await modal.locator(".history-open").click();
    assert.equal(await page.locator("#live-request").inputValue(),"Keep my draft");
  }
  await page.getByRole("button",{name:"New trip",exact:true}).click();
  await history.click();
  await modal.locator(".history-open").click();
  await page.locator(".mira-board").waitFor();
  await history.click();
  await modal.locator(".history-remove").click();
  await modal.getByText("Cancel",{exact:true}).click();
  assert.equal(deleted,false);
  await modal.locator(".history-remove").click();
  await modal.getByText("Delete chat",{exact:true}).click();
  await modal.getByRole("alert").filter({hasText:"still saved"}).waitFor();
  assert.equal(deleted,false);
  await modal.getByText("Delete chat",{exact:true}).click();
  await modal.locator(".history-notice").waitFor();
  await modal.getByLabel("Close history").click();
  await page.locator(".mira-board").waitFor({state:"hidden"});
  assert.equal(deleted,true);
  assert.equal(await page.evaluate(()=>sessionStorage.getItem("travel.active.local")),null);
  await page.locator('nav a[href="#trips"]').click();
  await page.getByText("Your first itinerary will appear here.").waitFor();
  assert.deepEqual(errors,[]);
  console.log("Rovia UI checks passed");
} finally {await browser.close();}
