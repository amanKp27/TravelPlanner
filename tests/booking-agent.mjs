import {chromium} from "playwright-core";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

const browser=await chromium.launch({channel:"msedge"});
const page=await browser.newPage({viewport:{width:1280,height:900}});
page.setDefaultTimeout(12000);
const endpoint="http://localhost:4000";
const button=name=>page.getByRole("button",{name,exact:true});
const click=name=>button(name).click();
const signup=await fetch(endpoint+"/signup",{method:"POST",headers:{"Content-Type":"application/json"},
  body:JSON.stringify({email:randomUUID()+"@example.test",password:randomUUID()})});
const session=await signup.json();
const headers={Authorization:"Bearer "+session.token,"Content-Type":"application/json"};
const read=async()=> (await (await fetch(endpoint+"/bookings",{headers})).json()).bookings;
const errors=[];
page.on("pageerror",e=>errors.push(e.message));
try {
  assert.ok(signup.ok);
  await page.goto("http://localhost:5173");
  await page.evaluate(session=>{
    sessionStorage.setItem("travel.session",JSON.stringify(session));
    localStorage.setItem("travel.travelers."+session.user.id,JSON.stringify([{name:"Agent Guest",email:session.user.email}]));
  },session);
  await page.reload();
  await page.getByRole("link",{name:"Plan a Trip"}).click();
  await click("Booking sandbox");
  await click("Find sandbox reservations");
  await click("Select all available items");
  await page.getByLabel("Saved travelers").selectOption("0");
  const preview=page.waitForResponse(r=>r.url().endsWith("/assistant/quote") && r.request().method()==="POST");
  await click("Check prices and review");
  const approval=page.getByRole("button",{name:/Approve and reserve/});
  await approval.waitFor();
  assert.equal((await read()).length,0);
  await click("Change selection or cancel");
  await button("Check prices and review").waitFor();
  const draft=await preview;
  const {tripId,total}=await draft.json();
  const {chatId,proposalId}=draft.request().postDataJSON();
  const stale=await fetch(endpoint+"/assistant/reserve",{method:"POST",headers,
    body:JSON.stringify({chatId,proposalId,tripId,total,approved:true})});
  assert.equal(stale.status,409);
  assert.equal((await read()).length,0);
  await click("Check prices and review");
  await approval.waitFor();
  const outgoing=page.waitForRequest(r=>r.url().endsWith("/assistant/reserve") && r.method()==="POST");
  await approval.click();
  const request=await outgoing;
  await page.getByText("0 of 3 confirmed").waitFor();
  const rows=await read();
  assert.equal(rows.length,3);
  assert.ok(rows.every(b=>b.tripId===rows[0].tripId && b.travelerName==="Agent Guest"));
  const retry=await fetch(request.url(),{method:"POST",headers,body:request.postData()});
  assert.equal(retry.status,200);
  assert.equal((await read()).length,3);
  await page.reload();
  await page.getByText("0 of 3 confirmed").waitFor();
  assert.equal(await button("Pay for booking").count(),3);
  // Simulate closing hosted checkout before payment. No provider order is sent.
  await page.route("**/payments",route=>route.fulfill({json:{
    payment:{id:"mock",status:"PENDING",amountInr:3600},razorpayOrderId:"mock",razorpayKeyId:"rzp_test_mock"
  }}));
  await page.evaluate(()=>{
    window.Razorpay=class {
      constructor(options){this.options=options;}
      open(){window.testPrefill=this.options.prefill;this.options.modal.ondismiss();}
    };
  });
  await button("Pay for booking").first().click();
  await page.getByText(/Checkout closed/).waitFor();
  assert.equal(await page.evaluate(()=>window.testPrefill.name),"Agent Guest");
  assert.equal(await button("Pay for booking").count(),3);
  if(process.env.AGENT_SCREEN) await page.screenshot({path:process.env.AGENT_SCREEN+"-desktop.png"});
  await page.setViewportSize({width:390,height:850});
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.evaluate(()=>document.body.scrollWidth),390);
  if(process.env.AGENT_SCREEN) await page.screenshot({path:process.env.AGENT_SCREEN+"-mobile.png"});
  await click("Release remaining holds");
  await click("Yes, release holds");
  await page.getByText("Reservations closed").waitFor();
  assert.ok((await read()).every(b=>b.status==="CANCELLED"));
  assert.deepEqual(errors,[]);
  console.log("Passed: saved traveler, approval pause, 3 holds, replay, refresh, payment actions, mobile and release");
} catch(error) {
  console.log(errors,(await page.locator("body").innerText()).slice(-520));
  throw error;
} finally {
  for(const id of new Set((await read()).filter(b=>b.status==="PENDING").map(b=>b.tripId))){
    await fetch(endpoint+"/bookings/trips/"+id+"/release",{method:"POST",headers,body:"{}"});
  }
  await browser.close();
}
