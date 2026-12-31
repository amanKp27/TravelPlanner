import assert from "node:assert/strict";
import test from "node:test";
import {presentation,selectStay} from "./presentation.js";
import {choose} from "./research.js";

const trip = { checkIn: "2027-01-06", checkOut: "2027-01-09", daily: 1000, budget: 16000, mode: "compare" };
const flight = (amount, date) => ({ amount, duration: 95, segments: [{ arrival: date + " 17:00" }] });
const data = {
  outbound: [flight(800, trip.checkOut), flight(3500, trip.checkIn)],
  inbound: [flight(3900, trip.checkOut)],
  hotels: [
    { id: "a", name: "Lodge", rating: 4, nightly: true, amount: 1000 },
    { id: "b", name: "Inn", rating: 4.8, amount: 4500 },
  ],
  railOut: [{}], railBack: [{}],
};

test("Mira accepts known views and only selects the exact stored stay",()=>{
  const old={choice:choose(trip,data),research:data};
  assert.equal(presentation({view:"<bad>"},null).view,"Days");
  assert.equal(presentation({view:"Stays"},trip.checkIn).view,"Days");
  assert.deepEqual(presentation({view:"Budget"},null,old,true),{view:"Budget",previousTotal:15900});
  assert.equal(selectStay(old,"invalid"),undefined);
  const offer=selectStay(old,"a");
  const changed=choose(trip,data,old.choice,"Keep Inn",offer.id);
  assert.equal(changed.hotel.id,"a");
  assert.equal(changed.total,14400);
  assert.deepEqual(changed.out,old.choice.out);
});

test("prices include every day, preserve same-day arrivals and honor the spending limit", () => {
  const plan = choose(trip, data);
  assert.equal(plan.total, 15900);
  assert.equal(plan.hotel.id, "b");
  assert.equal(plan.combinations, 2);
  const cheaper = choose(trip, data, plan, "cheapest hotel");
  assert.equal(cheaper.hotel.cost, 3000);
  assert.equal(cheaper.total, 14400);
  assert.deepEqual(cheaper.out, plan.out);
  assert.equal(choose({ ...trip, budget: 14000 }, data).total, 14400);
});

test("missing transport prices stay incomplete and a rail allowance can change the selection", () => {
  const rail = choose({ ...trip, mode: "train" }, data);
  assert.equal(rail.complete, false);
  assert.equal(rail.out, null);
  const lower = choose({ ...trip, railBudget: 3500 }, data);
  assert.equal(lower.byTrain, true);
  assert.equal(lower.total, 12000);
  assert.equal(choose(trip, { ...data, hotels: [] }).complete, false);
});
