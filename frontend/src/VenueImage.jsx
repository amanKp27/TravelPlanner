import { useState } from "react";

export default function VenueImage({name,photo}) {
  const [failed,setFailed]=useState(false);
  const [wiki,setWiki]=useState(null);
  const [busy,setBusy]=useState(false);
  if(photo && !failed) return <img src={photo} loading="lazy" referrerPolicy="no-referrer" alt={name} onError={()=>setFailed(true)}/>;
  if(wiki) return <a className="back" href={wiki.credit} target="_blank" rel="noreferrer">
    <img src={wiki.url} alt={name} onError={()=>setWiki(false)}/>Wikipedia · photo credits ↗</a>;
  if(wiki===false) return <a className="back" href={"https://commons.wikimedia.org/wiki/Special:MediaSearch?type=image&search="+encodeURIComponent(name)}
    target="_blank" rel="noreferrer">Browse photos on Commons ↗</a>;
  async function find(){
    setBusy(true);
    try {
      const params=new URLSearchParams({action:"query",format:"json",formatversion:2,origin:"*",titles:name,
        prop:"pageimages",piprop:"thumbnail|name",pithumbsize:480,pilicense:"free",redirects:1});
      const response=await fetch("https://en.wikipedia.org/w/api.php?"+params,{signal:AbortSignal.timeout(6500)});
      const page=(await response.json()).query.pages[0];
      if(!page.pageimage || !page.thumbnail?.source?.startsWith("https://upload.wikimedia.org/")) throw new Error();
      setWiki({url:page.thumbnail.source,credit:"https://en.wikipedia.org/wiki/File:"+encodeURIComponent(page.pageimage)});
    } catch { setWiki(false); }
    finally {setBusy(false);}
  }
  return <button className="back" disabled={busy} onClick={find}>{busy?"Finding photo…":"Look up venue photo"}</button>;
}
