// Run alongside the Vite dev server. No account or data touches production.
import {createRequire} from "node:module";
import {once} from "node:events";
import {DatabaseSync} from "node:sqlite";
import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {registerTools} from "../services/ai-assistant-service/tools.js";
const require=createRequire(new URL("../services/ai-assistant-service/package.json",import.meta.url));
const express=require("express"),jwt=require("jsonwebtoken");
process.env.JWT_SECRET="test-only";
const app=express(),db=new DatabaseSync(":memory:");
db.exec("CREATE TABLE plans(id TEXT PRIMARY KEY,title TEXT)");
app.use(express.json({limit:"160kb"}));
await registerTools(app,db,()=>null);
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
const server=app.listen(0,"127.0.0.1");
await once(server,"listening");
const base="http://localhost:5173/";
const errors=[];
async function account(id,url){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(6500);
  page.on("pageerror",e=>errors.push(e.message));
  page.on("dialog",d=>d.accept());
  await page.addInitScript(s=>sessionStorage.setItem("travel.session",JSON.stringify(s)),
    {token:jwt.sign({sub:id},process.env.JWT_SECRET),user:{id,email:id+"@example.test"}});
  await page.route("http://localhost:4000/**",async route=>{
    const req=route.request(),u=new URL(req.url());
    const headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET, POST, PUT, DELETE, OPTIONS"};
    if(req.method()==="OPTIONS")return route.fulfill({headers,json:{}});
    if(u.pathname.startsWith("/assistant/tools")){
      const res=await route.fetch({url:"http://127.0.0.1:"+server.address().port+u.pathname+u.search});
      return route.fulfill({response:res,headers:{...res.headers(),...headers}});
    }
    return route.fulfill({headers,json:{plans:[],mode:"serpapi",offers:[],destinations:[]}});
  });
  await page.goto(url);
  return page;
}
async function join(page,name){
  await page.getByLabel("Group nickname").fill(name);
  await page.getByText("Join expense board").click();
  await page.getByText("All settled up.").waitFor();
}
try{
  const a=await account("a",base+"#expenses");
  await a.getByText("Create a group without an itinerary").click();
  await a.getByLabel("Group name").fill("Friends");
  await a.getByText("Create group",{exact:true}).click();
  await join(a,"Aman");
  assert.equal(await a.locator(".group-intro input").count(),0);
  await a.evaluate(()=>Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{window.invite=text;}}}));
  await a.getByRole("button",{name:"Copy invite link"}).click();
  await a.getByText("Link copied").waitFor();
  assert.equal(await a.evaluate(()=>window.invite),a.url());
  const b=await account("b",a.url());
  await join(b,"Bea");
  await b.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:undefined}));
  await b.getByRole("button",{name:"Copy invite link"}).click();
  assert.equal(await b.getByLabel("Copy the invite manually").inputValue(),a.url());
  await b.locator(".invite-fallback button").click();
  await a.reload();
  await a.getByText("Add expense",{exact:true}).click();
  await a.locator(".board-callout input[name=name]").fill("Taxi");
  await a.getByLabel("Total (₹)").fill("500.50");
  await a.getByLabel("Split method").selectOption("Percent");
  const parts=a.locator(".split-person input[name^=part]");
  await parts.first().fill("40");await parts.last().fill("60");
  await a.getByText("Save expense",{exact:true}).click();
  await a.getByText("Bea owes Aman ₹300.30").waitFor();
  assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await a.getByRole("tab",{name:"Members"}).click();
  await a.locator(".member-grid article").filter({hasText:"Aman (you)"}).getByText("Organizer").waitFor();
  const friend=a.locator(".member-grid article").filter({hasText:"Bea"});
  await friend.getByText("₹300.30").first().waitFor();
  await friend.getByText("View expenses").click();
  await a.getByRole("tab",{name:"Expenses",selected:true}).waitFor();
  await a.getByRole("tab",{name:"Expenses"}).focus();
  await a.locator(".ledger-item summary").getByText("Taxi").waitFor();
  await a.getByRole("tab",{name:"Expenses"}).press("ArrowRight");
  await a.getByText("No repayments recorded yet.").waitFor();
  await a.getByRole("tab",{name:"Breakdown"}).click();
  await a.getByText("100% · ₹500.50").waitFor();
  await a.getByRole("tab",{name:"Balances"}).click();
  if(process.env.ROVIA_BOARD_PREVIEW){
    await a.locator(".ledger").screenshot({path:".runtime/ledger390.png"});
    await a.setViewportSize({width:1400,height:1000});
    await a.locator(".ledger").screenshot({path:".runtime/ledger1400.png"});
  }
  await b.getByRole("button",{name:"Refresh balances"}).click();
  await b.getByText("Settle up",{exact:true}).click();
  await b.getByText("Record payment").click();
  await b.getByText("All settled up.").waitFor();
  await a.reload();
  await a.getByText("All settled up.").waitFor();
  await a.getByRole("tab",{name:"Repayments"}).click();
  await a.getByText("Bea repaid Aman").waitFor();
  assert.equal(await a.locator(".ledger-item").count(),1);
  await a.goto(base+"#explore");
  await a.getByLabel("Search cities and countries").fill("Goa");
  await a.getByText("Explore city",{exact:true}).click();
  await a.getByText("Share a place or review").click();
  await a.locator(".community input[name=alias]").fill("Aman");
  await a.locator(".community input[name=place]").fill("Fort");
  await a.locator(".community textarea").fill("Take the local bus");
  await a.locator(".community input[type=file]").setInputFiles({name:"test.png",mimeType:"image/png",buffer:await a.screenshot()});
  await a.getByText("Publish to Explore").click();
  await a.getByText("Delete my post").waitFor();
  await b.goto(base+"#explore");
  await b.getByLabel("Search cities and countries").fill("Goa, IN");
  await b.getByText("Explore city",{exact:true}).click();
  await b.locator(".community article img").waitFor();
  await b.getByText("Take the local bus").waitFor();
  assert.deepEqual(errors,[]);
  console.log("Two-member expense, settlement and city photo checks passed");
}finally{await browser.close();server.close();db.close();}
