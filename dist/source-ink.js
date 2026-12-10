// Preserve 8-bit RGB channel ratios. Glyph opacity carries cell brightness.
globalThis.sourceInk = (() => {
  const cacheSize = 32768;
  const keys = new Int32Array(cacheSize).fill(-1);
  const colors = new Array(cacheSize);
  return (pixels, offset) => {
    const red = pixels[offset];
    const green = pixels[offset + 1];
    const blue = pixels[offset + 2];
    const key = (red << 16) | (green << 8) | blue;
    const slot = (Math.imul(key, 0x9e3779b1) >>> 17);
    if (keys[slot] !== key) {
      const scale = 255 / Math.max(1, red, green, blue);
      colors[slot] = 'rgb(' + (red * scale).toFixed(3) + ' ' +
        (green * scale).toFixed(3) + ' ' + (blue * scale).toFixed(3) + ')';
      keys[slot] = key;
    }
    return colors[slot];
  };
})();
