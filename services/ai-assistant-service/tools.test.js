import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {once} from "node:events";
import express from "express";
import jwt from "jsonwebtoken";
import {registerTools} from "./tools.js";

test("trip tools isolate private records, publish snapshots, support group votes and revoke access",async t=>{
  process.env.JWT_SECRET="local-test-only";
  const db=new DatabaseSync(":memory:");
  db.exec("CREATE TABLE plans(id TEXT PRIMARY KEY,title TEXT); INSERT INTO plans VALUES('p','Goa');");
  const app=express();
  app.use(express.json());
  const plan={id:"p",revision:"r",inventory:{from:"Mumbai",to:"Goa",interests:"private"},
    messages:["private"],choice:{hotel:{name:"Inn",link:"private"}},schedule:[{date:"2027-01-01",stops:[]}]};
  await registerTools(app,db,(owner,id)=>owner==="a" && id==="p"?plan:null);
  const server=app.listen(0,"127.0.0.1");
  await once(server,"listening");
  t.after(()=>{server.close();db.close();});
  async function request(user,path="",method="GET",body,expected=200){
    const r=await fetch("http://127.0.0.1:"+server.address().port+"/assistant/tools"+path,{
      method,body:JSON.stringify(body),headers:{"Content-Type":"application/json",
        ...(user && {Authorization:"Bearer "+jwt.sign({sub:user},process.env.JWT_SECRET)})}});
    assert.equal(r.status,expected,path);
    return r.json();
  }
  const item=await request("a","","POST",{kind:"expense",name:"Dinner",trip:"Goa",amount:220,category:"Food",date:"2027-01-01"},201);
  await request("b","/entries/"+item.id,"DELETE");
  assert.equal((await request("a")).entries.length,1);
  assert.equal((await request("b")).entries.length,0);
  const ticket={kind:"ticket",name:"Mumbai Express",category:"Train",trip:"Goa",date:"2027-01-02",suffix:"4567"};
  const saved=await request("a","","POST",{...ticket,raw:"do not retain"},201);
  assert.equal(saved.raw,undefined);
  await request("a","","POST",ticket,409);
  await request("a","","POST",{...ticket,end:"2026-01-01"},400);
  await request("a","","POST",{...ticket,suffix:"1234567"},400);
  await request("b","/entries/"+saved.id,"DELETE");
  assert.equal((await request("b")).entries.length,0);
  assert.equal((await request("a")).entries[0].suffix,"4567");
  await request("b","/shares/p","PUT",{revision:"r"},404);
  const {code}=await request("a","/shares/p","PUT",{revision:"r"});
  assert.equal((await request("a")).shares[0].title,"Goa");
  const group="/group/"+code;
  assert.equal(JSON.stringify(await request(null,group)).includes("private"),false);
  assert.equal(JSON.stringify(await request(null,group)).includes("4567"),false);
  await request("a","/entries/"+saved.id,"DELETE");
  assert.equal((await request("a")).entries.length,1);
  await request(null,group+"/ideas","GET",undefined,401);
  await request("b",group+"/ideas","POST",{alias:"Friend",idea:"Beach walk"},201);
  const idea=(await request("a",group+"/ideas"))[0];
  for(let i=0;i<2;i++)await request("a",group+"/ideas/"+idea.id,"PUT",{vote:true});
  assert.equal((await request("b",group+"/ideas"))[0].votes,1);
  await request("b","/shares/p","DELETE");
  await request("a",group);
  await request("a","/shares/p","DELETE");
  await request(null,group,"GET",undefined,404);
  assert.equal(db.prepare("SELECT count(*) n FROM votes").get().n,0);
});
