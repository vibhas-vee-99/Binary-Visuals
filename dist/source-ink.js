// Cache source hues. Glyph opacity carries the brightness of each cell.
globalThis.sourceInk = (() => {
  const hues = new Array(32768);
  return (pixels, offset) => {
    const r=pixels[offset]>>3, g=pixels[offset+1]>>3, b=pixels[offset+2]>>3;
    const key=(r<<10)|(g<<5)|b;
    if (!hues[key]) {
      const scale=255/Math.max(1,r,g,b);
      hues[key]='rgb('+Math.round(r*scale)+' '+Math.round(g*scale)+' '+Math.round(b*scale)+')';
    }
    return hues[key];
  };
})();
