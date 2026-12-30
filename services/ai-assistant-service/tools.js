import {randomUUID} from "node:crypto";
import {z} from "zod";
import {requireAuth} from "./requireAuth.js";

const text = z.string().trim().min(1).max(120);
const amount = z.number().positive().max(1e9);
const criteria = z.object({
  kind:z.enum(["hotel","flight"]), destination:text, origin:text.optional(),
  departure:z.iso.date().optional(), returnDate:z.iso.date().optional(),
  checkIn:z.iso.date().optional(), checkOut:z.iso.date().optional(),
  adults:z.coerce.number().int().min(1).max(9).optional(), amenity:z.string().max(10).optional()
});
const entry = z.discriminatedUnion("kind",[
  z.object({kind:z.literal("destination"),name:text}),
  z.object({kind:z.literal("expense"),name:text,trip:text,category:z.enum(["Transport","Stay","Food","Activities","Other"]),date:z.iso.date(),amount}),
  z.object({kind:z.literal("watch"),name:text,query:criteria,amount,source:z.enum(["sandbox","serpapi"]),
    match:z.string().min(1).max(600),nightly:z.boolean()})
]);
const suggestion = z.object({alias:text,idea:z.string().trim().min(1).max(400)});
const root = "/assistant/tools";

export function snapshot(plan) {
  const {inventory,choice,schedule}=plan;
  const {from,to,checkIn,checkOut}=inventory;
  return {from,to,checkIn,checkOut,schedule,hotel:choice.hotel?.name,train:choice.byTrain,
    flights:[choice.out,choice.back].filter(Boolean).flatMap(f=>f.segments.map(({number,origin,destination,departure,arrival})=>
      ({number,origin,destination,departure,arrival})))};
}

