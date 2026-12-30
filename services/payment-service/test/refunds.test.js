import test from "node:test";
import assert from "node:assert/strict";
import {reconcile} from "../src/refunds.js";

test("test refunds reconcile a lost response and never refund a different capture",async()=>{
  const job={gatewayReference:"order_1",paymentId:"local-payment",amountInr:300};
  const capture={id:"pay_1",order_id:"order_1",currency:"INR",amount:30000,status:"captured"};
  const items=[];
  let calls=0;
  const provider={
    orders:{fetchPayments:async()=>({items:[capture]})},
    payments:{
      fetchMultipleRefund:async()=>({items}),
      refund:async(id,{amount,receipt})=>{
        calls++;
        items.push({payment_id:id,id:"rfnd_1",amount,receipt,status:"processed"});
        throw new Error("Timeout");
      }
    }
  };
  await assert.rejects(reconcile(provider,job),/Timeout/);
  assert.deepEqual(await reconcile(provider,job),{state:"PROCESSED",reference:"rfnd_1"});
  assert.equal(calls,1);
  capture.amount++;
  assert.equal((await reconcile(provider,job)).state,"REVIEW");
  assert.equal(calls,1);
});