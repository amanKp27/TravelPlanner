import { createContext } from "react";

export const Tools = createContext(null);
export const sections = {trips:"Bookings",saved:"Wishlist",expenses:"Expenses",alerts:"Price alerts",admin:"Analytics"};
export const root = "/assistant/tools";

export async function api(url,token,path,method="GET",body) {
  const response=await fetch(new URL(path,url),{
    method,headers:{...(token && {Authorization:"Bearer "+token}),...(body && {"Content-Type":"application/json"})},
    body:body && JSON.stringify(body),signal:AbortSignal.timeout(35000)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(response.status===401 ? "Sign in again to continue." : data.error || "Service unavailable. Try again.");
  return data;
}
export function matchKey(offer) {
  return offer.segments?.map(s=>s.number+" "+s.departure).join("|") ?? offer.id;
}