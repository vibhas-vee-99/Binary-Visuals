globalThis.asciiEffects = {
  travel(mode, x, y, time) {
    if(mode==='horizontal') return time*(1.8+((y%5+5)%5)*.14);
    const speed=mode==='rain' ? 3+((x*17%11+11)%11)*.35 : 1.8+((x%5+5)%5)*.14;
    return time*speed*(mode==='up'?-1:1);
  },
  transform(values, columns, rows, gamma = 1, invert = false, depth = 0) {
    const result = new Float32Array(values.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const i = y * columns + x;
        let value = invert ? 1 - values[i] : values[i];
        value = Math.pow(Math.max(0, value), 1 / gamma);
        if (depth) {
          const dx = values[y * columns + Math.min(columns - 1, x + 1)] - values[y * columns + Math.max(0, x - 1)];
          const dy = values[Math.min(rows - 1, y + 1) * columns + x] - values[Math.max(0, y - 1) * columns + x];
          const nx = -dx * depth * 12, ny = -dy * depth * 12;
          const light = (1 - nx * .45 - ny * .65) / Math.sqrt(1 + nx * nx + ny * ny);
          value *= Math.max(.15, .4 + light * .6);
        }
        result[i] = Math.max(0, Math.min(1, value));
      }
    }
    return result;
  },
  rain(x, y, rows, time) {
    const speed = 5 + (x * 17 % 11);
    const head = (time * speed + x * 23) % (rows + 18);
    const distance = (head - y + rows + 18) % (rows + 18);
    return .2 + .8 * Math.max(0, 1 - distance / 18);
  }
};
