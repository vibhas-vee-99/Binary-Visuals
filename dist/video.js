'use strict';
const player = $('#player');
const seek = $('#seek');
const playButton = $('#play');
const muteButton = $('#mute');
const maxSeconds = 10 * 60;
$('#resolution').value = '2160';
let clip = null;
let mediaFrame = 0;
let pendingClip = null;
let lastRender = -Infinity;
let cameraVideo=null, cameraRequest=null;
let facing='environment';
const flipCamera=$('#flipCamera');
const cameraButton=$('#camera');
function releaseCamera(video){
  video.srcObject?.getTracks().forEach(track=>track.stop());
  video.pause();
  video.srcObject=null;
  video.remove();
}
function stopCamera(){
  flipCamera.hidden=true;
  cameraRequest=null;
  if(cameraVideo)releaseCamera(cameraVideo);
  cameraVideo=null;
  cameraButton.textContent='Start camera';
  cameraButton.setAttribute('aria-pressed','false');
}
function leaveCamera(){
  const live=!!cameraVideo;
  stopCamera();
  if(live){
    cancelAnimationFrame(mediaFrame);mediaFrame=0;
    source=null;sampleMode=true;originalImage=false;
    $('figure').style.removeProperty('--aspect');
    rebuild();
  }
  $('#message').textContent='Camera stopped.';
}
async function refreshCameraSwitch(){
  const video=cameraVideo;
  flipCamera.hidden=true;
  if(!video)return;
  const track=video.srcObject.getVideoTracks()[0];
  try{
    const devices=await navigator.mediaDevices.enumerateDevices();
    if(cameraVideo!==video)return;
    const cameras=devices.filter(d=>d.kind==='videoinput' && d.deviceId);
    const current=cameras.find(d=>d.deviceId===track.getSettings().deviceId || d.label===track.label);
    if(!current)return;
    const others=cameras.filter(d=>d.deviceId!==current.deviceId);
    const rear=facing==='user';
    const preferred=others.find(d=>(rear?/back|rear|environment/i:/front|user|facetime/i).test(d.label));
    const next=preferred || others[0];
    if(!next)return;
    flipCamera.dataset.device=next.deviceId;
    flipCamera.textContent=preferred?(rear?'Switch to rear camera':'Switch to front camera'):'Switch camera';
    flipCamera.hidden=false;
  }catch{ /* Keep the active camera usable when enumeration is restricted. */ }
}
navigator.mediaDevices?.addEventListener?.('devicechange',refreshCameraSwitch);
async function startCamera(deviceId, fallback){
  if(!navigator.mediaDevices?.getUserMedia){
    $('#message').textContent='Camera needs HTTPS or localhost and a browser with camera support.';
    return;
  }
  const request={};
  cameraRequest=request;
  const id=++uploadId;
  if(pendingClip){disposeVideo(pendingClip);pendingClip=null;}
  cameraButton.textContent='Cancel camera';
  $('#message').textContent='Waiting for camera permission…';
  const video=document.createElement('video');
  video.muted=true;video.playsInline=true;video.hidden=true;
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{
      ...(deviceId?{deviceId:{exact:deviceId}}:{facingMode:{ideal:facing}}),width:{ideal:1280},height:{ideal:720},frameRate:{ideal:24,max:30}
    }});
    video.srcObject=stream;
    if(cameraRequest!==request || id!==uploadId){releaseCamera(video);return;}
    await video.play();
    if(cameraRequest!==request || id!==uploadId){releaseCamera(video);return;}
    stopClip();
    cameraVideo=source=video;sampleMode=false;
    canvas.after(video);
    $('#videoView legend').textContent='Camera view';
    $('#source').textContent='Live camera';
    $('#message').textContent='Live ASCII · processed on this device.';
    cameraButton.textContent='Stop camera';cameraButton.setAttribute('aria-pressed','true');
    facing=stream.getVideoTracks()[0].getSettings().facingMode || facing;
    refreshCameraSwitch();
    video.onresize=()=>{if(cameraVideo===video && video.videoHeight)
      $('figure').style.setProperty('--aspect',video.videoWidth/video.videoHeight);};
    video.onresize();
    for(const track of stream.getVideoTracks())track.onended=()=>{if(cameraVideo===video)leaveCamera();};
    rebuild();mediaFrame=requestAnimationFrame(advanceVideo);
  }catch(error){
    releaseCamera(video);
    if(cameraRequest!==request)return;
    stopCamera();
    if(fallback && error.name!=='NotAllowedError'){await startCamera(fallback);return;}
    $('#message').textContent=error.name==='NotAllowedError'?'Camera access was denied. Allow camera access in your browser and try again.':'Camera unavailable. Check your camera and try again.';
  }
}
cameraButton.onclick=()=>{
  if(cameraVideo || cameraRequest)leaveCamera();
  else {facing='environment';startCamera();}
};
flipCamera.onclick=()=>{
  if(!cameraVideo)return;
  const next=flipCamera.dataset.device;
  const previous=cameraVideo.srcObject.getVideoTracks()[0].getSettings().deviceId;
  if(flipCamera.hidden || !next)return;
  leaveCamera();
  startCamera(next,previous);
};
window.addEventListener('pagehide',()=>{if(cameraVideo || cameraRequest)leaveCamera();});

