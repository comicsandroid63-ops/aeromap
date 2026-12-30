/* ═══════════════════════════════════════════════════════════════════════════
 *  Zima GIS — Simbología y Personalización Avanzada (UX real en #fvTabSymbology)
 *  100% generic for ANY user layer (polygons, lines, points).
 *   1. Editor visual Drag-and-Drop del Symbol Stack (stroke/fill, reorder, edit)
 *   2. Subir SVG personalizados (marcador o relleno de trama con param(fill/outline))
 *   3. Gráficas multivariables sobre polígonos (torta, anillo, barras proporcionales)
 *   4. Rampas perceptuales + creador de rampas guardables + Cuantiles/Jenks/Log/StdDev
 *   5. Máscara selectiva por capa (recorte real destination-out sin tocar satélite)
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const _esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const _toast = (m, t = 'info') => { if (typeof window.toast === 'function') window.toast(m, t); };
  const _getLayer = (id) => {
    if (id != null) return (window.state?.layers || []).find(l => String(l.id) === String(id)) || null;
    if (typeof window.getActiveFloatingLayer === 'function') {
      const f = window.getActiveFloatingLayer();
      if (f) return f;
    }
    return (window.state?.layers || []).find(l => String(l.id) === String(window.state?.selectedLayerId)) || null;
  };
  const _numCols = (layer) => {
    const feats = layer?.geoJson?.features || [];
    if (!feats.length) return [];
    const keys = Object.keys(feats[0].properties || {}).filter(k => !k.startsWith('_'));
    return keys.filter(k => feats.slice(0, 50).some(f => Number.isFinite(parseFloat(f.properties?.[k])) && String(f.properties?.[k]).trim() !== ''));
  };

  // ── Perceptual & Cartographic Ramps ──────────────────────────────────────
  const BUILTIN_RAMPS = {
    viridis:  ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
    magma:    ['#000004', '#51127c', '#b73779', '#fc8961', '#fcfdbf'],
    inferno:  ['#000004', '#57106e', '#bc3754', '#f98e09', '#fcffa4'],
    plasma:   ['#0d0887', '#7e03a8', '#cc4778', '#f89540', '#f0f921'],
    cividis:  ['#00204d', '#414d6b', '#7c7b78', '#b9ab72', '#ffea46'],
    turbo:    ['#30123b', '#28bbec', '#a2fc3c', '#fb8022', '#7a0403'],
    spectral: ['#9e0142', '#f46d43', '#ffffbf', '#66c2a5', '#5e4fa2'],
    rdylgn:   ['#a50026', '#f46d43', '#ffffbf', '#66bd63', '#006837'],
    blues:    ['#f7fbff', '#c6dbef', '#6baed6', '#2171b5', '#08306b'],
    terrain:  ['#333399', '#00a65a', '#e6e68a', '#996633', '#ffffff']
  };
  const CUSTOM_RAMPS_KEY = 'zima_custom_color_ramps_v1';
  const _loadCustomRamps = () => {
    try { const r = JSON.parse(localStorage.getItem(CUSTOM_RAMPS_KEY) || '{}'); return (r && typeof r === 'object') ? r : {}; } catch (_) { return {}; }
  };
  const _saveCustomRamps = (obj) => { try { localStorage.setItem(CUSTOM_RAMPS_KEY, JSON.stringify(obj)); } catch (_) {} };
  const _allRamps = () => ({ ...BUILTIN_RAMPS, ..._loadCustomRamps() });

  function _hexToRgb(h) {
    let c = String(h || '#3b82f6').replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    return [parseInt(c.slice(0, 2), 16) || 0, parseInt(c.slice(2, 4), 16) || 0, parseInt(c.slice(4, 6), 16) || 0];
  }
  function _rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  }
  function sampleRamp(stops, t) {
    if (!stops || !stops.length) return '#3b82f6';
    if (stops.length === 1) return stops[0];
    const u = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(u));
    const f = u - i;
    const a = _hexToRgb(stops[i]), b = _hexToRgb(stops[i + 1]);
    return _rgbToHex(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
  }

  // Real Jenks Natural Breaks DP implementation
  function computeBreaks(values, k, method = 'quantiles') {
    const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
    if (!sorted.length) return [0, 1];
    k = Math.max(2, Math.min(12, parseInt(k, 10) || 5, sorted.length));
    const mn = sorted[0], mx = sorted[sorted.length - 1];
    if (mn === mx) return [mn, mx];

    if (method === 'equal') {
      return Array.from({ length: k + 1 }, (_, i) => mn + ((mx - mn) * i) / k);
    }
    if (method === 'log') {
      const shift = mn <= 0 ? (1 - mn) : 0;
      const lMin = Math.log10(mn + shift), lMax = Math.log10(mx + shift);
      return Array.from({ length: k + 1 }, (_, i) => Math.pow(10, lMin + ((lMax - lMin) * i) / k) - shift);
    }
    if (method === 'stddev') {
      const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
      const sd = Math.sqrt(sorted.reduce((a, b) => a + (b - mean) ** 2, 0) / sorted.length) || 1;
      const half = Math.floor(k / 2);
      const br = [];
      for (let i = -half; i <= k - half; i++) br.push(mean + i * sd);
      br[0] = Math.min(br[0], mn);
      br[br.length - 1] = Math.max(br[br.length - 1], mx);
      return br;
    }
    if (method === 'jenks') {
      // Subsample cleanly if very large for instant interactive response
      const data = sorted.length > 250 ? Array.from({ length: 250 }, (_, i) => sorted[Math.floor((i / 249) * (sorted.length - 1))]) : sorted;
      const n = data.length;
      const lower = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(0));
      const varM = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(Infinity));
      for (let i = 1; i <= k; i++) { lower[1][i] = 1; varM[1][i] = 0; }
      for (let l = 2; l <= n; l++) {
        let sum = 0, sumSq = 0, w = 0;
        for (let m = 1; m <= l; m++) {
          const i3 = l - m + 1;
          const val = data[i3 - 1];
          w++; sum += val; sumSq += val * val;
          const v = sumSq - (sum * sum) / w;
          const i4 = i3 - 1;
          if (i4 !== 0) {
            for (let j = 2; j <= k; j++) {
              if (varM[l][j] >= v + varM[i4][j - 1]) {
                lower[l][j] = i3;
                varM[l][j] = v + varM[i4][j - 1];
              }
            }
          }
        }
        lower[l][1] = 1;
        varM[l][1] = sumSq - (sum * sum) / w;
      }
      const breaks = new Array(k + 1);
      breaks[k] = data[n - 1];
      let kk = n;
      for (let j = k; j >= 2; j--) {
        const idx = Math.max(0, lower[kk][j] - 2);
        breaks[j - 1] = data[idx];
        kk = lower[kk][j] - 1;
      }
      breaks[0] = data[0];
      return breaks;
    }
    // quantiles
    return Array.from({ length: k + 1 }, (_, i) => sorted[Math.min(sorted.length - 1, Math.floor((i / k) * (sorted.length - 1)))]);
  }

  function applyProRampClassification(layerId, field, rampKey, k = 5, method = 'quantiles') {
    const layer = _getLayer(layerId);
    if (!layer?.geoJson?.features?.length || !field) return null;
    const ramps = _allRamps();
    const stops = ramps[rampKey] || BUILTIN_RAMPS.viridis;
    const vals = layer.geoJson.features.map(f => parseFloat(f.properties?.[field])).filter(Number.isFinite);
    if (!vals.length) { _toast(`"${field}" no contiene valores numéricos`, 'warning'); return null; }
    const breaks = computeBreaks(vals, k, method);
    const nCls = breaks.length - 1;
    const classes = [];
    for (let i = 0; i < nCls; i++) {
      classes.push({
        min: breaks[i],
        max: breaks[i + 1],
        color: sampleRamp(stops, nCls > 1 ? i / (nCls - 1) : 0.5)
      });
    }
    layer.symbologyType = 'graduated';
    layer.symbologyField = field;
    layer.graduatedClasses = classes;
    layer.graduatedMethod = method;
    layer.graduatedRampKey = rampKey;
    layer.graduatedColorStart = classes[0].color;
    layer.graduatedColorEnd = classes[classes.length - 1].color;
    layer.graduatedRange = { min: breaks[0], max: breaks[breaks.length - 1], range: Math.max(1e-9, breaks[breaks.length - 1] - breaks[0]) };
    if (typeof window.refreshLayerOnMap === 'function') window.refreshLayerOnMap(layer);
    if (typeof window.layoutUpdateLegend === 'function') window.layoutUpdateLegend();
    if (typeof window.debouncedSave === 'function') window.debouncedSave(layer);
    _toast(`Rampa ${rampKey} (${method}, ${nCls} clases) aplicada`, 'success');
    return classes;
  }

  function saveCustomRamp(name, stops) {
    const clean = String(name || '').trim();
    if (!clean || !Array.isArray(stops) || stops.length < 2) return false;
    const all = _loadCustomRamps();
    all[clean] = stops;
    _saveCustomRamps(all);
    _toast(`Rampa "${clean}" guardada`, 'success');
    return true;
  }
  function deleteCustomRamp(name) {
    const all = _loadCustomRamps();
    if (!all[name]) return false;
    delete all[name];
    _saveCustomRamps(all);
    _toast(`Rampa "${name}" eliminada`, 'info');
    return true;
  }

  // ── Starter SVGs (QGIS param() compatible) ───────────────────────────────
  const STARTER_SVGS = {
    estrella: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="param(fill) #f59e0b" stroke="param(outline) #78350f" stroke-width="param(outline-width) 1.5" d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`,
    arbol: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="param(fill) #16a34a" stroke="param(outline) #14532d" stroke-width="param(outline-width) 1.3" d="M12 2L6 10h3l-4 7h6v5h2v-5h6l-4-7h3z"/></svg>`,
    edificio: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="param(fill) #6366f1" stroke="param(outline) #1e1b4b" stroke-width="param(outline-width) 1.3" d="M4 21V5l8-3 8 3v16h-6v-5h-4v5H4zm4-11h2V8H8v2zm6 0h2V8h-2v2zm-6 4h2v-2H8v2zm6 0h2v-2h-2v2z"/></svg>`,
    cruces: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="param(outline) #0f172a" stroke-width="param(outline-width) 2" d="M12 4v16M4 12h16"/></svg>`
  };

  function _parameterizeSvg(rawSvg, fill, stroke, strokeWidth) {
    let svg = String(rawSvg || '').trim();
    if (!svg.includes('<svg')) return '';
    // Replace QGIS-style param() placeholders
    svg = svg
      .replace(/param\(fill\)\s*[^;"']*/gi, fill || '#6366f1')
      .replace(/param\(outline-width\)\s*[^;"']*/gi, String(strokeWidth ?? 1.5))
      .replace(/param\(outline\)\s*[^;"']*/gi, stroke || '#0f172a');
    // Inject root default fill/stroke overrides safely
    svg = svg.replace(/<svg\b([^>]*)>/i, (_, attrs) => {
      const cleaned = attrs.replace(/\s(fill|stroke|stroke-width)="[^"]*"/gi, '');
      return `<svg${cleaned} fill="${fill || '#6366f1'}" stroke="${stroke || '#0f172a'}" stroke-width="${strokeWidth ?? 1.5}">`;
    });
    return svg;
  }

  const _svgImgCache = new Map();
  function _getCachedSvgImg(cfg) {
    const svg = _parameterizeSvg(cfg.rawSvg, cfg.fill, cfg.stroke, cfg.strokeWidth);
    if (!svg) return null;
    const key = svg + '|' + (cfg.size || 24);
    let rec = _svgImgCache.get(key);
    if (rec) return rec;
    const img = new Image();
    rec = { img, loaded: false, key };
    img.onload = () => {
      rec.loaded = true;
      syncProSymUxOverlay();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    _svgImgCache.set(key, rec);
    return rec;
  }

  // ── Unified Canvas Renderer (Custom SVG, Polygon Charts, Selective Mask) ─
  function _traceGeom(ctx, geom, toPt) {
    const gt = geom?.type, co = geom?.coordinates;
    if (!gt || !co) return;
    const ring = (r) => {
      if (!r?.length) return;
      const p0 = toPt(r[0]); ctx.moveTo(p0[0], p0[1]);
      for (let i = 1; i < r.length; i++) { const p = toPt(r[i]); ctx.lineTo(p[0], p[1]); }
      ctx.closePath();
    };
    const line = (ln) => {
      if (!ln?.length) return;
      const p0 = toPt(ln[0]); ctx.moveTo(p0[0], p0[1]);
      for (let i = 1; i < ln.length; i++) { const p = toPt(ln[i]); ctx.lineTo(p[0], p[1]); }
    };
    if (gt === 'LineString') line(co);
    else if (gt === 'MultiLineString') co.forEach(line);
    else if (gt === 'Polygon') co.forEach(ring);
    else if (gt === 'MultiPolygon') co.forEach(poly => poly.forEach(ring));
  }

  function renderProSymUxOnCanvas(targetMap, cv, layers, dprOverride = null, scaleFactor = 1) {
    if (!targetMap || !cv) return false;
    const active = (layers || []).filter(l => l.visible !== false && l.geoJson?.features?.length && (l.customSvg?.enabled || l.polyChart?.enabled || l.selectiveMaskLayer?.enabled));
    if (!active.length) {
      cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
      cv.style.display = 'none';
      return false;
    }
    cv.style.display = 'block';
    const sz = targetMap.getSize();
    const dpr = dprOverride != null ? dprOverride : Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(sz.x * dpr), ph = Math.round(sz.y * dpr);
    if (cv.width !== pw || cv.height !== ph) {
      cv.width = pw; cv.height = ph;
      cv.style.width = sz.x + 'px'; cv.style.height = sz.y + 'px';
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, sz.x, sz.y);

    const toPt = (c) => { const p = targetMap.latLngToContainerPoint([c[1], c[0]]); return [p.x, p.y]; };

    for (const layer of active) {
      const feats = layer.geoJson.features;

      // A) SELECTIVE MASKING PER LAYER (true destination-out on isolated offscreen canvas)
      if (layer.selectiveMaskLayer?.enabled) {
        const mk = layer.selectiveMaskLayer;
        const off = document.createElement('canvas');
        off.width = pw; off.height = ph;
        const octx = off.getContext('2d');
        octx.setTransform(dpr, 0, 0, dpr, 0, 0);
        // 1. Draw target layer geometry on isolated offscreen canvas
        octx.strokeStyle = mk.strokeColor || layer.strokeColor || layer.color || '#92400e';
        octx.lineWidth = Math.max(1, (mk.strokeWidth || layer.strokeWidth || 2.2) * scaleFactor);
        octx.lineCap = 'round'; octx.lineJoin = 'round';
        octx.beginPath();
        for (const f of feats) if (f?.geometry) _traceGeom(octx, f.geometry, toPt);
        octx.stroke();

        // 2. Punch clean knockout holes ONLY on this offscreen canvas (never affects satellite!)
        const maskSrc = _getLayer(mk.maskLayerId) || layer;
        const pad = (mk.paddingPx || 6) * scaleFactor;
        octx.globalCompositeOperation = 'destination-out';
        octx.fillStyle = '#000000';
        const lblField = mk.labelField || maskSrc?.labelStyle?.field;
        const fontPx = (parseInt(maskSrc?.labelStyle?.fontSize || 11, 10) || 11) * scaleFactor;
        octx.font = `bold ${fontPx}px Inter, system-ui, sans-serif`;
        for (const mf of (maskSrc?.geoJson?.features || [])) {
          if (!mf?.geometry) continue;
          let c = null;
          try { c = mf.geometry.type === 'Point' ? mf.geometry.coordinates : turf.pointOnFeature(mf).geometry.coordinates; } catch (_) {}
          if (!c) continue;
          const p = toPt(c);
          const txt = lblField ? String(mf.properties?.[lblField] ?? '') : '';
          if (txt) {
            const w = octx.measureText(txt).width + pad * 2;
            const h = fontPx + pad * 1.4;
            octx.fillRect(p[0] - w / 2, p[1] - h / 2, w, h);
          } else {
            octx.beginPath(); octx.arc(p[0], p[1], pad * 1.8, 0, Math.PI * 2); octx.fill();
          }
        }
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(off, 0, 0); ctx.restore();
      }

      // B) CUSTOM SVG (Marker or Tiled Fill Pattern)
      if (layer.customSvg?.enabled && layer.customSvg.rawSvg) {
        const sc = layer.customSvg;
        const rec = _getCachedSvgImg(sc);
        if (rec?.loaded) {
          const sPx = Math.max(8, (sc.size || 24) * scaleFactor);
          const sp = Math.max(sPx, (sc.spacing || sc.size || 28) * scaleFactor);
          if (sc.mode === 'pattern') {
            const tile = document.createElement('canvas'); tile.width = sp; tile.height = sp;
            tile.getContext('2d').drawImage(rec.img, (sp - sPx) / 2, (sp - sPx) / 2, sPx, sPx);
            const pat = ctx.createPattern(tile, 'repeat');
            if (pat) {
              ctx.save();
              ctx.globalAlpha = sc.opacity ?? 1;
              ctx.fillStyle = pat;
              ctx.beginPath();
              for (const f of feats) if (f?.geometry && /Polygon/.test(f.geometry.type)) _traceGeom(ctx, f.geometry, toPt);
              ctx.fill('evenodd');
              ctx.restore();
            }
          } else {
            ctx.save();
            ctx.globalAlpha = sc.opacity ?? 1;
            for (const f of feats) {
              if (!f?.geometry) continue;
              let c = null;
              try { c = f.geometry.type === 'Point' ? f.geometry.coordinates : turf.pointOnFeature(f).geometry.coordinates; } catch (_) {}
              if (!c) continue;
              const p = toPt(c);
              ctx.drawImage(rec.img, p[0] - sPx / 2, p[1] - sPx / 2, sPx, sPx);
            }
            ctx.restore();
          }
        }
      }

      // C) MULTIVARIATE CHARTS ON POLYGONS (Pie, Donut, Bar)
      if (layer.polyChart?.enabled && Array.isArray(layer.polyChart.fields) && layer.polyChart.fields.length) {
        const pc = layer.polyChart;
        const activeFields = pc.fields.filter(x => x.enabled !== false);
        if (activeFields.length) {
          const totals = feats.map(f => activeFields.reduce((s, fld) => s + Math.max(0, parseFloat(f.properties?.[fld.name]) || 0), 0));
          const maxTot = Math.max(...totals, 1e-9);
          const minR = (pc.minRadius || 12) * scaleFactor;
          const maxR = (pc.maxRadius || 28) * scaleFactor;
          for (let i = 0; i < feats.length; i++) {
            const f = feats[i];
            const tot = totals[i];
            if (!f?.geometry || tot <= 0) continue;
            let c = null;
            try { c = f.geometry.type === 'Point' ? f.geometry.coordinates : turf.pointOnFeature(f).geometry.coordinates; } catch (_) {}
            if (!c) continue;
            const p = toPt(c);
            const r = pc.proportional !== false ? (minR + Math.sqrt(tot / maxTot) * (maxR - minR)) : ((minR + maxR) / 2);

            ctx.save();
            if (pc.type === 'bar') {
              const vals = activeFields.map(fld => Math.max(0, parseFloat(f.properties?.[fld.name]) || 0));
              const maxV = Math.max(...vals, 1e-9);
              const bw = Math.max(4, (r * 2) / activeFields.length - 1);
              const baseH = r * 1.8;
              ctx.fillStyle = 'rgba(255,255,255,0.85)';
              ctx.fillRect(p[0] - r - 2, p[1] - baseH / 2 - 2, r * 2 + 4, baseH + 4);
              activeFields.forEach((fld, k) => {
                const bh = (vals[k] / maxV) * (baseH - 2);
                const bx = p[0] - r + k * (bw + 1);
                ctx.fillStyle = fld.color || '#3b82f6';
                ctx.fillRect(bx, p[1] + baseH / 2 - bh, bw, bh);
              });
            } else {
              let start = -Math.PI / 2;
              activeFields.forEach(fld => {
                const v = Math.max(0, parseFloat(f.properties?.[fld.name]) || 0);
                if (v <= 0) return;
                const ang = (v / tot) * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(p[0], p[1]);
                ctx.arc(p[0], p[1], r, start, start + ang);
                ctx.closePath();
                ctx.fillStyle = fld.color || '#3b82f6';
                ctx.fill();
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = Math.max(0.8, 1.2 * scaleFactor);
                ctx.stroke();
                start += ang;
              });
              if (pc.type === 'donut') {
                ctx.beginPath(); ctx.arc(p[0], p[1], r * 0.48, 0, Math.PI * 2);
                ctx.fillStyle = '#ffffff'; ctx.fill();
              }
            }
            ctx.restore();
          }
        }
      }
    }
    return true;
  }

  function syncProSymUxOverlay() {
    if (!window.state?.map) return;
    const layers = (window.state.layers || []).filter(l => l.visible !== false && (l.customSvg?.enabled || l.polyChart?.enabled || l.selectiveMaskLayer?.enabled));
    let cv = window._proSymUxCanvas;
    if (!layers.length) {
      if (cv) { cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height); cv.style.display = 'none'; }
      return;
    }
    if (!cv || !window.state.map.getContainer().contains(cv)) {
      cv = document.createElement('canvas');
      cv.id = 'proSymUxCanvas';
      cv.style.cssText = 'position:absolute; inset:0; pointer-events:none; z-index:425;';
      window.state.map.getContainer().appendChild(cv);
      window._proSymUxCanvas = cv;
    }
    renderProSymUxOnCanvas(window.state.map, cv, layers);
  }

  // ── UI Builder Mounted Inside #fvTabSymbology (Collapsible Accordions) ───
  let _dragStackIdx = -1;
  const _PAL = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4', '#ec4899', '#64748b'];

  function _renderStackEditor() {
    const host = document.getElementById('psuxStackList');
    const prev = document.getElementById('psuxStackPreview');
    const l = _getLayer();
    if (!host || !l) return;
    const stack = l.proSymbology?.stack || [];
    if (prev) {
      prev.innerHTML = `<svg width="100%" height="26" viewBox="0 0 260 26" style="background:#fff;border:1px solid #e2e8f0;border-radius:6px;">${stack.map(sl => sl.type === 'fill'
        ? `<rect x="10" y="5" width="240" height="16" rx="4" fill="${sl.color || '#38bdf8'}" opacity="${sl.opacity ?? 1}"/>`
        : `<line x1="12" y1="13" x2="248" y2="13" stroke="${sl.color || '#0f172a'}" stroke-width="${Math.min(18, sl.width || 2)}" stroke-dasharray="${(sl.dash || []).join(',')}" stroke-linecap="${sl.cap || 'round'}" opacity="${sl.opacity ?? 1}"/>`
      ).join('') || '<text x="130" y="16" text-anchor="middle" font-size="9" fill="#94a3b8">Sin capas de símbolo</text>'}</svg>`;
    }
    if (!stack.length) {
      host.innerHTML = '<div class="text-[8.5px] text-zinc-400 italic text-center py-2">Pulsa "+ Trazo" o "+ Relleno" o elige un preset.</div>';
      return;
    }
    host.innerHTML = stack.map((sl, i) => `
      <div class="p-1.5 bg-white border border-zinc-200 rounded-lg space-y-1 cursor-grab" draggable="true" data-si="${i}">
        <div style="display:grid;grid-template-columns:16px 24px 56px 46px 1fr 16px 16px 16px;gap:3px;align-items:center;">
          <span class="text-zinc-400 text-[10px] select-none" title="Arrastra para reordenar">⋮⋮</span>
          <input type="color" value="${sl.color || '#0f172a'}" oninput="psuxUpdateStack(${i},'color',this.value)" class="w-full h-5 p-0 border border-zinc-200 rounded cursor-pointer">
          <select onchange="psuxUpdateStack(${i},'type',this.value)" class="bg-zinc-100 rounded px-1 py-0.5 text-[8px] font-bold border border-zinc-200"><option value="stroke" ${sl.type!=='fill'?'selected':''}>Trazo</option><option value="fill" ${sl.type==='fill'?'selected':''}>Relleno</option></select>
          <input type="number" step="0.5" min="0.5" max="24" value="${sl.width || 2}" onchange="psuxUpdateStack(${i},'width',parseFloat(this.value)||2)" class="bg-zinc-50 border border-zinc-200 rounded px-1 py-0.5 text-[8.5px] font-mono" title="Grosor">
          <select onchange="psuxUpdateStack(${i},'dash',this.value)" class="bg-zinc-50 border border-zinc-200 rounded px-1 py-0.5 text-[8px] font-bold"><option value="">Sólida</option><option value="8,5" ${(sl.dash||[]).join()==='8,5'?'selected':''}>Trazos</option><option value="2,5" ${(sl.dash||[]).join()==='2,5'?'selected':''}>Puntos</option><option value="10,4,2,4" ${(sl.dash||[]).join()==='10,4,2,4'?'selected':''}>Mixta</option></select>
          <button type="button" onclick="psuxMoveStack(${i},-1)" class="text-[9px] text-zinc-500 hover:text-black" title="Subir">↑</button>
          <button type="button" onclick="psuxMoveStack(${i},1)" class="text-[9px] text-zinc-500 hover:text-black" title="Bajar">↓</button>
          <button type="button" onclick="psuxDelStack(${i})" class="text-[10px] text-rose-500 font-bold" title="Eliminar">×</button>
        </div>
        <div class="flex items-center gap-2 px-1">
          <span class="text-[7px] font-bold uppercase text-zinc-400">Opac.</span>
          <input type="range" min="0" max="100" value="${Math.round((sl.opacity ?? 1) * 100)}" oninput="psuxUpdateStack(${i},'opacity',this.value/100)" class="flex-1 accent-indigo-600 h-1 bg-zinc-200 rounded-full appearance-none">
          <span class="text-[7.5px] font-mono text-zinc-500 w-7 text-right">${Math.round((sl.opacity ?? 1) * 100)}%</span>
        </div>
      </div>`).join('');
    // Wire HTML5 Drag & Drop reordering
    host.querySelectorAll('[data-si]').forEach(el => {
      el.addEventListener('dragstart', () => { _dragStackIdx = parseInt(el.dataset.si, 10); el.style.opacity = '0.5'; });
      el.addEventListener('dragend', () => { el.style.opacity = '1'; _dragStackIdx = -1; });
      el.addEventListener('dragover', (e) => { e.preventDefault(); el.style.borderColor = '#4f46e5'; });
      el.addEventListener('dragleave', () => { el.style.borderColor = ''; });
      el.addEventListener('drop', (e) => {
        e.preventDefault(); el.style.borderColor = '';
        const to = parseInt(el.dataset.si, 10);
        if (_dragStackIdx >= 0 && _dragStackIdx !== to) psuxReorderStack(_dragStackIdx, to);
      });
    });
  }

  function psuxAddStack(type = 'stroke') {
    const l = _getLayer(); if (!l) return;
    l.proSymbology = l.proSymbology || { enabled: true, stack: [] };
    l.proSymbology.enabled = true;
    l.proSymbology.stack = Array.isArray(l.proSymbology.stack) ? l.proSymbology.stack : [];
    l.proSymbology.stack.push(type === 'fill'
      ? { type: 'fill', color: l.color || '#38bdf8', opacity: 0.65 }
      : { type: 'stroke', color: _PAL[l.proSymbology.stack.length % _PAL.length], width: 2.5, dash: [], opacity: 1, cap: 'round' });
    _renderStackEditor();
    if (typeof window.syncProSymbologyOverlay === 'function') window.syncProSymbologyOverlay();
  }
  function psuxUpdateStack(i, k, v) {
    const l = _getLayer(); if (!l?.proSymbology?.stack?.[i]) return;
    l.proSymbology.stack[i][k] = k === 'dash' ? (v ? v.split(',').map(Number) : []) : v;
    _renderStackEditor();
    if (typeof window.syncProSymbologyOverlay === 'function') window.syncProSymbologyOverlay();
  }
  function psuxMoveStack(i, dir) {
    const l = _getLayer(); const st = l?.proSymbology?.stack;
    if (!st || i + dir < 0 || i + dir >= st.length) return;
    psuxReorderStack(i, i + dir);
  }
  function psuxReorderStack(from, to) {
    const l = _getLayer(); const st = l?.proSymbology?.stack;
    if (!st) return;
    const [item] = st.splice(from, 1);
    st.splice(to, 0, item);
    _renderStackEditor();
    if (typeof window.syncProSymbologyOverlay === 'function') window.syncProSymbologyOverlay();
  }
  function psuxDelStack(i) {
    const l = _getLayer(); if (!l?.proSymbology?.stack) return;
    l.proSymbology.stack.splice(i, 1);
    _renderStackEditor();
    if (typeof window.syncProSymbologyOverlay === 'function') window.syncProSymbologyOverlay();
  }

  function _mountSymUxPanel() {
    // Remove old combined containers so there is zero duplication
    document.getElementById('fvProSymBox')?.remove();
    document.getElementById('proSymUxAccordions')?.remove();

    const makeAcc = (id, icon, title, bodyHtml) => {
      const el = document.createElement('details');
      el.id = id;
      el.className = 'mt-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 overflow-hidden';
      el.innerHTML = `
        <summary class="px-2.5 py-2 cursor-pointer select-none flex items-center justify-between text-[9px] font-black uppercase tracking-wider text-zinc-800 hover:bg-zinc-100">
          <span class="flex items-center gap-1.5"><span class="material-symbols-outlined text-[14px] text-indigo-600">${icon}</span>${title}</span>
          <span class="text-zinc-400">▾</span>
        </summary>
        <div class="p-2 bg-white border-t border-zinc-200/70 space-y-2 text-[9px]">${bodyHtml}</div>`;
      return el;
    };

    // 1. BORDE (#fvTabStroke) -> Symbol Stack (Drag & Drop)
    const strokeTab = document.getElementById('fvTabStroke');
    if (strokeTab && !document.getElementById('psuxAccStack')) {
      strokeTab.appendChild(makeAcc('psuxAccStack', 'layers', 'Symbol Stack (Drag & Drop)', `
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px;">
          ${['autopista','ferrocarril','oleoducto','limite_parcelario','shapeburst_agua','off'].map(k => `<button type="button" onclick="applyProSymbolPreset('${k}'); setTimeout(()=>window.psuxRenderStack&&psuxRenderStack(),40);" class="py-1 px-1 rounded-md border border-zinc-200 bg-zinc-50 hover:bg-indigo-50 text-[7.5px] font-bold uppercase">${k.replace('_',' ')}</button>`).join('')}
        </div>
        <div id="psuxStackPreview"></div>
        <div id="psuxStackList" class="space-y-1 max-h-48 overflow-y-auto"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
          <button type="button" onclick="psuxAddStack('stroke')" class="py-1.5 bg-indigo-600 text-white rounded-lg font-black uppercase text-[8px]">+ Trazo</button>
          <button type="button" onclick="psuxAddStack('fill')" class="py-1.5 bg-sky-600 text-white rounded-lg font-black uppercase text-[8px]">+ Relleno</button>
        </div>
      `));
      _renderStackEditor();
    }

    // 2. RELLENO (#fvTabFill) -> SVG Personalizado (Trama / Marcador)
    const fillTab = document.getElementById('fvTabFill');
    if (fillTab && !document.getElementById('psuxAccSvg')) {
      fillTab.appendChild(makeAcc('psuxAccSvg', 'upload_file', 'SVG Personalizado (Trama / Marcador)', `
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:3px;">
          ${Object.keys(STARTER_SVGS).map(k => `<button type="button" onclick="psuxLoadStarterSvg('${k}')" class="py-1 rounded bg-zinc-50 hover:bg-indigo-50 border border-zinc-200 text-[7.5px] font-bold uppercase">${k}</button>`).join('')}
        </div>
        <input type="file" accept=".svg,image/svg+xml" onchange="psuxHandleSvgFile(this)" class="w-full text-[8.5px]">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
          <select id="psuxSvgMode" onchange="psuxApplySvg()" class="bg-zinc-50 border border-zinc-200 rounded-lg px-1.5 py-1 text-[8.5px] font-bold"><option value="pattern">Relleno de Trama</option><option value="marker">Marcador</option></select>
          <label class="flex items-center gap-1 text-[8.5px] font-bold"><input type="checkbox" id="psuxSvgOn" onchange="psuxApplySvg()" class="accent-indigo-600"> Activo</label>
        </div>
        <div style="display:grid;grid-template-columns:34px 34px 1fr 1fr;gap:4px;align-items:end;">
          <div><span class="text-[7px] text-zinc-400 font-bold block">Fill</span><input id="psuxSvgFill" type="color" value="#16a34a" oninput="psuxApplySvg()" class="w-full h-6 p-0 border rounded"></div>
          <div><span class="text-[7px] text-zinc-400 font-bold block">Stroke</span><input id="psuxSvgStroke" type="color" value="#14532d" oninput="psuxApplySvg()" class="w-full h-6 p-0 border rounded"></div>
          <div><span class="text-[7px] text-zinc-400 font-bold block">Tam. px</span><input id="psuxSvgSize" type="number" min="8" max="80" value="24" onchange="psuxApplySvg()" class="w-full px-1 py-1 border rounded font-mono text-[8.5px]"></div>
          <div><span class="text-[7px] text-zinc-400 font-bold block">Espac.</span><input id="psuxSvgSpace" type="number" min="12" max="120" value="32" onchange="psuxApplySvg()" class="w-full px-1 py-1 border rounded font-mono text-[8.5px]"></div>
        </div>
      `));
    }

    // 3. FORMA/PT (#fvTabExtra) -> Gráficas sobre Polígonos (junto a Gráficas sobre Puntos)
    const extraTab = document.getElementById('fvTabExtra');
    if (extraTab && !document.getElementById('psuxAccChart')) {
      extraTab.appendChild(makeAcc('psuxAccChart', 'pie_chart', 'Gráficas sobre Polígonos', `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
          <select id="psuxChartType" onchange="psuxApplyPolyChart()" class="bg-zinc-50 border border-zinc-200 rounded-lg px-1.5 py-1 text-[8.5px] font-bold"><option value="pie">Torta (Pie)</option><option value="donut">Anillo (Donut)</option><option value="bar">Barras</option></select>
          <label class="flex items-center gap-1 text-[8.5px] font-bold"><input type="checkbox" id="psuxChartOn" onchange="psuxApplyPolyChart()" class="accent-indigo-600"> Activo</label>
        </div>
        <div id="psuxChartCols" class="max-h-28 overflow-y-auto space-y-1 border border-zinc-100 rounded-lg p-1"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
          <div><span class="text-[7px] text-zinc-400 font-bold">Radio mín</span><input id="psuxChartMinR" type="number" value="12" min="6" max="40" onchange="psuxApplyPolyChart()" class="w-full px-1.5 py-0.5 border rounded font-mono"></div>
          <div><span class="text-[7px] text-zinc-400 font-bold">Radio máx</span><input id="psuxChartMaxR" type="number" value="28" min="10" max="70" onchange="psuxApplyPolyChart()" class="w-full px-1.5 py-0.5 border rounded font-mono"></div>
        </div>
        <button type="button" onclick="psuxRefreshChartCols()" class="w-full py-1 bg-zinc-100 hover:bg-zinc-200 rounded-lg font-bold text-[8px] uppercase">Cargar columnas numéricas</button>
      `));
      psuxRefreshChartCols();
    }

    // 4. SIMBOLOGÍA (#fvTabSymbology) -> Rampas Perceptuales y Personalizadas (Jenks/Cuantiles/Log/Desv)
    const symTab = document.getElementById('fvTabSymbology');
    if (symTab && !document.getElementById('psuxAccRamp')) {
      symTab.appendChild(makeAcc('psuxAccRamp', 'palette', 'Rampas Perceptuales y Personalizadas', `
        <div id="psuxRampPreview" class="h-4 rounded-md border border-zinc-200"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
          <select id="psuxRampSel" onchange="psuxPreviewRamp()" class="bg-zinc-50 border border-zinc-200 rounded-lg px-1.5 py-1 text-[8.5px] font-bold"></select>
          <select id="psuxRampMethod" class="bg-zinc-50 border border-zinc-200 rounded-lg px-1.5 py-1 text-[8.5px] font-bold"><option value="quantiles">Cuantiles</option><option value="jenks">Jenks (Natural)</option><option value="equal">Intervalos Iguales</option><option value="log">Logarítmica</option><option value="stddev">Desv. Estándar</option></select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 56px 76px;gap:4px;">
          <select id="psuxRampField" class="bg-zinc-50 border border-zinc-200 rounded-lg px-1.5 py-1 text-[8.5px] font-bold"></select>
          <input id="psuxRampK" type="number" min="3" max="12" value="5" class="border border-zinc-200 rounded-lg px-1 py-1 font-mono text-[8.5px]" title="Clases">
          <button type="button" onclick="psuxApplyRamp()" class="bg-indigo-600 text-white rounded-lg font-black uppercase text-[8px]">Aplicar</button>
        </div>
        <div class="pt-1.5 border-t border-zinc-100 space-y-1">
          <span class="text-[7.5px] font-bold uppercase text-zinc-500 block">Crear rampa propia (guardar)</span>
          <div style="display:grid;grid-template-columns:1fr 28px 28px 28px 54px;gap:3px;align-items:center;">
            <input id="psuxNewRampName" type="text" placeholder="Nombre" class="border rounded px-1.5 py-0.5 text-[8.5px]">
            <input id="psuxS1" type="color" value="#1e1b4b" class="w-full h-5 p-0 border rounded">
            <input id="psuxS2" type="color" value="#ec4899" class="w-full h-5 p-0 border rounded">
            <input id="psuxS3" type="color" value="#fef08a" class="w-full h-5 p-0 border rounded">
            <button type="button" onclick="psuxSaveNewRamp()" class="py-1 bg-emerald-600 text-white rounded text-[7.5px] font-black uppercase">Guardar</button>
          </div>
        </div>
      `));
      psuxPopulateRampUI();
    }

    // 5. ETIQUETAS (#fvTabLabels) -> Máscara Selectiva por Capa (recorte detrás de etiquetas)
    const lblTab = document.getElementById('fvTabLabels');
    if (lblTab && !document.getElementById('psuxAccMask')) {
      lblTab.appendChild(makeAcc('psuxAccMask', 'auto_fix_high', 'Máscara Selectiva por Capa', `
        <p class="text-[7.5px] text-zinc-500 leading-snug">Recorta automáticamente solo esta capa (ej. curvas de nivel) detrás de etiquetas, sin afectar el satélite.</p>
        <div style="display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center;">
          <select id="psuxMaskSrc" onchange="psuxApplyMask()" class="bg-zinc-50 border border-zinc-200 rounded-lg px-1.5 py-1 text-[8.5px] font-bold"></select>
          <label class="flex items-center gap-1 text-[8.5px] font-bold"><input type="checkbox" id="psuxMaskOn" onchange="psuxApplyMask()" class="accent-indigo-600"> Activa</label>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-[7.5px] font-bold uppercase text-zinc-500">Margen</span>
          <input id="psuxMaskPad" type="range" min="2" max="20" value="6" oninput="document.getElementById('psuxMaskPadVal').textContent=this.value+' px'; psuxApplyMask();" class="flex-1 accent-indigo-600 h-1.5 bg-zinc-200 rounded-full appearance-none">
          <span id="psuxMaskPadVal" class="font-mono text-[8px] w-8 text-right">6 px</span>
        </div>
      `));
      psuxRefreshMaskSources();
    }
  }

  // ── Public UI Handlers ───────────────────────────────────────────────────
  let _currentSvgRaw = STARTER_SVGS.estrella;
  function psuxLoadStarterSvg(k) {
    _currentSvgRaw = STARTER_SVGS[k] || STARTER_SVGS.estrella;
    const on = document.getElementById('psuxSvgOn'); if (on) on.checked = true;
    psuxApplySvg();
  }
  function psuxHandleSvgFile(inp) {
    const f = inp?.files?.[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      _currentSvgRaw = String(r.result || '');
      const on = document.getElementById('psuxSvgOn'); if (on) on.checked = true;
      psuxApplySvg();
      _toast(`SVG "${f.name}" cargado`, 'success');
    };
    r.readAsText(f);
  }
  function psuxApplySvg() {
    const l = _getLayer(); if (!l) return;
    l.customSvg = {
      enabled: !!document.getElementById('psuxSvgOn')?.checked,
      mode: document.getElementById('psuxSvgMode')?.value || 'marker',
      rawSvg: _currentSvgRaw,
      fill: document.getElementById('psuxSvgFill')?.value || '#16a34a',
      stroke: document.getElementById('psuxSvgStroke')?.value || '#14532d',
      strokeWidth: 1.5,
      size: parseInt(document.getElementById('psuxSvgSize')?.value || '24', 10) || 24,
      spacing: parseInt(document.getElementById('psuxSvgSpace')?.value || '32', 10) || 32,
      opacity: 1
    };
    if (l.customSvg.enabled) _getCachedSvgImg(l.customSvg);
    syncProSymUxOverlay();
  }

  function psuxRefreshChartCols() {
    const l = _getLayer(); const box = document.getElementById('psuxChartCols');
    if (!box) return;
    const cols = _numCols(l);
    if (!cols.length) { box.innerHTML = '<div class="text-[8px] text-zinc-400 italic p-1">Sin columnas numéricas detectadas.</div>'; return; }
    box.innerHTML = cols.map((c, i) => `<label style="display:grid;grid-template-columns:16px 1fr 22px;gap:4px;align-items:center;" class="px-1 py-0.5 hover:bg-zinc-50 rounded cursor-pointer"><input type="checkbox" data-cc="${_esc(c)}" ${i < 2 ? 'checked' : ''} onchange="psuxApplyPolyChart()" class="accent-indigo-600"><span class="truncate text-[8.5px] font-bold">${_esc(c)}</span><input type="color" data-col="${_esc(c)}" value="${_PAL[i % _PAL.length]}" oninput="psuxApplyPolyChart()" class="w-5 h-4 p-0 border rounded"></label>`).join('');
  }
  function psuxApplyPolyChart() {
    const l = _getLayer(); if (!l) return;
    const box = document.getElementById('psuxChartCols');
    const fields = [];
    box?.querySelectorAll('input[data-cc]:checked').forEach(chk => {
      const nm = chk.dataset.cc;
      const col = box.querySelector(`input[data-col="${CSS.escape(nm)}"]`)?.value || '#3b82f6';
      fields.push({ name: nm, color: col, enabled: true });
    });
    l.polyChart = {
      enabled: !!document.getElementById('psuxChartOn')?.checked,
      type: document.getElementById('psuxChartType')?.value || 'pie',
      fields,
      proportional: true,
      minRadius: parseInt(document.getElementById('psuxChartMinR')?.value || '12', 10) || 12,
      maxRadius: parseInt(document.getElementById('psuxChartMaxR')?.value || '28', 10) || 28
    };
    syncProSymUxOverlay();
  }

  function psuxPopulateRampUI() {
    const sel = document.getElementById('psuxRampSel');
    const fSel = document.getElementById('psuxRampField');
    if (sel) {
      const cur = sel.value;
      const all = _allRamps();
      sel.innerHTML = Object.keys(all).map(k => `<option value="${_esc(k)}" ${k===cur?'selected':''}>${_esc(k)}</option>`).join('');
    }
    if (fSel) {
      const cols = _numCols(_getLayer());
      fSel.innerHTML = cols.map(c => `<option value="${_esc(c)}">${_esc(c)}</option>`).join('') || '<option value="">Sin campo</option>';
    }
    psuxPreviewRamp();
  }
  function psuxPreviewRamp() {
    const el = document.getElementById('psuxRampPreview');
    const key = document.getElementById('psuxRampSel')?.value || 'viridis';
    const stops = _allRamps()[key] || BUILTIN_RAMPS.viridis;
    if (el) el.style.background = `linear-gradient(90deg, ${stops.join(', ')})`;
  }
  function psuxApplyRamp() {
    const l = _getLayer(); if (!l) return;
    applyProRampClassification(
      l.id,
      document.getElementById('psuxRampField')?.value,
      document.getElementById('psuxRampSel')?.value || 'viridis',
      document.getElementById('psuxRampK')?.value || 5,
      document.getElementById('psuxRampMethod')?.value || 'quantiles'
    );
  }
  function psuxSaveNewRamp() {
    const nm = document.getElementById('psuxNewRampName')?.value;
    const stops = [document.getElementById('psuxS1')?.value, document.getElementById('psuxS2')?.value, document.getElementById('psuxS3')?.value].filter(Boolean);
    if (saveCustomRamp(nm, stops)) {
      psuxPopulateRampUI();
      const sel = document.getElementById('psuxRampSel'); if (sel) sel.value = nm.trim();
      psuxPreviewRamp();
    }
  }

  function psuxRefreshMaskSources() {
    const sel = document.getElementById('psuxMaskSrc'); if (!sel) return;
    const vLayers = (window.state?.layers || []).filter(l => l.type === 'vector');
    sel.innerHTML = vLayers.map(l => `<option value="${_esc(l.id)}">Etiquetas de: ${_esc(l.name)}</option>`).join('');
  }
  function psuxApplyMask() {
    const l = _getLayer(); if (!l) return;
    l.selectiveMaskLayer = {
      enabled: !!document.getElementById('psuxMaskOn')?.checked,
      maskLayerId: document.getElementById('psuxMaskSrc')?.value || l.id,
      paddingPx: parseInt(document.getElementById('psuxMaskPad')?.value || '6', 10) || 6
    };
    syncProSymUxOverlay();
  }

  // Keep synced with map movement and tab renders
  let _uxHooked = false;
  setInterval(() => {
    _mountSymUxPanel();
    if (!_uxHooked && window.state?.map) {
      _uxHooked = true;
      window.state.map.on('moveend zoomend move', syncProSymUxOverlay);
    }
  }, 1000);

  Object.assign(window, {
    BUILTIN_RAMPS,
    sampleRamp,
    computeBreaks,
    applyProRampClassification,
    saveCustomRamp,
    deleteCustomRamp,
    renderProSymUxOnCanvas,
    syncProSymUxOverlay,
    psuxRenderStack: _renderStackEditor,
    psuxAddStack,
    psuxUpdateStack,
    psuxMoveStack,
    psuxReorderStack,
    psuxDelStack,
    psuxLoadStarterSvg,
    psuxHandleSvgFile,
    psuxApplySvg,
    psuxRefreshChartCols,
    psuxApplyPolyChart,
    psuxPopulateRampUI,
    psuxPreviewRamp,
    psuxApplyRamp,
    psuxSaveNewRamp,
    psuxRefreshMaskSources,
    psuxApplyMask,
    psuxMountNow: _mountSymUxPanel
  });

  console.log('[ZimaSymUX] pro-symbology-ux.js cargado (Stack DnD, SVG Uploader, Gráficas en Polígonos, Rampas Perceptuales/Jenks, Máscara Selectiva)');
})();
