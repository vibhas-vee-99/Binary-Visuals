'use strict';
const effectsStatus = $('#exportStatus');
function updateRamp() {
  const chars = $('#chars').value;
  $('#charCount').textContent = Array.from(chars).length + ' chars';
  $('#glyphAtlas').textContent = asciiMapping.palette(chars).chars.join(' ');
  document.querySelectorAll('[data-ramp]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.ramp === chars));
  });
}
$('#chars').addEventListener('input', updateRamp);
document.querySelectorAll('[data-ramp]').forEach(button => {
  button.onclick = () => {
    $('#chars').value = button.dataset.ramp;
    $('#chars').dispatchEvent(new Event('input', {bubbles:true}));
  };
});
$('#showAtlas').onchange = event => { $('#glyphAtlas').hidden = !event.target.checked; };
for (const id of ['gamma', 'textureDepth', 'invertLuma']) {
  $('#' + id).addEventListener('input', () => {
    $('#gammaValue').textContent = Number($('#gamma').value).toFixed(2);
    $('#textureValue').textContent = $('#textureDepth').value + '%';
    rebuild();
  });
}
function currentAsciiText() {
  const grid = Array.from({length:sample.height}, () => Array(sample.width).fill(' '));
  for (const point of points) {
    const row = Math.floor(point.y * sample.height / height);
    const column = Math.floor(point.x * sample.width / width);
    if (grid[row] && column >= 0 && column < sample.width) grid[row][column] = point.char;
  }
  return grid.map(row => row.join('')).join('\n');
}
$('#saveText').onclick = () => {
  downloadFile(new File([currentAsciiText()], 'binary-visuals.txt', {type:'text/plain;charset=utf-8'}));
  effectsStatus.textContent = 'Text download started.';
};
$('#savePng').onclick = () => {
  if (sampleMode || !source) return;
  const originalVideo = source instanceof HTMLVideoElement && !source.hidden;
  const frame = document.createElement('canvas');
  frame.width = originalVideo ? source.videoWidth : canvas.width;
  frame.height = originalVideo ? source.videoHeight : canvas.height;
  const context = frame.getContext('2d', {alpha:false});
  try {
    context.drawImage(originalVideo ? source : canvas, 0, 0);
    frame.toBlob(blob => {
      if (!blob) {
        effectsStatus.textContent = 'Could not capture this frame.';
        return;
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      downloadFile(new File([blob], 'binary-visuals-' + stamp + '.png', {type:'image/png'}));
      effectsStatus.textContent = 'PNG download started';
    }, 'image/png');
  } catch {
    effectsStatus.textContent = 'Could not capture this frame.';
  }
};

$('#recordWebm').onclick = () => {
  if (recording) { if(recording.state === 'recording') recording.stop(); return; }
  const format = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(type => globalThis.MediaRecorder?.isTypeSupported(type));
  if (!format || !canvas.captureStream) {
    effectsStatus.textContent = 'WebM recording is unavailable in this browser.';
    return;
  }
  const stream = canvas.captureStream(24);
  const chunks = [];
  try {
    const recorder = new MediaRecorder(stream, {mimeType:format});
    recording = recorder;
    recordingSource = source;
    recorder.ondataavailable = event => { if(event.data.size) chunks.push(event.data); };
    recorder.onerror = () => { effectsStatus.textContent = 'Recording failed.'; };
    recorder.onstop = () => {
      stream.getTracks().forEach(track => track.stop());
      recording = null;
      recordingSource = null;
      $('#recordWebm').textContent = 'Record animation';
      if (chunks.length) {
        downloadFile(new File(chunks, 'binary-visuals.webm', {type:'video/webm'}));
        effectsStatus.textContent = 'WebM download started.';
      }
    };
    recorder.start(250);
    ctx.drawImage(canvas, 0, 0);
    stream.getVideoTracks()[0].requestFrame?.();
    $('#recordWebm').textContent = 'Stop recording';
    effectsStatus.textContent = 'Recording the ASCII canvas without audio. Press Stop recording to save.';
    schedule();
  } catch {
    stream.getTracks().forEach(track => track.stop());
    recording = null;
    recordingSource = null;
    effectsStatus.textContent = 'Could not start recording.';
  }
};
updateRamp();

const motionDescriptions={horizontal:'Move the ASCII characters sideways across the artwork.',down:'Move the ASCII characters from top to bottom.',up:'Move the ASCII characters from bottom to top.',rain:'Send ASCII columns downward at different speeds with fading trails.'};
function updateMotionStyle(){
  artMotion.title=motionDescriptions[artMotion.value];
  $('#artMotionHint').textContent=artMotion.title;
}
artMotion.addEventListener('change',()=>{updateMotionStyle();rebuild();});
updateMotionStyle();

$('#resetDefaults').onclick = () => {
  for (const input of document.querySelectorAll('.art-options input')) {
    if (input.type === 'checkbox' || input.type === 'radio') {
      input.checked = input.defaultChecked;
    } else {
      input.value = input.defaultValue;
    }
  }
  for (const select of document.querySelectorAll('.art-options select')) {
    select.selectedIndex = Math.max(0, Array.from(select.options).findIndex(option => option.defaultSelected));
  }
  motion.checked = !reducedMotion.matches;
  inkColor = $('input[name="ink"]:checked').value;
  $('#inkName').textContent = 'White';
  $('#customInk').value = $('#rgbPicker').value;
  $('#customInk').parentElement.style.setProperty('--ink', $('#rgbPicker').value);
  $('#density').textContent = $('#detail').value;
  $('#sizeValue').textContent = $('#textSize').value;
  $('#textSize').setAttribute('aria-valuetext', '0 of 100, base size');
  $('#brightnessValue').textContent = $('#brightness').value;
  $('#brightness').setAttribute('aria-valuetext', '12.5 of 100, 100% brightness');
  $('#gammaValue').textContent = Number($('#gamma').value).toFixed(2);
  $('#textureValue').textContent = $('#textureDepth').value + '%';
  $('#glyphAtlas').hidden = true;
  updateRamp();
  updateMotionStyle();
  clearExportCache();
  rebuild();
  effectsStatus.textContent = 'Default settings restored.';
};
