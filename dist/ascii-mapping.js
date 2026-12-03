// Measure at one reference size so output resolution cannot reorder glyphs.
globalThis.asciiMapping = (() => {
  let previous, cached;
  function palette(chars) {
    if (chars === previous) return cached;
    const tile = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(32, 40) : document.createElement('canvas');
    tile.width = 32; tile.height = 40;
    const ctx = tile.getContext('2d', {willReadFrequently:true});
    ctx.font = '600 32px monospace';
    const glyphs = Array.from(chars, char => {
      ctx.clearRect(0, 0, 32, 40);
      ctx.fillText(char, 2, 31, 26);
      const data = ctx.getImageData(0, 0, 32, 40).data;
      let coverage = 0;
      for (let i=3; i<data.length; i+=4) coverage += data[i];
      return {char, coverage};
    }).sort((a,b) => a.coverage-b.coverage);
    const ramp=new Array(256);
    if(glyphs.length){
      const min=glyphs[0].coverage, range=glyphs[glyphs.length-1].coverage-min;
      let g=0;
      for(let bin=0;bin<256;bin++){
        const target=min+range*bin/255;
        while(g+1<glyphs.length && target>(glyphs[g].coverage+glyphs[g+1].coverage)/2) g++;
        ramp[bin]=g;
      }
    }
    previous = chars;
    cached = {chars:glyphs.map(g => g.char), ramp};
    return cached;
  }
  function fit(sourceAspect, stageAspect, cols, rows) {
    const w = cols * Math.min(1, sourceAspect/stageAspect);
    const h = rows * Math.min(1, stageAspect/sourceAspect);
    return [(cols-w)/2, (rows-h)/2, w, h];
  }
  return {palette, fit};
})();
