import {useContext,useEffect,useState,useCallback} from "react";
import {Plus,RefreshCw,Download,Scale,ReceiptText,ArrowLeftRight,ChartPie,UsersRound,ChevronDown} from "lucide-react";
import "./ledger.css";
import {Tools} from "./toolsContext";
import {divide,ledgerTotals} from "./balances";
import {expensePdf} from "./pdf";
import {dateAfter} from "./travel";
const cash=n=>(n/100).toLocaleString("en-IN",{style:"currency",currency:"INR"});
const paise=n=>Math.round(Number(n)*100);

function Entry({members,me,save,busy,edit,close}){
  const [mode,setMode]=useState(edit?"Exact":"Equal");
  const [included,set]=useState(edit?.people||members.map(m=>m.id));
  const [payer,pay]=useState(edit?.paid.length>1?"multiple":edit?.paid[0].id||me);
  const [error,warn]=useState("");
  async function submit(e){
    e.preventDefault();
    const f=new FormData(e.currentTarget), amount=paise(f.get("amount"));
    const paid=payer==="multiple"?members.map(m=>({id:m.id,amount:paise(f.get("pay"+m.id))})).filter(p=>p.amount):[{id:payer,amount}];
    if(paid.reduce((s,p)=>s+p.amount,0)!==amount)return warn("Payments must add up to "+cash(amount));
    const values=included.map(id=>mode==="Equal"?1:paise(f.get("part"+id)));
    const sum=values.reduce((s,v)=>s+v,0);
    if(!included.length)return warn("Choose who took part.");
    if(mode==="Percent" && sum!==10000)return warn("Percentages must add up to 100%.");
    if(mode==="Exact" && sum!==amount)return warn("Shares must add up to "+cash(amount));
    const portions=mode==="Exact"?values:divide(amount,values);
    if(portions.some(p=>p<1))return warn("Each share must be at least one paisa.");
    warn("");
    if(await save(edit?"/"+edit.id:"",edit?"PUT":"POST",{name:f.get("name"),date:f.get("date"),category:f.get("category"),
      notes:f.get("notes")||undefined,amount,paid,people:included,portions}))close();
  }
  return <form className="brief" onSubmit={submit}>
    <label>Expense<input name="name" placeholder="Dinner" maxLength={96} required defaultValue={edit?.name}/></label>
    <label>Total (₹)<input type="number" step=".01" min=".01" max="10000000" required name="amount" defaultValue={edit?edit.amount/100:""}/></label>
    <label>Date<input name="date" type="date" required defaultValue={edit?.date||dateAfter(0)}/></label>
    <label>Category<select name="category" defaultValue={edit?.category}>{["Food","Travel","Stay","Activities","Shopping","Other"].map(c=><option key={c}>{c}</option>)}</select></label>
    <label>Paid by<select value={payer} onChange={e=>pay(e.target.value)}>{members.map(m=><option key={m.id} value={m.id}>{m.alias}</option>)}<option value="multiple">Multiple people</option></select></label>
    <label>Split method<select value={mode} onChange={e=>setMode(e.target.value)}>{["Equal","Exact","Percent","Shares"].map(k=><option key={k}>{k}</option>)}</select></label>
    <div className="span-all"><strong>Who took part?</strong> <button type="button" className="back" onClick={()=>set(included.length===members.length?[]:members.map(m=>m.id))}>{included.length===members.length?"Clear":"Everyone"}</button>
    {members.map(m=><div className="split-person" key={m.id}><label><input type="checkbox" checked={included.includes(m.id)}
      onChange={e=>set(e.target.checked?[...included,m.id]:included.filter(id=>id!==m.id))}/>{m.alias}</label>
      {payer==="multiple" && <label>Paid ₹<input type="number" name={"pay"+m.id} min="0" step=".01" defaultValue={(edit?.paid.find(p=>p.id===m.id)?.amount||0)/100}/></label>}
      {mode!=="Equal" && included.includes(m.id) && <label key={mode}>{mode==="Exact"?"Owes ₹":mode}<input required type="number" min=".01" step=".01" max="10000000" name={"part"+m.id}
        defaultValue={mode==="Exact"&&edit?.people.includes(m.id)?edit.shares[edit.people.indexOf(m.id)]/100:mode==="Shares"?1:""}/></label>}
    </div>)}</div>
    <label className="span-all">Notes<input name="notes" defaultValue={edit?.notes} maxLength={350}/></label>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={busy}>Save expense</button><button type="button" className="back" onClick={close}>Cancel</button>
  </form>;
}

