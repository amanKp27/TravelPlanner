import test from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {fileURLToPath} from "node:url";
import {Client} from "@modelcontextprotocol/sdk/client/index.js";
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js";

test("MCP uses account scope only for history and review, never commits a booking",async t=>{
  const calls=[];
  const api=createServer((req,res)=>{
    calls.push([req.method,req.url.split("?")[0],req.headers.authorization]);
    res.setHeader("content-type","application/json");
    res.end(JSON.stringify({chatId:"plan-1",proposal:{parts:[]},bookings:[{id:"1",email:"private"}]}));
  });
  api.listen(0,"127.0.0.1");
  await new Promise(resolve=>api.once("listening",resolve));
  t.after(()=>api.close());
  const client=new Client({name:"test",version:"1.0.0"});
  await client.connect(new StdioClientTransport({command:process.execPath,
    args:[fileURLToPath(new URL("./server.mjs",import.meta.url))],
    env:{GATEWAY_URL:"http://127.0.0.1:"+api.address().port,TRAVEL_USER_TOKEN:"fixture"}}));
  t.after(()=>client.close());
  assert.equal((await client.listTools()).tools.length,4);
  const run=async(name,args)=>{
    const result=await client.callTool({name,arguments:args});
    assert.ok(!result.isError,result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const trip={from:"BOM",to:"GOI",checkIn:"2030-01-10",checkOut:"2030-01-12"};
  await run("search_trip",trip);
  await run("quote_item",{itemType:"FLIGHT",itemId:"test"});
  assert.deepEqual(await run("list_bookings",{}),[{id:"1"}]);
  const review=await run("prepare_booking",trip);
  assert.equal(review.status,"review_required");
  assert.match(review.reviewUrl,/#proposal\/plan-1$/);
  assert.deepEqual(calls,[["GET","/search/trip",undefined],["POST","/bookings/quote",undefined],
    ["GET","/bookings","Bearer fixture"],["POST","/assistant/options","Bearer fixture"]]);
});
