import test from "node:test";
import assert from "node:assert/strict";
import {ledgerTotals,divide} from "../../frontend/src/balances.js";

test("exact paise, multiple payers, direct debts and simplified settlements",()=>{
  const members=["A","B","C"].map(id=>({id}));
  const bills=[
    {paid:[{id:"A",amount:400},{id:"B",amount:100}],amount:500,people:["B"],shares:[500]},
    {paid:[{id:"B",amount:300}],amount:300,people:["C"],shares:[300]},
  ];
  assert.deepEqual(divide(101,[1,1,1]),[34,34,33]);
  assert.deepEqual(divide(101,[60,40]),[61,40]);
  assert.deepEqual(ledgerTotals(members,bills,false).debts,[{from:"B",to:"A",amount:400},{from:"C",to:"B",amount:300}]);
  const {debts}=ledgerTotals(members,bills,true);
  assert.deepEqual(debts,[{from:"C",to:"A",amount:300},{from:"B",to:"A",amount:100}]);
  for(const {from,to,amount} of debts)bills.push({payment:true,amount,paid:[{id:from,amount}],people:[to],shares:[amount]});
  assert.deepEqual(ledgerTotals(members,bills,true),{balances:{A:0,B:0,C:0},total:800,debts:[]});
});
