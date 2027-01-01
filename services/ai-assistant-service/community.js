import {randomUUID} from "node:crypto";
import {z} from "zod";
import {requireAuth} from "./requireAuth.js";

const text=max=>z.string().trim().min(1).max(max);
const money=z.number().int().positive().max(1000000000);
const expense=z.object({
  name:text(96),category:text(32).default("Other"),date:z.iso.date().optional(),notes:text(350).optional(),
  payment:z.boolean().default(false),paid:z.array(z.object({id:z.uuid(),amount:money})).min(1).max(100).optional(),
  amount:money,people:z.array(z.uuid()).min(1).max(100),
  portions:z.array(money).max(100).optional()
});
const post=z.object({
  city:text(120),place:text(140),alias:text(40),notes:text(750),
  rating:z.number().int().min(1).max(5).optional(),
  photo:z.string().max(140000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/).optional()
});
const normalize=s=>s.toLowerCase().trim().replace(/\s+/g," ");
const posts="/assistant/tools/posts";
const ledger="/assistant/tools/group/:code/ledger";

export async function registerCommunity(app,db){
  await db.exec(`
    CREATE TABLE IF NOT EXISTS discoveries(id TEXT PRIMARY KEY,author TEXT,city TEXT,created TEXT,value TEXT);
    CREATE INDEX IF NOT EXISTS discoveries_city ON discoveries(city,created);
    CREATE TABLE IF NOT EXISTS participants(id TEXT PRIMARY KEY,code TEXT REFERENCES shares(code) ON DELETE CASCADE,
      account TEXT,alias TEXT,slug TEXT,UNIQUE(code,account),UNIQUE(code,slug));
    CREATE TABLE IF NOT EXISTS spending(id TEXT PRIMARY KEY,code TEXT REFERENCES shares(code) ON DELETE CASCADE,
      payer TEXT,created TEXT,value TEXT);
    CREATE INDEX IF NOT EXISTS spending_code ON spending(code);
  `);
  app.get(posts,(req,res,next)=>req.headers.authorization?requireAuth(req,res,next):next(),async(req,res)=>{
    const city=text(120).safeParse(req.query.city);
    if(!city.success)return res.status(400).json({error:"Select a city."});
    const page=Math.min(10000,Math.max(0,parseInt(req.query.page,10)||0));
    const place=text(140).optional().safeParse(req.query.place);
    if(!place.success)return res.status(400).json({error:"Choose a place."});
    const field=db.postgres?"(value::jsonb->>'place')":"json_extract(value,'$.place')";
    const filter=place.data?" AND lower(trim("+field+"))=lower(?)":"";
    const rows=await db.prepare("SELECT * FROM discoveries WHERE city=?"+filter+" ORDER BY created DESC,id LIMIT 11 OFFSET ?")
      .all(normalize(city.data),...(place.data?[place.data]:[]),page*10);
    res.set("Cache-Control","no-store").json({more:rows.length>10,items:rows.slice(0,10).map(r=>({
      id:r.id,created:r.created,mine:r.author===req.user?.id,...JSON.parse(r.value)
    }))});
  });
  app.post(posts,requireAuth,async(req,res)=>{
    const parsed=post.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:"Check the place, display name, tip and image size."});
    const row=parsed.data,id=randomUUID();
    await db.prepare("INSERT INTO discoveries VALUES(?,?,?,?,?)").run(id,req.user.id,normalize(row.city),new Date().toISOString(),JSON.stringify(row));
    res.status(201).json({id});
  });
  app.delete(posts+"/:id",requireAuth,async(req,res)=>{
    await db.prepare("DELETE FROM discoveries WHERE id=? AND author=?").run(req.params.id,req.user.id);
    res.json({ok:true});
  });

  app.use(ledger,requireAuth,async(req,res,next)=>{
    const {code}=req.params;
    const group=await db.prepare("SELECT owner FROM shares WHERE code=?").get(code);
    if(!group)return res.status(404).json({error:"This group is no longer available."});
    const members=await db.prepare("SELECT id,alias,account FROM participants WHERE code=? ORDER BY slug").all(code);
    req.board={members,organizer:members.find(m=>m.account===group.owner)?.id,owner:group.owner===req.user.id,me:members.find(m=>m.account===req.user.id)?.id};
    res.set("Cache-Control","no-store");
    next();
  });
  app.post(ledger+"/join",async(req,res)=>{
    const alias=text(36).safeParse(req.body?.alias);
    if(!alias.success)return res.status(400).json({error:"Choose a display name."});
    const row=await db.prepare("INSERT INTO participants VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING id")
      .get(randomUUID(),req.params.code,req.user.id,alias.data,normalize(alias.data));
    if(!row)return res.status(409).json({error:"Already joined or name taken. Refresh or choose another name."});
    res.json(row);
  });
  app.get(ledger,async(req,res)=>{
    const {me,members,owner}=req.board;
    if(!me)return res.json({joined:false});
    const rows=await db.prepare("SELECT * FROM spending WHERE code=? ORDER BY created DESC").all(req.params.code);
    res.json({me,members:members.map(({id,alias})=>({id,alias,organizer:id===req.board.organizer})),expenses:rows.map(r=>({
      id:r.id,payer:r.payer,created:r.created,editable:me===r.payer,removable:owner||me===r.payer,...JSON.parse(r.value)
    }))});
  });
  async function saveExpense(req,res){
    const {me,members}=req.board;
    if(!me)return res.status(403).json({error:"Join this group first."});
    const parsed=expense.safeParse(req.body);
    const {people,portions,amount,paid,payment}=parsed.data||{};
    if(!people || (payment && (paid || people.length!==1 || people[0]===me)) ||
      (paid && (new Set(paid.map(p=>p.id)).size!==paid.length || paid.some(p=>!members.some(m=>m.id===p.id)) || paid.reduce((sum,p)=>sum+p.amount,0)!==amount)) || new Set(people).size!==people.length || people.some(id=>!members.some(m=>m.id===id)) ||
      (portions && (portions.length!==people.length || portions.reduce((a,b)=>a+b,0)!==amount)))
      return res.status(400).json({error:"Select participants and make sure shares add up to the total."});
    const shares=portions || people.map((_,i)=>Math.floor(amount/people.length)+Number(i<amount%people.length));
    const value=JSON.stringify({...parsed.data,shares,paid:paid||[{id:me,amount}]});
    if(req.method==="PUT"){
      const updated=await db.prepare("UPDATE spending SET value=? WHERE id=? AND code=? AND payer=?").run(value,req.params.id,req.params.code,me);
      if(!updated.changes)return res.status(404).json({error:"Expense no longer available."});
      return res.json({id:req.params.id});
    }
    const id=randomUUID();
    await db.prepare("INSERT INTO spending VALUES(?,?,?,?,?)").run(id,req.params.code,me,new Date().toISOString(),
      value);
    res.status(201).json({id});
  }
  app.post(ledger,saveExpense);
  app.put(ledger+"/:id",saveExpense);
  app.delete(ledger+"/:id",async(req,res)=>{
    const {me,owner}=req.board;
    await db.prepare("DELETE FROM spending WHERE code=? AND id=? AND (payer=? OR 1=?)")
      .run(req.params.code,req.params.id,me||"",Number(owner));
    res.json({ok:true});
  });
}
