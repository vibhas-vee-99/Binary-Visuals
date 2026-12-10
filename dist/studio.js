'use strict';
const $ = selector => document.querySelector(selector);
const canvas = $('.stage > canvas');
const ctx = canvas.getContext('2d');
const sample = document.createElement('canvas');
const sampler = sample.getContext('2d', {willReadFrequently:true});
const resting = document.createElement('canvas');
const ink = resting.getContext('2d');
const motionMask=document.createElement('canvas');
const maskInk=motionMask.getContext('2d');
const pointer = {x:0, y:0, active:false};
let source = null;
let sampleMode = true;
let originalImage=false;
let points = [], width = 0, height = 0, spacing = 6, frame = 0, lastTime = 0, uploadId = 0;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let motionPaused = false;

let inkColor=$('input[name="ink"]:checked').value;
const motion=$('#motion');
const artMotion=$('#artMotion');
motion.checked=!reducedMotion.matches;
let motionTime=0;


function resizeBitmap(bitmap,w,h) {
  if(bitmap.width!==w) bitmap.width=w;
  if(bitmap.height!==h) bitmap.height=h;
}
// Lift binary midtones without turning the black background gray.
const previewTones=Float32Array.from({length:256},(_,i)=>Math.pow(i/255,.82));
let luminance=new Float32Array(0);
let texturedPhoto = null;
let recording = null;
let recordingSource = null;
function rebuild() {
  $('main').classList.toggle('welcome',sampleMode);
  $('.preview-tools .caption').textContent=sampleMode?'ASCII SLIDESHOW':'LIVE PREVIEW';
  const uploadedVideo = source instanceof HTMLVideoElement && !source.srcObject;
  $('#recordWebm').hidden = sampleMode || uploadedVideo;
  if (recording && (source !== recordingSource || sampleMode) && recording.state === 'recording') recording.stop();
  if(sampleMode)return;
  const isVideo=source instanceof HTMLVideoElement;
  if(isVideo && source.readyState<2) return;
  width=canvas.clientWidth; height=canvas.clientHeight;
  if (!width || !height) return;
  const edge=isVideo ? 1080 : 0;
  const srcW=isVideo?source.videoWidth:source.width, srcH=isVideo?source.videoHeight:source.height;
  const touchPreview=!isVideo && matchMedia("(pointer: coarse)").matches;
  const displayScale=Math.min(1,Math.max(width/srcW,height/srcH)*Math.min(devicePixelRatio,2),4096/Math.max(srcW,srcH));
  const defaultScale=touchPreview ? displayScale : 1;
  const liveScale=edge===0 ? defaultScale : Math.min(edge*16/9/Math.max(srcW,srcH),edge/Math.min(srcW,srcH));
  // The visible 1–100 scale spans 120% to 1000% of the reference grid density.
  const level=Number($('#detail').value);
  const densityPercent=120+(level-1)*(1000-120)/99;
  spacing=4.4*Math.sqrt(80/densityPercent);
  // Bound per-frame glyph work so decoding and the player's clock can keep up.
  if(isVideo) spacing=Math.max(spacing,Math.sqrt(width*height/(1.65*24000)));
  spacing*=1+5*Number($('#textSize').value)/100;
  const columns=Math.max(1,Math.floor(width/spacing)), rows=Math.max(1,Math.floor(height/(spacing*1.65)));
  resizeBitmap(sample,columns,rows);
  sampler.clearRect(0,0,columns,rows);
  sampler.imageSmoothingQuality='high';
  sampler.drawImage(source,...asciiMapping.fit(srcW/srcH,width/height,columns,rows));
  const data=sampler.getImageData(0,0,columns,rows).data;
  const {chars,ramp}=asciiMapping.palette($('#chars').value);
  const brightness=Number($('#brightness').value) * 0.08;
  if(luminance.length!==columns*rows)luminance=new Float32Array(columns*rows);
  for(let cell=0;cell<luminance.length;cell++) {
    const i=cell*4;
    luminance[cell]=(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)*data[i+3]/65025;
  }
  const gamma = Number($('#gamma').value);
  const invert = $('#invertLuma').checked;
  const depth = Number($('#textureDepth').value) / 100;
  if (gamma !== 1 || invert || depth) {
    luminance = asciiEffects.transform(luminance, columns, rows, gamma, invert, depth);
    if (invert || depth) {
      for (let i=0; i<luminance.length; i++) if (!data[i*4+3]) luminance[i]=0;
    }
  }
  texturedPhoto = null;
  if (!isVideo && depth) {
    texturedPhoto = document.createElement('canvas');
    const scale = Math.min(1, 1920 / Math.max(srcW, srcH));
    texturedPhoto.width = Math.round(srcW * scale);
    texturedPhoto.height = Math.round(srcH * scale);
    const photo = texturedPhoto.getContext('2d');
    photo.drawImage(source, 0, 0, texturedPhoto.width, texturedPhoto.height);
    const image = photo.getImageData(0, 0, texturedPhoto.width, texturedPhoto.height);
    const light = new Float32Array(image.data.length / 4);
    for (let i=0;i<light.length;i++) light[i]=(.2126*image.data[i*4]+.7152*image.data[i*4+1]+.0722*image.data[i*4+2])/255;
    const relief = asciiEffects.transform(light, texturedPhoto.width, texturedPhoto.height, 1, false, depth);
    for (let i=0;i<light.length;i++) {
      const gain = light[i] > 0 ? relief[i]/light[i] : 1;
      for (let c=0;c<3;c++) image.data[i*4+c] *= gain;
    }
    photo.putImageData(image,0,0);
  }
  let pointCount=0;
  const paintInline=!isVideo || !viewer.open || !!recording;
  resizeBitmap(resting,Math.max(1,Math.round(srcW*liveScale)),Math.max(1,Math.round(srcH*liveScale)));
  ink.setTransform(resting.width/width,0,0,resting.height/height,0,0);
  if(paintInline)ink.clearRect(0,0,width,height);
  ink.fillStyle=inkColor; ink.font='600 '+spacing*1.62+'px monospace';
  ink.textAlign='center'; ink.textBaseline='middle';
  const videoRain = isVideo && motion.checked && artMotion.value==='rain';
  const animateVideo = isVideo && motion.checked;
  const vertical=artMotion.value!=='horizontal';
  for(let y=isVideo && vertical?-1:0;y<rows && chars.length;y++) {
   for(let x=isVideo && !vertical?-1:0;x<columns;x++) {
    const col=Math.max(0,x), row=Math.max(0,y), i=row*columns+col;
    const travel=animateVideo ? asciiEffects.travel(artMotion.value,x,y,source.currentTime) : 0;
    const steps=Math.floor(travel), fraction=travel-steps;
    const next=vertical ? Math.min(rows-1,row+1)*columns+col : row*columns+Math.min(columns-1,col+1);
    const light=luminance[i]+(luminance[next]-luminance[i])*fraction;
    const neighbors=(luminance[col>0?i-1:i]+luminance[col+1<columns?i+1:i]+
      luminance[row>0?i-columns:i]+luminance[row+1<rows?i+columns:i])/4;
    const sharpened=Math.max(0,Math.min(1,light+.5*(light-neighbors)));
    if(sharpened<.025) continue;
    const tone=Math.min(1,previewTones[Math.round(sharpened*255)]*brightness);
    const seed=Math.imul(x-(vertical?0:steps),73856093)^Math.imul(y-(vertical?steps:0),19349663);
    const char=animateVideo ? chars[((seed^(seed>>>13))>>>0)%chars.length] : chars[ramp[Math.round(tone*255)]];
    const px=(x+.5+(vertical?0:fraction))*width/columns, py=(y+.5+(vertical?fraction:0))*height/rows;
    const color=inkColor==='source'?sourceInk(data,i*4):inkColor;
    const opacity = videoRain ? tone * asciiEffects.rain(col,y,rows,source.currentTime) : tone;
    const point=points[pointCount] || (points[pointCount]={});
    pointCount++;
    point.x=px;point.y=py;point.char=char;point.tone=opacity;point.color=color;
    if(!paintInline)continue;
    ink.fillStyle=color;
    ink.globalAlpha=opacity;
    ink.fillText(char,px,py,spacing*1.25);
   }
  }
  points.length=pointCount;
  ink.globalAlpha=1;
  if(paintInline && inkColor!=='source' && /[^\x00-\x7F]/.test(chars.join(''))){ink.globalCompositeOperation='source-in'; ink.fillRect(0,0,width,height);}
  ink.globalCompositeOperation='source-over';
  schedule();
}
function schedule(){if(!frame) frame=requestAnimationFrame(draw);}
function draw(time){
  frame=0;
  if(sampleMode)return;
  const dt=Math.min(50,time-lastTime); lastTime=time;
  if(viewer.open && source instanceof HTMLVideoElement && !recording){
    drawViewer();
    scheduleLens();
    return;
  }
  // Resize the visible surface only when the replacement artwork is ready to paint.
  resizeBitmap(canvas,resting.width,resting.height);
  ctx.setTransform(resting.width/width,0,0,resting.height/height,0,0);
  ctx.clearRect(0,0,width,height);
  if(originalImage){
    ctx.drawImage(texturedPhoto || source,0,0,width,height);
    if(viewer.open)drawViewer();
    scheduleLens();
    return;
  }
  const moving = motion.checked && !(source instanceof HTMLVideoElement);
  if(moving){
    motionTime+=dt*.001;
    // Shift cached rows/columns; never rasterize every photo glyph per frame.
    const vertical=artMotion.value!=='horizontal';
    const count=vertical?sample.width:sample.height;
    const cellW=width/sample.width, cellH=height/sample.height;
    for(let band=0;band<count;band++){
      const travel=asciiEffects.travel(artMotion.value,vertical?band:0,vertical?0:band,motionTime);
      const fraction=travel-Math.floor(travel);
      if(vertical){
        const sx=band*resting.width/count, sw=resting.width/count;
        ctx.drawImage(resting,sx,0,sw,resting.height,band*cellW,fraction*cellH,cellW,height);
      }else{
        const sy=band*resting.height/count, sh=resting.height/count;
        ctx.drawImage(resting,0,sy,resting.width,sh,fraction*cellW,band*cellH,width,cellH);
      }
    }
    if(artMotion.value==='rain'){
      resizeBitmap(motionMask,sample.width,33);
      maskInk.clearRect(0,0,motionMask.width,motionMask.height);
      for(let x=0;x<sample.width;x++){
        for(let stop=0;stop<33;stop++){
          maskInk.fillStyle=`rgba(0,0,0,${asciiEffects.rain(x,stop/32*sample.height,sample.height,motionTime)})`;
          maskInk.fillRect(x,stop,1,1);
        }
      }
      ctx.save();ctx.globalCompositeOperation='destination-in';
      ctx.drawImage(motionMask,0,0,width,height);
      ctx.restore();
    }
  }else{
    ctx.drawImage(resting,0,0,width,height);
  }
  if(viewer.open) drawViewer();
  scheduleLens();
  if(moving) schedule();
}

