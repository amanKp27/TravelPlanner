// All accounting is in paise. Largest remainders absorb rounding differences.
export function divide(amount,weights){
  const sum=weights.reduce((s,w)=>s+w,0);
  if(!sum)return [];
  const raw=weights.map(w=>amount*(w/sum));
  const shares=raw.map(Math.floor);
  const order=raw.map((v,i)=>({i,f:v-shares[i]})).sort((a,b)=>b.f-a.f);
  const left=amount-shares.reduce((a,b)=>a+b,0);
  for(const {i} of order.slice(0,left))shares[i]++;
  return shares;
}

function settle(balances){
  const creditors=Object.keys(balances).filter(id=>balances[id]>0).sort((a,b)=>balances[b]-balances[a]);
  const debtors=Object.keys(balances).filter(id=>balances[id]<0).sort((a,b)=>balances[a]-balances[b]);
  const remaining={...balances},rows=[];
  let i=0;
  for(const from of debtors){
    while(remaining[from]<0){
      const to=creditors[i],amount=Math.min(remaining[to],-remaining[from]);
      rows.push({from,to,amount});
      remaining[from]+=amount;
      remaining[to]-=amount;
      if(!remaining[to])i++;
    }
  }
  return rows;
}

export function ledgerTotals(members,expenses,simplify){
  const balances=Object.fromEntries(members.map(m=>[m.id,0])),pairs=new Map();
  let total=0;
  for(const e of expenses){
    if(!e.payment)total+=e.amount;
    const net={};
    for(const p of e.paid)net[p.id]=(net[p.id]||0)+p.amount;
    e.people.forEach((id,i)=>{net[id]=(net[id]||0)-e.shares[i];});
    for(const id in net)balances[id]+=net[id];
    for(const {from,to,amount} of settle(net)){
      const key=[from,to].sort().join("/");
      pairs.set(key,(pairs.get(key)||0)+(from<to?amount:-amount));
    }
  }
  const direct=[];
  for(const [key,n] of pairs){
    const [a,b]=key.split("/");
    if(n)direct.push({from:n>0?a:b,to:n>0?b:a,amount:Math.abs(n)});
  }
  return {balances,total,debts:simplify?settle(balances):direct};
}
