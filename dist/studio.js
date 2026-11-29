'use strict';
const $ = selector => document.querySelector(selector);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const sample = document.createElement('canvas');
const sampler = sample.getContext('2d', {willReadFrequently:true});
const resting = document.createElement('canvas');
const ink = resting.getContext('2d');
const pointer = {x:0,y:0,active:false,strength:0};
let source = makeKnot();
let sampleMode = true;
let points = [], width = 0, height = 0, spacing = 6, frame = 0, lastTime = 0, uploadId = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let inkColor=$('input[name="ink"]:checked').value;
const motion=$('#motion');
motion.checked=!reducedMotion.matches;
let motionTime=0;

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
  // Shade the visible surface of the tube with one consistent light direction.
  const pixels=brush.createImageData(art.width,art.height);
  const depth=new Float32Array(art.width*art.height).fill(-Infinity);
  for(let n=0;n<slices.length;n+=3){
    const {x,y,z}=slices[n], radius=44+z*3;
    for(let py=Math.max(0,Math.floor(y-radius));py<=Math.min(art.height-1,y+radius);py++){
      const ny=(py-y)/radius;
      const half=radius*Math.sqrt(Math.max(0,1-ny*ny));
      for(let px=Math.max(0,Math.ceil(x-half));px<=Math.min(art.width-1,x+half);px++){
        const nx=(px-x)/radius;
        const nz=Math.sqrt(Math.max(0,1-nx*nx-ny*ny));
        const surface=z*148+nz*radius, cell=py*art.width+px;
        if(surface<=depth[cell])continue;
        depth[cell]=surface;
        const light=Math.max(0,-.42*nx-.62*ny+.66*nz);
        const value=255*(.07+.93*light);
        const i=cell*4;
        pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=value;
        pixels.data[i+3]=255;
      }
    }
  }
  brush.putImageData(pixels,0,0);
  return art;
}