// Magnify a small crop of the finished frame without repainting its glyphs.
const hoverLens = document.createElement('canvas');
hoverLens.className = 'art-hover-lens';
hoverLens.setAttribute('aria-hidden','true');
hoverLens.hidden = true;
const lensInk = hoverLens.getContext('2d');
let hoverFrame = 0;
function scheduleLens() {
  if(pointer.active && !hoverFrame) hoverFrame = requestAnimationFrame(paintArtLens);
}
function paintArtLens() {
  hoverFrame = 0;
  if(!pointer.active || sampleMode) return release();
  const bitmap = viewer.open ? detailCanvas : canvas;
  const rect = bitmap.getBoundingClientRect();
  const x = pointer.x - rect.left, y = pointer.y - rect.top;
  if(x < 0 || y < 0 || x >= rect.width || y >= rect.height) return release();
  const diameter = Math.min(108, rect.width, rect.height);
  const pixels = Math.max(1, Math.round(diameter * Math.min(devicePixelRatio || 1, 2)));
  resizeBitmap(hoverLens, pixels, pixels);
  const crop = diameter / 1.8;
  const sx = bitmap.width / rect.width, sy = bitmap.height / rect.height;
  lensInk.fillStyle = '#090909';
  lensInk.fillRect(0, 0, pixels, pixels);
  lensInk.drawImage(bitmap, (x-crop/2)*sx, (y-crop/2)*sy, crop*sx, crop*sy, 0, 0, pixels, pixels);
  const parent = bitmap.parentElement;
  if(hoverLens.parentElement !== parent) parent.append(hoverLens);
  const bounds = parent.getBoundingClientRect();
  hoverLens.style.width = hoverLens.style.height = diameter+'px';
  hoverLens.style.transform = 'translate('+ (pointer.x-bounds.left-parent.clientLeft-diameter/2)+'px,'+
    (pointer.y-bounds.top-parent.clientTop-diameter/2)+'px)';
  hoverLens.hidden = false;
}
function aim(e){
  if(drag || sampleMode)return;
  pointer.x=e.clientX; pointer.y=e.clientY;
  pointer.active=true; scheduleLens();
}
function release(){pointer.active=false; hoverLens.hidden=true;}
canvas.onpointermove=canvas.onpointerdown=aim;
canvas.onpointerleave=canvas.onpointercancel=canvas.onblur=release;
canvas.onpointerup=e=>{if(e.pointerType!=='mouse')release();};
canvas.onkeydown=e=>{
  const offsets={ArrowLeft:[-20,0],ArrowRight:[20,0],ArrowUp:[0,-20],ArrowDown:[0,20]};
  if(!offsets[e.key])return;
  e.preventDefault();
  const rect=canvas.getBoundingClientRect();
  if(!pointer.active){pointer.x=rect.left+rect.width/2;pointer.y=rect.top+rect.height/2;}
  pointer.x=Math.max(rect.left,Math.min(rect.right-1,pointer.x+offsets[e.key][0]));
  pointer.y=Math.max(rect.top,Math.min(rect.bottom-1,pointer.y+offsets[e.key][1]));
  pointer.active=true;scheduleLens();
};
async function loadImage(file){
  if(!file)return;
  const id=++uploadId, url=URL.createObjectURL(file), img=new Image();
  try{
    $('#message').textContent='Opening photo…';
    await new Promise((resolve,reject)=>{
      img.onload=resolve;
      img.onerror=reject;
      img.src=url;
    }); if(id!==uploadId)return;
    stopClip(); source=img; sampleMode=false;
    $('#videoView').hidden=false;
    $('#videoView input[value="ascii"]').checked=true;
    $('figure').style.setProperty('--aspect',img.naturalWidth/img.naturalHeight); rebuild(); $('#source').textContent=file.name;
    $('#message').textContent='Image loaded. Choose another anytime.';
  }catch{if(id===uploadId)$('#message').textContent='Could not read this image. Try a PNG, JPEG, or WebP file.';}
  finally{URL.revokeObjectURL(url);}
}

