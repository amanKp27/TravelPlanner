import test from "node:test";
import assert from "node:assert/strict";
import {clarifyDates, demoTurn, failureKind} from "./demoTurn.js";

test("undated demo trip keeps the request and asks for dates before searching", () => {
  const message = "Plan a 4-day trip from Mumbai to Goa for one person under ₹30,000. Include return flights, a beachfront hotel, popular beaches, historical landmarks, local restaurants and a detailed day-by-day itinerary.";
  const turn = clarifyDates(message);
  assert.equal(turn.needsDates,true);
  assert.equal(turn.nights,3);
  assert.equal(turn.messages[0].content,message);
  assert.equal(clarifyDates("Three nights in Goa").nights,3);
  for (const dates of ["2027-02-13", "13 February", "tomorrow", "13/02/2027"]) {
    assert.equal(clarifyDates(message+" Starting "+dates),null);
  }
  assert.equal(clarifyDates("Compare trains and flights"),null);
});

test("temporary demo failures retry once within the original deadline", async () => {
  let attempts=0;
  const signal=AbortSignal.timeout(5000);
  const result=await demoTurn(async current=>{
    assert.equal(current,signal);
    if (++attempts===1) throw new Error("model experiencing high demand");
    return "ready";
  },signal);
  assert.equal(result,"ready");
  assert.equal(attempts,2);
});

test("demo does not retry exhausted quotas or interrupted requests", async () => {
  let attempts=0;
  const error=Object.assign(new Error("limit"),{status:429});
  await assert.rejects(demoTurn(async()=>{attempts++;throw error;},AbortSignal.timeout(5000)),error);
  assert.equal(attempts,1);
  assert.equal(failureKind(error),"limit");
  assert.equal(failureKind({name:"TimeoutError"}),"timeout");
  assert.equal(failureKind({name:"GraphRecursionError"}),"tool_limit");
});
