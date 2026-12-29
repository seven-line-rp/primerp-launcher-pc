// Rebuild the static San Andreas panoramas with node artwork/skyline.cjs.
const fs = require('node:fs');
const path = require('node:path');
let seed;
const rand = n => ((seed = (Math.imul(seed,1664525) + 1013904223) >>> 0) / 4294967296) * n;
const int = n => Math.floor(rand(n));
const n = v => Math.round(v*10)/10;
const repeat = (count, draw) => Array.from({length:count}, (_,i) => draw(i)).join('');
const rect = (x,y,w,h,fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const dot = (x,y,r,fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const line = (d,fill) => `<path d="${d}" fill="${fill}"/>`;

function palmLeaves() {
  let leaves = '';
  for(let i=0;i<17;i++){
    const side = i%2 ? 1 : -1;
    const angle = -74+Math.floor(i/2)*18+int(14);
    const length = 48+int(39);
    const bend = 30+int(47);
    const pt = (t,dy=0,dx=0)=>n(t*length+dx)+' '+n(bend*t*t-26*t+dy);
    leaves += `<g transform="scale(${side} 1) rotate(${angle})">`+
      line('M0 0 Q'+pt(.5,-7)+' '+pt(1)+' Q'+pt(.5,-1)+' 0 0','currentColor');
    for(let j=1;j<=23;j++){
      const t=j/24, height= (10+rand(14))*(1-t*t);
      leaves+=line('M'+pt(t,-1)+' q5 4 '+n(height*.55)+' '+n(height)+' L'+pt(t+.066,-1),'currentColor');
    }
    leaves+='</g>';
  }
  return leaves;
}
function palm(x,y,s,lean,color) {
  const h=480-y;
  return `<g transform="translate(${x} ${y})" color="${color}">`+
    line(`M${lean-12*s} ${h} Q${lean*.24-6*s} ${h*.52} ${-4*s} 0 l${8*s} 0 Q${lean*.24+7*s} ${h*.52} ${lean+12*s} ${h}`,color)+
    `<use href="#fronds" transform="scale(${s}) rotate(${int(28)-14})"/></g>`;
}
// Two neutral, tile-free planes for the startup parallax.
seed=172;
function save(name,art) {
  fs.writeFileSync(path.join(__dirname,'../app/assets',name+'.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 480" preserveAspectRatio="none">'+art+'</svg>');
}
function block(x,y,w,shade,step=0) {
  let lights='';
  for(let j=y+8; j<439; j+=6) {
    if(int(4)!==1) continue;
    for(let i=x+4;i<x+w-3;i+=5) if(!int(4)) lights+='M'+i+' '+j+'h3';
  }
  return rect(x,y,w,480-y,shade)+rect(x+w*.7,y,w*.3,480-y,'#0002')+
    rect(x+3,y-step,w*.46,step,shade)+'<path d="'+lights+'" stroke="#303030" stroke-width="1.6"/>';
}
let city=line('M0 480 '+repeat(129,i=>'L'+i*10+' '+Math.round(325+22*Math.sin(i/8)+15*Math.sin(i/4)+rand(8)))+'V480Z','#1a1a1a');
city+=repeat(70,()=>block(int(1280),330+int(74),14+int(40),'#171717',int(8)));
for (const [x,y,w,top] of [
  [16,274,62,4],[119,211,55,7],[190,296,22,9],[233,246,41,6],[277,208,37,8],[327,294,31,5],
  [365,312,51,5],[717,313,28,12],[775,298,48,8],[833,250,39,4],[860,190,43,9],
  [898,239,34,8],[939,151,53,0],[999,205,36,7],[1057,249,43,4],[1152,201,49,7],[1210,267,49,5]
]) city+=block(x,y,w,'#131313',top);
city+=line('M939 151h4v-21h5v-12h5v-7h25v7h5v12h5v21h4v14h-53Z','#131313')+
  rect(951,117,29,2,'#262626')+rect(966,91,1,22,'#111')+rect(887,160,1,32,'#111')+
  rect(290,180,1,27,'#111')+rect(101,253,26,125,'#141414');
city+=repeat(55,()=>block(int(1280),357+int(77),20+int(69),'#121212',int(7)));
save('downtown',city);
let street='<defs><g id="fronds">'+palmLeaves()+'</g></defs>';
const ink='#0e0e0e';
street+=line('M0 480V415'+repeat(85,i=>' H'+(i*16)+' V'+(409+int(45)))+'V480Z',ink);
street+='<g stroke="#111" fill="none"><path d="M-20 177Q120 308 294 322 Q448 379 572 378 M-20 190Q127 318 294 329 Q455 388 572 382"/><path stroke-width="4" d="M294 309V465M276 321H310M571 368V439"/></g>';
for(const p of [[53,221,.75,2],[155,95,1.12,-36],[223,244,.65,-10],[363,330,.35,5],[401,357,.24,-3],[487,363,.31,-7],[635,372,.24,1],[763,343,.29,5],[1087,268,.51,9],[1162,179,.91,38],[1227,308,.6,-4]]) street+=palm(...p,ink);
save('boulevard',street);
