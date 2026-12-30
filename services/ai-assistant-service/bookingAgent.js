import { Annotation, Command, END, interrupt, MemorySaver, START, StateGraph } from "@langchain/langgraph";
import { tool } from "langchain";
import { randomUUID } from "node:crypto";
import { z } from "zod";

export function failure(status,message) {
  return Object.assign(new Error(message),{status});
}

// Supplier boundary. Only this adapter can create a hold. A live offer or train
// link is never accepted as a local item.
export function sandboxSupplier(authorization) {
  const base=process.env.BOOKING_SERVICE_URL || "http://localhost:4003";
  async function call(path,body) {
    const response=await fetch(new URL(path,base),{
      method:body?"POST":"GET",headers:{Authorization:authorization,"Content-Type":"application/json"},
      body:body && JSON.stringify(body),signal:AbortSignal.timeout(body?.items?18000:7000)
    });
    const result=await response.json();
    if(!response.ok) throw failure(response.status,result.error || "Could not complete this booking.");
    return result;
  }
  return {
    async quote(item) { return (await call("/bookings/quote",item)).quote; },
    async reserve(items,group) { return (await call("/bookings/itinerary",{items,group})).bookings; },
    async reconcile(tripId) { return (await call("/bookings")).bookings.filter(b=>b.tripId===tripId); }
  };
}

const state=Annotation.Root({
  items:Annotation(), quotes:Annotation(), approved:Annotation(), ids:Annotation(), expires:Annotation()
});
const total=items=>Math.round(items.reduce((sum,i)=>sum+i.expectedTotalInr,0)*100)/100;

export function checkout(parts,traveler,provider,now=Date.now) {
  const tripId=randomUUID();
  const config={configurable:{thread_id:tripId},runName:"sandbox-booking"};
  // Keep credentials and traveler contact details out of checkpoint and tool inputs.
  const group={tripId,travelerName:traveler.name,travelerEmail:traveler.email};
  const quote=tool(async({index})=>{
    const item=parts[index];
    const latest=await provider.quote(item);
    if (!Number.isFinite(latest.totalPriceInr)) throw failure(503,"The price could not be verified.");
    return latest.totalPriceInr;
  },{name:"check_sandbox_availability",description:"Check the exact seat or dated room and its current total.",
    schema:z.object({index:z.number().int().min(0).max(parts.length-1)})});
  let verified, completed;
  const hold=tool(async()=>{
    if(!verified) throw failure(409,"Approval required.");
    let rows;
    try {
      rows=await provider.reserve(verified,group);
    } catch(err) {
      if(err.status && err.status<500) throw err;
      // The transaction may have committed before the connection failed.
      rows=await provider.reconcile(tripId).catch(()=>[]);
    }
    if(rows.length!==verified.length || !verified.every(i=>rows.some(b=>
      b.tripId===tripId && b.tripLeg===i.tripLeg && b.itemId===i.itemId && b.totalPriceInr===i.expectedTotalInr)))
      throw failure(503,"Outcome unknown. Check My Trips before trying again.");
    return rows.map(b=>b.id);
  },{name:"reserve_approved_itinerary",description:"Atomically hold the approved items at their reviewed prices.",
    schema:z.object({})});

  const graph=new StateGraph(state)
    .addNode("reprice",async({items})=>{
      const quotes=await Promise.all(items.map(async(item,index)=>({
        ...item,requestId:randomUUID(),expectedTotalInr:await quote.invoke({index})
      })));
      return {quotes,expires:now()+120000};
    })
    .addNode("approval",({quotes,expires})=>{
      const decision=interrupt({tripId,quotes,expires,total:total(quotes)});
      if(decision!==true || now()>=expires) throw failure(409,"Review current prices again.");
      return {approved:true};
    })
    .addNode("reserve",async({approved,quotes})=>{
      if(!approved) throw failure(409,"Approval required.");
      verified=quotes;
      return {ids:await hold.invoke({})};
    })
    .addEdge(START,"reprice").addEdge("reprice","approval").addEdge("approval","reserve")
    .addEdge("reserve",END).compile({checkpointer:new MemorySaver()});
  let review;
  return {
    tripId,
    async prepare() {
      const result=await graph.invoke({items:parts},config);
      review=result.__interrupt__[0].value;
      return review;
    },
    async approve(body) {
      if(!review || body.approved!==true || body.tripId!==tripId || body.total!==review.total)
        throw failure(409,"Review the latest total and approve it first.");
      if(completed) return completed;
      if(now()>=review.expires) throw failure(409,"This quote expired. Check prices again.");
      const result=await graph.invoke(new Command({resume:true}),config);
      completed={tripId,ids:result.ids};
      return completed;
    }
  };
}

const selection=z.object({
  requestIds:z.array(z.uuid()).min(1).max(3),
  traveler:z.object({name:z.string().trim().min(1).max(100),email:z.email().max(254)})
});

export function registerCheckout(app,auth,chats) {
  function action(prepare) {
    return async(req,res)=>{
      const body=req.body ?? {};
      const chat=chats.get(body.chatId);
      if(!chat || chat.owner!==req.user.id) return res.status(404).json({error:"Chat expired. Start a new plan or check My Trips."});
      if(chat.busy || !chat.proposal || chat.proposal.id!==body.proposalId)
        return res.status(409).json({error:"Review the latest plan first."});
      chat.busy=true;
      try {
        if(prepare) {
          chat.checkout=null;
          const input=selection.safeParse(body);
          if(!input.success) throw failure(400,"Choose items and enter the traveler name and email.");
          const {requestIds,traveler}=input.data;
          const parts=chat.proposal.parts.filter(i=>requestIds.includes(i.requestId));
          if(parts.length!==requestIds.length) throw failure(400,"Choose each offered item only once.");
          const agent=checkout(parts,traveler,sandboxSupplier(req.headers.authorization));
          const review=await agent.prepare();
          chat.checkout=agent;
          return res.json({...review,traveler});
        }
        if(!chat.checkout) throw failure(409,"Check prices and approve a current quote.");
        res.json(await chat.checkout.approve(body));
      } catch(err) {
        const known=Number.isInteger(err.status) && err.status>=400 && err.status<=599;
        res.status(known?err.status:503).json({error:known?err.message:
          prepare?"Could not check inventory. Try again.":"Booking interrupted. Check My Trips before retrying."});
      } finally { chat.busy=false; chat.lastUsed=Date.now(); }
    };
  }
  app.post("/assistant/quote",auth,action(true));
  app.delete("/assistant/quote/:id",auth,(req,res)=>{
    const chat=chats.get(req.body?.chatId);
    if(!chat || chat.owner!==req.user.id) return res.status(404).json({error:"Chat unavailable."});
    if(chat.busy) return res.status(409).json({error:"Booking in progress. Check My Trips."});
    if(chat.checkout?.tripId===req.params.id) chat.checkout=null;
    res.json({discarded:true});
  });
  app.post("/assistant/reserve",auth,action(false));
}
