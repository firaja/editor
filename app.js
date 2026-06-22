/* ============================================================
   Editor Pro — frontend-only layered image editor
   Pure HTML + CSS + JavaScript (no frameworks, no server).
   ============================================================ */

(() => {
  "use strict";

  // ---------- DOM ----------
  const $ = (id) => document.getElementById(id);

  const canvas = $("canvas");
  const overlay = $("overlay");
  const ctx = canvas.getContext("2d");
  const octx = overlay.getContext("2d");

  const canvasWrap = $("canvasWrap");
  const stage = $("stage");
  const emptyState = $("emptyState");

  const fileBase = $("fileBase");
  const fileLayer = $("fileLayer");

  const layerList = $("layerList");
  const propsBody = $("propsBody");
  const noSelection = $("noSelection");

  // ---------- State ----------
  const state = {
    docW: 0,
    docH: 0,
    zoom: 1,
    layers: [],          // bottom -> top
    selectedId: null,
    nextId: 1,
  };

  const HANDLE = 8;        // half-size of handle box in screen px
  const ROT_OFFSET = 26;   // distance of rotation handle above the box (screen px)
  const MIN_SIZE = 8;      // min layer size in doc px

  // ---------- Layer factory ----------
  function makeLayer(img, name, isBase = false) {
    return {
      id: state.nextId++,
      name,
      img,
      isBase,
      visible: true,
      x: state.docW / 2,
      y: state.docH / 2,
      w: img.naturalWidth,
      h: img.naturalHeight,
      rotation: 0,
      flipH: false,
      flipV: false,
      opacity: 1,
      blend: "source-over",
      effects: {
        brightness: 100,
        contrast: 100,
        saturation: 100,
        hue: 0,
        blur: 0,
        grayscale: 0,
        sepia: 0,
        invert: 0,
        temperature: 0, // -100 cool .. +100 warm
        feather: 0,     // px of soft edge
        grain: 0,       // 0..100 film grain amount
      },
      tint: { color: "#ff0000", strength: 0 },
      shadow: { enabled: false, color: "#000000", opacity: 50, blur: 20, offsetX: 12, offsetY: 12 },
      thumb: makeThumb(img),
    };
  }

  function defaultEffects() {
    return {
      brightness: 100, contrast: 100, saturation: 100, hue: 0, blur: 0,
      grayscale: 0, sepia: 0, invert: 0, temperature: 0, feather: 0, grain: 0,
    };
  }

  // ---------- Thumbnails ----------
  function makeThumb(img) {
    const size = 80;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const tctx = c.getContext("2d");
    const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight);
    const w = img.naturalWidth * scale;
    const h = img.naturalHeight * scale;
    tctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    return c.toDataURL();
  }

  // ---------- Image loading ----------
  function loadImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = reader.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // ---------- Setup base / document ----------
  async function openBase(file) {
    const img = await loadImageFile(file);
    state.docW = img.naturalWidth;
    state.docH = img.naturalHeight;
    state.layers = [];
    state.nextId = 1;

    const base = makeLayer(img, "Background", true);
    state.layers.push(base);
    state.selectedId = base.id;

    resizeCanvases();
    fitToScreen();
    canvasWrap.classList.add("active");
    emptyState.classList.add("hidden");

    $("btnAddLayer").disabled = false;
    $("btnAddLayer2").disabled = false;
    $("btnExport").disabled = false;

    renderAll();
    buildLayerList();
    syncProps();
  }

  async function addLayer(file) {
    if (!state.docW) return;
    const img = await loadImageFile(file);
    const name = file.name.replace(/\.[^.]+$/, "") || `Layer ${state.layers.length}`;
    const layer = makeLayer(img, name, false);

    // Fit new layer to at most ~60% of the doc, keep its ratio.
    const maxW = state.docW * 0.6;
    const maxH = state.docH * 0.6;
    const s = Math.min(1, maxW / layer.w, maxH / layer.h);
    layer.w *= s;
    layer.h *= s;

    state.layers.push(layer);
    state.selectedId = layer.id;
    renderAll();
    buildLayerList();
    syncProps();
  }

  // ---------- Canvas sizing & zoom ----------
  function resizeCanvases() {
    canvas.width = state.docW;
    canvas.height = state.docH;
    applyZoom();
  }

  function applyZoom() {
    const dispW = Math.round(state.docW * state.zoom);
    const dispH = Math.round(state.docH * state.zoom);
    canvas.style.width = dispW + "px";
    canvas.style.height = dispH + "px";
    overlay.style.width = dispW + "px";
    overlay.style.height = dispH + "px";
    overlay.width = dispW;
    overlay.height = dispH;
    $("zoomLabel").textContent = Math.round(state.zoom * 100) + "%";
    renderOverlay();
  }

  function fitToScreen() {
    const pad = 48;
    const availW = stage.clientWidth - pad;
    const availH = stage.clientHeight - pad;
    const z = Math.min(availW / state.docW, availH / state.docH, 1);
    state.zoom = Math.max(0.05, z);
    applyZoom();
  }

  function setZoom(z) {
    state.zoom = Math.min(8, Math.max(0.05, z));
    applyZoom();
  }

  // ---------- Filters ----------
  function buildFilter(layer) {
    const e = layer.effects;
    const parts = [];
    if (e.brightness !== 100) parts.push(`brightness(${e.brightness}%)`);
    if (e.contrast !== 100) parts.push(`contrast(${e.contrast}%)`);
    if (e.saturation !== 100) parts.push(`saturate(${e.saturation}%)`);
    if (e.hue !== 0) parts.push(`hue-rotate(${e.hue}deg)`);
    if (e.blur > 0) parts.push(`blur(${e.blur}px)`);
    if (e.grayscale > 0) parts.push(`grayscale(${e.grayscale}%)`);
    if (e.sepia > 0) parts.push(`sepia(${e.sepia}%)`);
    if (e.invert > 0) parts.push(`invert(${e.invert}%)`);
    return parts.length ? parts.join(" ") : "none";
  }

  // ---------- Rendering ----------
  function renderAll() {
    renderMain();
    renderOverlay();
  }

  function renderMain() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const layer of state.layers) {
      if (!layer.visible) continue;
      drawLayer(ctx, layer);
    }
  }

  function applyTransform(targetCtx, layer) {
    targetCtx.translate(layer.x, layer.y);
    targetCtx.rotate((layer.rotation * Math.PI) / 180);
    targetCtx.scale(layer.flipH ? -1 : 1, layer.flipV ? -1 : 1);
  }

  function drawLayer(targetCtx, layer) {
    const source = buildLayerSource(layer); // image + feather + temperature + grain baked in
    const blend = layer.isBase ? "source-over" : layer.blend;

    // 1) Drop shadow pass — casts a soft shadow from the layer silhouette.
    if (layer.shadow.enabled && !layer.isBase) {
      targetCtx.save();
      targetCtx.globalAlpha = layer.opacity;
      targetCtx.shadowColor = rgba(layer.shadow.color, layer.shadow.opacity / 100);
      targetCtx.shadowBlur = layer.shadow.blur;
      targetCtx.shadowOffsetX = layer.shadow.offsetX;
      targetCtx.shadowOffsetY = layer.shadow.offsetY;
      applyTransform(targetCtx, layer);
      targetCtx.drawImage(source, -layer.w / 2, -layer.h / 2, layer.w, layer.h);
      targetCtx.restore();
    }

    // 2) Main pass — color adjustments via filter.
    targetCtx.save();
    targetCtx.globalAlpha = layer.opacity;
    targetCtx.globalCompositeOperation = blend;
    targetCtx.filter = buildFilter(layer);
    applyTransform(targetCtx, layer);
    targetCtx.drawImage(source, -layer.w / 2, -layer.h / 2, layer.w, layer.h);
    targetCtx.restore();

    // 3) Color tint pass — solid color masked by the (feathered) shape.
    if (layer.tint.strength > 0) {
      const tinted = buildTint(layer, source);
      targetCtx.save();
      targetCtx.globalAlpha = layer.opacity * (layer.tint.strength / 100);
      targetCtx.globalCompositeOperation = blend;
      applyTransform(targetCtx, layer);
      targetCtx.drawImage(tinted, -layer.w / 2, -layer.h / 2, layer.w, layer.h);
      targetCtx.restore();
    }
  }

  // ---------- Layer source compositing (feather + temperature + grain) ----------
  const srcCanvas = document.createElement("canvas");
  const maskCanvas = document.createElement("canvas");
  const tintCanvas = document.createElement("canvas");

  function buildLayerSource(layer) {
    const iw = layer.img.naturalWidth;
    const ih = layer.img.naturalHeight;
    srcCanvas.width = iw;
    srcCanvas.height = ih;
    const c = srcCanvas.getContext("2d");
    c.clearRect(0, 0, iw, ih);
    c.globalCompositeOperation = "source-over";
    c.globalAlpha = 1;
    c.drawImage(layer.img, 0, 0);

    const e = layer.effects;

    // Color temperature: warm or cool overlay clipped to the image shape.
    if (e.temperature && e.temperature !== 0) {
      const warm = e.temperature > 0;
      const amt = Math.min(0.5, Math.abs(e.temperature) / 100 * 0.5);
      c.save();
      c.globalCompositeOperation = "source-atop";
      c.globalAlpha = amt;
      c.fillStyle = warm ? "#ff8a2a" : "#2aa0ff";
      c.fillRect(0, 0, iw, ih);
      c.restore();
    }

    // Film grain: subtle monochrome noise clipped to the image shape.
    if (e.grain && e.grain > 0) {
      const noise = getNoise(layer, iw, ih);
      c.save();
      c.globalCompositeOperation = "source-atop";
      c.globalAlpha = Math.min(0.85, e.grain / 100 * 0.6);
      c.drawImage(noise, 0, 0, iw, ih);
      c.restore();
    }

    // Edge feather: fade rectangular edges to transparent.
    if (e.feather && e.feather > 0) {
      const f = Math.min(e.feather, Math.min(iw, ih) / 2 - 1);
      maskCanvas.width = iw;
      maskCanvas.height = ih;
      const m = maskCanvas.getContext("2d");
      m.clearRect(0, 0, iw, ih);
      m.globalCompositeOperation = "source-over";
      m.fillStyle = "#fff";
      m.fillRect(0, 0, iw, ih);
      // carve soft edges
      m.globalCompositeOperation = "destination-out";
      edgeGradient(m, 0, 0, f, 0, iw, ih, "x", false);   // left
      edgeGradient(m, iw, 0, iw - f, 0, iw, ih, "x", true); // right
      edgeGradient(m, 0, 0, 0, f, iw, ih, "y", false);   // top
      edgeGradient(m, 0, ih, 0, ih - f, iw, ih, "y", true); // bottom

      c.save();
      c.globalCompositeOperation = "destination-in";
      c.drawImage(maskCanvas, 0, 0);
      c.restore();
    }

    return srcCanvas;
  }

  function edgeGradient(m, x0, y0, x1, y1, iw, ih, dir, far) {
    const g = m.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    m.fillStyle = g;
    if (dir === "x") {
      const fx = far ? Math.min(x0, x1) : 0;
      const fw = far ? iw - Math.min(x0, x1) : Math.max(x0, x1);
      m.fillRect(fx, 0, fw, ih);
    } else {
      const fy = far ? Math.min(y0, y1) : 0;
      const fh = far ? ih - Math.min(y0, y1) : Math.max(y0, y1);
      m.fillRect(0, fy, iw, fh);
    }
  }

  // Cached noise tile per layer (regenerated only when amount toggles on).
  function getNoise(layer, iw, ih) {
    if (!layer._noise || layer._noise.width !== iw || layer._noise.height !== ih) {
      const n = document.createElement("canvas");
      n.width = iw;
      n.height = ih;
      const nctx = n.getContext("2d");
      const imgData = nctx.createImageData(iw, ih);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = (Math.random() * 255) | 0;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = 255;
      }
      nctx.putImageData(imgData, 0, 0);
      layer._noise = n;
    }
    return layer._noise;
  }

  // offscreen tint = solid color masked by the layer source alpha (feather-aware)
  function buildTint(layer, source) {
    const iw = source.width;
    const ih = source.height;
    tintCanvas.width = iw;
    tintCanvas.height = ih;
    const tctx = tintCanvas.getContext("2d");
    tctx.clearRect(0, 0, iw, ih);
    tctx.globalCompositeOperation = "source-over";
    tctx.drawImage(source, 0, 0);
    tctx.globalCompositeOperation = "source-in";
    tctx.fillStyle = layer.tint.color;
    tctx.fillRect(0, 0, iw, ih);
    tctx.globalCompositeOperation = "source-over";
    return tintCanvas;
  }

  // "#rrggbb" + alpha -> "rgba(...)"
  function rgba(hex, a) {
    const h = hex.replace("#", "");
    const r = parseInt(h.substring(0, 2), 16);
    const g = parseInt(h.substring(2, 4), 16);
    const b = parseInt(h.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  // ---------- Geometry helpers ----------
  function axes(layer) {
    const rad = (layer.rotation * Math.PI) / 180;
    return {
      ux: { x: Math.cos(rad), y: Math.sin(rad) },
      uy: { x: -Math.sin(rad), y: Math.cos(rad) },
    };
  }

  // corner/edge local signs
  const HANDLES = [
    { id: "nw", sx: -1, sy: -1, type: "corner" },
    { id: "n", sx: 0, sy: -1, type: "edge" },
    { id: "ne", sx: 1, sy: -1, type: "corner" },
    { id: "e", sx: 1, sy: 0, type: "edge" },
    { id: "se", sx: 1, sy: 1, type: "corner" },
    { id: "s", sx: 0, sy: 1, type: "edge" },
    { id: "sw", sx: -1, sy: 1, type: "corner" },
    { id: "w", sx: -1, sy: 0, type: "edge" },
  ];

  function handleWorld(layer, sx, sy) {
    const { ux, uy } = axes(layer);
    const hx = (sx * layer.w) / 2;
    const hy = (sy * layer.h) / 2;
    return {
      x: layer.x + hx * ux.x + hy * uy.x,
      y: layer.y + hx * ux.y + hy * uy.y,
    };
  }

  function rotationHandleWorld(layer) {
    const { uy } = axes(layer);
    const top = handleWorld(layer, 0, -1);
    const off = ROT_OFFSET / state.zoom;
    return { x: top.x + uy.x * -off, y: top.y + uy.y * -off };
  }

  // world point -> local coords centered on layer
  function worldToLocal(layer, px, py) {
    const { ux, uy } = axes(layer);
    const dx = px - layer.x;
    const dy = py - layer.y;
    return {
      x: dx * ux.x + dy * ux.y,
      y: dx * uy.x + dy * uy.y,
    };
  }

  function getSelected() {
    return state.layers.find((l) => l.id === state.selectedId) || null;
  }

  // ---------- Overlay (selection UI) ----------
  function renderOverlay() {
    octx.clearRect(0, 0, overlay.width, overlay.height);
    const layer = getSelected();
    if (!layer || !layer.visible) return;

    const z = state.zoom;
    octx.save();
    octx.translate(layer.x * z, layer.y * z);
    octx.rotate((layer.rotation * Math.PI) / 180);

    const w = layer.w * z;
    const h = layer.h * z;

    // bounding box
    octx.strokeStyle = "#5b8cff";
    octx.lineWidth = 1.5;
    octx.setLineDash([6, 4]);
    octx.strokeRect(-w / 2, -h / 2, w, h);
    octx.setLineDash([]);

    // rotation stem + handle
    octx.beginPath();
    octx.moveTo(0, -h / 2);
    octx.lineTo(0, -h / 2 - ROT_OFFSET);
    octx.stroke();
    drawHandle(0, -h / 2 - ROT_OFFSET, true);

    // resize handles
    for (const hd of HANDLES) {
      drawHandle((hd.sx * w) / 2, (hd.sy * h) / 2, false);
    }
    octx.restore();
  }

  function drawHandle(x, y, circle) {
    octx.fillStyle = "#ffffff";
    octx.strokeStyle = "#5b8cff";
    octx.lineWidth = 1.5;
    if (circle) {
      octx.beginPath();
      octx.arc(x, y, HANDLE, 0, Math.PI * 2);
      octx.fill();
      octx.stroke();
    } else {
      octx.fillRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2);
      octx.strokeRect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2);
    }
  }

  // ---------- Hit testing ----------
  function eventToDoc(ev) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) / state.zoom,
      y: (ev.clientY - rect.top) / state.zoom,
    };
  }

  function hitTest(layer, dx, dy) {
    // returns: 'rotate' | handle id | 'move' | null
    const tol = (HANDLE + 3) / state.zoom;

    const rot = rotationHandleWorld(layer);
    if (Math.hypot(dx - rot.x, dy - rot.y) <= tol) return "rotate";

    for (const hd of HANDLES) {
      const p = handleWorld(layer, hd.sx, hd.sy);
      if (Math.hypot(dx - p.x, dy - p.y) <= tol) return hd.id;
    }

    const local = worldToLocal(layer, dx, dy);
    if (Math.abs(local.x) <= layer.w / 2 && Math.abs(local.y) <= layer.h / 2) return "move";
    return null;
  }

  function topLayerAt(dx, dy) {
    for (let i = state.layers.length - 1; i >= 0; i--) {
      const l = state.layers[i];
      if (!l.visible) continue;
      const local = worldToLocal(l, dx, dy);
      if (Math.abs(local.x) <= l.w / 2 && Math.abs(local.y) <= l.h / 2) return l;
    }
    return null;
  }

  // ---------- Interaction ----------
  let drag = null;

  overlay.parentElement.style.touchAction = "none";

  function onPointerDown(ev) {
    if (!state.docW) return;
    const { x, y } = eventToDoc(ev);
    let layer = getSelected();
    let mode = layer ? hitTest(layer, x, y) : null;

    if (!mode) {
      // try selecting another layer under the cursor
      const hit = topLayerAt(x, y);
      if (hit) {
        state.selectedId = hit.id;
        layer = hit;
        buildLayerList();
        syncProps();
        renderOverlay();
        mode = "move";
      } else {
        return;
      }
    }

    canvasWrap.setPointerCapture?.(ev.pointerId);
    const HD = HANDLES.find((h) => h.id === mode);

    drag = {
      mode,
      layer,
      startX: x,
      startY: y,
      orig: {
        x: layer.x, y: layer.y, w: layer.w, h: layer.h, rotation: layer.rotation,
      },
      hd: HD || null,
      ratio: layer.w / layer.h,
      startAngle: Math.atan2(y - layer.y, x - layer.x),
    };
    ev.preventDefault();
  }

  function onPointerMove(ev) {
    if (!drag) {
      updateCursor(ev);
      return;
    }
    const { x, y } = eventToDoc(ev);
    const L = drag.layer;
    const o = drag.orig;

    if (drag.mode === "move") {
      L.x = o.x + (x - drag.startX);
      L.y = o.y + (y - drag.startY);
    } else if (drag.mode === "rotate") {
      const ang = Math.atan2(y - L.y, x - L.x);
      let deg = o.rotation + ((ang - drag.startAngle) * 180) / Math.PI;
      if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
      L.rotation = ((deg + 180) % 360 + 360) % 360 - 180;
    } else {
      resizeLayer(L, drag, x, y, ev.shiftKey);
    }

    renderAll();
    syncTransformInputs();
  }

  function resizeLayer(L, drag, mx, my, keepRatio) {
    const o = drag.orig;
    const hd = drag.hd;
    // axes from original rotation
    const rad = (o.rotation * Math.PI) / 180;
    const ux = { x: Math.cos(rad), y: Math.sin(rad) };
    const uy = { x: -Math.sin(rad), y: Math.cos(rad) };

    // anchor = opposite corner/edge (fixed point in world)
    const anchorWorld = {
      x: o.x + (-hd.sx * o.w / 2) * ux.x + (-hd.sy * o.h / 2) * uy.x,
      y: o.y + (-hd.sx * o.w / 2) * ux.y + (-hd.sy * o.h / 2) * uy.y,
    };

    const dx = mx - anchorWorld.x;
    const dy = my - anchorWorld.y;
    const projX = dx * ux.x + dy * ux.y; // along local x
    const projY = dx * uy.x + dy * uy.y; // along local y

    let newW = o.w;
    let newH = o.h;

    if (hd.sx !== 0) newW = Math.max(MIN_SIZE, Math.abs(projX));
    if (hd.sy !== 0) newH = Math.max(MIN_SIZE, Math.abs(projY));

    if (keepRatio && hd.type === "corner") {
      const ratio = drag.ratio;
      // drive by the larger relative change
      if (newW / o.w > newH / o.h) newH = newW / ratio;
      else newW = newH * ratio;
    }

    // new center keeps anchor fixed
    const signX = hd.sx !== 0 ? Math.sign(projX || hd.sx) : 0;
    const signY = hd.sy !== 0 ? Math.sign(projY || hd.sy) : 0;

    const cx = anchorWorld.x + signX * (newW / 2) * ux.x + signY * (newH / 2) * uy.x;
    const cy = anchorWorld.y + signX * (newW / 2) * ux.y + signY * (newH / 2) * uy.y;

    L.w = newW;
    L.h = newH;
    L.x = cx;
    L.y = cy;
  }

  function onPointerUp(ev) {
    if (drag) {
      canvasWrap.releasePointerCapture?.(ev.pointerId);
      drag = null;
    }
  }

  function updateCursor(ev) {
    const layer = getSelected();
    if (!layer) { canvasWrap.style.cursor = "default"; return; }
    const { x, y } = eventToDoc(ev);
    const mode = hitTest(layer, x, y);
    let cursor = "default";
    if (mode === "move") cursor = "move";
    else if (mode === "rotate") cursor = "grab";
    else if (mode) cursor = "nwse-resize";
    else if (topLayerAt(x, y)) cursor = "pointer";
    canvasWrap.style.cursor = cursor;
  }

  canvasWrap.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);

  // ---------- Layer list UI ----------
  function buildLayerList() {
    layerList.innerHTML = "";
    // show top layer first
    for (let i = state.layers.length - 1; i >= 0; i--) {
      const layer = state.layers[i];
      const li = document.createElement("li");
      li.className = "layer-item" + (layer.id === state.selectedId ? " selected" : "") + (layer.visible ? "" : " hidden-layer");
      li.dataset.id = layer.id;

      const img = document.createElement("img");
      img.className = "layer-thumb";
      img.src = layer.thumb;

      const meta = document.createElement("div");
      meta.className = "layer-meta";
      const nm = document.createElement("div");
      nm.className = "layer-name";
      nm.textContent = layer.name;
      const sub = document.createElement("div");
      sub.className = "layer-sub";
      sub.textContent = layer.isBase ? "Background" : `${Math.round(layer.w)}×${Math.round(layer.h)}`;
      meta.appendChild(nm);
      meta.appendChild(sub);

      const actions = document.createElement("div");
      actions.className = "layer-actions";

      const visBtn = iconButton(layer.visible ? "👁" : "🚫", "Toggle visibility", (e) => {
        e.stopPropagation();
        layer.visible = !layer.visible;
        renderAll();
        buildLayerList();
      });

      const upBtn = iconButton("▲", "Move up", (e) => {
        e.stopPropagation();
        moveLayer(layer, +1);
      });
      upBtn.disabled = i === state.layers.length - 1;

      const downBtn = iconButton("▼", "Move down", (e) => {
        e.stopPropagation();
        moveLayer(layer, -1);
      });
      downBtn.disabled = i === 0;

      actions.appendChild(visBtn);
      actions.appendChild(upBtn);
      actions.appendChild(downBtn);

      if (layer.isBase) {
        const badge = document.createElement("span");
        badge.className = "layer-badge";
        badge.textContent = "BG";
        actions.appendChild(badge);
      } else {
        const delBtn = iconButton("🗑", "Delete layer", (e) => {
          e.stopPropagation();
          state.selectedId = layer.id;
          deleteSelected();
        });
        delBtn.classList.add("del-btn");
        actions.appendChild(delBtn);
      }

      li.appendChild(img);
      li.appendChild(meta);
      li.appendChild(actions);

      li.addEventListener("click", () => {
        state.selectedId = layer.id;
        buildLayerList();
        syncProps();
        renderOverlay();
      });

      layerList.appendChild(li);
    }
  }

  function iconButton(label, title, onClick) {
    const b = document.createElement("button");
    b.className = "icon-btn";
    b.title = title;
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  }

  function moveLayer(layer, dir) {
    const i = state.layers.indexOf(layer);
    const j = i + dir;
    if (j < 0 || j >= state.layers.length) return;
    state.layers.splice(i, 1);
    state.layers.splice(j, 0, layer);
    renderAll();
    buildLayerList();
  }

  function deleteSelected() {
    const layer = getSelected();
    if (!layer || layer.isBase) return;
    state.layers = state.layers.filter((l) => l.id !== layer.id);
    state.selectedId = state.layers.length ? state.layers[state.layers.length - 1].id : null;
    renderAll();
    buildLayerList();
    syncProps();
  }

  // ---------- Properties binding ----------
  function syncProps() {
    const layer = getSelected();
    if (!layer) {
      propsBody.hidden = true;
      noSelection.hidden = false;
      $("btnResetLayer").disabled = true;
      return;
    }
    propsBody.hidden = false;
    noSelection.hidden = true;
    $("btnResetLayer").disabled = false;
    $("btnDeleteLayer").disabled = layer.isBase;
    $("btnDeleteLayer").style.display = layer.isBase ? "none" : "block";

    syncTransformInputs();

    setRange("inRotation", layer.rotation, "valRotation", (v) => Math.round(v) + "°");
    setRange("inOpacity", layer.opacity * 100, "valOpacity", (v) => Math.round(v) + "%");
    setRange("inBrightness", layer.effects.brightness, "valBrightness", (v) => Math.round(v) + "%");
    setRange("inContrast", layer.effects.contrast, "valContrast", (v) => Math.round(v) + "%");
    setRange("inSaturation", layer.effects.saturation, "valSaturation", (v) => Math.round(v) + "%");
    setRange("inHue", layer.effects.hue, "valHue", (v) => Math.round(v) + "°");
    setRange("inBlur", layer.effects.blur, "valBlur", (v) => v + "px");
    setRange("inGrayscale", layer.effects.grayscale, "valGrayscale", (v) => Math.round(v) + "%");
    setRange("inSepia", layer.effects.sepia, "valSepia", (v) => Math.round(v) + "%");
    setRange("inInvert", layer.effects.invert, "valInvert", (v) => Math.round(v) + "%");
    setRange("inFeather", layer.effects.feather, "valFeather", (v) => Math.round(v) + "px");
    setRange("inTemperature", layer.effects.temperature, "valTemperature", (v) => (v > 0 ? "+" : "") + Math.round(v));
    setRange("inGrain", layer.effects.grain, "valGrain", (v) => Math.round(v) + "%");
    setRange("inTint", layer.tint.strength, "valTint", (v) => Math.round(v) + "%");
    $("inTintColor").value = layer.tint.color;
    $("inBlend").value = layer.blend;
    $("inBlend").disabled = layer.isBase;

    // Drop shadow
    const sh = layer.shadow;
    $("inShadowOn").checked = sh.enabled;
    $("inShadowOn").disabled = layer.isBase;
    $("shadowControls").hidden = !sh.enabled;
    $("inShadowColor").value = sh.color;
    setRange("inShadowOpacity", sh.opacity, "valShadowOpacity", (v) => Math.round(v) + "%");
    setRange("inShadowBlur", sh.blur, "valShadowBlur", (v) => Math.round(v) + "px");
    setRange("inShadowX", sh.offsetX, "valShadowX", (v) => Math.round(v) + "px");
    setRange("inShadowY", sh.offsetY, "valShadowY", (v) => Math.round(v) + "px");
  }

  function syncTransformInputs() {
    const layer = getSelected();
    if (!layer) return;
    $("inWidth").value = Math.round(layer.w);
    $("inHeight").value = Math.round(layer.h);
    setRange("inRotation", layer.rotation, "valRotation", (v) => Math.round(v) + "°");
  }

  function setRange(id, value, labelId, fmt) {
    $(id).value = value;
    if (labelId) $(labelId).textContent = fmt(value);
  }

  // generic effect slider wiring
  function wireEffect(id, labelId, fmt, apply) {
    const el = $(id);
    el.addEventListener("input", () => {
      const layer = getSelected();
      if (!layer) return;
      const v = parseFloat(el.value);
      apply(layer, v);
      if (labelId) $(labelId).textContent = fmt(v);
      renderAll();
    });
  }

  wireEffect("inRotation", "valRotation", (v) => Math.round(v) + "°", (l, v) => (l.rotation = v));
  wireEffect("inOpacity", "valOpacity", (v) => Math.round(v) + "%", (l, v) => (l.opacity = v / 100));
  wireEffect("inBrightness", "valBrightness", (v) => Math.round(v) + "%", (l, v) => (l.effects.brightness = v));
  wireEffect("inContrast", "valContrast", (v) => Math.round(v) + "%", (l, v) => (l.effects.contrast = v));
  wireEffect("inSaturation", "valSaturation", (v) => Math.round(v) + "%", (l, v) => (l.effects.saturation = v));
  wireEffect("inHue", "valHue", (v) => Math.round(v) + "°", (l, v) => (l.effects.hue = v));
  wireEffect("inBlur", "valBlur", (v) => v + "px", (l, v) => (l.effects.blur = v));
  wireEffect("inGrayscale", "valGrayscale", (v) => Math.round(v) + "%", (l, v) => (l.effects.grayscale = v));
  wireEffect("inSepia", "valSepia", (v) => Math.round(v) + "%", (l, v) => (l.effects.sepia = v));
  wireEffect("inInvert", "valInvert", (v) => Math.round(v) + "%", (l, v) => (l.effects.invert = v));
  wireEffect("inFeather", "valFeather", (v) => Math.round(v) + "px", (l, v) => (l.effects.feather = v));
  wireEffect("inTemperature", "valTemperature", (v) => (v > 0 ? "+" : "") + Math.round(v), (l, v) => (l.effects.temperature = v));
  wireEffect("inGrain", "valGrain", (v) => Math.round(v) + "%", (l, v) => (l.effects.grain = v));
  wireEffect("inTint", "valTint", (v) => Math.round(v) + "%", (l, v) => (l.tint.strength = v));

  // Drop shadow controls
  $("inShadowOn").addEventListener("change", () => {
    const l = getSelected(); if (!l) return;
    l.shadow.enabled = $("inShadowOn").checked;
    $("shadowControls").hidden = !l.shadow.enabled;
    renderAll();
  });
  $("inShadowColor").addEventListener("input", () => {
    const l = getSelected(); if (!l) return;
    l.shadow.color = $("inShadowColor").value; renderAll();
  });
  wireShadow("inShadowOpacity", "valShadowOpacity", (v) => Math.round(v) + "%", (s, v) => (s.opacity = v));
  wireShadow("inShadowBlur", "valShadowBlur", (v) => Math.round(v) + "px", (s, v) => (s.blur = v));
  wireShadow("inShadowX", "valShadowX", (v) => Math.round(v) + "px", (s, v) => (s.offsetX = v));
  wireShadow("inShadowY", "valShadowY", (v) => Math.round(v) + "px", (s, v) => (s.offsetY = v));

  function wireShadow(id, labelId, fmt, apply) {
    const el = $(id);
    el.addEventListener("input", () => {
      const l = getSelected(); if (!l) return;
      const v = parseFloat(el.value);
      apply(l.shadow, v);
      if (labelId) $(labelId).textContent = fmt(v);
      renderAll();
    });
  }

  $("inTintColor").addEventListener("input", () => {
    const layer = getSelected();
    if (!layer) return;
    layer.tint.color = $("inTintColor").value;
    renderAll();
  });

  $("inBlend").addEventListener("change", () => {
    const layer = getSelected();
    if (!layer) return;
    layer.blend = $("inBlend").value;
    renderAll();
  });

  // width / height number inputs
  function onSizeInput(changed) {
    const layer = getSelected();
    if (!layer) return;
    const lock = $("inLockRatio").checked;
    const ratio = layer.w / layer.h;
    let w = parseFloat($("inWidth").value);
    let h = parseFloat($("inHeight").value);
    if (changed === "w") {
      if (!isFinite(w) || w < MIN_SIZE) return;
      layer.w = w;
      if (lock) layer.h = w / ratio;
    } else {
      if (!isFinite(h) || h < MIN_SIZE) return;
      layer.h = h;
      if (lock) layer.w = h * ratio;
    }
    syncTransformInputs();
    renderAll();
  }
  $("inWidth").addEventListener("input", () => onSizeInput("w"));
  $("inHeight").addEventListener("input", () => onSizeInput("h"));

  $("btnFlipH").addEventListener("click", () => {
    const l = getSelected(); if (!l) return;
    l.flipH = !l.flipH; renderAll();
  });
  $("btnFlipV").addEventListener("click", () => {
    const l = getSelected(); if (!l) return;
    l.flipV = !l.flipV; renderAll();
  });
  $("btnCenter").addEventListener("click", () => {
    const l = getSelected(); if (!l) return;
    l.x = state.docW / 2; l.y = state.docH / 2; renderAll();
  });

  $("btnResetLayer").addEventListener("click", () => {
    const l = getSelected(); if (!l) return;
    l.rotation = 0;
    l.flipH = false; l.flipV = false;
    l.opacity = 1;
    l.blend = "source-over";
    l.effects = defaultEffects();
    l.tint = { color: l.tint.color, strength: 0 };
    l.shadow = { enabled: false, color: "#000000", opacity: 50, blur: 20, offsetX: 12, offsetY: 12 };
    l._noise = null;
    renderAll();
    syncProps();
  });

  $("btnDeleteLayer").addEventListener("click", deleteSelected);

  // ---------- Toolbar / IO ----------
  $("btnOpenBase").addEventListener("click", () => fileBase.click());
  $("btnOpenBase2").addEventListener("click", () => fileBase.click());
  $("btnAddLayer").addEventListener("click", () => fileLayer.click());
  $("btnAddLayer2").addEventListener("click", () => fileLayer.click());

  fileBase.addEventListener("change", async (e) => {
    if (e.target.files[0]) await openBase(e.target.files[0]);
    fileBase.value = "";
  });
  fileLayer.addEventListener("change", async (e) => {
    if (e.target.files[0]) await addLayer(e.target.files[0]);
    fileLayer.value = "";
  });

  $("btnExport").addEventListener("click", exportPNG);
  $("btnFit").addEventListener("click", fitToScreen);
  $("btnZoomIn").addEventListener("click", () => setZoom(state.zoom * 1.2));
  $("btnZoomOut").addEventListener("click", () => setZoom(state.zoom / 1.2));

  function exportPNG() {
    if (!state.docW) return;
    // Render clean (selection already only on overlay, so main canvas is final)
    renderMain();
    canvas.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "editor-pro-export.png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }

  // ---------- Keyboard ----------
  window.addEventListener("keydown", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    const l = getSelected();

    if ((e.key === "Delete" || e.key === "Backspace") && l && !l.isBase) {
      e.preventDefault();
      deleteSelected();
    } else if (l) {
      const step = e.shiftKey ? 10 : 1;
      if (e.key === "ArrowLeft") { l.x -= step; renderAll(); e.preventDefault(); }
      else if (e.key === "ArrowRight") { l.x += step; renderAll(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { l.y -= step; renderAll(); e.preventDefault(); }
      else if (e.key === "ArrowDown") { l.y += step; renderAll(); e.preventDefault(); }
    }

    if ((e.ctrlKey || e.metaKey) && (e.key === "=" || e.key === "+")) { setZoom(state.zoom * 1.2); e.preventDefault(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === "-") { setZoom(state.zoom / 1.2); e.preventDefault(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === "0") { fitToScreen(); e.preventDefault(); }
  });

  // ---------- Drag & drop ----------
  stage.addEventListener("dragover", (e) => { e.preventDefault(); });
  stage.addEventListener("drop", async (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file || !file.type.startsWith("image/")) return;
    if (!state.docW) await openBase(file);
    else await addLayer(file);
  });

  // refit on window resize when nothing is being dragged
  window.addEventListener("resize", () => {
    if (state.docW && !drag) applyZoom();
  });
})();