const mediaPicker=$('#file');
if(!matchMedia('(pointer: coarse)').matches)mediaPicker.accept='image/*,video/*';
mediaPicker.onchange=()=>{
  const file=mediaPicker.files[0];
  mediaPicker.value='';
  loadMedia(file);
};
const stage=$('.stage');
stage.ondragover=e=>{e.preventDefault();stage.classList.add('drag');};
stage.ondragleave=()=>stage.classList.remove('drag');
stage.ondrop=e=>{e.preventDefault();stage.classList.remove('drag');loadMedia(e.dataTransfer.files[0]);};
$('.palette').onchange=e=>{
  inkColor=e.target.value;
  $('#inkName').textContent=e.target.getAttribute('aria-label');
  rebuild();
};
const rgbChannels = [$('#rgbRed'), $('#rgbGreen'), $('#rgbBlue')];
function applyCustomInk() {
  const color = '#' + rgbChannels.map(input => Number(input.value).toString(16).padStart(2, '0')).join('');
  const radio = $('#customInk');
  radio.value = color;
  radio.checked = true;
  radio.parentElement.style.setProperty('--ink', color);
  $('#rgbPicker').value = color;
  radio.dispatchEvent(new Event('change', {bubbles:true}));
  radio.dispatchEvent(new Event('input', {bubbles:true}));
}
$('#rgbPicker').oninput = event => {
  rgbChannels.forEach((input, index) => {
    input.value = parseInt(event.target.value.slice(1 + index * 2, 3 + index * 2), 16);
  });
  applyCustomInk();
};
for (const input of rgbChannels) {
  input.oninput = () => {
    if (rgbChannels.every(channel => channel.value !== '' && channel.validity.valid)) applyCustomInk();
  };
}
motion.onchange=rebuild;
reducedMotion.addEventListener('change',e=>{motion.checked=!e.matches;schedule();});
$('#chars').oninput=rebuild;
$('#detail').oninput=e=>{$('#density').textContent=e.target.value;rebuild();};
$('#brightness').oninput=e=>{
  $('#brightnessValue').textContent=e.target.value;
  e.target.setAttribute('aria-valuetext', e.target.value+' of 100, '+Number(e.target.value)*8+'% brightness');
  rebuild();
};
$('#textSize').oninput=e=>{
  const level=Number(e.target.value);
  $('#sizeValue').textContent=level;
  e.target.setAttribute('aria-valuetext',level+' of 100, '+(100+5*level)+'% of base size');
  rebuild();
};

