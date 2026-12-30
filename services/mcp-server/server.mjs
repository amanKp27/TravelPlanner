import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js";
import {z} from "zod";

const gateway=process.env.GATEWAY_URL || "http://localhost:4000";
const web=process.env.TRAVEL_WEB_URL || "http://localhost:5173";
const token=process.env.TRAVEL_USER_TOKEN;
const server=new McpServer({name:"travelplanner",version:"1.0.0"});
const city=z.string().trim().min(1).max(120);
const trip={from:city,to:city,checkIn:z.iso.date(),checkOut:z.iso.date()};

async function api(path,body,account=false) {
  if(account && !token) throw new Error("Configure TRAVEL_USER_TOKEN in the local MCP host.");
  const response=await fetch(new URL(path,gateway),{
    method:body?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(15000),
    headers:{"Content-Type":"application/json",...(account && {Authorization:"Bearer "+token})},
    body:body && JSON.stringify(body)
  });
  if(!response.ok) throw new Error("Gateway returned HTTP "+response.status+". Check dates, availability or sign-in.");
  return response.json();
}
function register(name,description,inputSchema,run,readOnlyHint=true) {
  server.registerTool(name,{description,inputSchema,annotations:{readOnlyHint,destructiveHint:false}},async args=>{
    try {return {content:[{type:"text",text:JSON.stringify(await run(args))}]};}
    catch(err){return {isError:true,content:[{type:"text",text:err.message}]};}
  });
}
register("search_trip","Search dated sandbox inventory in INR for one traveler. Can populate simulated routes.",trip,
  args=>api("/search/trip?"+new URLSearchParams(args)),false);
register("quote_item","Recheck one sandbox flight or hotel. A hotel needs both stay dates. Creates no hold.",
  {itemType:z.enum(["HOTEL","FLIGHT"]),itemId:city,checkIn:z.iso.date().optional(),checkOut:z.iso.date().optional()},
  args=>api("/bookings/quote",{...args,quantity:1}));
register("prepare_booking","Prepare sandbox options for review. Return the approval link to the traveler. Does not reserve, pay or issue tickets.",
  {...trip,railOnly:z.boolean().default(false)},async args=>{
    const {chatId,proposal}=await api("/assistant/options",args,true);
    return {status:"review_required",sandbox:true,items:proposal?.parts.map(({tripLeg,expectedTotalInr})=>({tripLeg,expectedTotalInr}))??[],
      reviewUrl:new URL("/#proposal/"+chatId,web).href};
  },false);
register("list_bookings","List the signed-in traveler's recent sandbox reservations without contact details.",
  {limit:z.number().int().min(1).max(30).default(10)},async({limit})=>{
    const {bookings}=await api("/bookings",null,true);
    return bookings.slice(0,limit).map(({id,itemName,status,paymentStatus,totalPriceInr,checkIn,checkOut,holdUntil})=>
      ({id,itemName,status,paymentStatus,totalPriceInr,checkIn,checkOut,holdUntil}));
  });
await server.connect(new StdioServerTransport());