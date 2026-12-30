// Creates a test user, cancels one sandbox stay and simulates a lower price in the browser only.
import {chromium} from 'playwright-core';

import {randomUUID} from 'node:crypto';
const browser=await chromium.launch({channel:'msedge'});
const p=await browser.newPage();
p.setDefaultTimeout(15000);
const button=name=>p.getByRole('button',{name,exact:true});
const click=name=>button(name).click();
const email=randomUUID()+'@example.test';
p.on('pageerror',e=>console.log(e.message));try{
await p.goto("http://localhost:5173");await click("Sign in");await click('Create an account');
await p.getByLabel('Email',{exact:true}).fill(email);await p.getByLabel('Password',{exact:true}).fill(randomUUID());await click('Create account');

await button('Account').waitFor();
await click('Save Jaipur');await button('Saved').waitFor();console.log('saved');
await click('Hotels');await p.getByLabel('Inventory').selectOption('sandbox');await click('Search');
await button("Watch price").first().click();await button("Watching price").first().waitFor();
await button('Review booking').first().click();await click('Confirm reservation');await p.getByText(/Held for/).waitFor();console.log("Reserved");
await p.getByText(/View booking details/).click();await click('Cancel booking');await click('Yes, cancel booking');await p.getByText("Booking status: CANCELLED").waitFor();console.log('cancelled');
const nav=name=>p.getByRole("link",{name,exact:true}).click();
await p.route("**/search?**",async r=>{
  const response=await r.fetch();const data=await response.json();
  for(const hotel of (data.hotels||[])) hotel.pricePerNightInr=100;
  await r.fulfill({response,json:data});
});
await nav('Price alerts');await click('Check price');await p.getByText('Checked just now.').waitFor();
await p.getByText(/Price down/).waitFor();
await nav('Wishlist');await p.locator('.drop-alert').waitFor();await p.locator('.drop-alert').click();
await click('Accept new price');await p.locator('.drop-alert').waitFor({state:'hidden'});console.log("price alert OK");
await nav('Wishlist');await p.getByRole('heading',{name:'Jaipur'}).waitFor();
await nav('Expenses');await p.getByLabel('Trip name').fill('Trip Six');await p.getByLabel('Expense',{exact:true}).fill('Lunch');await p.getByLabel(/Amount/).fill('234.50');await click('Add expense');await p.getByText(/Lunch/).waitFor();await p.reload();await p.getByText(/Lunch/).waitFor();
await p.setViewportSize({width:390,height:880});console.log("expenses",await p.evaluate(()=>document.body.scrollWidth));
await p.goto('http://localhost:5173/#admin');await p.getByText("Administrator access required.").waitFor();console.log("nonadmin blocked");
} catch(e){console.log((await p.locator("body").innerText()).slice(-480));throw e}finally{await browser.close()}