export function registerTools(app,db,readPlan) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS journal(id TEXT PRIMARY KEY, owner TEXT NOT NULL, value TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS journal_owner ON journal(owner);
    CREATE TABLE IF NOT EXISTS shares(code TEXT PRIMARY KEY,owner TEXT,plan TEXT UNIQUE,value TEXT);
    CREATE TABLE IF NOT EXISTS ideas(id TEXT PRIMARY KEY,code TEXT REFERENCES shares(code) ON DELETE CASCADE,author TEXT,alias TEXT,idea TEXT);
    CREATE TABLE IF NOT EXISTS votes(idea TEXT REFERENCES ideas(id) ON DELETE CASCADE,voter TEXT,PRIMARY KEY(idea,voter));
    PRAGMA foreign_keys=ON;
  `);
  const entries=owner=>db.prepare("SELECT * FROM journal WHERE owner=? ORDER BY rowid DESC").all(owner)
    .map(row=>({id:row.id,...JSON.parse(row.value)}));
  app.get(root,requireAuth,(req,res)=>{
    const owner=req.user.id;
    const shares=db.prepare("SELECT code,plan,title FROM shares JOIN plans ON plans.id=shares.plan WHERE shares.owner=?").all(owner);
    res.json({entries:entries(owner),shares});
  });
  app.post(root,requireAuth,(req,res)=>{
    const parsed=entry.safeParse(req.body);
    if(!parsed.success) return res.status(400).json({error:"Check the name, dates and amount."});
    const data=parsed.data, owner=req.user.id;
    const all=entries(owner);
    if(data.kind!=="expense" && all.some(e=>e.kind===data.kind && (data.kind==="destination"
      ? e.name.toLowerCase()===data.name.toLowerCase()
      : e.source===data.source && e.match===data.match && JSON.stringify(e.query)===JSON.stringify(data.query))))
      return res.status(409).json({error:"Already saved in My Trips."});
    const id=randomUUID();
    db.prepare("INSERT INTO journal VALUES (?,?,?)").run(id,owner,JSON.stringify(data));
    res.status(201).json({id,...data});
  });
  app.delete(root+"/entries/:id",requireAuth,(req,res)=>{
    db.prepare("DELETE FROM journal WHERE id=? AND owner=?").run(req.params.id,req.user.id);
    res.json({removed:true});
  });
  // Persist the latest observed price and acknowledged price separately.
  app.patch(root+"/entries/:id",requireAuth,(req,res)=>{
    const row=entries(req.user.id).find(e=>e.id===req.params.id && e.kind==="watch");
    if(!row) return res.status(404).json({error:"Watch unavailable."});
    if(req.body?.acknowledge===true && row.latest) row.amount=row.latest;
    else {
      const result=amount.safeParse(req.body?.latest);
      if(!result.success) return res.status(400).json({error:"Invalid price."});
      row.latest=result.data;
      row.checked=new Date().toISOString();
    }
    db.prepare("UPDATE journal SET value=? WHERE id=? AND owner=?").run(JSON.stringify(row),row.id,req.user.id);
    res.json(row);
  });
  app.put(root+"/shares/:id",requireAuth,(req,res)=>{
    const plan=readPlan(req.user.id,req.params.id);
    if(!plan) return res.status(404).json({error:"Plan unavailable."});
    if(plan.revision!==req.body?.revision) return res.status(409).json({error:"Reopen your latest plan first."});
    const row=db.prepare("INSERT INTO shares VALUES(?,?,?,?) ON CONFLICT(plan) DO UPDATE SET value=excluded.value RETURNING code")
      .get(randomUUID(),req.user.id,plan.id,JSON.stringify(snapshot(plan)));
    res.json(row);
  });
  app.delete(root+"/shares/:id",requireAuth,(req,res)=>{
    db.prepare("DELETE FROM shares WHERE owner=? AND plan=?").run(req.user.id,req.params.id);
    res.json({removed:true});
  });
  const group=root+"/group/:code";
  const share=code=>db.prepare("SELECT value FROM shares WHERE code=?").get(code);
  app.get(group,(req,res)=>{
    res.set("Cache-Control","no-store");
    const row=share(req.params.code);
    if(!row) return res.status(404).json({error:"This link is unavailable or was revoked."});
    res.json(JSON.parse(row.value));
  });
  app.get(group+"/ideas",requireAuth,(req,res)=>{
    if(!share(req.params.code)) return res.status(404).json({error:"Link unavailable."});
    res.json(db.prepare(`SELECT i.id,i.alias,i.idea,i.author=? OR s.owner=? AS removable,
      count(v.voter) AS votes,coalesce(max(v.voter=?),0) AS voted
      FROM ideas i JOIN shares s ON i.code=s.code LEFT JOIN votes v ON v.idea=i.id
      WHERE i.code=? GROUP BY i.id ORDER BY votes DESC,i.rowid DESC`).all(req.user.id,req.user.id,req.user.id,req.params.code));
  });
  app.post(group+"/ideas",requireAuth,(req,res)=>{
    const parsed=suggestion.safeParse(req.body);
    if(!parsed.success || !share(req.params.code)) return res.status(400).json({error:"Check your suggestion and invitation."});
    db.prepare("INSERT INTO ideas VALUES(?,?,?,?,?)").run(randomUUID(),req.params.code,req.user.id,parsed.data.alias,parsed.data.idea);
    res.status(201).json({added:true});
  });
  app.delete(group+"/ideas/:id",requireAuth,(req,res)=>{
    db.prepare("DELETE FROM ideas WHERE code=? AND id=? AND (author=? OR code IN (SELECT code FROM shares WHERE owner=?))")
      .run(req.params.code,req.params.id,req.user.id,req.user.id);
    res.json({removed:true});
  });
  app.put(group+"/ideas/:id",requireAuth,(req,res)=>{
    const {id,code}=req.params;
    if(!db.prepare("SELECT id FROM ideas WHERE id=? AND code=?").get(id,code)) return res.status(404).json({error:"Suggestion unavailable."});
    if(req.body?.vote===true) db.prepare("INSERT OR IGNORE INTO votes VALUES(?,?)").run(id,req.user.id);
    else db.prepare("DELETE FROM votes WHERE idea=? AND voter=?").run(id,req.user.id);
    res.json({updated:true});
  });
}