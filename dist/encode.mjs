import {Input, ALL_FORMATS, BlobSource, Output, Mp4OutputFormat, BufferTarget, Conversion, QUALITY_HIGH} from './vendor/mediabunny.min.mjs';

function originalPixels({w,h,sourceWidth,sourceHeight}) {
  // Enhance at source scale so an edge has the same strength at HD and UHD.
  const sw=Math.min(w,sourceWidth), sh=Math.min(h,sourceHeight);
  const source=new OffscreenCanvas(sw,sh);
  const src=source.getContext('2d',{willReadFrequently:true,alpha:false});
  const output=new OffscreenCanvas(w,h);
  const dst=output.getContext('2d',{alpha:false});
  src.imageSmoothingQuality=dst.imageSmoothingQuality='high';
  const luma=new Float32Array(sw*sh);
  return frame=>{
    frame.draw(src,0,0,sw,sh);
    const image=src.getImageData(0,0,sw,sh), rgb=image.data;
    for(let i=0;i<luma.length;i++){
      const p=i*4;
      luma[i]=.2126*rgb[p]+.7152*rgb[p+1]+.0722*rgb[p+2];
    }
    for(let y=1;y<sh-1;y++)for(let x=1;x<sw-1;x++){
      const i=y*sw+x, center=luma[i];
      const detail=center-(luma[i-1]+luma[i+1]+luma[i-sw]+luma[i+sw])*.25;
      // Leave low-contrast noise alone and cap the correction to limit halos.
      if(Math.abs(detail)<3)continue;
      const gain=Math.max(-10,Math.min(10,detail*.45));
      const p=i*4;
      rgb[p]+=gain; rgb[p+1]+=gain; rgb[p+2]+=gain;
    }
    src.putImageData(image,0,0);
    dst.drawImage(source,0,0,w,h);
    return output;
  };
}

function frameRenderer(options) {
  return options.original ? originalPixels(options) : artwork(options);
}

