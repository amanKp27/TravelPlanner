export function inspectRequest(text){
  const query=text.trim().toLowerCase().replace(/[?.!]+$/,"").replace(/^(?:please )?(?:show|view|open|compare|see)(?: me)?(?: my| the)? /,"");
  return ({__proto__:null,flights:"Flights",hotels:"Stays",stays:"Stays",weather:"Weather",forecast:"Weather",
    itinerary:"Days",budget:"Budget","budget breakdown":"Budget",costs:"Budget","where will i spend my money":"Budget",
    "is it going to rain":"Weather",map:"Map","nearby attractions":"Map","book this itinerary":"Review",
    "review booking":"Review"})[query] || null;
}