function rebuild() {
  width=canvas.clientWidth; height=canvas.clientHeight;
  if (!width || !height) return;
  const ratio=Math.min(devicePixelRatio||1,2);
  canvas.width=Math.round(width*ratio); canvas.height=Math.round(height*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
  // The visible 1–100 scale spans 120% to 1000% of the reference grid density.
  const level=Number($('#detail').value);
  const densityPercent=120+(level-1)*(1000-120)/99;
  spacing=4.4*Math.sqrt(80/densityPercent);
  const columns=Math.max(1,Math.floor(width/spacing)), rows=Math.max(1,Math.floor(height/(spacing*1.65)));
  sample.width=columns; sample.height=rows;
  const scale=Math.min(width/source.width,height/source.height)*(sampleMode?.96:1);
  const w=source.width*scale/width*columns, h=source.height*scale/height*rows;
  sampler.imageSmoothingQuality='high';
  sampler.drawImage(source,(columns-w)/2,(rows-h)/2,w,h);
  const data=sampler.getImageData(0,0,columns,rows).data;
  const chars=Array.from($('#chars').value);
  const luminance=new Float32Array(columns*rows);
  for(let cell=0;cell<luminance.length;cell++) {
    const i=cell*4;
    luminance[cell]=(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)*data[i+3]/65025;
  }
  points=[];
  resting.width=canvas.width; resting.height=canvas.height;
  ink.setTransform(ratio,0,0,ratio,0,0);
  ink.fillStyle=inkColor; ink.font='600 '+spacing*1.84+'px monospace';
  ink.textAlign='center'; ink.textBaseline='middle';
  for(let y=0;y<rows && chars.length;y++) for(let x=0;x<columns;x++) {
    const i=y*columns+x, light=luminance[i];
    if(light<=.005) continue;
    const neighbors=(luminance[x>0?i-1:i]+luminance[x+1<columns?i+1:i]+
      luminance[y>0?i-columns:i]+luminance[y+1<rows?i+columns:i])/4;
    const tone=Math.max(0,Math.min(1,light+.5*(light-neighbors)));
    if(tone<.025) continue;
    const char=chars[Math.min(chars.length-1,Math.floor(tone*chars.length))];
    const px=(x+.5)*width/columns, py=(y+.5)*height/rows;
    points.push({x:px,y:py,char,tone});
    ink.globalAlpha=tone;
    ink.fillText(char,px,py,spacing*1.25);
  }
  ink.globalAlpha=1;
  ink.globalCompositeOperation='source-in'; ink.fillRect(0,0,width,height);
  ink.globalCompositeOperation='source-over';
  schedule();
}
function schedule(){if(!frame) frame=requestAnimationFrame(draw);}
function draw(time){
  frame=0;
  const dt=Math.min(50,time-lastTime); lastTime=time;
  const target=pointer.active?1:0;
  pointer.strength+=(target-pointer.strength)*(1-Math.exp(-Math.max(1,dt)/90));
  ctx.clearRect(0,0,width,height);
  if(motion.checked){
    motionTime+=dt*.001;
    // Move narrow columns of cached glyphs in a traveling wave.
    const scale=resting.width/width;
    const strip=Math.max(1,Math.round(spacing*5*scale));
    for(let x=0;x<resting.width;x+=strip){
      const band=Math.min(strip,resting.width-x);
      const phase=x/scale*.018-motionTime*1.65;
      const shift=spacing*(.52*Math.sin(phase)+.22*Math.sin(phase*.55+motionTime));
      ctx.drawImage(resting,x,0,band,resting.height,x/scale,shift,band/scale,height);
    }
  }else{
    ctx.drawImage(resting,0,0,width,height);
  }
  ctx.fillStyle=inkColor; ctx.font=ink.font;
  ctx.textAlign='center'; ctx.textBaseline='middle';
  const radius=Math.min(115,width*.24), phase=reducedMotion.matches?0:time*.004;
  if(pointer.strength>.002 || pointer.active){
    drawRipple(radius,phase);
  }
  if(viewer.open){
    const large=expanded.getContext('2d');
    large.clearRect(0,0,expanded.width,expanded.height);
    large.drawImage(canvas,0,0,expanded.width,expanded.height);
  }
  if(motion.checked || (pointer.active && !reducedMotion.matches) || Math.abs(target-pointer.strength)>.002) schedule();
}
function drawRipple(radius,phase){
  // Only redraw glyphs around the ripple. The rest of the image stays cached.
  ctx.save();
  ctx.beginPath(); ctx.arc(pointer.x,pointer.y,radius,0,Math.PI*2); ctx.clip();
  ctx.clearRect(pointer.x-radius,pointer.y-radius,2*radius,2*radius);
  for(const p of points){
    if(Math.abs(p.x-pointer.x)>radius+spacing*2 || Math.abs(p.y-pointer.y)>radius+spacing*2) continue;
    let x=p.x,y=p.y;
    const dx=x-pointer.x,dy=y-pointer.y,d=Math.hypot(dx,dy);
    if(d<radius && d>0 && pointer.strength>.002){
      const force=(1-d/radius)**2*(16+10*Math.sin(d*.085-phase))*pointer.strength;
      x+=dx/d*force; y+=dy/d*force;
    }
    ctx.globalAlpha=p.tone;
    ctx.fillText(p.char,x,y,spacing*1.25);
  }
  // Tint even multicolor font glyphs with the selected ink.
  ctx.globalAlpha=1;
  ctx.globalCompositeOperation='source-in'; ctx.fillRect(0,0,width,height); ctx.globalCompositeOperation='source-over';
  ctx.restore();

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
async function loadImage(file, saveToHistory=true){
  if(!file)return;
  const id=++uploadId, url=URL.createObjectURL(file), img=new Image();
  try{
    img.src=url; await img.decode(); if(id!==uploadId)return;
    source=img; sampleMode=false; $('figure').style.setProperty('--aspect',img.naturalWidth/img.naturalHeight); rebuild(); $('#source').textContent=file.name;
    $('#message').textContent='Image loaded. Choose another anytime.';
    if(saveToHistory) void rememberImage(file);
  }catch{if(id===uploadId)$('#message').textContent='Could not read this image. Try a PNG, JPEG, or WebP file.';}
  finally{URL.revokeObjectURL(url);}
}
$('#upload').onclick=()=>$('#file').click();
$('#file').onchange=e=>{loadImage(e.target.files[0]);e.target.value='';};
const stage=$('.stage');
stage.ondragover=e=>{e.preventDefault();stage.classList.add('drag');};
stage.ondragleave=()=>stage.classList.remove('drag');
stage.ondrop=e=>{e.preventDefault();stage.classList.remove('drag');loadImage(e.dataTransfer.files[0]);};
$('.palette').onchange=e=>{
  inkColor=e.target.value;
  $('#inkName').textContent=e.target.getAttribute('aria-label');
  rebuild();
};
motion.onchange=schedule;
reducedMotion.addEventListener('change',e=>{motion.checked=!e.matches;schedule();});
$('#chars').oninput=rebuild;
$('#detail').oninput=e=>{$('#density').textContent=e.target.value;rebuild();};
$('figure').style.setProperty('--aspect',source.width/source.height);

const viewer=$('#viewer'), viewport=$('#viewport'), expanded=$('#expanded');
let zoom=1, drag=null, nativeActive=false;
function sizeViewer(nextZoom=zoom) {
  if(!viewer.open) return;
  const oldRect=expanded.getBoundingClientRect(), bounds=viewport.getBoundingClientRect();
  const centerX=(bounds.left+viewport.clientWidth/2-oldRect.left)/Math.max(1,oldRect.width);
  const centerY=(bounds.top+viewport.clientHeight/2-oldRect.top)/Math.max(1,oldRect.height);
  zoom=Math.min(8,Math.max(1,nextZoom));
  const scale=Math.min(viewport.clientWidth/expanded.width,viewport.clientHeight/expanded.height)*zoom;
  expanded.style.width=expanded.width*scale+'px';
  expanded.style.height=expanded.height*scale+'px';
  expanded.style.marginTop=Math.max(0,(viewport.clientHeight-expanded.height*scale)/2)+'px';
  viewport.scrollLeft=centerX*expanded.clientWidth-viewport.clientWidth/2;
  viewport.scrollTop=centerY*expanded.clientHeight-viewport.clientHeight/2;
  $('#zoomLevel').textContent=Math.round(zoom*100)+'%';
  $('#smaller').disabled=zoom===1; $('#larger').disabled=zoom===8;
  viewport.classList.toggle('zoomed',zoom>1);
}
$('#expand').onclick=async()=>{
  release();
  expanded.width=resting.width; expanded.height=resting.height;
  expanded.getContext('2d').drawImage(resting,0,0);
  viewer.showModal(); sizeViewer(1);
  if(document.fullscreenEnabled && !document.fullscreenElement){
    try { await document.documentElement.requestFullscreen(); }
    catch { /* The dialog already fills the browser viewport. */ }
  }
};
$('#fit').onclick=()=>sizeViewer(1);
$('#larger').onclick=()=>sizeViewer(zoom*2);
$('#smaller').onclick=()=>sizeViewer(zoom/2);
$('#closeViewer').onclick=()=>viewer.close();
viewer.onclose=()=>{
  if(nativeActive && document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  nativeActive=false; drag=null; viewport.classList.remove('dragging');
  $('#expand').focus();
};
document.addEventListener('fullscreenchange',()=>{
  if(!viewer.open)return;
  if(nativeActive && !document.fullscreenElement)viewer.close();
  nativeActive=!!document.fullscreenElement;
});
viewport.onpointerdown=e=>{
  if(zoom===1 || e.pointerType!=='mouse' || e.button!==0)return;
  drag={x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
  viewport.setPointerCapture(e.pointerId);viewport.classList.add('dragging');
};
viewport.onpointermove=e=>{
  if(!drag)return;
  viewport.scrollTo(drag.left+drag.x-e.clientX,drag.top+drag.y-e.clientY);
};
viewport.onlostpointercapture=()=>{drag=null;viewport.classList.remove('dragging');};
new ResizeObserver(()=>sizeViewer()).observe(viewport);
new ResizeObserver(rebuild).observe(canvas);
rebuild();