const viewer=$('#viewer'), viewport=$('#viewport'), expanded=$('#expanded');
let zoom=1, drag=null, nativeActive=false;
const detailCanvas=document.createElement('canvas');
detailCanvas.setAttribute('aria-hidden','true');
detailCanvas.style.cssText='position:absolute;left:0;top:0;pointer-events:none';
viewport.after(detailCanvas);
expanded.style.opacity='0';
expanded.onpointermove=expanded.onpointerdown=aim;
expanded.onpointerleave=expanded.onpointercancel=expanded.onblur=release;
expanded.onpointerup=canvas.onpointerup;
viewport.addEventListener('scroll',schedule);
function drawViewer(){
  // Only rasterize the visible window when zooming.
  const rect=expanded.getBoundingClientRect(), view=viewport.getBoundingClientRect();
  const vw=viewport.clientWidth,vh=viewport.clientHeight;
  if(!vw || !vh || !rect.width || !rect.height)return;
  const dpr=devicePixelRatio||1;
  resizeBitmap(detailCanvas,Math.round(vw*dpr),Math.round(vh*dpr));
  detailCanvas.style.width=vw+'px';detailCanvas.style.height=vh+'px';
  const g=detailCanvas.getContext('2d'), sx=rect.width/width,sy=rect.height/height;
  const dx=rect.left-view.left,dy=rect.top-view.top;
  g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,vw,vh);
  g.save();g.translate(dx,dy);g.scale(sx,sy);
  g.beginPath();g.rect(0,0,width,height);g.clip();
  if(originalImage || (source instanceof HTMLVideoElement && !source.hidden)){
    g.drawImage(texturedPhoto || source,0,0,width,height);
  }else if(!(source instanceof HTMLVideoElement)){
    g.drawImage(canvas,0,0,width,height);
  }else{
    g.fillStyle=inkColor;g.font=ink.font;g.textAlign='center';g.textBaseline='middle';
    const spread=spacing*2+6;
    for(const p of points){
      let x=p.x,y=p.y;
      if(x < -dx/sx-spread || x > (vw-dx)/sx+spread || y < -dy/sy-spread || y > (vh-dy)/sy+spread)continue;
      g.fillStyle=p.color;g.globalAlpha=p.tone;g.fillText(p.char,x,y,spacing*1.25);
    }
  }
  g.restore();
}
function sizeViewer(nextZoom=zoom, anchor=null) {
  if(!viewer.open) return;
  const oldRect=expanded.getBoundingClientRect(), bounds=viewport.getBoundingClientRect();
  const x=anchor?.x ?? bounds.left+viewport.clientWidth/2;
  const y=anchor?.y ?? bounds.top+viewport.clientHeight/2;
  const centerX=anchor?.u ?? (x-oldRect.left)/Math.max(1,oldRect.width);
  const centerY=anchor?.v ?? (y-oldRect.top)/Math.max(1,oldRect.height);
  zoom=Math.round(Math.min(3,Math.max(1,nextZoom))*100)/100;
  const scale=Math.min(viewport.clientWidth/expanded.width,viewport.clientHeight/expanded.height)*zoom;
  expanded.style.width=expanded.width*scale+'px';
  expanded.style.height=expanded.height*scale+'px';
  expanded.style.marginTop=Math.max(0,(viewport.clientHeight-expanded.height*scale)/2)+'px';
  const resized=expanded.getBoundingClientRect();
  viewport.scrollLeft+=resized.left+centerX*resized.width-x;
  viewport.scrollTop+=resized.top+centerY*resized.height-y;
  $('#zoomLevel').textContent=Math.round(zoom*100)+'%';
  $('#zoomSlider').value=Math.round(zoom*100);
  $('#zoomSlider').setAttribute('aria-valuetext',$('#zoomLevel').textContent);
  viewport.classList.toggle('zoomed',zoom>1);
  schedule();
}
$('#expand').onclick=async()=>{
  release();
  expanded.width=resting.width; expanded.height=resting.height;
  $('#screenArea').append($('#skipControls'));
  $('#screenArea').append($('.transport'));
  $('#videoFullscreen').textContent='Exit fullscreen';
  $('#closeViewer').hidden=!$('#player').hidden;
  viewer.showModal(); sizeViewer(1); schedule();
  if(document.fullscreenEnabled && !document.fullscreenElement){
    try { await document.documentElement.requestFullscreen(); }
    catch { /* The dialog already fills the browser viewport. */ }
  }
};
$('#zoomSlider').oninput=e=>sizeViewer(Number(e.target.value)/100);
let pinch=null;
function trackPinch(e){
  if(e.touches.length!==2){pinch=null;return;}
  e.preventDefault();
  const [a,b]=e.touches;
  const x=(a.clientX+b.clientX)/2,y=(a.clientY+b.clientY)/2;
  const distance=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  if(!distance)return;
  if(!pinch){
    const rect=expanded.getBoundingClientRect();
    pinch={distance,zoom,u:(x-rect.left)/rect.width,v:(y-rect.top)/rect.height};
    release();
  }else{
    sizeViewer(pinch.zoom*distance/pinch.distance,{x,y,u:pinch.u,v:pinch.v});
  }
}
for(const event of ['touchstart','touchmove','touchend','touchcancel']){
  viewport.addEventListener(event,trackPinch,{passive:false});
}
$('#closeViewer').onclick=()=>viewer.close();
viewer.onclose=()=>{
  if(source instanceof HTMLVideoElement)rebuild();
  pinch=null;
  release();
  stage.append($('#skipControls'));
  stage.append($('.transport'));
  if(nativeActive && document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  nativeActive=false; drag=null; viewport.classList.remove('dragging');
  $('#videoFullscreen').textContent='Fullscreen';
  ($('#player').hidden ? $('#expand') : $('#videoFullscreen')).focus();
};
document.addEventListener('fullscreenchange',()=>{
  if(!viewer.open)return;
  if(nativeActive && !document.fullscreenElement)viewer.close();
  nativeActive=!!document.fullscreenElement;
});
viewport.onpointerdown=e=>{
  if(zoom===1 || e.pointerType!=='mouse' || e.button!==0)return;
  release();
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
const ticker=$('.privacy-messages');
const tickerCopy=ticker.cloneNode(true);
tickerCopy.setAttribute('aria-hidden','true');
ticker.after(tickerCopy);

const rain=$('.glyph-rain');
const symbols='0000111101{}<>/+';
const rainColumns=96;
for(let column=0;column<rainColumns;column++){
  const stream=document.createElement('i');
  const seconds=5+Math.random()*7;
  stream.style.left=((column+Math.random())/rainColumns*100)+'%';
  stream.style.animationDuration=seconds+'s';
  stream.style.animationDelay=(-Math.random()*seconds)+'s';
  stream.textContent=Array.from({length:5+Math.floor(Math.random()*12)},()=>symbols[Math.floor(Math.random()*symbols.length)]).join('\n');
  rain.append(stream);
}
const editorRain=rain.cloneNode(true);
editorRain.classList.add('editor-rain');
for(const stream of editorRain.children){
  stream.textContent=stream.textContent.replace(/[^01\n]/g,()=>Math.random()<.5?'0':'1');
}
$('.layout').prepend(editorRain);
const previewStage=rain.parentElement;
function fitWelcomePreview(){
  if(!sampleMode)return;
  const top=previewStage.getBoundingClientRect().top+window.scrollY;
  previewStage.style.setProperty('--available-height',Math.max(160,document.documentElement.clientHeight-top-12)+'px');
}
const welcomeResize=new ResizeObserver(fitWelcomePreview);
for(const item of [$('header'),$('h1'),$('.privacy-banner'),$('.preview-tools'),$('main')])welcomeResize.observe(item);
window.addEventListener('resize',fitWelcomePreview);
fitWelcomePreview();
const gallery=$('.samples'), slides=Array.from(gallery.children);
const sampleVideos=gallery.querySelectorAll('video');
let slideIndex=0, slideTimer, swipeStart;
const autoEntrances=['translateX','translateX','translateY','translateX','translateY'];
function showSlide(index,swipeDirection){
  clearTimeout(slideTimer);
  sampleVideos.forEach(video=>video.pause());
  const previous=slides[slideIndex];
  slideIndex=(index+slides.length)%slides.length;
  const current=slides[slideIndex];
  for(const slide of slides){
    slide.getAnimations().filter(animation=>animation.id==='slide-swipe').forEach(animation=>animation.cancel());
    slide.setAttribute('aria-current',String(slide===current));
    slide.setAttribute('aria-hidden',String(slide!==current));
  }
  if(motionPaused) return;
  if(previous!==current && !reducedMotion.matches){
    const axis=swipeDirection ? 'translateX' : autoEntrances[slideIndex];
    const direction=swipeDirection ?? (slideIndex===1 ? -1 : 1);
    const timing={id:'slide-swipe',duration:560,easing:'cubic-bezier(.4,0,.2,1)'};
    previous.animate([{transform:axis+'(0)'},{transform:axis+'('+(-direction*100)+'%)'}],timing);
    current.animate([{transform:axis+'('+(direction*100)+'%)'},{transform:axis+'(0)'}],timing);
  }
  const video=current.querySelector('video');
  const next=()=>showSlide(slideIndex+1);
  if(video){
    video.dataset.ink='original';
    video.ontimeupdate=()=>{video.dataset.ink=video.currentTime>=6 ? 'white' : video.currentTime>=4 ? 'green' : video.currentTime>=2 ? 'color' : 'original'};
    video.currentTime=0;
    video.onended=()=>{if(sampleMode && slides[slideIndex]===current) next()};
    video.play().catch(()=>{});
    slideTimer=setTimeout(next,12000);
    return;
  }
  let phase=0;
  function advance(){
    current.dataset.phase=String(phase++);
    slideTimer=setTimeout(phase===4 ? next : advance,2000);
  }
  advance();
}
const previewLens=$('.preview-lens');
const lensCanvas=previewLens.firstElementChild;
const lensContext=lensCanvas.getContext('2d');
let lensFrame=0, lensX=0, lensY=0;
function hideLens(){
  cancelAnimationFrame(lensFrame);
  lensFrame=0;
  previewLens.classList.remove('visible');
}
function paintLens(){
  if(motionPaused || !sampleMode || !gallery.matches(':hover')) return hideLens();
  const slide=slides[slideIndex];
  const diameter=previewLens.offsetWidth;
  const scale=lensCanvas.width/diameter*2;
  lensContext.fillStyle='#000';
  lensContext.fillRect(0,0,240,240);
  for(const media of slide.querySelectorAll('img,video')){
    const w=media.naturalWidth || media.videoWidth, h=media.naturalHeight || media.videoHeight;
    if(!w || !h || (media.tagName==='VIDEO' && media.readyState<2))continue;
    const style=getComputedStyle(media), rect=media.getBoundingClientRect();
    const fit=Math.min(rect.width/w,rect.height/h);
    lensContext.save();
    lensContext.globalAlpha=Number(style.opacity);
    lensContext.filter=style.filter;
    lensContext.drawImage(media,120+(rect.left+(rect.width-w*fit)/2-lensX)*scale,120+(rect.top+(rect.height-h*fit)/2-lensY)*scale,w*fit*scale,h*fit*scale);
    lensContext.restore();
  }
  lensFrame=requestAnimationFrame(paintLens);
}
gallery.addEventListener('pointermove',event=>{
  if(motionPaused || event.pointerType==='touch' || !sampleMode)return;
  const rect=stage.getBoundingClientRect();
  lensX=event.clientX;
  lensY=event.clientY;
  previewLens.style.left=(lensX-rect.left)+'px';
  previewLens.style.top=(lensY-rect.top)+'px';
  previewLens.classList.add('visible');
  if(!lensFrame)paintLens();
});
gallery.addEventListener('pointerleave',hideLens);
gallery.onpointerdown=e=>{swipeStart=e.clientX;gallery.setPointerCapture(e.pointerId)};
gallery.onpointercancel=()=>{swipeStart=null};
gallery.onpointerup=e=>{
  if(swipeStart==null)return;
  const delta=e.clientX-swipeStart;
  swipeStart=null;
  if(Math.abs(delta)>40){const step=delta<0?1:-1;showSlide(slideIndex+step,step)}
};
new MutationObserver(()=>{
  if(sampleMode)showSlide(0);
  else{clearTimeout(slideTimer);sampleVideos.forEach(video=>video.pause())}
}).observe($('main'),{attributes:true,attributeFilter:['class']});
const pauseMotionButton = $('#pauseMotion');
pauseMotionButton.onclick = () => {
  motionPaused = !motionPaused;
  document.body.classList.toggle('motion-paused', motionPaused);
  pauseMotionButton.textContent = motionPaused ? 'Resume site motion' : 'Pause site motion';
  if (motionPaused) {
    clearTimeout(slideTimer);
    sampleVideos.forEach(video => video.pause());
    slides.forEach(slide => slide.getAnimations().filter(animation => animation.id === 'slide-swipe').forEach(animation => animation.cancel()));
    document.querySelectorAll('.header-binary-burst').forEach(burst => burst.remove());
    hideLens();
  } else if (sampleMode) {
    showSlide(slideIndex);
  }
  pauseMotionButton.setAttribute('aria-pressed', String(motionPaused));
};
showSlide(0);
rebuild();
document.querySelector('main').addEventListener('click', event=>{
  if(motionPaused || event.detail === 0 || event.clientY >= $('.privacy-banner').getBoundingClientRect().top ||
     event.target.closest('button, a, input, select, label')) return;
  const burst=document.createElement('span');
  burst.className='header-binary-burst';
  burst.setAttribute('aria-hidden','true');
  burst.style.left=event.clientX+'px';
  burst.style.top=event.clientY+'px';
  const alphabet=Math.random()<.5 ? '01' : 'leetcode';
  const count=15+Math.floor(Math.random()*21);
  const spectrum=['#ce84ff','#9986ff','#66a8ff','#63dc88','#ffe36b','#ffa557','#ff7070'];
  burst.style.color=spectrum[Math.floor(Math.random()*spectrum.length)];
  for(let n=0;n<count;n++){
    const letter=document.createElement('i');
    const angle=(n+Math.random())*Math.PI*2/count;
    const depth=Math.random();
    const speed=22+depth*76;
    letter.style.fontSize=Math.round(12+depth*5)+'px';
    letter.style.zIndex=Math.round(depth*10);
    const dx=Math.cos(angle)*speed, dy=Math.sin(angle)*speed-50;
    letter.style.setProperty('--burst-x',dx+'px');
    letter.style.setProperty('--burst-y',dy+'px');
    letter.style.setProperty('--fall-x',(dx*1.55)+'px');
    letter.style.setProperty('--fall-y',(dy+150+Math.random()*90)+'px');
    letter.textContent=alphabet[Math.floor(Math.random()*alphabet.length)];
    burst.append(letter);
  }
  document.body.append(burst);
  burst.addEventListener('animationend',()=>burst.remove(),{once:true});
});
