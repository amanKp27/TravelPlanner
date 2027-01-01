// Local stack integration. Only temporary plans owned by this run are touched.
import {chromium} from "playwright-core";
import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import {parseEnv} from "node:util";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import assert from "node:assert/strict";

const local=new URL("../services/ai-assistant-service/",import.meta.url);
const env=parseEnv(readFileSync(new URL(".env",local),"utf8"));
assert.ok(!env.PLANS_DATABASE_URL && !env.PLANS_DB,"Requires default local SQLite");
const jwt=createRequire(new URL("package.json",local))("jsonwebtoken");
const owner=randomUUID();
const session={user:{id:owner,email:owner+"@example.test"},token:jwt.sign({sub:owner},env.JWT_SECRET,{expiresIn:"2m"})};
const db=new DatabaseSync(new URL("plans.sqlite",local),{readOnly:false});
const browser=await chromium.launch({channel:"msedge"});
const page=await browser.newPage();
page.setDefaultTimeout(7500);
const plan={id:randomUUID(),revision:randomUUID(),
  inventory:{from:"Mumbai",to:"Goa",checkIn:"2030-01-07",checkOut:"2030-01-08",adults:1,budget:10000},
  choice:{byTrain:true,allowance:1200,total:2500},
  research:{weather:[],places:[],hotels:[],checkedAt:new Date().toISOString()},
  schedule:[{date:"2030-01-07",stops:[{time:"09:00",place:"Panaji",notes:"Walk along the river"}]}],
  messages:[{author:"You",text:"Private note"}]};
const click=name=>page.getByRole("button",{name,exact:true}).click();
page.on("pageerror",e=>console.error(e.message));
try{
  for(const title of ["First fixture","Second fixture"]){
    const item={...plan,id:randomUUID(),revision:randomUUID(),research:{...plan.research,
      railOut:[{id:"train",start:"07:00",end:"12:00",duration:"5h",legs:[{from:"Mumbai",to:"Goa",title}]}]}};
    db.prepare("INSERT INTO plans VALUES(?,?,?,?,?,?)").run(item.id,owner,title,new Date().toISOString(),item.revision,JSON.stringify(item));
  }
  await page.goto("http://localhost:5173/#planner");
  await page.evaluate(s=>sessionStorage.setItem("travel.session",JSON.stringify(s)),session);
  await page.goto("http://localhost:5173/#planner");
  await page.reload();
  await click("Chat history");
  await page.locator(".history-open").filter({hasText:"First fixture"}).click();
  await page.locator(".mira-board").waitFor();
  for(const title of ["Second fixture","First fixture"]){
    await click("Chat history");
    await page.locator(".history-open").filter({hasText:title}).click();
    await page.locator(".transport summary").filter({hasText:title}).waitFor();
    assert.equal(await page.locator(".transport").count(),1,"Old rail options must unmount");
    assert.equal(await page.locator(".plan-actions ~ .planner-layout ~ #full-guide + .transport + .guide").count(),1);
    assert.ok(await page.locator(".plan-actions").evaluate(el=>el.getBoundingClientRect().bottom<document.querySelector(".transport").getBoundingClientRect().top));
  }
  for(const title of ["Second fixture","First fixture"]){
    await click("Chat history");
    await click("Delete chat for "+title);
    const result=page.waitForResponse(r=>r.request().method()==="DELETE");
    await click("Delete chat");
    const response=await result;
    console.log("DELETE",response.status());
    assert.ok(response.ok());
    await page.locator(".history-notice").waitFor();
    assert.equal(await page.locator(".history-open").filter({hasText:title}).count(),0);
    assert.equal(db.prepare("SELECT count(*) n FROM plans WHERE owner=? AND title=?").get(owner,title).n,0);
    await page.reload();
    await click("Chat history");
    assert.equal(await page.locator(".history-open").filter({hasText:title}).count(),0);
    await click("Close history");
  }
  assert.equal(await page.locator(".transport").count(),0);
  await page.locator('nav a[href="#trips"]').click();
  await page.getByText("Your first itinerary will appear here.").waitFor();
  console.log("Chat deletion persisted after refresh and My Trips is empty.");
}finally{
  db.prepare("DELETE FROM plans WHERE owner=?").run(owner);
  db.close();
  await browser.close();
}