const sections=[["Balances",Scale],["Expenses",ReceiptText],["Repayments",ArrowLeftRight],["Breakdown",ChartPie],["Members",UsersRound]];

function LedgerTabs({tab,select}){
  function navigate(e,i){
    const index={ArrowLeft:(i+sections.length-1)%sections.length,ArrowRight:(i+1)%sections.length,Home:0,End:sections.length-1}[e.key];
    if(index===undefined)return;
    e.preventDefault();
    select(sections[index][0]);
    e.currentTarget.parentElement.children[index].focus();
  }
  return <div role="tablist" aria-label="Group expense views" className="ledger-tabs">
    {sections.map(([label,Icon],i)=><button type="button" key={label} role="tab" id={"ledger-"+label}
      aria-selected={tab===label} aria-controls="ledger-panel" tabIndex={tab===label?0:-1}
      onKeyDown={e=>navigate(e,i)} onClick={()=>select(label)}><Icon size={17}/>{label}</button>)}
  </div>;
}

export function Ledger({path}){
  const {request,load:refreshBoards}=useContext(Tools);
  const [board,set]=useState(null),[error,warn]=useState(""),[busy,wait]=useState(false);
  const [editor,open]=useState(null),[simple,toggle]=useState(true);
  const load=useCallback(async()=>{try{set(await request(path));warn("");}catch(e){warn(e.message);}},[path,request]);
  useEffect(()=>{load();},[load]);
  async function save(suffix,method,body){
    wait(true);
    try{await request(path+suffix,method,body);await load();if(suffix==='/join')await refreshBoards();return true;}
    catch(e){warn(e.message);}
    finally{wait(false);}
  }
  const {members=[],me,expenses=[]}=board||{};
  const {balances,total,debts}=ledgerTotals(members,expenses,simple);
  const name=id=>members.find(m=>m.id===id)?.alias;
  const [tab,setTab]=useState("Balances");
  const [filter,find]=useState(""),[member,choose]=useState("");
  function select(view){
    setTab(view);find("");choose("");
  }
  function start(entry){
    open(entry);
    requestAnimationFrame(()=>document.querySelector(".ledger input[name=name]")?.focus());
  }
  const history=expenses.filter(e=>!!e.payment===(tab==="Repayments"));
  const visible=history.filter(e=>(!member||e.people.includes(member)||e.paid.some(p=>p.id===member)) &&
    [e.name,e.category,e.notes,e.date,...e.people.map(name),...e.paid.map(p=>name(p.id))].join(" ").toLowerCase().includes(filter.trim().toLowerCase()));
  const categories=new Map();
  for(const e of expenses)if(!e.payment)categories.set(e.category,(categories.get(e.category)||0)+e.amount);
  const mine=expenses.filter(e=>!e.payment);
  const myPaid=mine.reduce((s,e)=>s+(e.paid.find(p=>p.id===me)?.amount||0),0);
  const myShare=mine.reduce((s,e)=>s+(e.shares[e.people.indexOf(me)]||0),0);
  return <section className="surface board-callout ledger">
    <div className="ledger-head">
      <div><h2>Group expenses</h2>
        {me && <small>{members.length} {members.length===1?"member":"members"} · Signed in as {name(me)}</small>}
      </div>
      <div className="ledger-actions">
        <button className="secondary" disabled={busy} aria-label="Refresh balances" title="Refresh balances" onClick={load}><RefreshCw size={17}/></button>
        {me && <>
          <button className="secondary" aria-label="Download expense report PDF" title="Download expense report PDF" onClick={()=>expensePdf({total,balances,debts,expenses,name})}><Download size={17}/> PDF</button>
          {!editor && <button className="primary" onClick={()=>start("new")}><Plus size={18}/>Add expense</button>}
        </>}
      </div>
    </div>
    {!board&&!error && <p role="status">Loading group expenses…</p>}
    {error && <p role="alert">{error}</p>}
    {board && !me && <form className="brief" onSubmit={e=>{e.preventDefault();save("/join","POST",{alias:e.currentTarget.elements.alias.value});}}>
      <p className="span-all">Anyone signed in with this link can join and see names, expenses and repayments. Use a nickname. Share the link only with your group.</p>
      <label>Group nickname<input required name="alias" maxLength={36}/></label><button disabled={busy} className="primary">Join expense board</button>
    </form>}
    {me && <>
      <div className="expense-summary">
        {[["Group spent",total],["You paid",myPaid],["Your share",myShare],[balances[me]===0?"Your balance":balances[me]<0?"You owe":"You get back",Math.abs(balances[me])]].map(([label,amount])=>
          <div key={label}><small>{label}</small><strong>{cash(amount)}</strong></div>)}
      </div>
      {editor?<div className="ledger-editor">
        <h3>{editor==="new"?"New expense":"Edit expense"}</h3>
        <Entry key={editor.id||"new"} members={members} me={me} busy={busy} save={save} edit={editor==="new"?null:editor} close={()=>open(null)}/>
      </div>:<>
      <LedgerTabs tab={tab} select={select}/>
      <div id="ledger-panel" role="tabpanel" aria-labelledby={"ledger-"+tab} tabIndex={0}>
      {tab==="Balances" && <div className="ledger-balances">
      <section>
      <h3>Who owes whom</h3>
      <label className="inline-check"><input type="checkbox" checked={simple} onChange={()=>toggle(!simple)}/>Simplify debts across the group</label>
      <small>{simple?"Combines bills to reduce the number of transfers.":"Shows direct debts between each pair of people."}</small>
      {!debts.length && <p className="ledger-empty">All settled up.</p>}
      {members.length===1 && <p>Send this page’s link to friends so they can join and split bills with you.</p>}
      {debts.map(d=><div className="ledger-debt" key={d.from+d.to}><strong>{name(d.from)} owes {name(d.to)} {cash(d.amount)}</strong>
        {d.from===me && <details><summary>Settle up</summary>
          <form className="trip-tools" onSubmit={e=>{
            e.preventDefault();
            const amount=paise(e.currentTarget.elements.amount.value);
            if(confirm("Record "+cash(amount)+" already paid to "+name(d.to)+"? This does not send money."))
              save("","POST",{name:"Repayment",amount,people:[d.to],payment:true,date:dateAfter(0)});
          }}><label>Already paid (₹)<input key={d.amount} required type="number" name="amount" min=".01" max={d.amount/100} step=".01" defaultValue={d.amount/100}/></label>
          <button className="secondary" disabled={busy}>Record payment</button></form></details>}
      </div>)}
      </section>
      <section className="ledger-members"><h3>Member balances</h3>
        {members.slice(0,4).map(m=><div key={m.id}><span>{m.alias}{m.id===me?" (you)":""}</span>
          <strong>{balances[m.id]===0?"Settled":(balances[m.id]<0?"Owes ":"Gets back ")+cash(Math.abs(balances[m.id]))}</strong>
        </div>)}
        <button className="back" onClick={()=>select("Members")}>View all members ({members.length}) →</button>
      </section>
      </div>}
      {tab==="Members" && <section>
        <h3>Group members · {members.length}</h3>
        <p>Everyone who joined the expense board appears here. Opening the itinerary link alone doesn’t add someone to this list.</p>
        <div className="member-grid">
          {members.map(m=>{
            const paid=mine.reduce((sum,e)=>sum+(e.paid.find(p=>p.id===m.id)?.amount||0),0);
            const share=mine.reduce((sum,e)=>sum+(e.shares[e.people.indexOf(m.id)]||0),0);
            return <article key={m.id}>
              <div className="member-heading">
                <span aria-hidden="true">{[...m.alias][0]?.toUpperCase()}</span>
                <div><strong>{m.alias}{m.id===me?" (you)":""}</strong><small>{m.organizer?"Organizer":"Member"}</small></div>
              </div>
              <dl>
                <div><dt>Paid</dt><dd>{cash(paid)}</dd></div>
                <div><dt>Share</dt><dd>{cash(share)}</dd></div>
                <div><dt>{balances[m.id]===0?"Settled":balances[m.id]<0?"Owes":"Gets back"}</dt><dd>{cash(Math.abs(balances[m.id]))}</dd></div>
              </dl>
              <button className="back" onClick={()=>{select("Expenses");choose(m.id);}}>View expenses →</button>
            </article>;
          })}
        </div>
      </section>}
      {tab==="Breakdown" && <section className="ledger-categories">
        <h3>Spending by category</h3>
        <small>Based on all group expenses. Repayments are excluded.</small>
        {!total && <p className="ledger-empty">Add your first expense to see the breakdown.</p>}
        {[...categories].sort((a,b)=>b[1]-a[1]).map(([category,amount])=>
          <div key={category}><strong>{category}</strong><span>{Math.round(100*amount/total)}% · {cash(amount)}</span>
            <progress aria-label={category} value={amount} max={total}/></div>)}
      </section>}
      {(tab==="Expenses"||tab==="Repayments") && <>
      <h3>{tab} · {history.length}</h3>
      {tab==="Repayments" && <p>Record payments you’ve made using Settle up under <button className="back" onClick={()=>select("Balances")}>Balances</button>. Rovia doesn’t transfer money.</p>}
      {!history.length && <p className="ledger-empty">No {tab.toLowerCase()} recorded yet.</p>}
      {history.length>0 && <div className="brief">
        <label>Search activity<input type="search" value={filter} onChange={e=>find(e.target.value)} placeholder="Name, note, category or date"/></label>
        <label>Involving<select value={member} onChange={e=>choose(e.target.value)}><option value="">Everyone</option>
          {members.map(m=><option key={m.id} value={m.id}>{m.alias}</option>)}</select></label>
        {!visible.length && <small>No matching records.</small>}
      </div>}
      {visible.map(e=><details key={e.id} className="ledger-item"><summary>
        <span><strong>{e.payment?name(e.payer)+" repaid "+name(e.people[0]):e.name}</strong>
          <small>{e.date}{!e.payment && " · "+e.category+" · Paid by "+e.paid.map(p=>name(p.id)).join(", ")}</small>
        </span>
        <strong>{cash(e.amount)}</strong><ChevronDown size={18}/>
      </summary>
        <p>Added by {name(e.payer)}{e.notes && " · "+e.notes}</p>
        <p>{e.paid.map(p=>name(p.id)+" paid "+cash(p.amount)).join(" · ")}</p>
        {!e.payment && <p>{e.people.map((id,i)=>name(id)+"’s share "+cash(e.shares[i])).join(" · ")}</p>}
        <div className="trip-tools">{e.editable&&!e.payment && <button className="back" onClick={()=>start(e)}>Edit expense</button>}
        {e.removable && <button className="back" disabled={busy} onClick={()=>confirm("Remove this record and recalculate balances?")&&save("/"+e.id,"DELETE")}>Remove</button>}</div>
      </details>)}
      </>}
      </div>
      </>}
    </>}
  </section>;
}
