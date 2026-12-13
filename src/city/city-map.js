/* Fixed, balanced landscape; previous layouts remain available to validate saves. */
(function(root){
const plotCost=20;
const legacyRows=["fffffffffwwgwwww","fffffffffwwgwwww","ffffffffgwwgwwww","ffffffffggwwgwww","fffffffgggwwgwww","ffffffggggwwggww","fffffggggwwgggww","ffffgggggwwgggww","fffgggggggwwggww","fffgggggggwwggww","ffgggggggggwwgww","ffggggggggggwwww","ffffggggggggwwww","fffffggggggggwww","ffffffggggggwwww","ffffffggggggwwww"],size=32,start=527,names={g:'grass',f:'forest',w:'water'};
const expandedRows=Array.from({length:size},(_,r)=>Array.from({length:size},(_,c)=>{
 const y=r-8,x=c-8;if(y>=0&&y<16&&x>=0&&x<16)return legacyRows[y][x];
 const edge=Math.max(0,Math.min(15,y)),distance=y<0?y:y>15?y-15:0;
 const shift=Math.round(Math.sin(distance/4)*2);
 return legacyRows[edge][Math.max(0,Math.min(15,x-shift))];
}).join(''));
const balancedRows=["ffffffffffffffgggggggwwwwwwwwwww","ffffffffffffffggggggggwwwwwwwwww","fffffffffffffffgggggggwwwwwwwwww","fffffffffffffffgggggggwwwwwwwwww","ffffffffffffffggggggggwwwwwwwwww","ffffggffffffffggggggggwwwwwwwwww","ffffggffffffffggggggggwwwwwwwwww","ffffggffffffffggggggggwwwwwwwwww","ffffffffffffffgggggggwwwwwwwwwww","fffffffffffffggggggggwwwwwwwwwww","fffffffffffffgggggggwwwwwwwwwwww","ffffffffffffggggggggwwwwwwwwwwww","ffffffffffggggggggggwwwwwwwwwwww","fffffffgggggggggggggwwwwwwwwwwww","ffffffgggggggggggggwwwwwwwgwwwww","fffffggggggggggggggwwwwwgggggwww","fffffggggggggggggggwwwwwgggggwww","fffffggggggfggggggwwwwwgggggggww","fffffgggggfffgggggwwwwwgggggggww","ffffgggggggfggggggwwwwwgggggggww","ffffgggggggggggggwwwwwwwgggggwww","ffffgggggggfgggggwwwwwwwgggggwww","fffffgggggffgfffgwwwwwwwwwgwwwww","ffffffgggggggfffgwwwwwwwwwwwwwww","ffffffgggggggfffggwwwwwwwwwwwwww","fffffffgggggggggggwwwwwwwwwwwwww","fffffffffggggggggggwwwwwwwwwwwww","ffffffffffffggggfffgwwwwwwwwwwww","fffffffffffffgggffffgwwwwwwwwwww","fffffffffffffgggffffggwwwwwwwwww","ffffffffffffggggffffgggwwwwwwwww","fffffffffffggggggggggggwwwwwwwww"];
const previousRows=["fffffffffffffffgggggggggwwwwwwww","ffffffffffffffffggggggggwwwwwwww","ffffffffffffffffgggggggggwwwwwww","ffffffffffffffffgggggggggwwwwwww","ffffffffffffffffgggggggggwwwwwww","fffgggfffffffffggggggggggwwwwwww","fffgggfffffffffggggggggggwwwwwww","fffgggfffffffffgggggggggwwwwwwww","fffffffffffffffgggggggggwwwwwwww","fffffffffffffffggggggggwwwwwwwww","ffffffffffffffgggggggggwwwwwwwww","ffffffffffffffgggggggggwwwwwwwww","fffffffffffgggggggggggwwwwwwwwww","ffffffffggggggggggggggwwwwwwwwww","fffffffgggggggggggggggwwwwgwwwww","ffffffggggggggggggggggwwgggggwww","ffffffgggggggggggggggwwwgggggwww","fffffggggggfgggggggggwwgggggggww","fffffgggggfffgggggggwwwgggggggww","fffffggggggfggggggggwwwgggggggww","fffffggggggggfggggggwwwwgggggwww","fffffgggggffggggggggwwwwgggggwww","fffffgggggffgfffggggwwwwwwgwwwww","ffffffgggffggfffggggwwwwwwwwwwww","fffffffggggggfffggggwwwwwwwwwwww","ffffffffgggggggggggggwwwwwwwwwww","ffffffffffggggggggggggwwwwwwwwww","ffffffffffffffffffffgggwwwwwwwww","ffffffffffffffffffffggggwwwwwwww","ffffffffffffffgfffffggggwwwwwwww","fffffffffffffgggffffgggggwwwwwww","fffffffffffffggggffgggggggwwwwww"];
// Remove the offshore island while keeping the mainland coastline unchanged.
const islandFreeRows=previousRows.map((row,r)=>r>=14&&r<=22?row.slice(0,23)+row.slice(23).replace(/g/g,'w'):row);
// Clear the four woodland pockets in the city centre; outer forest stays intact.
const rows=islandFreeRows.map((row,r)=>r>=17&&r<=24?row.slice(0,9)+row.slice(9,16).replace(/f/g,'g')+row.slice(16):row);
const terrain=i=>names[rows[Math.floor(i/size)]?.[i%size]];
function metadata(length){return length===64?{size:8,start:27,version:0}:length===256?{size:16,start:135,version:1}:length===1024?{size,start,version:6}:null;}
function terrainFor(i,length=size*size,version=6){return length===256?names[legacyRows[Math.floor(i/16)]?.[i%16]]:length===1024&&version===5?names[islandFreeRows[Math.floor(i/size)]?.[i%size]]:length===1024&&version===4?names[previousRows[Math.floor(i/size)]?.[i%size]]:length===1024&&version===3?names[balancedRows[Math.floor(i/size)]?.[i%size]]:length===1024&&version===2?names[expandedRows[Math.floor(i/size)]?.[i%size]]:terrain(i);}
function validMap(saved){if(saved?.planVersion!==undefined&&saved.planVersion!==1)return false;const m=metadata(saved?.cells?.length);return !!m&&(m.version===0||saved.mapSize===m.size&&(saved.mapVersion===m.version||saved.cells.length===1024&&[2,3,4,5].includes(saved.mapVersion))&&saved.startPlot===m.start);}
function validOrigin(saved){const m=metadata(saved?.cells?.length);return !!m&&(saved.cells[m.start]?.owned||saved.cells.length===size*size&&saved.cells.every(c=>c&&!c.owned&&!c.building&&!c.pending&&c.terrain!=='road'));}
function fresh(){return {planVersion:1,mapVersion:6,mapSize:size,startPlot:start,bricks:plotCost,infiniteBricks:false,blocks:0,cells:Array.from({length:size*size},(_,i)=>({r:Math.floor(i/size),c:i%size,terrain:terrain(i),owned:i===start,building:null,pending:null}))};}
function rebalance(next,fromVersion=null){
 const fixed=new Set();
 next.cells.forEach((c,i)=>{if(c.terrain==='road')fixed.add(i);for(const b of [c.building,c.pending,c.pending?.merge?.building].filter(Boolean))for(const plot of root.StudyCityRules?.reserved(i,b)||b.plots||[i])fixed.add(plot);});
 next.cells.forEach((c,i)=>{if(!fixed.has(i)&&(fromVersion===null||c.terrain===terrainFor(i,size*size,fromVersion)&&c.terrain!==terrain(i)))c.terrain=terrain(i)});next.mapVersion=6;return next;
}
function migrate(saved){
if(saved.cells.length===size*size){const next=JSON.parse(JSON.stringify(saved));for(const key of ['maxLevel','cityPoints','projectedPoints','points'])delete next[key];next.planVersion=1;return [2,3].includes(saved.mapVersion)?rebalance(next):[4,5].includes(saved.mapVersion)?rebalance(next,saved.mapVersion):next;}
const old=metadata(saved.cells.length);if(!old)throw Error('Unknown map size');
const next=fresh();next.cells.forEach(c=>{c.owned=false});Object.assign(next,{bricks:saved.bricks,infiniteBricks:saved.infiniteBricks,blocks:saved.blocks,roadHintSeen:saved.roadHintSeen===true,planHintSeen:saved.planHintSeen===true});
const rOffset=old.size===8?13:8,cOffset=old.size===8?12:8;
const index=i=>(Math.floor(i/old.size)+rOffset)*size+i%old.size+cOffset;
for(let i=0;i<saved.cells.length;i++){const cell=saved.cells[i];if(!cell.owned)continue;const copy=JSON.parse(JSON.stringify(cell));copy.r+=rOffset;copy.c+=cOffset;if(copy.terrain==='blank')copy.terrain=terrain(index(i));
function remap(b){if(!b)return;if(b.plots)b.plots=b.plots.map(index);if(b.merge){b.merge.index=index(b.merge.index);remap(b.merge.building)}for(const o of b.replacement?.originals||[]){o.index=index(o.index);remap(o.building);remap(o.pending)}}
for(const b of [copy.building,copy.pending])remap(b);
next.cells[index(i)]=copy;}
return rebalance(next);}
root.StudyCityMap={plotCost,rows,legacyRows,expandedRows,balancedRows,size,start,terrain,terrainFor,metadata,validMap,validOrigin,fresh,migrate};
})(globalThis);
