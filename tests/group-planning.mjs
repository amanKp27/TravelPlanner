// Local browser check with a private fixture, no Gemini or supplier calls.
import {chromium} from "playwright-core";
import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";

const db=new DatabaseSync(new URL("../services/ai-assistant-service/plans.sqlite",import.meta.url));
const browser=await chromium.launch({channel:"msedge"});
const page=await browser.newPage();
page.setDefaultTimeout(12000);
const plan={
  id:randomUUID(),revision:randomUUID(),
  inventory:{from:"Mumbai",to:"Goa",checkIn:"2027-01-07",checkOut:"2027-01-08",adults:1,budget:10000},
  choice:{byTrain:true,allowance:1200,total:2500},
  research:{weather:[],places:[],hotels:[],checkedAt:new Date().toISOString()},
  schedule:["2027-01-07","2027-01-08"].map(date=>({date,stops:[{time:"09:00",place:"Panaji",notes:"Walk along the river"}]})),
  messages:[{author:"You",text:"Private note"}]
};
const click=name=>page.getByRole("button",{name,exact:true}).click();
const owner=randomUUID();
try {
  // Use a real test account so the assistant checks ownership on every request.
  const response=await fetch("http://localhost:4000/signup",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({email:owner+"@example.test",password:randomUUID()})});
  assert.ok(response.ok);
  const session=await response.json();
  db.prepare("INSERT INTO plans VALUES(?,?,?,?,?,?)").run(plan.id,session.user.id,"Group fixture",new Date().toISOString(),plan.revision,JSON.stringify(plan));
  await page.goto("http://localhost:5173/");
  await page.evaluate(session=>sessionStorage.setItem("travel.session",JSON.stringify(session)),session);
  await page.reload();
  await page.getByRole("link",{name:"Plan a Trip"}).click();
  await page.getByRole("button",{name:"Chat history"}).click();
  await page.getByRole("button",{name:/Group fixture/}).click();
  await click("Create share link");
  const link=await page.getByRole("link",{name:"Group board"}).getAttribute("href");
  const guest=await browser.newPage({viewport:{width:390,height:850}});
  guest.setDefaultTimeout(10000);
  await guest.goto(link);
  await guest.getByText("Walk along the river").first().waitFor();
  assert.equal(await guest.getByText("Private note").count(),0);
  assert.equal(await guest.evaluate(()=>document.body.scrollWidth),390);
  await page.getByRole("link",{name:"Group board"}).click();
  await page.getByLabel("Display name").fill("Host");
  await page.getByLabel("Suggestion").fill("Visit the lighthouse");
  await click("Add idea");
  await page.getByRole("button",{name:/^Vote/}).click();
  await page.getByRole("button",{name:/Undo vote.*1/}).waitFor();
  await page.getByRole("link",{name:"Plan a Trip"}).click();
  page.once("dialog",d=>d.accept());
  await click("Manage access");
  await click("Revoke link");
  await page.getByText("Invite revoked. Group suggestions and expenses deleted.").waitFor();
  await guest.reload();
  await guest.getByText(/link is unavailable/).waitFor();
  console.log("Guest mobile itinerary, private chat exclusion, group suggestion, vote and revocation passed");
} finally {
  db.exec("PRAGMA foreign_keys=ON");
  db.prepare("DELETE FROM shares WHERE plan=?").run(plan.id);
  db.prepare("DELETE FROM plans WHERE id=?").run(plan.id);
  db.close();
  await browser.close();
}