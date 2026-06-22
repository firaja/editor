# Editor Pro — Layered Image Editor

A 100% client-side image editor built with plain **HTML + CSS + JavaScript**. No build step, no frameworks, no server-side code. Everything runs in the browser; your images never leave your machine.

## Features

- **Open a base image** to start a document (or drag & drop one onto the canvas).
- **Stack image layers** on top of the base image (each new image becomes its own editable layer).
- **Layers panel**: select, reorder (▲ / ▼), toggle visibility (👁), and delete layers. The base image is locked as the background.
- **Interactive transform** on the canvas:
  - Drag inside a layer to **move** it.
  - Drag the corner/edge handles to **resize** (hold **Shift** to keep the aspect ratio).
  - Drag the top handle to **rotate** (hold **Shift** to snap to 15°).
- **Adjustments per layer**: opacity, brightness, contrast, saturation, hue, blur, grayscale, sepia, invert.
- **Realistic blending** to make a layer sit naturally over the background:
  - **Edge feather** — fades the layer's hard rectangular edges so it melts into the scene.
  - **Color temperature** — warm/cool shift to match the lighting of the background.
  - **Film grain** — adds matching noise/texture so a clean cut-out doesn't look too crisp.
  - **Drop shadow** — color, opacity, softness, and X/Y offset to ground the object (shadow direction stays consistent regardless of rotation).
- **Color tint** with adjustable strength and **blend modes** (multiply, screen, overlay, etc.).
- **Flip** horizontal/vertical, **center**, and **reset** adjustments.
- **Zoom** (fit / + / −) with `Ctrl/Cmd + =`, `-`, `0`.
- **Export** the composited result as a transparent **PNG**.

## Usage

Because it is pure static files, just open `index.html` in a browser. For best results (some browsers restrict `file://`), serve it locally:

```bash
# any static server works, e.g.:
python3 -m http.server 8000
# then open http://localhost:8000
```

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Move selected layer | Arrow keys (Shift = ×10) |
| Delete selected layer | Delete / Backspace |
| Zoom in / out | Ctrl/Cmd + `=` / `-` |
| Fit to screen | Ctrl/Cmd + `0` |

## Files

- `index.html` — markup and panels
- `styles.css` — dark editor UI
- `app.js` — all editor logic (rendering, layers, transforms, effects, export)