function validDuration(video) {
  return Number.isFinite(video.duration) && video.duration > 0 && video.duration <= maxSeconds;
}
function clock(seconds) {
  const whole = Math.floor(seconds);
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
}
function syncPlayer() {
  if (!clip) return;
  seek.value = clip.currentTime;
  seek.style.setProperty('--played', (100 * clip.currentTime / clip.duration) + '%');
  $('#time').textContent = clock(clip.currentTime) + ' / ' + clock(clip.duration);
  seek.setAttribute('aria-valuetext', $('#time').textContent);
  playButton.textContent = clip.paused ? 'Play' : 'Pause';
  muteButton.textContent = clip.muted ? 'Unmute' : 'Mute';
  playButton.dataset.playing = String(!clip.paused);
  muteButton.dataset.muted = String(clip.muted);
  for (const button of [playButton, muteButton]) {
    button.title = button.textContent;
    button.setAttribute('aria-label', button.textContent);
  }
}
function disposeVideo(video) {
  video.onloadedmetadata = video.onloadeddata = video.onerror = video.ondurationchange = null;
  video.onpause = video.onplay = video.onseeked = video.ontimeupdate = video.onended = null;
  const url = video.src;
  video.remove();
  video.pause();
  video.removeAttribute('src');
  video.load();
  URL.revokeObjectURL(url);
}
function stopClip() {
  stopCamera();
  originalImage=false;
  activeExport?.abort();
  cancelAnimationFrame(mediaFrame);
  mediaFrame = 0;
  if (clip) disposeVideo(clip);
  clip = null;
  clipFile = null;
  player.hidden = $('#skipControls').hidden = $('#videoActions').hidden = true;
  $('#videoView legend').textContent='Image view';
  $('#exportSize').hidden=true;
  $('#videoView input[value="ascii"]').checked=true;
  $('#expand').hidden = false;
  $('#closeViewer').hidden = false;
  forgetSharedFile();
}
function advanceVideo(now) {
  mediaFrame = 0;
  const video=cameraVideo || clip;
  if (!video || video.paused || video.ended) return;
  if (!video.seeking && video.readyState >= 2 && now-lastRender >= 65) {
    rebuild();
    lastRender = now;
  }
  mediaFrame = requestAnimationFrame(advanceVideo);
}
function loadMedia(file) {
  if (!file) return;
  if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v|ogv|mkv|avi)$/i.test(file.name)) {
    if(cameraRequest)stopCamera();
    activeExport?.abort();
    if(pendingClip){disposeVideo(pendingClip);pendingClip=null;}
    loadImage(file);
    return;
  }
  loadVideo(file);
}
function loadVideo(file){
  if(cameraRequest)stopCamera();
  activeExport?.abort();
  if(pendingClip){disposeVideo(pendingClip);pendingClip=null;}
  const id = ++uploadId;
  const video = document.createElement('video');
  pendingClip = video;
  video.playsInline = true;
  video.preload = 'auto';
  const status=$('#message');
  status.textContent='Reading video…';
  function reject(message) {
    if (pendingClip === video) pendingClip = null;
    if (clip === video) {
      stopClip();
      source = null; sampleMode = true;
      $('figure').style.removeProperty('--aspect');
      $('#source').textContent = 'Sample · Torus knot';
      rebuild();
    } else disposeVideo(video);
    if (id === uploadId) status.textContent = message;
  }
  video.onerror=()=>reject('Cannot play this video. Try an MP4 or WebM file.');
  const check = () => {
    if (!validDuration(video)) {
      reject(video.duration > maxSeconds && Number.isFinite(video.duration)
        ? 'Video exceeds 10 minutes. Choose a clip up to 10:00.'
        : 'Cannot verify the video length. Choose a file with a known duration.');
      return false;
    }
    return true;
  };
  video.onloadedmetadata = check;
  video.onloadeddata = () => {
    if (id !== uploadId || !check()) return;
    if (!video.videoWidth || !video.videoHeight) { reject('Choose a file with a video track.'); return; }
    video.onloadeddata = null;
    pendingClip = null;
    stopClip();
    clip = source = video;
    clipFile = file;
    video.hidden = true;
    canvas.after(video);
    $('#videoView legend').textContent='Video view';
    $('#exportSize').hidden = false;
    $('#videoView input[value="ascii"]').checked = true;
    updateDownloadLabel();
    $('#expand').hidden = true;
    sampleMode = false;
    $('figure').style.setProperty('--aspect', video.videoWidth/video.videoHeight);
    $('#source').textContent=file.name;
    status.textContent = 'Video ready. Press Play to start.';
    player.hidden = $('#skipControls').hidden = $('#videoActions').hidden = false;
    seek.max = video.duration;
    video.ondurationchange = () => { if (check()) { seek.max = video.duration; syncPlayer(); } };
    video.ontimeupdate = syncPlayer;
    video.onseeked = () => { rebuild(); syncPlayer(); };
    video.onplay = () => { syncPlayer(); if (!mediaFrame) mediaFrame = requestAnimationFrame(advanceVideo); };
    video.onended = video.onpause = () => { rebuild(); syncPlayer(); };
    syncPlayer();
    rebuild();
  };
  video.src=URL.createObjectURL(file);
}
$('#videoView').onchange = event => {
  if (event.target.name !== 'videoView') return;
  if(cameraVideo){
    cameraVideo.hidden=event.target.value!=='original';
    schedule();return;
  }
  if (!clip) {
    originalImage=event.target.value==='original';
    schedule();
    return;
  }
  clip.hidden = event.target.value !== 'original';
  forgetSharedFile();
  updateDownloadLabel();
  schedule();
};
$('#videoFullscreen').onclick = () => {
  if (viewer.open) viewer.close();
  else $('#expand').click();
};
for (const surface of [stage, $('#screenArea')]) {
  let hideTimer;
  const showWhileActive = event => {
    if (event.pointerType === 'touch') return;
    surface.classList.remove('player-idle');
    clearTimeout(hideTimer);
    if (!event.target.closest('.transport, #skipControls')) {
      hideTimer = setTimeout(() => {
        if (clip && !clip.paused) surface.classList.add('player-idle');
      }, 2200);
    }
  };
  surface.addEventListener('pointermove', showWhileActive);
  surface.addEventListener('pointerleave', () => {
    clearTimeout(hideTimer);
    surface.classList.remove('player-idle');
  });
  surface.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !clip) return;
    surface.classList.remove('player-idle');
    surface.classList.add('touch-controls');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => surface.classList.remove('touch-controls'), 2200);
  });
}
playButton.onclick = async () => {
  if (!clip) return;
  if (!clip.paused) { clip.pause(); return; }
  try { await clip.play(); }
  catch { $('#message').textContent = 'Playback could not start. Try Play again or choose another clip.'; }
};
seek.oninput = () => { if (clip) clip.currentTime = Number(seek.value); };
muteButton.onclick = () => { if (clip) { clip.muted = !clip.muted; syncPlayer(); } };

