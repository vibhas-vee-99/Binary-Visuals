# Binary-Visuals

Binary-Visuals turns images, video, and camera frames into ASCII art in the browser. Start with a sample in the [character studio](https://binary-visuals.vercel.app), change the ink color, then use **Capture** to save a frame as a PNG.

## Run locally

From the repository root, serve the shipped files with Python 3.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open [the local studio](http://localhost:8000). Choose a video to try playback or **Download ASCII video**. For live input, select **Start camera** and allow access in the browser.

## How the renderer picks a character

The [glyph mapper](dist/ascii-mapping.js) draws each character on a small canvas and counts how much of the tile it covers. It sorts the glyphs by coverage and builds a 256-entry brightness lookup, so the renderer can pick a character for each tone without measuring the font again. The [studio controls](dist/studio.js) and [video export worker](dist/encode-worker.mjs) are included in the static distribution.
