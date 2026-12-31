import {test} from "node:test";
import assert from "node:assert/strict";
import {inspectRequest} from "../../frontend/src/inspect.js";

test("view-only commands do not turn trip revisions into simple tab switches",()=>{
  assert.equal(inspectRequest("Show me my budget."),"Budget");
  assert.equal(inspectRequest("Book this itinerary"),"Review");
  assert.equal(inspectRequest("Change my budget to 50000"),null);
  assert.equal(inspectRequest("Choose the cheaper hotel"),null);
  assert.equal(inspectRequest("constructor"),null);
});
