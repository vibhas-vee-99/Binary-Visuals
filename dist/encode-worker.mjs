import {encodeFast} from './encode.mjs';

self.onmessage = async ({data: {file, options, fallback}}) => {
  for (const settings of [options, fallback].filter(Boolean)) {
    const size = settings.w + '×' + settings.h;
    try {
      const blob = await encodeFast(file, settings, new AbortController().signal,
        percent => self.postMessage({percent, size}));
      self.postMessage({blob, size});
      return;
    } catch (error) {
      if (settings === (fallback || options)) self.postMessage({error: error.message});
    }
  }
};