import './source-ink.js?v=d8f4adc514';
import './ascii-mapping.js';
import './effects.js';
export function artwork({w,h,cols,rows,chars,color,wave,brightness=1,sourceAspect=w/h,stageAspect=w/h,gamma=1,invert=false,depth=0,motionMode="horizontal"}) {
  const sampler=new OffscreenCanvas(cols,rows).getContext('2d',{willReadFrequently:true});
  const surface=new OffscreenCanvas(w,h);
  const ink=surface.getContext('2d',{alpha:false});
  const cellW=w/cols, cellH=h/rows;
  const palette=asciiMapping.palette(chars);
  const bounds=asciiMapping.fit(sourceAspect,stageAspect,cols,rows);
  sampler.imageSmoothingQuality="high";
  const glyphs=palette.chars.map(char=>{
    const tile=new OffscreenCanvas(Math.ceil(cellW*1.4),Math.ceil(cellH*1.3));
    const ctx=tile.getContext('2d');
    ctx.font='600 '+(cellW*1.62)+'px monospace';
    ctx.textAlign='center'; ctx.textBaseline='middle'; ctx.fillStyle=color;
    ctx.fillText(char,tile.width/2,tile.height/2,cellW*1.25);
    ctx.globalCompositeOperation='source-in'; ctx.fillRect(0,0,tile.width,tile.height);
    return {tile,char};
  });
  let light=new Float32Array(cols*rows);
  const histogram=new Uint32Array(256), tones=new Float32Array(256);
  const lowRank=Math.ceil(light.length*.01), highRank=Math.ceil(light.length*.99);
  const bins=new Uint8Array(light.length);
  let firstFrame=true, smoothLow=0, smoothHigh=255, previousTime=0;
  return frame=>{
    sampler.clearRect(0,0,cols,rows);
    frame.draw(sampler,...bounds);
    const pixels=sampler.getImageData(0,0,cols,rows).data;
    histogram.fill(0);
    for(let i=0;i<light.length;i++){
      const p=i*4;
      const luma=(.2126*pixels[p]+.7152*pixels[p+1]+.0722*pixels[p+2])*pixels[p+3]/255;
      bins[i]=Math.round(luma);
      histogram[bins[i]]++;
    }
    let low=0, high=0, count=0;
    for(let bin=0;bin<256;bin++){
      count+=histogram[bin];
      if(count<lowRank) low=bin+1;
      if(count>=highRank){high=bin; break;}
    }
    const elapsed=frame.timestamp-previousTime;
    const reset=firstFrame || elapsed<0 || elapsed>1 || (Math.abs(low-smoothLow)+Math.abs(high-smoothHigh)>140);
    const mix=reset ? 1 : -Math.expm1(-elapsed/.28);
    smoothLow+=(low-smoothLow)*mix;
    smoothHigh+=(high-smoothHigh)*mix;
    previousTime=frame.timestamp;
    for(let bin=0;bin<256;bin++){
      const stretched=smoothHigh-smoothLow>=1 ? (bin-smoothLow)/(smoothHigh-smoothLow) : bin/255;
      tones[bin]=Math.pow(Math.max(0,Math.min(1,stretched)),.82);
    }
    for(let i=0;i<light.length;i++){
      const current=tones[bins[i]];
      // Follow high-contrast motion quickly while damping small fluctuations.
      const delta=current-light[i];
      const blend=Math.min(.94,.54+Math.abs(delta));
      light[i]=reset ? current : light[i]+blend*delta;
    }
    // Default tone settings can reuse the luminance buffer directly.
    const effected=gamma===1 && !invert && depth===0
      ? light
      : asciiEffects.transform(light,cols,rows,gamma,invert,depth);
    if(invert || depth){
      for(let i=0;i<effected.length;i++)if(!pixels[i*4+3])effected[i]=0;
    }
    firstFrame=false;
    ink.globalAlpha=1; ink.fillStyle='#000'; ink.fillRect(0,0,w,h);
    ink.font='600 '+(cellW*1.62)+'px monospace';
    ink.textAlign='center'; ink.textBaseline='middle';
    const vertical=motionMode!=='horizontal';
    for(let y=vertical?-1:0;y<rows && glyphs.length;y++){
      for(let x=vertical?0:-1;x<cols;x++){
        const col=Math.max(0,x), row=Math.max(0,y), i=row*cols+col;
        const travel=wave ? asciiEffects.travel(motionMode,x,y,frame.timestamp) : 0;
        const steps=Math.floor(travel), fraction=travel-steps;
        const next=vertical?Math.min(rows-1,row+1)*cols+col:row*cols+Math.min(cols-1,col+1);
        const l=effected[i]+(effected[next]-effected[i])*fraction;
        const neighbors=(effected[col?i-1:i]+effected[col+1<cols?i+1:i]+effected[row?i-cols:i]+effected[row+1<rows?i+cols:i])/4;
        const baseTone=Math.max(0,Math.min(1,l+.5*(l-neighbors)));
        if(baseTone<.025)continue;
        const tone=Math.min(1,baseTone*brightness);
        // A moving glyph keeps its identity. Only its opacity follows the video.
        const seed=Math.imul(x-(vertical?0:steps),73856093)^Math.imul(y-(vertical?steps:0),19349663);
        const glyph=wave ? glyphs[((seed^(seed>>>13))>>>0)%glyphs.length] : glyphs[palette.ramp[Math.round(tone*255)]];
        ink.globalAlpha=tone*(wave && motionMode==='rain' ? asciiEffects.rain(col,y,rows,frame.timestamp) : 1);
        const px=(x+.5+(vertical?0:fraction))*cellW,py=(y+.5+(vertical?fraction:0))*cellH;
        if(color==='source'){
          ink.fillStyle=sourceInk(pixels,4*i);
          ink.fillText(glyph.char,px,py,cellW*1.25);
        }else{
          ink.drawImage(glyph.tile,px-glyph.tile.width/2,py-glyph.tile.height/2);
        }
      }
    }
    return surface;
  };
}

