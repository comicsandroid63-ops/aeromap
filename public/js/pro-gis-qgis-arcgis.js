/* ═══════════════════════════════════════════════════════════════════════════
 *  Zima GIS — Suite Pro QGIS / ArcGIS Pro Extensions
 *  100% generic for ANY user layer (no hardcoded regions or schemas).
 *  Modules:
 *   1. Global Geometry Undo/Redo (Ctrl+Z / Ctrl+Y)
 *   2. Symbol Stack, Marker/Hash Line, Shapeburst, Geometry Generator,
 *      Data-Defined Overrides, Point Displacement, Draw Effects Stack,
 *      Selective Masking / Knockout (synced on main map, print map & export)
 *   3. Pro Labeling (Rules, Obstacles, Multi-Style Callouts, Annotations)
 *   4. Geodatabase Topology Rules, Advanced Snapping Config & Vertex Table
 *   5. Coded Domains / Ranges, 1:N Relates, Excel Column Filter, SQL Engine
 *   6. Atlas Neighbors (N/S/E/O), Extent Table, Crop Marks & Layered GeoHTML
 *   7. Solar Shadows (Astronomical Azimuth/Elevation), Temporal Controller &
 *      Ordinary Kriging (with spherical semivariogram & variance raster)
 * ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const _esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const _toast = (m, t = 'info') => { if (typeof window.toast === 'function') window.toast(m, t); else console.log(`[ZimaPro:${t}]`, m); };
  const _vecLayers = () => (window.state?.layers || []).filter(l => l.type === 'vector' && l.geoJson?.features);
  const _getLayer = (id) => {
    if (id != null) return (window.state?.layers || []).find(l => String(l.id) === String(id)) || null;
    if (typeof window.getActiveFloatingLayer === 'function') {
      const f = window.getActiveFloatingLayer();
      if (f) return f;
    }
    return (window.state?.layers || []).find(l => String(l.id) === String(window.state?.selectedLayerId)) || _vecLayers()[0] || null;
  };
  const _getPropCI = (props, key) => {
    if (!props || !key) return undefined;
    if (props[key] !== undefined) return props[key];
    const lo = String(key).toLowerCase();
    for (const k of Object.keys(props)) if (k.toLowerCase() === lo) return props[k];
    return undefined;
  };
  const _refreshVec = (layer) => {
    if (!layer) return;
    if (layer.mapLayer && window.state?.map) {
      try { window.state.map.removeLayer(layer.mapLayer); } catch (_) {}
      layer.mapLayer = L.geoJSON(layer.geoJson, {
        style: ft => (typeof window.getVectorFeatureStyle === 'function' ? window.getVectorFeatureStyle(layer, ft) : { color: layer.color || '#3b82f6' })
      }).addTo(window.state.map);
    }
    if (typeof window.refreshLayerOnMap === 'function') window.refreshLayerOnMap(layer);
    syncProSymbologyOverlay();
    if (typeof window.syncVector3dOverlay === 'function') window.syncVector3dOverlay();
  };
  const _safeBbox = (f) => {
    if (typeof window._fcGetFeatBbox === 'function') return window._fcGetFeatBbox(f);
    try { return turf.bbox(f); } catch (_) { return null; }
  };
  const _projKey = () => `zima_pro_ext_${window.state?.currentProjectId || 'default'}`;

  // ══════════════════════════════════════════════════════════════════════════
  //  1. GLOBAL GEOMETRY UNDO / REDO STACK (Ctrl+Z / Ctrl+Y)
  // ══════════════════════════════════════════════════════════════════════════
  const ProUndoManager = {
    _undo: [],
    _redo: [],
    max: 30,
    push(layer, label = 'Edición') {
      if (!layer || !layer.geoJson) return;
      this._undo.push({
        layerId: layer.id,
        label,
        geoJson: JSON.stringify(layer.geoJson),
        ts: Date.now()
      });
      if (this._undo.length > this.max) this._undo.shift();
      this._redo = [];
      this._notify();
    },
    undo() {
      const item = this._undo.pop();
      if (!item) { _toast('Nada para deshacer', 'info'); return false; }
      const layer = _getLayer(item.layerId);
      if (!layer) return false;
      this._redo.push({ layerId: layer.id, label: item.label, geoJson: JSON.stringify(layer.geoJson), ts: Date.now() });
      layer.geoJson = JSON.parse(item.geoJson);
      layer._geoJsonModified = true;
      _refreshVec(layer);
      _toast(`Deshecho: ${item.label}`, 'success');
      this._notify();
      return true;
    },
    redo() {
      const item = this._redo.pop();
      if (!item) { _toast('Nada para rehacer', 'info'); return false; }
      const layer = _getLayer(item.layerId);
      if (!layer) return false;
      this._undo.push({ layerId: layer.id, label: item.label, geoJson: JSON.stringify(layer.geoJson), ts: Date.now() });
      layer.geoJson = JSON.parse(item.geoJson);
      layer._geoJsonModified = true;
      _refreshVec(layer);
      _toast(`Rehecho: ${item.label}`, 'success');
      this._notify();
      return true;
    },
    canUndo() { return this._undo.length > 0; },
    canRedo() { return this._redo.length > 0; },
    clear() { this._undo = []; this._redo = []; this._notify(); },
    _notify() {
      const u = document.getElementById('proUndoBadge');
      if (u) u.textContent = `${this._undo.length}/${this._redo.length}`;
    }
  };
  document.addEventListener('keydown', (e) => {
    const tag = (e.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      if (ProUndoManager.canUndo()) { e.preventDefault(); ProUndoManager.undo(); }
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      if (ProUndoManager.canRedo()) { e.preventDefault(); ProUndoManager.redo(); }
    }
  });
  window.ProUndoManager = ProUndoManager;

  // ══════════════════════════════════════════════════════════════════════════
  //  2. ADVANCED SYMBOLOGY RENDERER (Stack, MarkerLine, Shapeburst, GeomGen,
  //     Data-Defined, Point Displacement, Draw Effects Stack, Knockout Mask)
  // ══════════════════════════════════════════════════════════════════════════
  const PRO_SYMBOL_PRESETS = {
    off: null,
    autopista: {
      enabled: true,
      stack: [
        { type: 'stroke', color: '#0f172a', width: 8, dash: [], opacity: 1, cap: 'round' },
        { type: 'stroke', color: '#fbbf24', width: 5, dash: [], opacity: 1, cap: 'round' },
        { type: 'stroke', color: '#ffffff', width: 1.4, dash: [8, 6], opacity: 0.95, cap: 'butt' }
      ],
      markerLine: null,
      shapeburst: null
    },
    ferrocarril: {
      enabled: true,
      stack: [
        { type: 'stroke', color: '#1f2937', width: 3.5, dash: [], opacity: 1 },
        { type: 'stroke', color: '#ffffff', width: 1.8, dash: [4, 4], opacity: 0.9 }
      ],
      markerLine: { symbol: 'tick', color: '#111827', size: 8, spacing: 14, width: 1.8 },
      shapeburst: null
    },
    oleoducto: {
      enabled: true,
      stack: [
        { type: 'stroke', color: '#0f172a', width: 4.5, dash: [], opacity: 0.9 },
        { type: 'stroke', color: '#06b6d4', width: 2.2, dash: [10, 4], opacity: 1 }
      ],
      markerLine: { symbol: 'arrow', color: '#0e7490', size: 9, spacing: 36, width: 1.6 },
      shapeburst: null
    },
    limite_parcelario: {
      enabled: true,
      stack: [
        { type: 'stroke', color: '#dc2626', width: 2, dash: [12, 5, 2, 5], opacity: 0.95 }
      ],
      markerLine: { symbol: 'cross', color: '#991b1b', size: 6, spacing: 44, width: 1.4 },
      shapeburst: null
    },
    shapeburst_agua: {
      enabled: true,
      stack: [
        { type: 'stroke', color: '#0369a1', width: 2, dash: [], opacity: 1 }
      ],
      markerLine: null,
      shapeburst: { edgeColor: '#0284c7', innerColor: '#e0f2fe', steps: 6, stepWidth: 4.5, opacity: 0.85 }
    },
    cota_doble: {
      enabled: true,
      selectiveMask: { enabled: true, color: '#ffffff', width: 7, opacity: 0.9 },
      stack: [
        { type: 'stroke', color: '#92400e', width: 2.2, dash: [], opacity: 1 }
      ],
      markerLine: null,
      shapeburst: null
    }
  };

  function _evalDataDefinedExpr(expr, props) {
    if (expr == null || String(expr).trim() === '') return undefined;
    const raw = String(expr).trim();
    if (/^-?\d+(\.\d+)?$/.test(raw)) return parseFloat(raw);
    if (/^#[0-9a-fA-F]{3,8}$/.test(raw)) return raw;
    try {
      const code = raw.replace(/\[([^\]]+)\]/g, (_, k) => {
        const v = _getPropCI(props, k.trim());
        return v === undefined || v === null ? 'null' : JSON.stringify(v);
      });
      if (/^[\d\s+\-*/().,?:<>=!&|'"a-zA-Z_#]+$/.test(code) && !/\b(window|document|fetch|eval|Function|constructor|globalThis)\b/.test(code)) {
        return Function('"use strict"; return (' + code + ');')();
      }
    } catch (_) {}
    return undefined;
  }

  function _hasActiveProSymbology(layer) {
    const p = layer?.proSymbology;
    if (!p || !p.enabled) return false;
    return Boolean(
      (Array.isArray(p.stack) && p.stack.length) ||
      p.markerLine?.symbol ||
      p.shapeburst?.edgeColor ||
      p.geometryGenerator?.type ||
      p.pointDisplacement?.enabled ||
      p.selectiveMask?.enabled ||
      (Array.isArray(p.drawEffects) && p.drawEffects.length)
    );
  }

  function _traceGeoOnCtx(ctx, geom, toPt, ox = 0, oy = 0) {
    const gt = geom?.type, co = geom?.coordinates;
    if (!gt || !co) return;
    const traceRing = (ring) => {
      if (!ring?.length) return;
      const p0 = toPt(ring[0]);
      ctx.moveTo(p0[0] + ox, p0[1] + oy);
      for (let i = 1; i < ring.length; i++) {
        const p = toPt(ring[i]);
        ctx.lineTo(p[0] + ox, p[1] + oy);
      }
      ctx.closePath();
    };
    const traceLine = (ln) => {
      if (!ln?.length) return;
      const p0 = toPt(ln[0]);
      ctx.moveTo(p0[0] + ox, p0[1] + oy);
      for (let i = 1; i < ln.length; i++) {
        const p = toPt(ln[i]);
        ctx.lineTo(p[0] + ox, p[1] + oy);
      }
    };
    if (gt === 'LineString') traceLine(co);
    else if (gt === 'MultiLineString') co.forEach(traceLine);
    else if (gt === 'Polygon') co.forEach(traceRing);
    else if (gt === 'MultiPolygon') co.forEach(poly => poly.forEach(traceRing));
  }

  function _drawMarkerAlongLine(ctx, pts, ml, scale = 1) {
    if (!ml || !ml.symbol || pts.length < 2) return;
    const spacing = Math.max(8, (ml.spacing || 28) * scale);
    const sz = Math.max(3, (ml.size || 7) * scale);
    ctx.save();
    ctx.strokeStyle = ml.color || '#111827';
    ctx.fillStyle = ml.color || '#111827';
    ctx.lineWidth = Math.max(0.8, (ml.width || 1.5) * scale);
    let distCarry = spacing * 0.5;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (segLen < 0.5) continue;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      let d = distCarry;
      while (d <= segLen) {
        const t = d / segLen;
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.beginPath();
        if (ml.symbol === 'arrow') {
          ctx.moveTo(-sz * 0.6, -sz * 0.45);
          ctx.lineTo(sz * 0.6, 0);
          ctx.lineTo(-sz * 0.6, sz * 0.45);
          ctx.stroke();
        } else if (ml.symbol === 'tick') {
          ctx.moveTo(0, -sz * 0.6);
          ctx.lineTo(0, sz * 0.6);
          ctx.stroke();
        } else if (ml.symbol === 'cross') {
          ctx.moveTo(-sz * 0.45, -sz * 0.45); ctx.lineTo(sz * 0.45, sz * 0.45);
          ctx.moveTo(sz * 0.45, -sz * 0.45); ctx.lineTo(-sz * 0.45, sz * 0.45);
          ctx.stroke();
        } else if (ml.symbol === 'circle') {
          ctx.arc(0, 0, sz * 0.35, 0, Math.PI * 2);
          ctx.fill();
        } else if (ml.symbol === 'diamond') {
          ctx.moveTo(0, -sz * 0.5); ctx.lineTo(sz * 0.5, 0); ctx.lineTo(0, sz * 0.5); ctx.lineTo(-sz * 0.5, 0); ctx.closePath();
          ctx.fill();
        } else if (ml.symbol === 'square') {
          ctx.fillRect(-sz * 0.35, -sz * 0.35, sz * 0.7, sz * 0.7);
        }
        ctx.restore();
        d += spacing;
      }
      distCarry = d - segLen;
    }
    ctx.restore();
  }

  function _lerpHex(h1, h2, t) {
    const p = (h) => {
      let c = String(h || '#0284c7').replace('#', '');
      if (c.length === 3) c = c.split('').map(x => x + x).join('');
      return [parseInt(c.slice(0, 2), 16) || 0, parseInt(c.slice(2, 4), 16) || 0, parseInt(c.slice(4, 6), 16) || 0];
    };
    const a = p(h1), b = p(h2);
    const r = Math.round(a[0] + (b[0] - a[0]) * t);
    const g = Math.round(a[1] + (b[1] - a[1]) * t);
    const bl = Math.round(a[2] + (b[2] - a[2]) * t);
    return `rgb(${r},${g},${bl})`;
  }

  function _buildGeneratedGeometry(feat, gg) {
    if (!feat?.geometry || !gg?.type) return feat?.geometry;
    try {
      if (gg.type === 'centroid') return turf.centroid(feat).geometry;
      if (gg.type === 'bbox') return turf.bboxPolygon(turf.bbox(feat)).geometry;
      if (gg.type === 'convex_hull') {
        const h = turf.convex(feat);
        return h ? h.geometry : feat.geometry;
      }
      if (gg.type === 'buffer') {
        const km = Math.max(0.01, parseFloat(gg.param || '5') || 5);
        const b = turf.buffer(feat, km, { units: 'kilometers' });
        return b ? b.geometry : feat.geometry;
      }
    } catch (_) {}
    return feat.geometry;
  }

  function renderProSymbologyOnCanvas(targetMap, cv, layers, dprOverride = null, scaleFactor = 1) {
    if (!targetMap || !cv) return false;
    const active = (layers || []).filter(_hasActiveProSymbology);
    if (!active.length) {
      const c0 = cv.getContext('2d');
      c0 && c0.clearRect(0, 0, cv.width, cv.height);
      cv.style.display = 'none';
      return false;
    }
    cv.style.display = 'block';
    const sz = targetMap.getSize();
    const dpr = dprOverride != null ? dprOverride : Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(sz.x * dpr) || cv.height !== Math.round(sz.y * dpr)) {
      cv.width = Math.round(sz.x * dpr);
      cv.height = Math.round(sz.y * dpr);
      cv.style.width = sz.x + 'px';
      cv.style.height = sz.y + 'px';
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, sz.x, sz.y);

    const toPt = (c) => { const p = targetMap.latLngToContainerPoint([c[1], c[0]]); return [p.x, p.y]; };

    for (const layer of active) {
      const ps = layer.proSymbology;
      const feats = layer.geoJson.features || [];

      // Group coincident points if pointDisplacement enabled
      let displacedMap = null;
      if (ps.pointDisplacement?.enabled) {
        displacedMap = new Map();
        const tol = ps.pointDisplacement.toleranceDeg || 0.0005;
        const radPx = (ps.pointDisplacement.radiusPx || 22) * scaleFactor;
        const buckets = {};
        feats.forEach((f, idx) => {
          if (f?.geometry?.type !== 'Point') return;
          const [lon, lat] = f.geometry.coordinates;
          const key = `${Math.round(lon / tol)}_${Math.round(lat / tol)}`;
          (buckets[key] = buckets[key] || []).push(idx);
        });
        Object.values(buckets).forEach(group => {
          if (group.length < 2) return;
          group.forEach((fIdx, k) => {
            const ang = (Math.PI * 2 * k) / group.length;
            displacedMap.set(fIdx, { ox: Math.cos(ang) * radPx, oy: Math.sin(ang) * radPx, count: group.length });
          });
        });
      }

      const effects = Array.isArray(ps.drawEffects) ? ps.drawEffects : [];

      for (let fIdx = 0; fIdx < feats.length; fIdx++) {
        const f = feats[fIdx];
        if (!f?.geometry) continue;
        const props = f.properties || {};
        const geom = ps.geometryGenerator?.type ? _buildGeneratedGeometry(f, ps.geometryGenerator) : f.geometry;
        if (!geom) continue;

        const dd = ps.dataDefined || {};
        const ox = (Number(_evalDataDefinedExpr(dd.offsetX, props)) || 0) * scaleFactor;
        const oy = (Number(_evalDataDefinedExpr(dd.offsetY, props)) || 0) * scaleFactor;
        const ddW = Number(_evalDataDefinedExpr(dd.strokeWidth, props));
        const ddOp = Number(_evalDataDefinedExpr(dd.fillOpacity, props));
        const ddCol = _evalDataDefinedExpr(dd.color, props);
        const ddRot = Number(_evalDataDefinedExpr(dd.rotation, props)) || 0;

        ctx.save();
        // Stacked draw effects (outer glow, drop shadow, blur)
        for (const ef of effects) {
          if (ef.type === 'dropShadow') {
            ctx.shadowColor = ef.color || 'rgba(0,0,0,0.55)';
            ctx.shadowBlur = (ef.blur || 10) * scaleFactor;
            ctx.shadowOffsetX = (ef.ox || 3) * scaleFactor;
            ctx.shadowOffsetY = (ef.oy || 4) * scaleFactor;
          } else if (ef.type === 'outerGlow') {
            ctx.shadowColor = ef.color || '#38bdf8';
            ctx.shadowBlur = (ef.blur || 14) * scaleFactor;
            ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;
          } else if (ef.type === 'blur' && 'filter' in ctx) {
            ctx.filter = `blur(${(ef.amount || 2) * scaleFactor}px)`;
          }
        }

        // Point Displacement rendering
        if (geom.type === 'Point') {
          const p0 = toPt(geom.coordinates);
          const disp = displacedMap?.get(fIdx);
          const px = p0[0] + ox + (disp ? disp.ox : 0);
          const py = p0[1] + oy + (disp ? disp.oy : 0);
          if (disp) {
            ctx.save();
            ctx.strokeStyle = ps.pointDisplacement.spokeColor || '#64748b';
            ctx.lineWidth = 1.2 * scaleFactor;
            ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(px, py); ctx.stroke();
            ctx.fillStyle = '#0f172a';
            ctx.beginPath(); ctx.arc(p0[0], p0[1], 2.5 * scaleFactor, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
          const r = Math.max(4, ((Number.isFinite(ddW) && ddW > 0 ? ddW : (layer.pointSize || 8)) * 0.8)) * scaleFactor;
          ctx.save();
          ctx.translate(px, py);
          if (ddRot) ctx.rotate((ddRot * Math.PI) / 180);
          ctx.globalAlpha = Number.isFinite(ddOp) ? Math.max(0, Math.min(1, ddOp)) : 1;
          ctx.fillStyle = typeof ddCol === 'string' ? ddCol : (layer.color || '#6366f1');
          ctx.strokeStyle = layer.strokeColor || '#ffffff';
          ctx.lineWidth = 1.6 * scaleFactor;
          ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.restore();
          ctx.restore();
          continue;
        }

        // 1. Shapeburst inner-edge gradient fill (for polygons)
        if (ps.shapeburst?.edgeColor && (geom.type === 'Polygon' || geom.type === 'MultiPolygon')) {
          const sb = ps.shapeburst;
          const steps = Math.max(2, Math.min(12, sb.steps || 6));
          const sw = (sb.stepWidth || 4.5) * scaleFactor;
          ctx.save();
          ctx.beginPath(); _traceGeoOnCtx(ctx, geom, toPt, ox, oy);
          ctx.globalAlpha = sb.opacity ?? 0.85;
          ctx.fillStyle = sb.innerColor || '#e0f2fe';
          ctx.fill('evenodd');
          ctx.clip('evenodd');
          for (let s = steps; s >= 1; s--) {
            ctx.strokeStyle = _lerpHex(sb.edgeColor, sb.innerColor || '#e0f2fe', (s - 1) / Math.max(1, steps - 1));
            ctx.lineWidth = s * sw * 2;
            ctx.stroke();
          }
          ctx.restore();
        }

        // 2. Selective Masking / Knockout halo behind lines
        if (ps.selectiveMask?.enabled) {
          ctx.save();
          ctx.beginPath(); _traceGeoOnCtx(ctx, geom, toPt, ox, oy);
          ctx.strokeStyle = ps.selectiveMask.color || '#ffffff';
          ctx.lineWidth = (ps.selectiveMask.width || 7) * scaleFactor;
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.globalAlpha = ps.selectiveMask.opacity ?? 0.92;
          ctx.stroke();
          ctx.restore();
        }

        // 3. Symbol Stack (multiple ordered fill/stroke layers)
        if (Array.isArray(ps.stack) && ps.stack.length) {
          for (const sl of ps.stack) {
            ctx.save();
            ctx.beginPath(); _traceGeoOnCtx(ctx, geom, toPt, ox, oy);
            ctx.globalAlpha = Number.isFinite(ddOp) ? Math.max(0, Math.min(1, ddOp)) : (sl.opacity ?? 1);
            if (sl.type === 'fill' && /Polygon/.test(geom.type)) {
              ctx.fillStyle = typeof ddCol === 'string' ? ddCol : (sl.color || '#38bdf8');
              ctx.fill('evenodd');
            } else {
              ctx.strokeStyle = typeof ddCol === 'string' ? ddCol : (sl.color || '#0f172a');
              ctx.lineWidth = Math.max(0.5, (Number.isFinite(ddW) && ddW > 0 ? ddW : (sl.width || 2)) * scaleFactor);
              ctx.lineCap = sl.cap || 'round';
              ctx.lineJoin = sl.join || 'round';
              if (Array.isArray(sl.dash) && sl.dash.length) ctx.setLineDash(sl.dash.map(d => d * scaleFactor));
              ctx.stroke();
            }
            ctx.restore();
          }
        }

        // 4. Inner Glow effect on polygons
        const ig = effects.find(e => e.type === 'innerGlow');
        if (ig && /Polygon/.test(geom.type)) {
          ctx.save();
          ctx.beginPath(); _traceGeoOnCtx(ctx, geom, toPt, ox, oy);
          ctx.clip('evenodd');
          ctx.shadowColor = ig.color || '#38bdf8';
          ctx.shadowBlur = (ig.blur || 16) * scaleFactor;
          ctx.strokeStyle = ig.color || '#38bdf8';
          ctx.lineWidth = (ig.width || 6) * scaleFactor;
          ctx.stroke();
          ctx.restore();
        }

        // 5. Marker Line / Hash Line along lines or polygon rings
        if (ps.markerLine?.symbol) {
          const drawRingOrLine = (coords) => {
            const pts = coords.map(c => { const p = toPt(c); return [p[0] + ox, p[1] + oy]; });
            _drawMarkerAlongLine(ctx, pts, ps.markerLine, scaleFactor);
          };
          if (geom.type === 'LineString') drawRingOrLine(geom.coordinates);
          else if (geom.type === 'MultiLineString') geom.coordinates.forEach(drawRingOrLine);
          else if (geom.type === 'Polygon') geom.coordinates.forEach(drawRingOrLine);
          else if (geom.type === 'MultiPolygon') geom.coordinates.forEach(p => p.forEach(drawRingOrLine));
        }
        ctx.restore();
      }
    }
    return true;
  }

  function syncProSymbologyOverlay() {
    if (!window.state?.map) return;
    const layers = (window.state.layers || []).filter(l => l.visible !== false && _hasActiveProSymbology(l));
    let cv = window._proSymCanvas;
    if (!layers.length) {
      if (cv) { cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height); cv.style.display = 'none'; }
      return;
    }
    if (!cv || !window.state.map.getContainer().contains(cv)) {
      cv = document.createElement('canvas');
      cv.id = 'proSymbologyCanvas';
      cv.style.cssText = 'position:absolute; inset:0; pointer-events:none; z-index:415;';
      window.state.map.getContainer().appendChild(cv);
      window._proSymCanvas = cv;
    }
    renderProSymbologyOnCanvas(window.state.map, cv, layers);
  }

  function applyProSymbolPreset(presetKey, layerId = null) {
    const layer = _getLayer(layerId);
    if (!layer) return _toast('Selecciona una capa vectorial', 'warning');
    const pre = PRO_SYMBOL_PRESETS[presetKey];
    if (!pre) {
      delete layer.proSymbology;
      _refreshVec(layer);
      _toast('Símbolo multicapa desactivado', 'info');
      return;
    }
    layer.proSymbology = JSON.parse(JSON.stringify(pre));
    syncProSymbologyOverlay();
    _toast(`Preset aplicado: ${presetKey}`, 'success');
  }

  // Hook map move/zoom cleanly once ready
  let _proMapHooked = false;
  function _ensureProMapHooks() {
    if (_proMapHooked || !window.state?.map) return;
    _proMapHooked = true;
    window.state.map.on('moveend zoomend move', () => {
      syncProSymbologyOverlay();
    });
  }
  setInterval(_ensureProMapHooks, 1200);

  // ══════════════════════════════════════════════════════════════════════════
  //  3. PRO LABELING (Obstacles, Rules, Multi-Style Callouts, Annotations)
  // ══════════════════════════════════════════════════════════════════════════
  window._proLabelObstacles = window._proLabelObstacles || new Set();
  window._proAnnotations = window._proAnnotations || [];
  let _proAnnLayerGroup = null;

  function setLabelObstacleLayer(layerId, isObstacle) {
    const key = String(layerId);
    if (isObstacle) window._proLabelObstacles.add(key);
    else window._proLabelObstacles.delete(key);
    _toast(isObstacle ? 'Capa marcada como obstáculo de etiquetas' : 'Capa quitada de obstáculos', 'info');
  }

  function getLabelObstacleBboxes() {
    const boxes = [];
    for (const id of window._proLabelObstacles) {
      const l = _getLayer(id);
      if (!l || l.visible === false || !l.geoJson?.features) continue;
      for (const f of l.geoJson.features) {
        const bb = _safeBbox(f);
        if (bb) boxes.push(bb);
      }
    }
    return boxes;
  }

  function evaluateProLabelRule(layer, feat, zoom) {
    const rules = layer?.labelStyle?.proRules;
    if (!Array.isArray(rules) || !rules.length) return null;
    for (const r of rules) {
      if (r.minZoom != null && zoom < r.minZoom) continue;
      if (r.maxZoom != null && zoom > r.maxZoom) continue;
      if (!r.filter || r.filter.trim().toUpperCase() === 'ELSE' || (typeof window.evaluateQgisRuleFilter === 'function' && window.evaluateQgisRuleFilter(r.filter, feat?.properties || {}))) {
        return r;
      }
    }
    return null;
  }

  function drawProCallout(ctx, x1, y1, x2, y2, style = 'straight', color = '#1e293b', width = 1.2) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    if (style === 'orthogonal_90') {
      const mx = x1 + (x2 - x1) * 0.55;
      ctx.moveTo(x1, y1); ctx.lineTo(mx, y1); ctx.lineTo(mx, y2); ctx.lineTo(x2, y2);
    } else if (style === 'curved') {
      const cx = (x1 + x2) / 2, cy = Math.min(y1, y2) - Math.abs(x2 - x1) * 0.25;
      ctx.moveTo(x1, y1); ctx.quadraticCurveTo(cx, cy, x2, y2);
    } else {
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    if (style === 'arrow') {
      const ang = Math.atan2(y1 - y2, x1 - x2);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - Math.cos(ang - 0.45) * 7, y1 - Math.sin(ang - 0.45) * 7);
      ctx.lineTo(x1 - Math.cos(ang + 0.45) * 7, y1 - Math.sin(ang + 0.45) * 7);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  function _renderProAnnotations() {
    if (!window.state?.map) return;
    if (!_proAnnLayerGroup) _proAnnLayerGroup = L.layerGroup().addTo(window.state.map);
    _proAnnLayerGroup.clearLayers();
    window._proAnnotations.forEach((a, idx) => {
      const icon = L.divIcon({
        className: 'zima-pro-annotation',
        html: `<div style="background:${a.bg || 'rgba(255,255,255,0.92)'};color:${a.color || '#0f172a'};border:1px solid ${a.border || '#cbd5e1'};border-radius:6px;padding:2px 6px;font-size:${a.size || 11}px;font-weight:800;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.18);cursor:move;">${_esc(a.text)}</div>`,
        iconSize: null
      });
      const m = L.marker([a.lat, a.lng], { icon, draggable: true }).addTo(_proAnnLayerGroup);
      m.on('dragend', () => { const ll = m.getLatLng(); a.lat = ll.lat; a.lng = ll.lng; _saveProAnnotations(); });
      m.on('dblclick', () => {
        const nt = prompt('Editar anotación (dejar vacío para eliminar):', a.text);
        if (nt === null) return;
        if (!nt.trim()) window._proAnnotations.splice(idx, 1);
        else a.text = nt.trim();
        _saveProAnnotations();
        _renderProAnnotations();
      });
    });
  }
  function _saveProAnnotations() {
    try { localStorage.setItem(`${_projKey()}_annotations`, JSON.stringify(window._proAnnotations)); } catch (_) {}
  }
  function convertLabelsToAnnotations(layerId = null) {
    const layer = _getLayer(layerId);
    if (!layer?.geoJson?.features) return 0;
    const fld = layer.labelStyle?.field || Object.keys(layer.geoJson.features[0]?.properties || {}).find(k => !k.startsWith('_'));
    if (!fld) { _toast('La capa no tiene campo de etiqueta', 'warning'); return 0; }
    let added = 0;
    for (const f of layer.geoJson.features) {
      const txt = _getPropCI(f.properties, fld);
      if (txt == null || String(txt).trim() === '') continue;
      let c = null;
      try { c = f.geometry.type === 'Point' ? f.geometry.coordinates : turf.pointOnFeature(f).geometry.coordinates; } catch (_) {}
      if (!c) continue;
      window._proAnnotations.push({
        id: 'ann_' + Date.now() + '_' + added,
        text: String(txt),
        lat: c[1], lng: c[0],
        color: layer.labelStyle?.color || '#0f172a',
        size: parseInt(layer.labelStyle?.fontSize || 11, 10) || 11,
        bg: 'rgba(255,255,255,0.92)'
      });
      added++;
      if (added >= 200) break;
    }
    _saveProAnnotations();
    _renderProAnnotations();
    _toast(`${added} etiquetas convertidas a anotaciones editables (arrastra o doble clic)`, 'success');
    return added;
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  4. GEODATABASE TOPOLOGY RULES, SNAPPING & NUMERIC VERTEX TABLE
  // ══════════════════════════════════════════════════════════════════════════
  function runProTopologyRules(layerId = null, opts = {}) {
    const layer = _getLayer(layerId);
    if (!layer?.geoJson?.features) return { errors: [], summary: {} };
    const feats = layer.geoJson.features;
    const errors = [];
    const summary = { unclosed_rings: 0, self_intersect: 0, no_overlaps: 0, no_gaps: 0, no_dangles: 0, must_be_inside: 0 };
    const addErr = (rule, featIdx, msg, coord) => {
      summary[rule] = (summary[rule] || 0) + 1;
      errors.push({ rule, featIdx, msg, coord });
    };

    const polyItems = [];
    const lineEndpoints = [];
    const containerLayer = opts.containerLayerId ? _getLayer(opts.containerLayerId) : null;

    feats.forEach((f, idx) => {
      if (!f?.geometry) return;
      const gt = f.geometry.type;
      const center = (() => { try { return turf.centroid(f).geometry.coordinates; } catch (_) { return null; } })();

      if (gt === 'Polygon' || gt === 'MultiPolygon') {
        const rings = gt === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat();
        for (const r of rings) {
          if (r.length >= 3 && (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])) {
            addErr('unclosed_rings', idx, `Anillo abierto en feature #${idx + 1}`, r[0]);
            break;
          }
        }
        try {
          if (typeof turf.kinks === 'function' && turf.kinks(f).features.length > 0) {
            const kc = turf.kinks(f).features[0].geometry.coordinates;
            addErr('self_intersect', idx, `Auto-intersección en feature #${idx + 1}`, kc);
          }
        } catch (_) {}
        polyItems.push({ f, idx, bb: _safeBbox(f) });
      } else if (gt === 'LineString' || gt === 'MultiLineString') {
        const lns = gt === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
        lns.forEach(ln => {
          if (ln.length >= 2) {
            lineEndpoints.push({ idx, pt: ln[0] });
            lineEndpoints.push({ idx, pt: ln[ln.length - 1] });
          }
        });
      }

      if (containerLayer?.geoJson?.features?.length && center) {
        const inside = containerLayer.geoJson.features.some(cf => {
          try { return turf.booleanPointInPolygon(turf.point(center), cf); } catch (_) { return false; }
        });
        if (!inside) addErr('must_be_inside', idx, `Feature #${idx + 1} fuera de "${containerLayer.name}"`, center);
      }
    });

    // Pairwise overlaps (capped at 200 polys)
    if (polyItems.length <= 200 && typeof turf.intersect === 'function') {
      for (let i = 0; i < polyItems.length; i++) {
        for (let j = i + 1; j < polyItems.length; j++) {
          const A = polyItems[i], B = polyItems[j];
          if (A.bb && B.bb && (A.bb[2] < B.bb[0] || A.bb[0] > B.bb[2] || A.bb[3] < B.bb[1] || A.bb[1] > B.bb[3])) continue;
          const inter = typeof window._fcTurfIntersectSafe === 'function' ? window._fcTurfIntersectSafe(A.f, B.f) : null;
          if (inter) {
            try {
              const area = turf.area(inter);
              if (area > 500) {
                const ic = turf.centroid(inter).geometry.coordinates;
                addErr('no_overlaps', A.idx, `Solape #${A.idx + 1} ↔ #${B.idx + 1} (${(area / 1e6).toFixed(2)} km²)`, ic);
              }
            } catch (_) {}
          }
        }
      }
    }

    // Dangles on lines (endpoints not matched by any other endpoint within tolerance)
    const tol = 0.0002;
    lineEndpoints.forEach((ep, i) => {
      const matched = lineEndpoints.some((other, j) => j !== i && Math.abs(ep.pt[0] - other.pt[0]) < tol && Math.abs(ep.pt[1] - other.pt[1]) < tol);
      if (!matched) addErr('no_dangles', ep.idx, `Nodo colgante (dangle) en línea #${ep.idx + 1}`, ep.pt);
    });

    return { errors, summary };
  }

  const ProSnapping = {
    enabled: true,
    vertex: true,
    edge: true,
    midpoint: true,
    intersection: false,
    trace: false,
    tolerancePx: 14,
    snap(latlng, excludeLayerId = null) {
      if (!this.enabled || !window.state?.map || !latlng) return latlng;
      const targetPt = window.state.map.latLngToContainerPoint(latlng);
      let best = null, bestD = this.tolerancePx;
      for (const l of _vecLayers()) {
        if (l.visible === false || String(l.id) === String(excludeLayerId)) continue;
        for (const f of l.geoJson.features) {
          const coords = [];
          const collect = (c) => { if (Array.isArray(c) && typeof c[0] === 'number') coords.push(c); else if (Array.isArray(c)) c.forEach(collect); };
          collect(f.geometry?.coordinates);
          for (let i = 0; i < coords.length; i++) {
            const c = coords[i];
            if (this.vertex) {
              const p = window.state.map.latLngToContainerPoint([c[1], c[0]]);
              const d = Math.hypot(p.x - targetPt.x, p.y - targetPt.y);
              if (d < bestD) { bestD = d; best = { lat: c[1], lng: c[0], mode: 'vertex' }; }
            }
            if (this.midpoint && i < coords.length - 1) {
              const n = coords[i + 1];
              const m = [(c[0] + n[0]) / 2, (c[1] + n[1]) / 2];
              const mp = window.state.map.latLngToContainerPoint([m[1], m[0]]);
              const md = Math.hypot(mp.x - targetPt.x, mp.y - targetPt.y);
              if (md < bestD) { bestD = md; best = { lat: m[1], lng: m[0], mode: 'midpoint' }; }
            }
          }
        }
      }
      return best || latlng;
    }
  };
  window.ProSnapping = ProSnapping;

  function openVertexTableModal(layerId = null, featIdx = 0) {
    const layer = _getLayer(layerId);
    const feat = layer?.geoJson?.features?.[featIdx];
    if (!layer || !feat?.geometry) return _toast('Selecciona una geometría válida', 'warning');
    document.getElementById('proVertexModal')?.remove();
    const gt = feat.geometry.type;
    let ring = gt === 'Point' ? [feat.geometry.coordinates]
      : gt === 'LineString' ? feat.geometry.coordinates
      : gt === 'Polygon' ? feat.geometry.coordinates[0]
      : gt === 'MultiPolygon' ? feat.geometry.coordinates[0][0]
      : [];
    const m = document.createElement('div');
    m.id = 'proVertexModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:100020;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
    const renderRows = () => ring.map((c, i) => `<div style="display:grid;grid-template-columns:36px 1fr 1fr 28px;gap:6px;align-items:center;font-size:11px;">
      <span class="font-mono text-zinc-400">#${i}</span>
      <input data-vi="${i}" data-vc="0" type="number" step="any" value="${c[0]}" class="px-2 py-1 border border-zinc-200 rounded font-mono text-[11px]">
      <input data-vi="${i}" data-vc="1" type="number" step="any" value="${c[1]}" class="px-2 py-1 border border-zinc-200 rounded font-mono text-[11px]">
      <button type="button" data-del="${i}" class="text-rose-500 font-bold">✕</button>
    </div>`).join('');
    m.innerHTML = `<div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-5 space-y-3 text-zinc-900">
      <div class="flex items-center justify-between"><h3 class="font-black text-sm uppercase">Tabla Numérica de Vértices — ${_esc(layer.name)} [#${featIdx + 1}]</h3><button type="button" id="pvClose" class="font-bold text-lg text-zinc-400">×</button></div>
      <div style="display:grid;grid-template-columns:36px 1fr 1fr 28px;gap:6px;font-size:9px;font-weight:900;text-transform:uppercase;color:#64748b;"><span>Idx</span><span>Longitud (X)</span><span>Latitud (Y)</span><span></span></div>
      <div id="pvRows" class="space-y-1.5 max-h-64 overflow-y-auto">${renderRows()}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <button type="button" id="pvAdd" class="py-2 rounded-xl bg-zinc-100 hover:bg-zinc-200 text-xs font-bold">+ Agregar vértice</button>
        <button type="button" id="pvSave" class="py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase">Guardar (con Undo)</button>
      </div>
    </div>`;
    document.body.appendChild(m);
    const rowsEl = m.querySelector('#pvRows');
    const bindDel = () => rowsEl.querySelectorAll('[data-del]').forEach(btn => btn.onclick = () => {
      const i = parseInt(btn.dataset.del, 10);
      if (ring.length > (gt === 'Polygon' ? 4 : 1)) { ring.splice(i, 1); rowsEl.innerHTML = renderRows(); bindDel(); }
    });
    bindDel();
    m.querySelector('#pvClose').onclick = () => m.remove();
    m.querySelector('#pvAdd').onclick = () => { const last = ring[ring.length - 1] || [0, 0]; ring.push([last[0] + 0.001, last[1] + 0.001]); rowsEl.innerHTML = renderRows(); bindDel(); };
    m.querySelector('#pvSave').onclick = () => {
      ProUndoManager.push(layer, `Editar vértices #${featIdx + 1}`);
      rowsEl.querySelectorAll('input[data-vi]').forEach(inp => {
        const i = parseInt(inp.dataset.vi, 10), c = parseInt(inp.dataset.vc, 10);
        const v = parseFloat(inp.value);
        if (Number.isFinite(v)) ring[i][c] = v;
      });
      if (/Polygon/.test(gt) && ring.length >= 3) {
        const a = ring[0], b = ring[ring.length - 1];
        if (a[0] !== b[0] || a[1] !== b[1]) ring.push([a[0], a[1]]);
      }
      layer._geoJsonModified = true;
      _refreshVec(layer);
      m.remove();
      _toast('Vértices actualizados (Ctrl+Z para deshacer)', 'success');
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  5. CODED DOMAINS, EXCEL COLUMN FILTERS & IN-BROWSER SQL ENGINE
  // ══════════════════════════════════════════════════════════════════════════
  function setFieldDomain(layerId, field, domainCfg) {
    const l = _getLayer(layerId);
    if (!l || !field) return false;
    l.fieldDomains = l.fieldDomains || {};
    if (!domainCfg) delete l.fieldDomains[field];
    else l.fieldDomains[field] = domainCfg;
    _toast(`Dominio guardado en ${field}`, 'success');
    return true;
  }

  function validateFieldValue(layerId, field, value) {
    const l = _getLayer(layerId);
    const d = l?.fieldDomains?.[field];
    if (!d) return { valid: true };
    if (d.type === 'list') {
      const allowed = (d.values || []).map(v => String(v).trim());
      return { valid: allowed.includes(String(value).trim()), msg: `Valor fuera de dominio (${allowed.join(', ')})` };
    }
    if (d.type === 'range') {
      const num = parseFloat(value);
      if (!Number.isFinite(num)) return { valid: false, msg: 'Debe ser numérico' };
      if (d.min != null && num < d.min) return { valid: false, msg: `Mínimo permitido: ${d.min}` };
      if (d.max != null && num > d.max) return { valid: false, msg: `Máximo permitido: ${d.max}` };
    }
    return { valid: true };
  }

  // Excel-like column dropdown filter
  window._proActiveColFilters = window._proActiveColFilters || {};
  function openExcelColumnFilter(colName, anchorEl = null) {
    document.getElementById('proExcelFilterPop')?.remove();
    const layer = _getLayer(window.state?.selectedLayerId);
    if (!layer?.geoJson?.features?.length) return;
    const vals = [...new Set(layer.geoJson.features.map(f => String(_getPropCI(f.properties, colName) ?? '')))].sort();
    const pop = document.createElement('div');
    pop.id = 'proExcelFilterPop';
    const rect = anchorEl?.getBoundingClientRect ? anchorEl.getBoundingClientRect() : { left: 200, bottom: 200 };
    pop.style.cssText = `position:fixed;z-index:100030;left:${Math.min(window.innerWidth - 270, Math.max(8, rect.left))}px;top:${Math.min(window.innerHeight - 360, rect.bottom + 4)}px;width:255px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;box-shadow:0 16px 40px rgba(0,0,0,.22);padding:10px;font-size:11px;color:#0f172a;`;
    const activeSet = window._proActiveColFilters[colName]?.values || null;
    pop.innerHTML = `<div class="flex items-center justify-between mb-1.5"><span class="font-black text-[10px] uppercase">Filtro: ${_esc(colName)}</span><button type="button" id="pxfClose" class="font-bold text-zinc-400">×</button></div>
      <input id="pxfSearch" type="text" placeholder="Buscar valor..." class="w-full px-2 py-1 border border-zinc-200 rounded-lg text-[10px] mb-1.5 outline-none">
      <div id="pxfList" class="max-h-44 overflow-y-auto space-y-0.5 mb-2">${vals.slice(0, 120).map(v => `<label class="flex items-center gap-1.5 px-1 py-0.5 hover:bg-zinc-50 rounded cursor-pointer"><input type="checkbox" value="${_esc(v)}" ${!activeSet || activeSet.has(v) ? 'checked' : ''}> <span class="truncate">${_esc(v || '(Vacío)')}</span></label>`).join('')}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
        <button type="button" id="pxfClear" class="py-1 rounded-lg bg-zinc-100 text-[9.5px] font-bold">Limpiar</button>
        <button type="button" id="pxfApply" class="py-1 rounded-lg bg-indigo-600 text-white text-[9.5px] font-black">Aplicar</button>
      </div>`;
    document.body.appendChild(pop);
    pop.querySelector('#pxfClose').onclick = () => pop.remove();
    pop.querySelector('#pxfSearch').oninput = (e) => {
      const q = e.target.value.toLowerCase();
      pop.querySelectorAll('#pxfList label').forEach(lb => lb.style.display = lb.textContent.toLowerCase().includes(q) ? 'flex' : 'none');
    };
    pop.querySelector('#pxfClear').onclick = () => {
      delete window._proActiveColFilters[colName];
      _applyExcelFiltersToAttrTable();
      pop.remove();
    };
    pop.querySelector('#pxfApply').onclick = () => {
      const checked = new Set([...pop.querySelectorAll('#pxfList input:checked')].map(i => i.value));
      window._proActiveColFilters[colName] = { values: checked };
      _applyExcelFiltersToAttrTable();
      pop.remove();
    };
  }
  function _applyExcelFiltersToAttrTable() {
    const tbody = document.getElementById('attrTableBody');
    const thead = document.getElementById('attrTableHeader');
    if (!tbody || !thead) return;
    const headers = [...thead.querySelectorAll('th')].map(th => th.dataset.col || th.textContent.trim().replace(/[▼▾]/g, '').trim());
    let shown = 0;
    tbody.querySelectorAll('tr').forEach(tr => {
      const cells = [...tr.querySelectorAll('td')];
      let ok = true;
      for (const [col, cfg] of Object.entries(window._proActiveColFilters)) {
        const ci = headers.indexOf(col);
        if (ci < 0) continue;
        const val = (cells[ci]?.textContent || '').trim();
        if (!cfg.values.has(val)) { ok = false; break; }
      }
      tr.style.display = ok ? '' : 'none';
      if (ok) shown++;
    });
    const tag = document.getElementById('attrCountTag');
    if (tag) tag.textContent = `${shown} registros filtrados`;
  }

  // In-browser SQL Query Engine (SELECT, JOIN, WHERE, GROUP BY, ORDER BY, LIMIT)
  function _evalSqlWhere(whereStr, row) {
    if (!whereStr) return true;
    let js = whereStr
      .replace(/\bIS\s+NOT\s+NULL\b/gi, '!= null')
      .replace(/\bIS\s+NULL\b/gi, '== null')
      .replace(/\bAND\b/gi, '&&')
      .replace(/\bOR\b/gi, '||')
      .replace(/\bNOT\b/gi, '!')
      .replace(/(?<![=!<>])=(?![=])/g, '===')
      .replace(/<>/g, '!==')
      .replace(/([a-zA-Z0-9_."]+)\s+LIKE\s+'([^']*)'/gi, (_, col, pat) => {
        const k = col.replace(/"/g, '');
        const re = '^' + pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$';
        return `new RegExp(${JSON.stringify(re)}, 'i').test(String(__r(${JSON.stringify(k)}) ?? ''))`;
      })
      .replace(/([a-zA-Z0-9_."]+)\s+IN\s*\(([^)]+)\)/gi, (_, col, list) => {
        const k = col.replace(/"/g, '');
        return `[${list}].map(x=>String(x).toLowerCase()).includes(String(__r(${JSON.stringify(k)}) ?? '').toLowerCase())`;
      });
    // Replace bare identifiers (that aren't inside quotes or reserved)
    js = js.replace(/'([^']*)'|"([^"]*)"|\b([a-zA-Z_][a-zA-Z0-9_.]*)\b/g, (m, sq, dq, id) => {
      if (sq !== undefined) return JSON.stringify(sq);
      if (dq !== undefined) return `__r(${JSON.stringify(dq)})`;
      if (/^(true|false|null|new|RegExp|String|__r)$/i.test(id)) return m;
      return `__r(${JSON.stringify(id)})`;
    });
    const __r = (k) => {
      if (row[k] !== undefined) return row[k];
      const lo = k.toLowerCase();
      for (const rk of Object.keys(row)) if (rk.toLowerCase() === lo || rk.toLowerCase().endsWith('.' + lo)) return row[rk];
      return undefined;
    };
    try { return Boolean(Function('__r', `"use strict"; return (${js});`)(__r)); } catch (_) { return false; }
  }

  function runProSqlQuery(sqlText) {
    const sql = String(sqlText || '').trim().replace(/;+\s*$/, '');
    const m = sql.match(/^SELECT\s+([\s\S]+?)\s+FROM\s+"?([^"\s,]+)"?(?:\s+JOIN\s+"?([^"\s,]+)"?\s+ON\s+([^WGO]+?))?(?:\s+WHERE\s+([\s\S]+?))?(?:\s+GROUP\s+BY\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([\s\S]+?))?(?:\s+LIMIT\s+(\d+))?$/i);
    if (!m) throw new Error('Sintaxis SQL inválida. Ejemplo: SELECT col, COUNT(*) AS n FROM "Capa" GROUP BY col ORDER BY n DESC LIMIT 20');
    const [, selRaw, fromName, joinName, joinOn, whereRaw, groupRaw, orderRaw, limitRaw] = m;
    const findByName = (nm) => _vecLayers().find(l => String(l.name || '').toLowerCase() === nm.toLowerCase() || String(l.name || '').toLowerCase().includes(nm.toLowerCase()));
    const lA = findByName(fromName);
    if (!lA) throw new Error(`Capa no encontrada: "${fromName}"`);
    let rows = (lA.geoJson.features || []).map((f, idx) => ({ ...(f.properties || {}), _geom: f.geometry, _idx: idx }));

    if (joinName && joinOn) {
      const lB = findByName(joinName);
      if (!lB) throw new Error(`Capa JOIN no encontrada: "${joinName}"`);
      const onM = joinOn.match(/([a-zA-Z0-9_."]+)\s*=\s*([a-zA-Z0-9_."]+)/);
      if (!onM) throw new Error(`Cláusula ON inválida: ${joinOn}`);
      const kA = onM[1].replace(/"/g, '').split('.').pop();
      const kB = onM[2].replace(/"/g, '').split('.').pop();
      const mapB = new Map();
      (lB.geoJson.features || []).forEach(fb => {
        const kv = String(_getPropCI(fb.properties, kB) ?? '');
        if (!mapB.has(kv)) mapB.set(kv, fb.properties || {});
      });
      rows = rows.map(r => {
        const bProps = mapB.get(String(_getPropCI(r, kA) ?? ''));
        const merged = { ...r };
        if (bProps) Object.entries(bProps).forEach(([k, v]) => { merged[`${joinName}.${k}`] = v; if (merged[k] === undefined) merged[k] = v; });
        return merged;
      });
    }

    if (whereRaw) rows = rows.filter(r => _evalSqlWhere(whereRaw, r));

    const selParts = selRaw.split(',').map(s => s.trim()).filter(Boolean);
    const hasAgg = selParts.some(p => /^(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(p));
    let outRows = [];
    let columns = [];

    if (groupRaw || hasAgg) {
      const gCols = groupRaw ? groupRaw.split(',').map(s => s.trim().replace(/"/g, '')) : [];
      const groups = new Map();
      rows.forEach(r => {
        const gk = gCols.map(c => String(_getPropCI(r, c) ?? '')).join('|||');
        if (!groups.has(gk)) groups.set(gk, []);
        groups.get(gk).push(r);
      });
      groups.forEach((grp) => {
        const rec = {};
        selParts.forEach(sp => {
          const aliasM = sp.match(/\s+AS\s+"?([^"]+)"?$/i);
          const expr = aliasM ? sp.slice(0, aliasM.index).trim() : sp;
          const alias = aliasM ? aliasM[1] : expr;
          if (!columns.includes(alias)) columns.push(alias);
          const am = expr.match(/^(COUNT|SUM|AVG|MIN|MAX)\s*\(\s*([^)]+)\s*\)$/i);
          if (am) {
            const fn = am[1].toUpperCase(), arg = am[2].trim().replace(/"/g, '');
            if (fn === 'COUNT') rec[alias] = arg === '*' ? grp.length : grp.filter(x => _getPropCI(x, arg) != null && _getPropCI(x, arg) !== '').length;
            else {
              const nums = grp.map(x => parseFloat(_getPropCI(x, arg))).filter(Number.isFinite);
              if (!nums.length) rec[alias] = null;
              else if (fn === 'SUM') rec[alias] = Math.round(nums.reduce((a, b) => a + b, 0) * 1000) / 1000;
              else if (fn === 'AVG') rec[alias] = Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 1000) / 1000;
              else if (fn === 'MIN') rec[alias] = Math.min(...nums);
              else if (fn === 'MAX') rec[alias] = Math.max(...nums);
            }
          } else {
            rec[alias] = _getPropCI(grp[0], expr.replace(/"/g, ''));
          }
        });
        outRows.push(rec);
      });
    } else {
      if (selParts.length === 1 && selParts[0] === '*') {
        columns = Object.keys(rows[0] || {}).filter(k => k !== '_geom' && k !== '_idx');
        outRows = rows.map(r => { const o = { _geom: r._geom }; columns.forEach(c => o[c] = r[c]); return o; });
      } else {
        outRows = rows.map(r => {
          const o = { _geom: r._geom };
          selParts.forEach(sp => {
            const aliasM = sp.match(/\s+AS\s+"?([^"]+)"?$/i);
            const expr = (aliasM ? sp.slice(0, aliasM.index) : sp).trim().replace(/"/g, '');
            const alias = aliasM ? aliasM[1] : expr;
            if (!columns.includes(alias)) columns.push(alias);
            o[alias] = _getPropCI(r, expr);
          });
          return o;
        });
      }
    }

    if (orderRaw) {
      const om = orderRaw.trim().match(/^"?([^"\s]+)"?(?:\s+(ASC|DESC))?$/i);
      if (om) {
        const oc = om[1], dir = (om[2] || 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
        outRows.sort((a, b) => {
          const av = a[oc], bv = b[oc];
          const an = parseFloat(av), bn = parseFloat(bv);
          if (Number.isFinite(an) && Number.isFinite(bn)) return (an - bn) * dir;
          return String(av ?? '').localeCompare(String(bv ?? '')) * dir;
        });
      }
    }
    if (limitRaw) outRows = outRows.slice(0, parseInt(limitRaw, 10));
    return { columns, rows: outRows, sourceLayer: lA };
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  6. ATLAS NEIGHBORS, EXTENT TABLE, CROP MARKS & LAYERED GEOHTML EXPORT
  // ══════════════════════════════════════════════════════════════════════════
  function computeAtlasNeighbors(layer, featIdx) {
    const f = layer?.geoJson?.features?.[featIdx];
    if (!f) return { N: null, S: null, E: null, W: null };
    const sampleProps = f.properties || {};
    const keys = Object.keys(sampleProps).filter(k => !k.startsWith('_'));
    const nameKey = keys.find(k => /cnmbr|nombre|name|nom\b|label|titulo|desc/i.test(k) && typeof sampleProps[k] === 'string')
      || keys.find(k => typeof sampleProps[k] === 'string' && !/^\d+$/.test(sampleProps[k].trim()))
      || keys.find(k => /mpio|dpto|id/i.test(k))
      || keys[0];
    const fc = turf.centroid(f).geometry.coordinates;
    const best = { N: { d: Infinity, n: null }, S: { d: Infinity, n: null }, E: { d: Infinity, n: null }, W: { d: Infinity, n: null } };
    layer.geoJson.features.forEach((o, i) => {
      if (i === featIdx || !o?.geometry) return;
      const oc = turf.centroid(o).geometry.coordinates;
      const dx = oc[0] - fc[0], dy = oc[1] - fc[1];
      const d = Math.hypot(dx, dy);
      const nm = nameKey ? o.properties?.[nameKey] : `#${i + 1}`;
      const dir = Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 'N' : 'S') : (dx > 0 ? 'E' : 'W');
      if (d < best[dir].d) best[dir] = { d, n: nm };
    });
    return { N: best.N.n, S: best.S.n, E: best.E.n, W: best.W.n };
  }

  function renderExtentFilteredAttrTable(targetMap = null, layerId = null) {
    const map = targetMap || window.layoutLeafletMap || window.state?.map;
    const layer = _getLayer(layerId);
    if (!map || !layer?.geoJson?.features) return '';
    const b = map.getBounds();
    const visible = layer.geoJson.features.filter(f => {
      const bb = _safeBbox(f);
      if (!bb) return false;
      return !(bb[2] < b.getWest() || bb[0] > b.getEast() || bb[3] < b.getSouth() || bb[1] > b.getNorth());
    });
    if (!visible.length) return '<div style="font-size:10px;color:#64748b;padding:8px;">Sin elementos en el encuadre actual.</div>';
    const cols = Object.keys(visible[0].properties || {}).filter(k => !k.startsWith('_')).slice(0, 6);
    return `<table style="width:100%;border-collapse:collapse;font-size:9.5px;"><thead><tr>${cols.map(c => `<th style="border:1px solid #cbd5e1;padding:3px 5px;background:#f1f5f9;text-align:left;">${_esc(c)}</th>`).join('')}</tr></thead><tbody>${visible.slice(0, 40).map(f => `<tr>${cols.map(c => `<td style="border:1px solid #e2e8f0;padding:2px 5px;">${_esc(f.properties?.[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  function exportLayeredGeoHtml() {
    const layers = _vecLayers().filter(l => l.visible !== false);
    if (!layers.length) return _toast('No hay capas vectoriales visibles', 'warning');
    const serialized = layers.map(l => ({ name: l.name, color: l.color || '#3b82f6', stroke: l.strokeColor || '#0f172a', geoJson: l.geoJson }));
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Mapa por Capas — Zima GIS</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"><\/script>
<style>body,html,#m{margin:0;height:100%;font-family:system-ui,sans-serif}.ctrl{position:fixed;top:12px;right:12px;z-index:999;background:#fff;padding:12px 14px;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.2);font-size:12px}</style></head>
<body><div id="m"></div><div class="ctrl"><strong>Capas (GeoHTML)</strong><div id="lbox"></div></div><script>
const data=${JSON.stringify(serialized)};
const map=L.map('m').setView([4.6,-74.1],5);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(map);
const grp=L.featureGroup().addTo(map);
const box=document.getElementById('lbox');
data.forEach((d,i)=>{const ly=L.geoJSON(d.geoJson,{style:{color:d.stroke,weight:1.4,fillColor:d.color,fillOpacity:0.65},onEachFeature:(f,lr)=>lr.bindPopup('<pre style="margin:0;font-size:10px">'+JSON.stringify(f.properties,null,2)+'</pre>')}).addTo(grp);
const lb=document.createElement('label');lb.style.display='block';lb.innerHTML='<input type="checkbox" checked> '+d.name;lb.querySelector('input').onchange=e=>e.target.checked?ly.addTo(map):map.removeLayer(ly);box.appendChild(lb);});
try{map.fitBounds(grp.getBounds().pad(0.1));}catch(e){}
<\/script></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mapa_capas_interactivo.html'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    _toast('GeoHTML interactivo con capas exportado', 'success');
  }

  function exportPrintWithCropMarks(bleedPx = 36) {
    const src = window._gis3dCanvas || document.querySelector('#layoutMapFrame canvas');
    const W = 1200, H = 840;
    const cv = document.createElement('canvas');
    cv.width = W + bleedPx * 2; cv.height = H + bleedPx * 2;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = '#cbd5e1'; ctx.strokeRect(bleedPx, bleedPx, W, H);
    if (src && src.width > 0) ctx.drawImage(src, bleedPx, bleedPx, W, H);
    // Crop marks at 4 corners
    ctx.strokeStyle = '#000000'; ctx.lineWidth = 1.5;
    const mk = 20, g = 6;
    [[bleedPx, bleedPx, -1, -1], [bleedPx + W, bleedPx, 1, -1], [bleedPx, bleedPx + H, -1, 1], [bleedPx + W, bleedPx + H, 1, 1]].forEach(([x, y, sx, sy]) => {
      ctx.beginPath(); ctx.moveTo(x + sx * g, y); ctx.lineTo(x + sx * (g + mk), y);
      ctx.moveTo(x, y + sy * g); ctx.lineTo(x, y + sy * (g + mk)); ctx.stroke();
    });
    const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = 'plano_marcas_corte.png'; a.click();
    _toast('Plano con marcas de corte descargado', 'success');
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  7. SOLAR SHADOWS, TEMPORAL CONTROLLER & ORDINARY KRIGING
  // ══════════════════════════════════════════════════════════════════════════
  function computeSolarPosition(lat = 4.6, lng = -74.1, dateObj = new Date()) {
    const rad = Math.PI / 180;
    const start = new Date(dateObj.getFullYear(), 0, 0);
    const doy = Math.floor((dateObj - start) / 86400000);
    const decl = 23.44 * Math.sin(rad * ((360 / 365) * (doy - 81)));
    const hour = dateObj.getUTCHours() + dateObj.getUTCMinutes() / 60 + lng / 15;
    const ha = 15 * (hour - 12);
    const sinEl = Math.sin(lat * rad) * Math.sin(decl * rad) + Math.cos(lat * rad) * Math.cos(decl * rad) * Math.cos(ha * rad);
    const elevation = Math.asin(Math.max(-1, Math.min(1, sinEl))) / rad;
    const cosAz = (Math.sin(decl * rad) - Math.sin(lat * rad) * sinEl) / (Math.cos(lat * rad) * Math.cos(elevation * rad) || 1e-6);
    let azimuth = Math.acos(Math.max(-1, Math.min(1, cosAz))) / rad;
    if (ha > 0) azimuth = 360 - azimuth;
    return { azimuth: Math.round(azimuth * 10) / 10, elevation: Math.round(elevation * 10) / 10 };
  }

  function applySolarShadowToLayer(layerId, dateStr, hourLocal = 14) {
    const layer = _getLayer(layerId);
    if (!layer) return null;
    const c = window.state?.map?.getCenter ? window.state.map.getCenter() : { lat: 4.6, lng: -74.1 };
    const d = dateStr ? new Date(dateStr + 'T00:00:00Z') : new Date();
    d.setUTCHours(Math.max(0, Math.min(23, hourLocal + 5))); // approximate UTC offset from lng? adjust:
    const tzShift = Math.round(-c.lng / 15);
    d.setUTCHours((hourLocal + tzShift + 24) % 24);
    const sol = computeSolarPosition(c.lat, c.lng, d);
    layer.effect3d = Object.assign(layer.effect3d || { enabled: true, mode: 'extrude', height: 26, wallShade: 0.55, topStroke: true }, {
      enabled: true,
      lightAngle: sol.azimuth,
      angle: (sol.azimuth + 180) % 360,
      shadowEnabled: true,
      shadowOpacity: sol.elevation > 0 ? Math.min(0.6, 0.25 + (90 - sol.elevation) / 200) : 0.65,
      shadowBlur: sol.elevation > 10 ? 12 : 22
    });
    if (typeof window.syncVector3dOverlay === 'function') window.syncVector3dOverlay();
    _toast(`Sol: acimut ${sol.azimuth}°, elevación ${sol.elevation}°`, 'success');
    return sol;
  }

  // Ordinary Kriging with Spherical Semivariogram & Variance Raster
  function _solveLinear(A, b) {
    const n = b.length;
    const M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < n; i++) {
      let piv = i;
      for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
      [M[i], M[piv]] = [M[piv], M[i]];
      if (Math.abs(M[i][i]) < 1e-12) continue;
      for (let r = i + 1; r < n; r++) {
        const f = M[r][i] / M[i][i];
        for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c];
      }
    }
    const x = new Array(n).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      let s = M[i][n];
      for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c];
      x[i] = Math.abs(M[i][i]) > 1e-12 ? s / M[i][i] : 0;
    }
    return x;
  }

  function runOrdinaryKriging(layerId, valueField, opts = {}) {
    const layer = _getLayer(layerId);
    if (!layer?.geoJson?.features?.length) throw new Error('Capa vectorial vacía');
    const pts = [];
    for (const f of layer.geoJson.features) {
      const v = parseFloat(_getPropCI(f.properties, valueField));
      if (!Number.isFinite(v)) continue;
      let c = null;
      try { c = f.geometry.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates; } catch (_) {}
      if (c) pts.push({ x: c[0], y: c[1], z: v });
    }
    if (pts.length < 4) throw new Error('Se requieren al menos 4 puntos numéricos para Kriging');
    const sample = pts.slice(0, Math.min(pts.length, opts.maxSamples || 65));
    const n = sample.length;
    const dists = [], semiv = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      dists.push(Math.hypot(sample[i].x - sample[j].x, sample[i].y - sample[j].y));
      semiv.push(0.5 * Math.pow(sample[i].z - sample[j].z, 2));
    }
    const maxD = Math.max(...dists) || 1;
    const bins = [];
    const nBins = 8;
    for (let b = 0; b < nBins; b++) {
      const lo = (b / nBins) * maxD * 0.75, hi = ((b + 1) / nBins) * maxD * 0.75;
      const inB = semiv.filter((_, k) => dists[k] >= lo && dists[k] < hi);
      if (inB.length) bins.push({ h: (lo + hi) / 2, g: inB.reduce((a, c) => a + c, 0) / inB.length });
    }
    const meanZ = sample.reduce((a, p) => a + p.z, 0) / n;
    const totalVar = sample.reduce((a, p) => a + Math.pow(p.z - meanZ, 2), 0) / n || 1;
    const nugget = bins.length ? Math.min(totalVar * 0.25, bins[0].g * 0.6) : totalVar * 0.1;
    const sill = Math.max(totalVar, ...(bins.map(b => b.g)));
    const range = maxD * 0.55;
    const gamma = (h) => {
      if (h === 0) return 0;
      if (h >= range) return sill;
      const hr = h / range;
      return nugget + (sill - nugget) * (1.5 * hr - 0.5 * Math.pow(hr, 3));
    };

    // Build (n+1)x(n+1) Ordinary Kriging matrix
    const K = Array.from({ length: n + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) K[i][j] = i === j ? 0 : gamma(Math.hypot(sample[i].x - sample[j].x, sample[i].y - sample[j].y));
      K[i][n] = 1; K[n][i] = 1;
    }

    const xs = sample.map(p => p.x), ys = sample.map(p => p.y);
    const west = Math.min(...xs), east = Math.max(...xs), south = Math.min(...ys), north = Math.max(...ys);
    const padX = (east - west || 0.1) * 0.1, padY = (north - south || 0.1) * 0.1;
    const bw = west - padX, be = east + padX, bs = south - padY, bn = north + padY;
    const W = opts.gridSize || 42, H = opts.gridSize || 42;
    const predArr = new Float32Array(W * H), varArr = new Float32Array(W * H);
    let pMin = Infinity, pMax = -Infinity, vMax = 0;

    for (let row = 0; row < H; row++) {
      const lat = bn - ((row + 0.5) / H) * (bn - bs);
      for (let col = 0; col < W; col++) {
        const lon = bw + ((col + 0.5) / W) * (be - bw);
        const rhs = new Array(n + 1).fill(1);
        for (let i = 0; i < n; i++) rhs[i] = gamma(Math.hypot(lon - sample[i].x, lat - sample[i].y));
        const w = _solveLinear(K, rhs);
        let zHat = 0, krigVar = w[n];
        for (let i = 0; i < n; i++) { zHat += w[i] * sample[i].z; krigVar += w[i] * rhs[i]; }
        krigVar = Math.max(0, krigVar);
        const idx = row * W + col;
        predArr[idx] = zHat; varArr[idx] = krigVar;
        if (zHat < pMin) pMin = zHat;
        if (zHat > pMax) pMax = zHat;
        if (krigVar > vMax) vMax = krigVar;
      }
    }

    // Render surface image overlay if requested (default true)
    let rasterLayer = null;
    if (opts.addToMap !== false && window.state?.map) {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(W, H);
      for (let i = 0; i < W * H; i++) {
        const t = Math.max(0, Math.min(1, (predArr[i] - pMin) / Math.max(1e-9, pMax - pMin)));
        img.data[i * 4] = Math.round(59 + t * 185);
        img.data[i * 4 + 1] = Math.round(130 + (t < 0.5 ? t * 200 : (1 - t) * 190));
        img.data[i * 4 + 2] = Math.round(246 - t * 190);
        img.data[i * 4 + 3] = 195;
      }
      ctx.putImageData(img, 0, 0);
      const url = cv.toDataURL('image/png');
      const bounds = L.latLngBounds([[bs, bw], [bn, be]]);
      const mapLayer = L.imageOverlay(url, bounds, { opacity: 0.78 }).addTo(window.state.map);
      rasterLayer = {
        id: 'kriging_' + Date.now(),
        name: `Kriging_${valueField}`,
        type: 'raster',
        visible: true,
        opacity: 0.78,
        bounds,
        mapLayer,
        _gridData: { width: W, height: H, values: predArr, min: pMin, max: pMax, bounds: { west: bw, east: be, south: bs, north: bn }, noDataValue: -9999 }
      };
      window.state.layers.push(rasterLayer);
      if (typeof window.updateLayerList === 'function') window.updateLayerList();
    }

    return { model: { nugget, sill, range }, bins, range: { min: pMin, max: pMax, maxVariance: vMax }, rasterLayer, W, H, predArr, varArr };
  }

  // Unified Temporal Controller
  let _tempTimer = null;
  function openTemporalControllerModal() {
    document.getElementById('proTemporalModal')?.remove();
    const layers = _vecLayers();
    const layerOpts = layers.map(l => `<option value="${_esc(l.id)}">${_esc(l.name)}</option>`).join('');
    const m = document.createElement('div');
    m.id = 'proTemporalModal';
    m.style.cssText = 'position:fixed;bottom:86px;left:50%;transform:translateX(-50%);z-index:100010;width:min(640px,94vw);background:#fff;border:1px solid #e2e8f0;border-radius:18px;box-shadow:0 20px 50px rgba(0,0,0,.22);padding:14px 16px;color:#0f172a;';
    m.innerHTML = `<div class="flex items-center justify-between mb-2"><span class="font-black text-xs uppercase tracking-wider">Controlador Temporal</span><button type="button" id="ptClose" class="font-bold text-lg text-zinc-400">×</button></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 78px;gap:6px;margin-bottom:8px;">
        <select id="ptLayer" class="px-2 py-1 border border-zinc-200 rounded-lg text-[11px]">${layerOpts}</select>
        <select id="ptField" class="px-2 py-1 border border-zinc-200 rounded-lg text-[11px]"></select>
        <button type="button" id="ptPlay" class="px-2 py-1 bg-indigo-600 text-white rounded-lg text-[11px] font-black uppercase">▶ Play</button>
      </div>
      <input id="ptSlider" type="range" min="0" max="100" value="100" class="w-full accent-indigo-600">
      <div class="flex justify-between text-[10px] font-mono text-zinc-500 mt-1"><span id="ptMin">-</span><span id="ptCur" class="font-bold text-indigo-700">Todo</span><span id="ptMax">-</span></div>`;
    document.body.appendChild(m);
    const lSel = m.querySelector('#ptLayer'), fSel = m.querySelector('#ptField'), sl = m.querySelector('#ptSlider');
    let times = [];
    const loadFields = () => {
      const l = _getLayer(lSel.value);
      const props = l?.geoJson?.features?.[0]?.properties || {};
      fSel.innerHTML = Object.keys(props).filter(k => !k.startsWith('_')).map(k => `<option value="${_esc(k)}">${_esc(k)}</option>`).join('');
      const dateLike = Object.keys(props).find(k => /date|fecha|year|año|ano|time|mes/i.test(k));
      if (dateLike) fSel.value = dateLike;
      loadTimes();
    };
    const loadTimes = () => {
      const l = _getLayer(lSel.value), fld = fSel.value;
      times = [...new Set((l?.geoJson?.features || []).map(f => _getPropCI(f.properties, fld)).filter(v => v != null && String(v).trim() !== '').map(String))].sort();
      m.querySelector('#ptMin').textContent = times[0] || '-';
      m.querySelector('#ptMax').textContent = times[times.length - 1] || '-';
      sl.max = Math.max(0, times.length - 1);
      sl.value = sl.max;
    };
    const applyStep = () => {
      const l = _getLayer(lSel.value), fld = fSel.value;
      if (!l || !times.length) return;
      const cur = times[parseInt(sl.value, 10)] || times[times.length - 1];
      m.querySelector('#ptCur').textContent = `≤ ${cur}`;
      if (l.mapLayer?.eachLayer) {
        l.mapLayer.eachLayer(sub => {
          const v = String(_getPropCI(sub.feature?.properties, fld) ?? '');
          const show = v <= cur;
          if (sub.setStyle) sub.setStyle({ opacity: show ? 1 : 0, fillOpacity: show ? (l.fillOpacity ?? 0.75) : 0 });
        });
      }
    };
    lSel.onchange = loadFields; fSel.onchange = loadTimes; sl.oninput = applyStep;
    m.querySelector('#ptPlay').onclick = (e) => {
      if (_tempTimer) { clearInterval(_tempTimer); _tempTimer = null; e.target.textContent = '▶ Play'; return; }
      e.target.textContent = '⏸ Pausa';
      if (parseInt(sl.value, 10) >= parseInt(sl.max, 10)) sl.value = 0;
      _tempTimer = setInterval(() => {
        const nxt = parseInt(sl.value, 10) + 1;
        if (nxt > parseInt(sl.max, 10)) { clearInterval(_tempTimer); _tempTimer = null; e.target.textContent = '▶ Play'; return; }
        sl.value = nxt; applyStep();
      }, 650);
    };
    m.querySelector('#ptClose').onclick = () => {
      if (_tempTimer) { clearInterval(_tempTimer); _tempTimer = null; }
      const l = _getLayer(lSel.value); if (l) _refreshVec(l);
      m.remove();
    };
    loadFields();
  }

  // ══════════════════════════════════════════════════════════════════════════
  //  8. NATIVE INLINE MOUNTING IN "ESTILO & FORMA VECTORIAL" + DEDICATED MODALS
  // ══════════════════════════════════════════════════════════════════════════
  function _mountControlsIntoFVTabs() {
    // A) Mount Symbol Stack / MarkerLine / Shapeburst / GeomGen / Effects into #fvTabSymbology
    const symTab = document.getElementById('fvTabSymbology');
    if (symTab && !document.getElementById('fvProSymBox')) {
      const box = document.createElement('div');
      box.id = 'fvProSymBox';
      box.className = 'mt-2.5 pt-2.5 border-t border-zinc-200/80 space-y-2';
      box.innerHTML = `<div class="text-[9px] font-black uppercase tracking-wider text-indigo-700">Símbolos Multicapa y Efectos Pro</div>
        <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;">
          ${Object.keys(PRO_SYMBOL_PRESETS).map(k => `<button type="button" onclick="applyProSymbolPreset('${k}')" class="py-1 px-1 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-indigo-50 hover:border-indigo-300 font-bold text-[7.5px] uppercase">${k.replace('_', ' ')}</button>`).join('')}
        </div>
        <div style="display:grid;grid-template-columns:1fr 54px 66px;gap:4px;">
          <select id="fvGgType" class="bg-zinc-50 border border-zinc-200 rounded-lg px-1.5 py-1 text-[8.5px] font-bold outline-none">
            <option value="">Geom. normal</option><option value="centroid">Centroide</option><option value="bbox">Caja BBox</option><option value="convex_hull">Convex Hull</option><option value="buffer">Buffer (km)</option>
          </select>
          <input id="fvGgParam" type="number" value="10" class="bg-zinc-50 border border-zinc-200 rounded-lg px-1.5 py-1 text-[8.5px] font-mono outline-none" title="km">
          <button type="button" onclick="const l=_getLayer(); if(!l) return; const t=document.getElementById('fvGgType').value; l.proSymbology=Object.assign(l.proSymbology||{enabled:true,stack:[{type:'stroke',color:'#7c3aed',width:2}]},{enabled:true,geometryGenerator:t?{type:t,param:parseFloat(document.getElementById('fvGgParam').value)||10}:null}); syncProSymbologyOverlay();" class="bg-indigo-600 text-white rounded-lg text-[8px] font-black uppercase">Aplicar</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;">
          <button type="button" onclick="const l=_getLayer(); if(!l) return; l.proSymbology=Object.assign(l.proSymbology||{},{enabled:true,pointDisplacement:{enabled:true,radiusPx:22}}); syncProSymbologyOverlay();" class="py-1 px-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[7.5px] uppercase">Desplazar Pt</button>
          <button type="button" onclick="const l=_getLayer(); if(!l) return; l.proSymbology=Object.assign(l.proSymbology||{enabled:true,stack:[{type:'stroke',color:'#0284c7',width:2}]},{enabled:true,drawEffects:[{type:'innerGlow',color:'#38bdf8',blur:18,width:6},{type:'dropShadow',blur:10,ox:2,oy:3}]}); syncProSymbologyOverlay();" class="py-1 px-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 font-bold text-[7.5px] uppercase">Glow+Sombra</button>
          <button type="button" onclick="const l=_getLayer(); if(!l) return; l.proSymbology=Object.assign(l.proSymbology||{enabled:true,stack:[{type:'stroke',color:'#0f172a',width:2}]},{enabled:true,selectiveMask:{enabled:true,color:'#ffffff',width:8}}); syncProSymbologyOverlay();" class="py-1 px-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[7.5px] uppercase">Knockout</button>
        </div>`;
      symTab.appendChild(box);
    }
    // B) Mount Obstacles + Convert to Annotations directly inside #fvTabLabels
    const lblTab = document.getElementById('fvTabLabels');
    if (lblTab && !document.getElementById('fvProLblBox')) {
      const lbox = document.createElement('div');
      lbox.id = 'fvProLblBox';
      lbox.className = 'mt-2 pt-2 border-t border-zinc-200/80 space-y-1.5';
      lbox.innerHTML = `<div class="text-[9px] font-black uppercase tracking-wider text-zinc-700">Etiquetas Pro</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;">
          <button type="button" onclick="const l=_getLayer(); if(!l) return; setLabelObstacleLayer(l.id, !window._proLabelObstacles.has(String(l.id)));" class="py-1.5 px-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-black text-[8px] uppercase">Obstáculo</button>
          <button type="button" onclick="convertLabelsToAnnotations()" class="py-1.5 px-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-black text-[8px] uppercase">A Anotaciones</button>
        </div>`;
      lblTab.appendChild(lbox);
    }
  }
  setInterval(_mountControlsIntoFVTabs, 1200);
  // Expose internal getter briefly for inline button handlers inside #fvProSymBox/#fvProLblBox
  window._getLayer = _getLayer;

  // Dedicated SQL & Domains Modal (ONLY SQL + CSV export + Create Layer + Domains)
  function openProSqlConsoleModal() {
    document.getElementById('proSqlModal')?.remove();
    const layers = _vecLayers();
    const cur = _getLayer();
    const defName = cur?.name || layers[0]?.name || 'Capa';
    const cols = Object.keys((cur || layers[0])?.geoJson?.features?.[0]?.properties || {}).filter(k => !k.startsWith('_'));
    const col0 = cols[0] || '*';
    const m = document.createElement('div');
    m.id = 'proSqlModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:100020;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
    m.innerHTML = `<div class="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden text-zinc-900">
      <div class="px-5 py-3.5 bg-indigo-700 text-white flex items-center justify-between">
        <div><h3 class="font-black text-sm uppercase tracking-wider">SQL Pro y Dominios de Tabla</h3><p class="text-[10px] text-indigo-200">SELECT · JOIN · WHERE · GROUP BY · ORDER BY · LIMIT · Exportar CSV · Dominios/Rangos</p></div>
        <button type="button" id="psqlClose" class="text-indigo-200 hover:text-white text-xl font-bold">×</button>
      </div>
      <div class="p-4 space-y-2.5 flex-1 overflow-y-auto text-xs">
        <div class="text-[10px] font-bold text-zinc-500">Capas disponibles: ${layers.map(l => `<code class="bg-zinc-100 px-1.5 py-0.5 rounded mr-1">${_esc(l.name)}</code>`).join('') || 'Ninguna'}</div>
        <textarea id="psqlIn" rows="3" class="w-full p-2.5 border border-zinc-300 rounded-xl font-mono text-[11px] outline-none">SELECT ${col0}, COUNT(*) AS n FROM "${defName}" GROUP BY ${col0} ORDER BY n DESC LIMIT 25</textarea>
        <div class="flex gap-2 flex-wrap">
          <button type="button" id="psqlRun" class="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-black text-[10px] uppercase">Ejecutar SQL</button>
          <button type="button" id="psqlCsv" class="px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg font-bold text-[10px] uppercase">Exportar CSV</button>
          <button type="button" id="psqlDom" class="px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg font-bold text-[10px] uppercase">Definir Dominio / Rango</button>
        </div>
        <div id="psqlOut" class="overflow-x-auto max-h-72 border border-zinc-200 rounded-xl"></div>
      </div>
    </div>`;
    document.body.appendChild(m);
    let lastRes = null;
    m.querySelector('#psqlClose').onclick = () => m.remove();
    m.querySelector('#psqlRun').onclick = () => {
      const out = m.querySelector('#psqlOut');
      try {
        lastRes = runProSqlQuery(m.querySelector('#psqlIn').value);
        out.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:10.5px;"><thead><tr>${lastRes.columns.map(c => `<th style="background:#f1f5f9;border-bottom:1px solid #cbd5e1;padding:5px 8px;text-align:left;">${_esc(c)}</th>`).join('')}</tr></thead><tbody>${lastRes.rows.map(rw => `<tr>${lastRes.columns.map(c => `<td style="border-bottom:1px solid #f1f5f9;padding:4px 8px;">${_esc(rw[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      } catch (err) { out.innerHTML = `<div class="p-3 text-rose-600 font-bold">${_esc(err.message)}</div>`; }
    };
    m.querySelector('#psqlCsv').onclick = () => {
      if (!lastRes?.rows?.length) return _toast('Ejecuta una consulta primero', 'warning');
      const csv = [lastRes.columns.join(','), ...lastRes.rows.map(r => lastRes.columns.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'consulta_sql.csv'; a.click();
    };
    m.querySelector('#psqlDom').onclick = () => {
      const l = cur || layers[0]; if (!l) return;
      const f = prompt('Nombre del campo para dominio:', col0); if (!f) return;
      const v = prompt('Lista de valores separados por coma (o rango min..max, ej: 0..100):', ''); if (!v) return;
      if (/^-?\d+(\.\d+)?\.\.-?\d+(\.\d+)?$/.test(v.trim())) {
        const [mn, mx] = v.trim().split('..').map(Number);
        setFieldDomain(l.id, f, { type: 'range', min: mn, max: mx });
      } else {
        setFieldDomain(l.id, f, { type: 'list', values: v.split(',').map(s => s.trim()) });
      }
    };
  }

  // Dedicated Topology 6-Rules Modal
  function openProTopologyModal(layerId = null) {
    document.getElementById('proTopoModal')?.remove();
    const lyr = _getLayer(layerId);
    if (!lyr) return _toast('Selecciona una capa vectorial', 'warning');
    const res = runProTopologyRules(lyr.id);
    const m = document.createElement('div');
    m.id = 'proTopoModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:100020;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
    m.innerHTML = `<div class="bg-white rounded-2xl shadow-2xl w-full max-w-xl p-5 space-y-3 text-zinc-900">
      <div class="flex items-center justify-between"><h3 class="font-black text-sm uppercase">Topología (6 Reglas) — ${_esc(lyr.name)}</h3><button type="button" id="ptmClose" class="font-bold text-lg text-zinc-400">×</button></div>
      <div class="p-2 rounded-lg bg-zinc-100 font-mono text-[10px]">${Object.entries(res.summary).map(([k, v]) => `${k}: ${v}`).join(' | ')}</div>
      <div id="ptmList" class="space-y-1.5 max-h-64 overflow-y-auto text-[11px]">${res.errors.length ? res.errors.slice(0, 80).map((e, i) => `<div class="flex items-center justify-between p-1.5 border rounded-lg"><span><b>${e.rule}</b>: ${_esc(e.msg)}</span>${e.coord ? `<button type="button" data-zm="${i}" class="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded font-bold text-[9px]">Zoom</button>` : ''}</div>`).join('') : '<div class="text-center text-emerald-700 font-bold py-4">Sin errores topológicos detectados</div>'}</div>
    </div>`;
    document.body.appendChild(m);
    m.querySelector('#ptmClose').onclick = () => m.remove();
    m.querySelectorAll('[data-zm]').forEach(b => b.onclick = () => {
      const c = res.errors[parseInt(b.dataset.zm, 10)].coord;
      if (c && window.state?.map) window.state.map.setView([c[1], c[0]], Math.max(10, window.state.map.getZoom()));
    });
  }

  // Dedicated Kriging Modal
  function openKrigingModal(layerId = null) {
    document.getElementById('proKrigModal')?.remove();
    const lyr = _getLayer(layerId);
    if (!lyr) return _toast('Selecciona una capa vectorial', 'warning');
    const cols = Object.keys(lyr.geoJson?.features?.[0]?.properties || {}).filter(k => !k.startsWith('_'));
    const m = document.createElement('div');
    m.id = 'proKrigModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:100020;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
    m.innerHTML = `<div class="bg-white rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-3 text-zinc-900">
      <div class="flex items-center justify-between"><h3 class="font-black text-sm uppercase">Kriging Ordinario — ${_esc(lyr.name)}</h3><button type="button" id="pkmClose" class="font-bold text-lg text-zinc-400">×</button></div>
      <div style="display:grid;grid-template-columns:1fr 110px;gap:6px;">
        <select id="pkmFld" class="px-2 py-1.5 border rounded-lg text-xs">${cols.map(c => `<option value="${_esc(c)}">${_esc(c)}</option>`).join('')}</select>
        <button type="button" id="pkmRun" class="bg-emerald-600 text-white rounded-lg font-black text-[10px] uppercase">Ejecutar</button>
      </div>
      <div id="pkmOut" class="space-y-2 text-xs"></div>
    </div>`;
    document.body.appendChild(m);
    m.querySelector('#pkmClose').onclick = () => m.remove();
    m.querySelector('#pkmRun').onclick = () => {
      const out = m.querySelector('#pkmOut');
      try {
        const res = runOrdinaryKriging(lyr.id, m.querySelector('#pkmFld').value);
        const maxG = Math.max(...res.bins.map(b => b.g), res.model.sill, 1e-6);
        const maxH = Math.max(...res.bins.map(b => b.h), res.model.range, 1e-6);
        const ptsSvg = res.bins.map(b => `<circle cx="${30 + (b.h / maxH) * 260}" cy="${110 - (b.g / maxG) * 90}" r="4" fill="#0f766e"/>`).join('');
        out.innerHTML = `<div class="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-[10px] font-mono">Nugget: ${res.model.nugget.toFixed(2)} | Sill: ${res.model.sill.toFixed(2)} | Range: ${res.model.range.toFixed(4)}</div>
          <svg width="310" height="125" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;"><line x1="30" y1="110" x2="295" y2="110" stroke="#94a3b8"/><line x1="30" y1="15" x2="30" y2="110" stroke="#94a3b8"/>${ptsSvg}<text x="140" y="122" font-size="9" fill="#475569">Distancia (h)</text><text x="4" y="14" font-size="9" fill="#475569">γ(h)</text></svg>`;
        _toast('Kriging Ordinario agregado al mapa', 'success');
      } catch (e) { out.innerHTML = `<div class="text-rose-600 font-bold">${_esc(e.message)}</div>`; }
    };
  }

  function openProGisPlusModal(initialTab = 'sym') {
    document.getElementById('proGisPlusModal')?.remove();
    const layers = _vecLayers();
    const cur = _getLayer();
    const m = document.createElement('div');
    m.id = 'proGisPlusModal';
    m.style.cssText = 'position:fixed;inset:0;z-index:100015;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
    const layerOpts = layers.map(l => `<option value="${_esc(l.id)}" ${cur && String(cur.id) === String(l.id) ? 'selected' : ''}>${_esc(l.name)}</option>`).join('');
    m.innerHTML = `<div class="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden text-zinc-900">
      <div class="px-5 py-3.5 bg-zinc-900 text-white flex items-center justify-between">
        <div><h3 class="font-black text-sm uppercase tracking-wider">Suite Pro GIS+ (QGIS / ArcGIS Pro)</h3><p class="text-[10px] text-zinc-400">Simbología multicapa, SQL, Topología Geodatabase, Dominios, Kriging, Solar, GeoHTML</p></div>
        <button type="button" id="pgpClose" class="text-zinc-400 hover:text-white text-xl font-bold">×</button>
      </div>
      <div class="px-4 py-2 bg-zinc-100 border-b border-zinc-200 flex items-center gap-1.5 flex-wrap">
        ${[['sym','Simbología Pro'],['lbl','Etiquetas'],['topo','Topología / Vértices'],['sql','SQL / Dominios'],['solar','Solar / Temporal'],['krig','Kriging'],['print','Atlas / GeoHTML']].map(([k,n]) => `<button type="button" data-ptab="${k}" class="px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${initialTab===k?'bg-indigo-600 text-white':'bg-white text-zinc-700 border border-zinc-200'}">${n}</button>`).join('')}
        <select id="pgpLayer" class="ml-auto px-2 py-1 border border-zinc-300 rounded-lg text-[10px] font-bold bg-white">${layerOpts || '<option value="">Sin capas</option>'}</select>
      </div>
      <div id="pgpBody" class="p-5 overflow-y-auto flex-1 space-y-3 text-xs"></div>
    </div>`;
    document.body.appendChild(m);
    m.querySelector('#pgpClose').onclick = () => m.remove();
    const body = m.querySelector('#pgpBody');
    const lSel = m.querySelector('#pgpLayer');

    const renderTab = (tab) => {
      m.querySelectorAll('[data-ptab]').forEach(b => b.className = `px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${b.dataset.ptab===tab?'bg-indigo-600 text-white':'bg-white text-zinc-700 border border-zinc-200'}`);
      const lyr = _getLayer(lSel.value);
      const cols = Object.keys(lyr?.geoJson?.features?.[0]?.properties || {}).filter(k => !k.startsWith('_'));
      if (tab === 'sym') {
        body.innerHTML = `<div class="space-y-3">
          <div class="font-bold text-zinc-700">Presets de Símbolo Multicapa / Shapeburst / Líneas de Marcadores</div>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;">
            ${Object.keys(PRO_SYMBOL_PRESETS).map(k => `<button type="button" data-pre="${k}" class="py-2 px-2 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-indigo-50 hover:border-indigo-300 font-bold text-[10px] uppercase">${k.replace('_',' ')}</button>`).join('')}
          </div>
          <div class="p-3 bg-zinc-50 rounded-xl border border-zinc-200 space-y-2">
            <div class="font-bold text-[10px] uppercase text-zinc-600">Generador de Geometría (visual sin alterar datos)</div>
            <div style="display:grid;grid-template-columns:1fr 90px 100px;gap:6px;">
              <select id="pgpGgType" class="px-2 py-1 border rounded-lg"><option value="">Desactivado</option><option value="centroid">Centroide</option><option value="bbox">Caja (BBox)</option><option value="convex_hull">Envolvente Convexa</option><option value="buffer">Buffer visual (km)</option></select>
              <input id="pgpGgParam" type="number" value="10" class="px-2 py-1 border rounded-lg" placeholder="km">
              <button type="button" id="pgpGgApply" class="bg-indigo-600 text-white rounded-lg font-black text-[10px] uppercase">Aplicar</button>
            </div>
          </div>
          <div class="flex gap-2 flex-wrap">
            <button type="button" id="pgpDisp" class="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[10px]">Desplazar puntos coincidentes</button>
            <button type="button" id="pgpGlow" class="px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 font-bold text-[10px]">Efecto Inner Glow / Sombra</button>
            <button type="button" id="pgpMask" class="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-[10px]">Máscara Knockout</button>
          </div>
        </div>`;
        body.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => applyProSymbolPreset(b.dataset.pre, lSel.value));
        body.querySelector('#pgpGgApply').onclick = () => {
          if (!lyr) return;
          lyr.proSymbology = lyr.proSymbology || { enabled: true, stack: [] };
          lyr.proSymbology.enabled = true;
          lyr.proSymbology.geometryGenerator = body.querySelector('#pgpGgType').value ? { type: body.querySelector('#pgpGgType').value, param: parseFloat(body.querySelector('#pgpGgParam').value) || 10 } : null;
          if (!lyr.proSymbology.stack?.length) lyr.proSymbology.stack = [{ type: 'stroke', color: '#7c3aed', width: 2 }];
          syncProSymbologyOverlay(); _toast('Generador de geometría aplicado', 'success');
        };
        body.querySelector('#pgpDisp').onclick = () => { if (!lyr) return; lyr.proSymbology = Object.assign(lyr.proSymbology || {}, { enabled: true, pointDisplacement: { enabled: true, radiusPx: 22 } }); syncProSymbologyOverlay(); _toast('Desplazamiento de puntos activo', 'success'); };
        body.querySelector('#pgpGlow').onclick = () => { if (!lyr) return; lyr.proSymbology = Object.assign(lyr.proSymbology || { enabled: true, stack: [{ type: 'stroke', color: '#0284c7', width: 2 }] }, { enabled: true, drawEffects: [{ type: 'innerGlow', color: '#38bdf8', blur: 18, width: 6 }, { type: 'dropShadow', blur: 10, ox: 2, oy: 3 }] }); syncProSymbologyOverlay(); _toast('Efectos apilados activos', 'success'); };
        body.querySelector('#pgpMask').onclick = () => { if (!lyr) return; lyr.proSymbology = Object.assign(lyr.proSymbology || { enabled: true, stack: [{ type: 'stroke', color: '#0f172a', width: 2 }] }, { enabled: true, selectiveMask: { enabled: true, color: '#ffffff', width: 8 } }); syncProSymbologyOverlay(); _toast('Máscara knockout activa', 'success'); };
      } else if (tab === 'lbl') {
        body.innerHTML = `<div class="space-y-3">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" id="pgpObs" class="py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-black text-[10px] uppercase">Marcar capa como obstáculo</button>
            <button type="button" id="pgpAnn" class="py-2.5 rounded-xl bg-indigo-600 text-white font-black text-[10px] uppercase">Convertir etiquetas a anotaciones</button>
          </div>
          <p class="text-[11px] text-zinc-500">Las anotaciones son arrastrables; haz doble clic sobre cualquiera para editar el texto o borrarla.</p>
          <div class="text-[11px] font-bold">Anotaciones actuales: ${window._proAnnotations.length} · Obstáculos activos: ${window._proLabelObstacles.size}</div>
        </div>`;
        body.querySelector('#pgpObs').onclick = () => { const k = String(lSel.value); setLabelObstacleLayer(k, !window._proLabelObstacles.has(k)); renderTab('lbl'); };
        body.querySelector('#pgpAnn').onclick = () => { convertLabelsToAnnotations(lSel.value); renderTab('lbl'); };
      } else if (tab === 'topo') {
        body.innerHTML = `<div class="space-y-3">
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
            <button type="button" id="pgpTopoRun" class="py-2 rounded-xl bg-emerald-600 text-white font-black text-[10px] uppercase">Validar 6 Reglas</button>
            <button type="button" id="pgpVtx" class="py-2 rounded-xl bg-zinc-900 text-white font-black text-[10px] uppercase">Tabla de Vértices #1</button>
            <button type="button" id="pgpUndo" class="py-2 rounded-xl bg-zinc-100 border font-bold text-[10px]">Deshacer (${ProUndoManager._undo.length})</button>
          </div>
          <div id="pgpTopoOut" class="space-y-1.5 max-h-56 overflow-y-auto text-[10.5px]"></div>
        </div>`;
        body.querySelector('#pgpVtx').onclick = () => openVertexTableModal(lSel.value, 0);
        body.querySelector('#pgpUndo').onclick = () => { ProUndoManager.undo(); renderTab('topo'); };
        body.querySelector('#pgpTopoRun').onclick = () => {
          const res = runProTopologyRules(lSel.value);
          const out = body.querySelector('#pgpTopoOut');
          out.innerHTML = `<div class="p-2 rounded-lg bg-zinc-100 font-mono text-[10px]">${Object.entries(res.summary).map(([k, v]) => `${k}: ${v}`).join(' | ')}</div>` +
            res.errors.slice(0, 60).map((e, i) => `<div class="flex items-center justify-between p-1.5 border rounded-lg"><span><b>${e.rule}</b>: ${_esc(e.msg)}</span>${e.coord ? `<button type="button" data-zm="${i}" class="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded font-bold text-[9px]">Zoom</button>` : ''}</div>`).join('');
          out.querySelectorAll('[data-zm]').forEach(b => b.onclick = () => {
            const c = res.errors[parseInt(b.dataset.zm, 10)].coord;
            if (c && window.state?.map) window.state.map.setView([c[1], c[0]], Math.max(10, window.state.map.getZoom()));
          });
        };
      } else if (tab === 'sql') {
        const defName = lyr?.name || 'Capa';
        const col0 = cols[0] || '*';
        body.innerHTML = `<div class="space-y-2.5">
          <textarea id="pgpSqlIn" rows="3" class="w-full p-2.5 border border-zinc-300 rounded-xl font-mono text-[11px]" placeholder='SELECT ${col0}, COUNT(*) AS n FROM "${defName}" GROUP BY ${col0} ORDER BY n DESC LIMIT 20'>SELECT ${col0}, COUNT(*) AS n FROM "${defName}" GROUP BY ${col0} ORDER BY n DESC LIMIT 20</textarea>
          <div class="flex gap-2">
            <button type="button" id="pgpSqlRun" class="px-4 py-1.5 bg-indigo-600 text-white rounded-lg font-black text-[10px] uppercase">Ejecutar SQL</button>
            <button type="button" id="pgpDomSet" class="px-3 py-1.5 bg-amber-50 border border-amber-200 text-amber-800 rounded-lg font-bold text-[10px]">Definir Dominio / Rango</button>
          </div>
          <div id="pgpSqlOut" class="overflow-x-auto max-h-56 border rounded-xl"></div>
        </div>`;
        body.querySelector('#pgpSqlRun').onclick = () => {
          const out = body.querySelector('#pgpSqlOut');
          try {
            const r = runProSqlQuery(body.querySelector('#pgpSqlIn').value);
            out.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:10px;"><thead><tr>${r.columns.map(c => `<th style="background:#f1f5f9;border-bottom:1px solid #cbd5e1;padding:4px 6px;text-align:left;">${_esc(c)}</th>`).join('')}</tr></thead><tbody>${r.rows.map(rw => `<tr>${r.columns.map(c => `<td style="border-bottom:1px solid #f1f5f9;padding:3px 6px;">${_esc(rw[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
          } catch (err) { out.innerHTML = `<div class="p-3 text-rose-600 font-bold">${_esc(err.message)}</div>`; }
        };
        body.querySelector('#pgpDomSet').onclick = () => {
          const f = prompt('Campo para dominio:', col0); if (!f) return;
          const v = prompt('Lista separada por comas (ej: Norte,Sur,Centro):', ''); if (!v) return;
          setFieldDomain(lSel.value, f, { type: 'list', values: v.split(',').map(s => s.trim()) });
        };
      } else if (tab === 'solar') {
        body.innerHTML = `<div class="space-y-3">
          <div class="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
            <div class="font-black text-[10px] uppercase text-amber-800">Sombras Solares Reales en 3D (por fecha y hora)</div>
            <div style="display:grid;grid-template-columns:1fr 90px 100px;gap:6px;">
              <input id="pgpSolDate" type="date" value="2026-06-21" class="px-2 py-1 border rounded-lg bg-white">
              <input id="pgpSolHour" type="number" min="5" max="20" value="15" class="px-2 py-1 border rounded-lg bg-white">
              <button type="button" id="pgpSolApply" class="bg-amber-600 text-white rounded-lg font-black text-[10px] uppercase">Aplicar Sol</button>
            </div>
            <div id="pgpSolOut" class="text-[10.5px] font-mono text-amber-900"></div>
          </div>
          <button type="button" id="pgpTempBtn" class="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-black text-[10px] uppercase">Abrir Controlador Temporal</button>
        </div>`;
        body.querySelector('#pgpSolApply').onclick = () => {
          const s = applySolarShadowToLayer(lSel.value, body.querySelector('#pgpSolDate').value, parseInt(body.querySelector('#pgpSolHour').value, 10) || 15);
          if (s) body.querySelector('#pgpSolOut').textContent = `Acimut: ${s.azimuth}° | Elevación: ${s.elevation}°`;
        };
        body.querySelector('#pgpTempBtn').onclick = () => { m.remove(); openTemporalControllerModal(); };
      } else if (tab === 'krig') {
        body.innerHTML = `<div class="space-y-3">
          <div style="display:grid;grid-template-columns:1fr 120px;gap:6px;">
            <select id="pgpKrField" class="px-2 py-1.5 border rounded-lg">${cols.map(c => `<option value="${_esc(c)}">${_esc(c)}</option>`).join('')}</select>
            <button type="button" id="pgpKrRun" class="bg-emerald-600 text-white rounded-lg font-black text-[10px] uppercase">Ejecutar Kriging</button>
          </div>
          <div id="pgpKrOut" class="space-y-2"></div>
        </div>`;
        body.querySelector('#pgpKrRun').onclick = () => {
          const out = body.querySelector('#pgpKrOut');
          try {
            const res = runOrdinaryKriging(lSel.value, body.querySelector('#pgpKrField').value);
            const maxG = Math.max(...res.bins.map(b => b.g), res.model.sill, 1e-6);
            const maxH = Math.max(...res.bins.map(b => b.h), res.model.range, 1e-6);
            const ptsSvg = res.bins.map(b => `<circle cx="${30 + (b.h / maxH) * 260}" cy="${110 - (b.g / maxG) * 90}" r="4" fill="#0f766e"/>`).join('');
            out.innerHTML = `<div class="p-2 bg-emerald-50 border border-emerald-200 rounded-lg text-[10px] font-mono">Nugget: ${res.model.nugget.toFixed(2)} | Sill: ${res.model.sill.toFixed(2)} | Range: ${res.model.range.toFixed(4)} | Rango: ${res.range.min.toFixed(2)}–${res.range.max.toFixed(2)}</div>
              <svg width="310" height="125" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;"><line x1="30" y1="110" x2="295" y2="110" stroke="#94a3b8"/><line x1="30" y1="15" x2="30" y2="110" stroke="#94a3b8"/>${ptsSvg}<text x="140" y="122" font-size="9" fill="#475569">Distancia (h)</text><text x="4" y="14" font-size="9" fill="#475569">γ(h)</text></svg>`;
            _toast('Kriging Ordinario generado y agregado al mapa', 'success');
          } catch (e) { out.innerHTML = `<div class="text-rose-600 font-bold">${_esc(e.message)}</div>`; }
        };
      } else if (tab === 'print') {
        body.innerHTML = `<div class="space-y-3">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button type="button" id="pgpGeoHtml" class="py-2.5 rounded-xl bg-sky-600 text-white font-black text-[10px] uppercase">Exportar GeoHTML por Capas</button>
            <button type="button" id="pgpCrop" class="py-2.5 rounded-xl bg-zinc-900 text-white font-black text-[10px] uppercase">Plano con Marcas de Corte</button>
          </div>
          <div class="p-3 bg-zinc-50 border rounded-xl space-y-1.5">
            <div class="font-bold text-[10px] uppercase">Vecinos Atlas (N / S / E / O) — Feature #1</div>
            <div id="pgpNbr" class="text-[11px] font-mono"></div>
          </div>
          <div id="pgpExtTbl" class="overflow-x-auto max-h-40 border rounded-xl"></div>
        </div>`;
        body.querySelector('#pgpGeoHtml').onclick = exportLayeredGeoHtml;
        body.querySelector('#pgpCrop').onclick = () => exportPrintWithCropMarks(36);
        if (lyr) {
          const nb = computeAtlasNeighbors(lyr, 0);
          body.querySelector('#pgpNbr').textContent = `N: ${nb.N || '-'} | S: ${nb.S || '-'} | E: ${nb.E || '-'} | O: ${nb.W || '-'}`;
          body.querySelector('#pgpExtTbl').innerHTML = renderExtentFilteredAttrTable(window.state?.map, lyr.id);
        }
      }
    };

    m.querySelectorAll('[data-ptab]').forEach(b => b.onclick = () => renderTab(b.dataset.ptab));
    lSel.onchange = () => renderTab(m.querySelector('[data-ptab].bg-indigo-600')?.dataset.ptab || 'sym');
    renderTab(initialTab);
  }

  // Expose public API globally
  Object.assign(window, {
    PRO_SYMBOL_PRESETS,
    renderProSymbologyOnCanvas,
    syncProSymbologyOverlay,
    applyProSymbolPreset,
    setLabelObstacleLayer,
    getLabelObstacleBboxes,
    evaluateProLabelRule,
    drawProCallout,
    convertLabelsToAnnotations,
    runProTopologyRules,
    openVertexTableModal,
    setFieldDomain,
    validateFieldValue,
    openExcelColumnFilter,
    runProSqlQuery,
    computeAtlasNeighbors,
    renderExtentFilteredAttrTable,
    exportLayeredGeoHtml,
    exportPrintWithCropMarks,
    computeSolarPosition,
    applySolarShadowToLayer,
    runOrdinaryKriging,
    openTemporalControllerModal,
    openProSqlConsoleModal,
    openProTopologyModal,
    openKrigingModal,
    openProGisPlusModal
  });

  console.log('[ZimaPro] pro-gis-qgis-arcgis.js cargado (Symbology Stack, Labels Pro, Topology/Undo/Vertex, SQL/Domains/ExcelFilter, Atlas/GeoHTML, Solar/Temporal/Kriging)');
})();
