import test from "node:test";
import assert from "node:assert/strict";
import {reviewTip} from "../../frontend/src/reviewTips.js";

test("specific traveler advice beats repeated compliments and retains attribution",()=>{
  const praise={alias:"A",notes:"Beautiful architecture."};
  assert.equal(reviewTip([praise]),null);
  const tip=reviewTip([praise,{alias:"B",notes:"Amazing interiors. Take the local bus from the east gate."},
    {alias:"C",notes:"Visit early."}]);
  assert.deepEqual(tip,{advice:"Take the local bus from the east gate.",author:"B"});
  assert.equal(reviewTip([praise,{alias:"B",notes:"Try the courtyard before 10 am."}]).advice,"Try the courtyard before 10 am.");
  assert.equal(reviewTip([{alias:"A",notes:"Go early if you…"}]),null);
});

test("no recommendation for missing, ambiguous or negated advice",()=>{
  assert.equal(reviewTip([]),null);
  for(const notes of ["Nice place", "Don't go early", "It wasn't very crowded", "No need to book ahead"]){
    assert.equal(reviewTip([{alias:"A",notes}]),null);
  }
});