export async function encodeFast(file,options,signal,progress) {
  signal.throwIfAborted();
  if(!globalThis.VideoEncoder)throw Error('Use a browser with WebCodecs support on HTTPS or localhost.');
  const input=new Input({source:new BlobSource(file),formats:ALL_FORMATS});
  const target=new BufferTarget();
  const output=new Output({format:new Mp4OutputFormat(),target});
  let stop;
  try{
    const conversion=await Conversion.init({input,output,
      video:{...(options.original ? {quality:QUALITY_HIGH} : {frameRate:15}),
        forceTranscode:true,processedWidth:options.w,processedHeight:options.h,
        process:frameRenderer(options)}});
    if(!conversion.isValid || conversion.discardedTracks.length)throw Error('This browser cannot encode all tracks at this size. Try HD (720p) or another browser.');
    stop=()=>{conversion.cancel().catch(()=>{});};
    signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted){stop();signal.throwIfAborted();}
    let last=-1;
    conversion.onProgress=fraction=>{
      const percent=Math.round(fraction*100);
      if(percent!==last){last=percent;progress(percent);}
    };
    await conversion.execute();
    return new Blob([target.buffer],{type:'video/mp4'});
  }finally{
    if(stop)signal.removeEventListener('abort',stop);
    input.dispose();
  }
}

// Some browsers can play and record codecs that they don't expose to WebCodecs.
export async function encodeVideo(file,options,signal,progress) {
  try {
    return await encodeFast(file,options,signal,progress);
  } catch (fastError) {
    signal.throwIfAborted();
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) throw fastError;
    progress(0,true);
    const video=document.createElement('video'), screen=document.createElement('canvas');
    screen.width=options.w; screen.height=options.h;
    const ctx=screen.getContext('2d',{alpha:false});
    const render=frameRenderer(options);
    const fps=options.original ? 30 : 15;
    const url=URL.createObjectURL(file), tracks=[];
    let recorder, animation;
    try {
      video.playsInline=true;
      const chunks=[];
      await new Promise((resolve,reject)=>{
        signal.addEventListener('abort',()=>reject(signal.reason),{once:true});
        video.onerror=()=>reject(fastError);
        video.onloadeddata=async()=>{
          try {
            const capture=video.captureStream || video.mozCaptureStream;
            if(!capture)throw Error('Audio-preserving export is unavailable in this browser.');
            const stream=screen.captureStream(fps), original=capture.call(video);
            tracks.push(...stream.getTracks(),...original.getTracks());
            for(const track of original.getAudioTracks())stream.addTrack(track);
            const type=['video/mp4','video/webm'].find(mime=>MediaRecorder.isTypeSupported(mime));
            recorder=new MediaRecorder(stream,type?{mimeType:type}:undefined);
            recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
            recorder.onerror=()=>reject(Error('Recording failed. Try a smaller export size.'));
            recorder.onstop=resolve;
            video.onended=()=>{if(recorder.state!=='inactive')recorder.stop();};
            let previous=-1;
            const paint=()=>{
              if(video.currentTime-previous>=1/fps){
                previous=video.currentTime;
                ctx.drawImage(render({timestamp:previous,draw:(c,...args)=>c.drawImage(video,...args)}),0,0);
                progress(Math.floor(100*previous/video.duration),true);
              }
              animation=requestAnimationFrame(paint);
            };
            paint(); recorder.start(1000); await video.play();
          }catch(error){reject(error);}
        };
        video.src=url;
      });
      signal.throwIfAborted();
      if(!chunks.length)throw Error('The encoder produced an empty file.');
      return new Blob(chunks,{type:recorder.mimeType.split(';')[0]});
    }finally{
      cancelAnimationFrame(animation);
      if(recorder && recorder.state!=='inactive')recorder.stop();
      for(const track of tracks)track.stop();
      video.onloadeddata=video.onerror=video.onended=null;
      video.pause(); video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url);
    }
  }
}
