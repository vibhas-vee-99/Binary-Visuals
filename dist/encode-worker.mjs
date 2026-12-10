import {encodeFast} from './encode.mjs';

self.onmessage = async ({data: {file, options}}) => {
  const size = options.w + '×' + options.h;
  try {
    const blob = await encodeFast(file, options, new AbortController().signal,
      percent => self.postMessage({percent, size}));
    self.postMessage({blob, size});
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
