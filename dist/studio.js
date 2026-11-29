'use strict';
const $ = selector => document.querySelector(selector);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const sample = document.createElement('canvas');
const sampler = sample.getContext('2d', {willReadFrequently:true});
const pointer = {x:0,y:0,active:false,strength:0};
let source = makeKnot();
let sampleMode = true;
let points = [], width = 0, height = 0, spacing = 6, frame = 0, lastTime = 0, uploadId = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function makeKnot() {
  const art = document.createElement('canvas');
  art.width = 800; art.height = 650;
  const brush = art.getContext('2d');
  const slices = [];
  for (let i=0;i<1500;i++) {
    const t=i*Math.PI*2/1500;
    const radial=1.46+.64*Math.cos(3*t);
    const x=radial*Math.cos(2*t), y=radial*Math.sin(2*t), z=.84*Math.sin(3*t);
    slices.push({x:400+148*(x*.96-y*.27),y:325+148*((y*.96+x*.27)*.78-z*.63),z:(y*.96+x*.27)*.63+z*.78});
  }
  slices.sort((a,b)=>a.z-b.z);
  for(const slice of slices) {
    const {x,y,z}=slice, r=44+z*3;
    const shade=brush.createRadialGradient(x-r*.32,y-r*.42,1,x,y,r);
    shade.addColorStop(0,'white'); shade.addColorStop(.52,'#ccc'); shade.addColorStop(.88,'#555'); shade.addColorStop(1,'#222');
    brush.fillStyle=shade; brush.beginPath(); brush.arc(x,y,r,0,2*Math.PI); brush.fill();
  }
  return art;
}

function rebuild() {
  width=canvas.clientWidth; height=canvas.clientHeight;
  if (!width || !height) return;
  const ratio=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.round(width*ratio); canvas.height=Math.round(height*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  spacing=10.4-Number($('#detail').value)*.075;
  const columns=Math.max(1,Math.floor(width/spacing)), rows=Math.max(1,Math.floor(height/(spacing*1.37)));
  sample.width=columns; sample.height=rows;
  const scale=Math.min(width/source.width,height/source.height)*(sampleMode?.88:.9);
  const w=source.width*scale/width*columns, h=source.height*scale/height*rows;
  sampler.drawImage(source,(columns-w)/2,(rows-h)/2,w,h);
  const data=sampler.getImageData(0,0,columns,rows).data;
  const chars=Array.from($('#chars').value);
  points=[];
  for(let y=0;y<rows && chars.length;y++) for(let x=0;x<columns;x++) {
    const i=(y*columns+x)*4;
    const light=(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)*data[i+3]/65025;
    const seed=Math.sin(x*127.1+y*311.7)*43758.5453;
    if(light<=.008 || seed-Math.floor(seed)>=Math.pow(light,.83)) continue;
    const index=Math.min(chars.length-1,Math.floor(light*chars.length));
    points.push({x:(x+.5)*width/columns,y:(y+.5)*height/rows,char:chars[index]});
  }
  schedule();
}
function schedule(){if(!frame) frame=requestAnimationFrame(draw);}
function draw(time){
  frame=0;
  const dt=Math.min(50,time-lastTime); lastTime=time;
  const target=pointer.active?1:0;
  pointer.strength+=(target-pointer.strength)*(1-Math.exp(-Math.max(1,dt)/90));
  ctx.clearRect(0,0,width,height); ctx.fillStyle='#fff'; ctx.font=spacing*1.42+'px monospace';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  const radius=Math.min(115,width*.24), phase=reducedMotion.matches?0:time*.004;
  for(const p of points){
    let x=p.x,y=p.y;
    const dx=x-pointer.x,dy=y-pointer.y,d=Math.hypot(dx,dy);
    if(d<radius && d>0 && pointer.strength>.002){
      const force=(1-d/radius)**2*(16+10*Math.sin(d*.085-phase))*pointer.strength;
      x+=dx/d*force; y+=dy/d*force;
    }
    ctx.fillText(p.char,x,y,spacing*1.25);
  }
  // Tint even multicolor font glyphs with the same white ink.
  ctx.globalCompositeOperation='source-in'; ctx.fillRect(0,0,width,height); ctx.globalCompositeOperation='source-over';
  if((pointer.active && !reducedMotion.matches)||Math.abs(target-pointer.strength)>.002) schedule();
}
function aim(e){
  const rect=canvas.getBoundingClientRect();
  pointer.x=e.clientX-rect.left;pointer.y=e.clientY-rect.top;pointer.active=true;schedule();
}
function release(){pointer.active=false;schedule();}
canvas.onpointermove=canvas.onpointerdown=aim;
canvas.onpointerleave=canvas.onpointercancel=canvas.onblur=release;
canvas.onpointerup=e=>{if(e.pointerType!=='mouse')release();};
canvas.onkeydown=e=>{
  const offsets={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]};
  if(!offsets[e.key])return;
  e.preventDefault();
  if(!pointer.active){pointer.x=width/2;pointer.y=height/2;}
  pointer.x=Math.max(0,Math.min(width,pointer.x+offsets[e.key][0]));
  pointer.y=Math.max(0,Math.min(height,pointer.y+offsets[e.key][1]));pointer.active=true;schedule();
};
async function loadImage(file){
  if(!file)return;
  const id=++uploadId, url=URL.createObjectURL(file), img=new Image();
  try{
    img.src=url; await img.decode(); if(id!==uploadId)return;
    source=img; sampleMode=false; rebuild(); $('#source').textContent=file.name;
    $('#message').textContent='Image loaded. Choose another anytime.';
  }catch{if(id===uploadId)$('#message').textContent='Could not read this image. Try a PNG, JPEG, or WebP file.';}
  finally{URL.revokeObjectURL(url);}
}
$('#upload').onclick=()=>$('#file').click();
$('#file').onchange=e=>{loadImage(e.target.files[0]);e.target.value='';};
const stage=$('.stage');
stage.ondragover=e=>{e.preventDefault();stage.classList.add('drag');};
stage.ondragleave=()=>stage.classList.remove('drag');
stage.ondrop=e=>{e.preventDefault();stage.classList.remove('drag');loadImage(e.dataTransfer.files[0]);};
$('#chars').oninput=rebuild;
$('#detail').oninput=e=>{$('#density').textContent=e.target.value+'%';rebuild();};
new ResizeObserver(rebuild).observe(canvas);
rebuild();

