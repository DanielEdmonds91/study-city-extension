/* Shared footprint rules for the canvas and save validation. */
(function(root){
 const sidewalkWidth=10;
 const size=cells=>Math.sqrt(cells.length);
 const cellsFor=(index,building)=>building?.plots||[index];
 function reserved(index,b,depth=0){const originals=depth<8&&Array.isArray(b?.replacement?.originals)?b.replacement.originals:[];return [...new Set([...cellsFor(index,b),...originals.flatMap(o=>reserved(o?.index,o?.pending||o?.building,depth+1))])];}
 function replacementDepth(b,depth=0){if(!b?.replacement)return depth;if(depth>=8)return 8;return Math.max(depth+1,...b.replacement.originals.map(o=>replacementDepth(o.pending,depth+1)));}
 function roadFootprints(index,cell){const out=[cellsFor(index,cell.pending||cell.building)];if(cell.pending?.replacement){out.push(cellsFor(index,cell.building));for(const o of cell.pending.replacement.originals)out.push(...roadFootprints(o.index,o));}return out;}
 function refundable(cell){const p=cell.pending;return (cell.building?.paidBricks||0)+(p?.replacement?p.replacement.refund+p.replacement.charged:(p?.cost||0)+(p?.merge?.building.paidBricks||0));}
 function owner(index,cells){return cells.findIndex((c,i)=>(c.pending||c.building)&&reserved(i,c.pending||c.building).includes(index));}
 function edge(indices,cells){const N=cells?size(cells):8;const own=new Set(indices),out=new Set();for(const i of indices){const r=Math.floor(i/N),c=i%N;for(const [rr,cc] of [[r-1,c],[r+1,c],[r,c-1],[r,c+1]])if(rr>=0&&rr<N&&cc>=0&&cc<N&&!own.has(rr*N+cc))out.add(rr*N+cc);}return [...out];}
 function road(indices,cells){return edge(indices,cells).some(i=>cells[i].owned&&cells[i].terrain==='road');}
 // Compass ports: north, east, south, west. A building gets the side of
 // the street; never point a road end into an occupied footprint.
 function roadDirections(index,cells){const N=size(cells);
  const r=Math.floor(index/N),c=index%N;
  const adjacent=[r>0?index-N:null,c<N-1?index+1:null,r<N-1?index+N:null,c>0?index-1:null];
  const blocked=adjacent.map(i=>i!==null&&owner(i,cells)>=0),ports=new Set();
  adjacent.forEach((i,d)=>{if(i!==null&&cells[i].owned&&cells[i].terrain==='road')ports.add(d);});
  blocked.forEach((b,d)=>{if(b){ports.add((d+1)%4);ports.add((d+3)%4);}});
  if(!ports.size){ports.add(1);ports.add(3);}
  return [...ports].filter(d=>!blocked[d]).sort();
 }
 // Two parallel runs share one four-lane carriageway. Recompute from terrain
 // so painting, erasing and loading a city all update it immediately.
 function wideRoads(cells){
  const N=size(cells),isRoad=(r,c)=>r>=0&&c>=0&&r<N&&c<N&&cells[r*N+c].owned&&cells[r*N+c].terrain==='road',runs=[];
  for(const axis of ['c','r'])for(let cross=0;cross<N-1;cross++){
   const road=(along,side)=>axis==='c'?isRoad(cross+side,along):isRoad(along,cross+side);
   for(let along=0;along<N;){
    if(!road(along,0)||!road(along,1)){along++;continue;}
    const start=along;while(along<N&&road(along,0)&&road(along,1))along++;
    if(along-start>=2)runs.push({axis,cross,start,end:along,length:along-start});
   }
  }
  runs.sort((a,b)=>b.length-a.length||(a.axis==='c'?0:1)-(b.axis==='c'?0:1)||a.cross-b.cross||a.start-b.start);
  const layout=new Map();
  for(const run of runs)for(let along=run.start;along<run.end;along++){
   const ids=[0,1].map(side=>run.axis==='c'?(run.cross+side)*N+along:along*N+run.cross+side);
   if(ids.some(i=>layout.has(i)))continue;
   for(let side=0;side<2;side++)layout.set(ids[side],{axis:run.axis,side,partner:ids[1-side]});
  }
  // A two-by-two elbow is shared by both carriageways. Give it one corner
  // instead of letting the longest straight run draw through the other arm.
  const claimed=new Set();
  for(let r=0;r<N-1;r++)for(let c=0;c<N-1;c++){
   const ids=[r*N+c,r*N+c+1,(r+1)*N+c,(r+1)*N+c+1];
   if(ids.some(i=>!cells[i].owned||cells[i].terrain!=='road'||claimed.has(i)))continue;
   const pairs=[[[r-1,c],[r-1,c+1]],[[r,c+2],[r+1,c+2]],[[r+2,c],[r+2,c+1]],[[r,c-1],[r+1,c-1]]];
   const ports=[],branches=[];pairs.forEach((pair,d)=>{const roads=pair.map(([rr,cc])=>isRoad(rr,cc));if(roads.every(Boolean))ports.push(d);if(roads.some(Boolean))branches.push(d);});
   if(ports.length<2||ports.length===2&&(ports[0]+2)%4===ports[1])continue;
   const corner={r,c,ports,kind:ports.length===2&&branches.length===2?'bend':'junction'};
   for(const i of ids){claimed.add(i);layout.set(i,{...layout.get(i),corner});}
  }
  return layout;
 }
 // Sidewalks belong to the outside of the whole road, including concave
 // corners. Shared road edges stay open, even when two strips make four lanes.
 function roadSidewalks(cells,width=sidewalkWidth){
  const N=size(cells),bands=[],curbs=[],isRoad=(r,c)=>r>=0&&c>=0&&r<N&&c<N&&cells[r*N+c].owned&&cells[r*N+c].terrain==='road';
  for(let r=0;r<N;r++)for(let c=0;c<N;c++)if(isRoad(r,c)){
   const u=c*44,v=r*44,w=width,outside=[!isRoad(r-1,c),!isRoad(r,c+1),!isRoad(r+1,c),!isRoad(r,c-1)];
   const add=(x,y,ww,dd)=>bands.push({u:x,v:y,w:ww,d:dd});
   const line=(a,b)=>curbs.push([a,b]);
   if(outside[0]){add(u,v,44,w);line([u+(outside[3]?w:0),v+w],[u+44-(outside[1]?w:0),v+w]);}
   if(outside[1]){add(u+44-w,v,w,44);line([u+44-w,v+(outside[0]?w:0)],[u+44-w,v+44-(outside[2]?w:0)]);}
   if(outside[2]){add(u,v+44-w,44,w);line([u+(outside[3]?w:0),v+44-w],[u+44-(outside[1]?w:0),v+44-w]);}
   if(outside[3]){add(u,v,w,44);line([u+w,v+(outside[0]?w:0)],[u+w,v+44-(outside[2]?w:0)]);}
   for(const [a,b,dr,dc]of [[0,3,-1,-1],[0,1,-1,1],[2,1,1,1],[2,3,1,-1]])if(!outside[a]&&!outside[b]&&!isRoad(r+dr,c+dc)){
    const x=u+(dc>0?44-w:0),y=v+(dr>0?44-w:0),innerU=u+(dc>0?44-w:w),innerV=v+(dr>0?44-w:w);
    add(x,y,w,w);line([innerU,y],[innerU,y+w]);line([x,innerV],[x+w,innerV]);
   }
  }
  return {bands,curbs,width};
 }
 function upgradeOptions(index,level,cells){const N=size(cells),cell=cells[index];
  if(!cell?.building||cell.pending||level!==cell.building.level+1||level>3)return [];
  const current=cellsFor(index,cell.building),r=Math.floor(index/N),c=index%N,out=[];
  for(const [rows,cols]of level===2?[[1,2],[2,1]]:[[2,2]])for(let rr=r;rr>=r-rows+1;rr--)for(let cc=c;cc>=c-cols+1;cc--){
   if(rr<0||cc<0||rr+rows>N||cc+cols>N)continue;
   const ids=[];for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)ids.push((rr+y)*N+cc+x);
   if(current.every(i=>ids.includes(i))&&ids.every(i=>cells[i].owned&&cells[i].terrain===cell.terrain)&&road(ids,cells))out.push(ids);
  }return out;
 }
 function upgradePlots(index,level,cells){return upgradeOptions(index,level,cells).find(ids=>ids.every(i=>owner(i,cells)<0||owner(i,cells)===index))||null;}
 function mergePlots(index,other,cells){
  const a=cells[index],b=cells[other];
  if(!a||!b||a.pending||b.pending||!a.owned||!b.owned||a.terrain!==b.terrain)return null;
  if(![a,b].every(c=>c.building?.type==='residential'&&c.building.level===1))return null;
  if(cellsFor(index,a.building).length!==1||cellsFor(other,b.building).length!==1||!edge([index],cells).includes(other))return null;
  const ids=[index,other].sort((a,b)=>a-b);return road(ids,cells)?ids:null;
 }
 function valid(cells,depth=0){
  if(depth>8||!Array.isArray(cells)||![64,256,1024].includes(cells.length))return false;const N=size(cells);
  const used=new Set(),restores=[];
  for(let i=0;i<cells.length;i++){
   const cell=cells[i],b=cell.pending||cell.building;if(!b)continue;
   if(!cell.owned||['road','blank'].includes(cell.terrain))return false;
   for(const obj of [cell.building,cell.pending].filter(Boolean)){
    if(obj.variant!==undefined&&(!Number.isInteger(obj.variant)||obj.variant<0||obj.variant>3))return false;
    if(obj===cell.building&&(obj.replacement||obj.merge))return false;
    if(!['residential','commercial','industrial'].includes(obj.type)||!Number.isInteger(obj.level)||obj.level<1||obj.level>3)return false;
    if(obj===cell.building&&(!Number.isSafeInteger(obj.paidBricks)||obj.paidBricks<0)||obj===cell.pending&&(!Number.isSafeInteger(obj.cost)||obj.cost<0||typeof obj.upgrade!=='boolean'||typeof obj.clear!=='boolean'))return false;
    if(obj.plots!==undefined){
     const ids=obj.plots,vertical=obj.level===2&&Array.isArray(ids)&&ids.length===2&&Math.abs(ids[0]-ids[1])===N,cols=obj.level>1&&!vertical?2:1,rows=obj.level>2||vertical?2:1;
     if(!Array.isArray(ids)||ids.length!==cols*rows||new Set(ids).size!==ids.length||!ids.includes(i)||!ids.every(n=>Number.isInteger(n)&&n>=0&&n<cells.length&&cells[n].owned&&cells[n].terrain===cell.terrain))return false;
     const rr=Math.min(...ids.map(n=>Math.floor(n/N))),cc=Math.min(...ids.map(n=>n%N));
     if(cc+cols>N||rr+rows>N||!ids.every(n=>Math.floor(n/N)>=rr&&Math.floor(n/N)<rr+rows&&n%N>=cc&&n%N<cc+cols))return false;
    }
   }
   if(cell.pending?.upgrade&&(cell.pending.variant??0)!==(cell.building?.variant??0))return false;
   if(cell.pending?.upgrade&&(!cell.building||cell.pending.level!==cell.building.level+1||cell.pending.type!==cell.building.type||!cellsFor(i,cell.building).every(n=>cellsFor(i,cell.pending).includes(n))))return false;
   if(cell.pending&&!cell.pending.upgrade&&cell.building)return false;
   if(cell.pending?.merge){
    const m=cell.pending.merge,original=m.building;
    if(!cell.pending.upgrade||cell.pending.type!=='residential'||cell.pending.level!==2||cell.building?.level!==1||!Number.isInteger(m.index)||!edge([i],cells).includes(m.index)||!cellsFor(i,cell.pending).includes(m.index)||cells[m.index].building||cells[m.index].pending||original?.type!=='residential'||original.level!==1||!Number.isSafeInteger(original.paidBricks)||original.paidBricks<0||cellsFor(m.index,original).length!==1||cellsFor(m.index,original)[0]!==m.index)return false;
   }
   if(cell.pending?.replacement){
    // Existing replacement plans retain their original spending and refunds.
    const p=cell.pending,m=p.replacement,ids=cellsFor(i,p),costs=[40,{residential:40,commercial:55,industrial:65}[p.type]].map(base=>base*cell.building?.level);
    if(!p.upgrade||p.merge||depth>=8||!costs.includes(p.cost)||!Array.isArray(m.originals)||m.originals.length>4||new Set(m.originals.map(o=>o?.index)).size!==m.originals.length)return false;
    for(const o of m.originals){
     if(!o||!Number.isInteger(o.index)||o.index<0||o.index>=cells.length||o.index===i||!o.building&&!o.pending||cells[o.index].building||cells[o.index].pending||!reserved(o.index,o.pending||o.building).some(n=>ids.includes(n)))return false;
    }
    const refund=m.originals.reduce((sum,o)=>sum+refundable(o),0);
    if(!Number.isSafeInteger(refund)||refund<0||m.refund!==refund||m.charged!==Math.max(0,p.cost-refund)||m.surplus!==Math.max(0,refund-p.cost))return false;
    restores.push({index:i,originals:m.originals});
   }
   for(const n of reserved(i,b)){if(!Number.isInteger(n)||n<0||n>=cells.length||!cells[n].owned||used.has(n))return false;used.add(n);}
  }
  if(restores.length){const rollback=cells.map(c=>({...c}));for(const m of restores){rollback[m.index].pending=null;for(const o of m.originals){rollback[o.index].building=o.building;rollback[o.index].pending=o.pending;}}return valid(rollback,depth+1);}
  return true;
 }
 root.StudyCityRules={cellsFor,reserved,refundable,replacementDepth,roadFootprints,owner,edge,road,roadDirections,wideRoads,roadSidewalks,sidewalkWidth,upgradeOptions,upgradePlots,mergePlots,valid};
})(globalThis);
