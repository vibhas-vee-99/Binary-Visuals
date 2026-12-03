// Cache source hues. Glyph opacity carries the brightness of each cell.
globalThis.sourceInk = (() => {
  const hues = new Array(32768);
  return (pixels, offset) => {
    const scale=31/Math.max(1,pixels[offset],pixels[offset+1],pixels[offset+2]);
    const r=Math.round(pixels[offset]*scale), g=Math.round(pixels[offset+1]*scale), b=Math.round(pixels[offset+2]*scale);
    const key=(r<<10)|(g<<5)|b;
    if (!hues[key]) hues[key]='rgb('+Math.round(r*255/31)+' '+Math.round(g*255/31)+' '+Math.round(b*255/31)+')';
    return hues[key];
  };
})();