let activeExport = null;
const downloadButton = $('#downloadVideo');
function updateDownloadLabel() {
  if(!activeExport) downloadButton.textContent=clip && !clip.hidden ? 'Download enhanced video' : 'Download ASCII video';
}
const shareButton = $('#shareVideo');
const exportStatus = $('#exportStatus');
let clipFile = null;
let cachedExport = null;
function forgetSharedFile() {
  cachedExport = null;
  shareButton.textContent = 'Share link';
  exportStatus.textContent = '';
}
for (const control of [$('#chars'), $('#detail'), $('#textSize'), $('#brightness'), $('.palette'), motion, $('#resolution')]) {
  control.addEventListener('input', forgetSharedFile);
}
function jump(seconds) {
  if (clip && !activeExport) clip.currentTime = Math.max(0, Math.min(clip.duration, clip.currentTime + seconds));
}
$('#backFive').onclick = () => jump(-5);
$('#aheadFive').onclick = () => jump(5);

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
function exportSettings(edge = Number($('#resolution').value)) {
  const scale = edge ? Math.min(edge*16/9 / Math.max(clip.videoWidth,clip.videoHeight), edge / Math.min(clip.videoWidth,clip.videoHeight)) : canvas.width/clip.videoWidth;
  const even = n => Math.max(2, Math.round(n/2)*2);
  const dimensions={w:even(clip.videoWidth*scale), h:even(clip.videoHeight*scale)};
  if(!clip.hidden)return {...dimensions,original:true,sourceWidth:clip.videoWidth,sourceHeight:clip.videoHeight};
  return {...dimensions, cols:sample.width, rows:sample.height,
    chars:$('#chars').value, color:inkColor, brightness:Number($('#brightness').value)/100, wave:motion.checked};
}
shareButton.onclick = async () => {
  if (!clip) return;
  const hosted = location.protocol === 'https:' && !['localhost','127.0.0.1','[::1]'].includes(location.hostname);
  if (!hosted && !navigator.canShare?.({files:[new File([''],'clip.mp4',{type:'video/mp4'})]})) {
    exportStatus.textContent='This preview runs on your device. Use Download to send the video as a file.';
    return;
  }
  const key = JSON.stringify(exportSettings());
  if (cachedExport?.key !== key) { await exportClip(true); return; }
  const file = cachedExport.file;
  try {
    if (file.size <= 768*1024 && hosted) {
      const reader = new FileReader();
      const data = new Promise((resolve,reject) => {reader.onload=()=>resolve(reader.result); reader.onerror=reject;});
      reader.readAsDataURL(file);
      const url=new URL('watch.html', location.href);
      url.hash=(await data).split(',')[1];
      await navigator.clipboard.writeText(url.href);
      exportStatus.textContent='Video link copied. The link contains the exported clip.';
    } else if (navigator.canShare?.({files:[file]})) {
      await navigator.share({files:[file]});
      exportStatus.textContent='Video shared as a file.';
    } else {
      downloadFile(file);
      exportStatus.textContent='This clip is too large for a self-contained link. Downloaded the file to share.';
    }
  } catch (error) {
    exportStatus.textContent=error.name==='AbortError'?'Sharing canceled.':'Could not share. Use Download to save the video.';
  }
};
downloadButton.onclick = () => exportClip(false);
function backgroundEncode(file, options, fallback, signal, onProgress) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker('./encode-worker.mjs', {type:'module'});
    function finish(callback, value) {
      worker.terminate();
      signal.removeEventListener('abort', abort);
      callback(value);
    }
    const abort = () => finish(reject, signal.reason);
    signal.addEventListener('abort', abort, {once:true});
    worker.onerror = event => finish(reject, new Error(event.message));
    worker.onmessage = ({data}) => {
      if (data.error) finish(reject, new Error(data.error));
      else if (data.blob) finish(resolve, data);
      else onProgress(data);
    };
    worker.postMessage({file, options, fallback});
  });
}
async function exportClip(forSharing) {
  if (activeExport) { activeExport.abort(); return; }
  if (!clip) return;
  const options=exportSettings(), key=JSON.stringify(options);
  if (cachedExport?.key===key) { downloadFile(cachedExport.file); return; }
  const video=clip, controller=new AbortController();
  const filename=$('#source').textContent.replace(/\.[^.]+$/, '');
  activeExport=controller;
  shareButton.disabled=true;
  downloadButton.textContent='Cancel export';
  const fallback=$('#resolution').value==='2160' ? exportSettings(1080) : null;
  try {
    exportStatus.textContent='Preparing export…';
    const fileToEncode=clipFile;
    let blob, size;
    try {
      ({blob,size}=await backgroundEncode(fileToEncode,options,fallback,controller.signal,
        data=>{ exportStatus.textContent='Encoding '+data.size+' · '+data.percent+'%'; }));
    } catch {
      controller.signal.throwIfAborted();
      const settings=fallback || options;
      size=settings.w+'×'+settings.h;
      const {encodeVideo}=await import('./encode.mjs');
      blob=await encodeVideo(fileToEncode,settings,controller.signal,(percent,realtime)=>{
        exportStatus.textContent=(realtime?'Recording ':'Encoding ')+size+' · '+percent+'%';
      });
    }
    controller.signal.throwIfAborted();
    const extension=blob.type.includes('webm')?'webm':'mp4';
    const file=new File([blob],filename+(options.original?'-enhanced.':'-ascii.')+extension,{type:blob.type});
    cachedExport={key,file};
    if(forSharing){
      exportStatus.textContent='Export ready. Select Share link to share it.';
    } else {
      downloadFile(file);
      exportStatus.textContent='Download ready · '+size;
    }
  } catch(error){
    if(clip===video) exportStatus.textContent=controller.signal.aborted?'Export canceled.':('Export failed. '+error.message);
  } finally {
    activeExport=null; shareButton.disabled=false;
    updateDownloadLabel();
  }
}
