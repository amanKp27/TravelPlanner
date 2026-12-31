const rad = Math.PI/180;
function km(a,b) {
  const [lat,lon]=a.coordinates, [x,y]=b.coordinates;
  const h=Math.sin((x-lat)*rad/2)**2 + Math.cos(lat*rad)*Math.cos(x*rad)*Math.sin((y-lon)*rad/2)**2;
  return 12742*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function distance(points) {
  return points.slice(1).reduce((sum,p,i)=>sum+km(points[i],p),0);
}

// Improve a day's walking order without moving its first and last stops.
export function optimize(points) {
  let best=points.slice(), length=distance(best);
  for(let pass=0;pass<points.length;pass++){
    const before=length;
    for(let i=1;i<best.length-2;i++) for(let j=i+1;j<best.length-1;j++){
      const path=[...best.slice(0,i),...best.slice(i,j+1).reverse(),...best.slice(j+1)];
      const d=distance(path);
      if(d+0.001<length){ best=path; length=d; }
    }
    if(before===length) break;
  }
  return best;
}
