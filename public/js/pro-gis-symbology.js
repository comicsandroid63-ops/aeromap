/* ═══════════════════════════════════════════════════════════════════════════
   AeroMap Pro Symbology — QGIS & ArcGIS Pro Symbology Suite
   Modes: Rule-Based, Bivariate 3x3, Dot Density, Kernel Heatmap, Inverted Polygons
   Rendering: Blend Modes, Scale Visibility, Vary Opacity/Rotation, Displacement/Cluster, Effects
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const _BIVAR_PALETTES = {
    blue_pink: [
      ['#e8e8e8', '#ace4e4', '#5ac8c8'],
      ['#dfb0d6', '#a5add3', '#5698b9'],
      ['#be64ac', '#8c62aa', '#3b4994']
    ],
    green_purple: [
      ['#e8e8e8', '#b5c0da', '#6c83b5'],
      ['#b8d6be', '#90b2b3', '#567994'],
      ['#73ae80', '#5a9178', '#2a5a5b']
    ],
    cyan_orange: [
      ['#f3f3f3', '#b4d3e1', '#509dc2'],
      ['#f3b300', '#b3b3b3', '#376387'],
      ['#b85b00', '#8c4b00', '#1f3649']
    ]
  };

  const _HEAT_RAMPS = {
    inferno: [[0,0,4],[87,16,110],[188,55,84],[249,142,9],[252,255,164]],
    viridis: [[68,1,84],[59,82,139],[33,145,140],[94,201,98],[253,231,37]],
    fire:    [[255,255,204],[254,217,118],[253,141,60],[227,26,28],[128,0,38]],
    bluered: [[33,102,172],[103,169,207],[247,247,247],[239,138,98],[178,24,43]]
  };

  const _getActiveLayer = () => (typeof state !== 'undefined' && Array.isArray(state.layers))
    ? state.layers.find(l => l.id === state.selectedLayerId) : null;

  function _clearMapLayer(layer) {
    if (layer?.mapLayer && typeof state !== 'undefined' && state.map) {
      try { state.map.removeLayer(layer.mapLayer); } catch (_) {}
    }
  }

  function _showMapLayer(layer) {
    if (layer?.mapLayer && layer.visible !== false && typeof state !== 'undefined' && state.map) {
      layer.mapLayer.addTo(state.map);
      if (typeof syncLayerOrder === 'function') syncLayerOrder();
      applyAdvancedLayerRendering(layer);
    }
  }

  function _sampleHeatColor(stops, t) {
    const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const f = x - i;
    return [
      Math.round(stops[i][0] + f * (stops[i + 1][0] - stops[i][0])),
      Math.round(stops[i][1] + f * (stops[i + 1][1] - stops[i][1])),
      Math.round(stops[i][2] + f * (stops[i + 1][2] - stops[i][2]))
    ];
  }

  // 1. RULE-BASED SYMBOLOGY (QGIS) — with fill patterns & inline CSS grid
  const _SYM_RULE_PATTERNS = [
    { k: 'inherit', n: 'Heredar' },
    { k: 'solid', n: 'Sólido' },
    { k: 'transparent', n: 'Hueco' },
    { k: 'diagonal', n: 'Rayas' },
    { k: 'grid', n: 'Cuadrícula' },
    { k: 'dots', n: 'Puntos' },
    { k: 'hatch', n: 'Trama' },
    { k: 'cross', n: 'Malla X' },
    { k: 'brick', n: 'Ladrillo' }
  ];

  window.renderSymRulesList = function (layer) {
    const box = document.getElementById('symRulesList');
    const l = layer || _getActiveLayer();
    if (!box || !l) return;
    const rules = Array.isArray(l.rules) ? l.rules : [];
    if (!rules.length) {
      box.innerHTML = '<div class="p-2 text-[10px] text-zinc-400 italic text-center">Sin reglas aún. Agrega una regla o usa ELSE.</div>';
      return;
    }
    box.innerHTML = rules.map((r, i) => {
      const curP = r.fillPattern?.type || (r.fillPattern === null ? 'solid' : 'inherit');
      const opts = _SYM_RULE_PATTERNS.map(pt => `<option value="${pt.k}" ${curP === pt.k ? 'selected' : ''}>${pt.n}</option>`).join('');
      const safeLbl = String(r.label || '').replace(/"/g, '&quot;');
      const safeFlt = String(r.filter || '').replace(/"/g, '&quot;');
      return `<div class="p-1.5 bg-white border border-zinc-200 rounded-lg space-y-1 text-[10px]">
        <div style="display:grid; grid-template-columns: 18px 24px 76px 1fr 20px; gap:4px; align-items:center;">
          <input type="checkbox" ${r.visible !== false ? 'checked' : ''} onchange="updateSymRule(${i},'visible',this.checked)" class="accent-black">
          <input type="color" value="${r.color || '#3b82f6'}" oninput="updateSymRule(${i},'color',this.value)" class="w-full h-5 rounded border border-zinc-200 cursor-pointer p-0 bg-transparent">
          <select onchange="updateSymRule(${i},'pattern',this.value)" class="bg-zinc-100 rounded px-1 py-0.5 text-[8.5px] font-bold border border-zinc-200 outline-none">${opts}</select>
          <input type="text" value="${safeLbl}" oninput="updateSymRule(${i},'label',this.value)" class="px-1.5 py-0.5 border border-zinc-200 rounded font-bold text-zinc-700 min-w-0" placeholder="Etiqueta">
          <button type="button" onclick="removeSymRule(${i})" class="text-rose-500 hover:text-rose-700 font-bold">✕</button>
        </div>
        <input type="text" value="${safeFlt}" onchange="updateSymRule(${i},'filter',this.value)" class="w-full px-1.5 py-0.5 border border-zinc-200 rounded font-mono text-[9px] text-zinc-600" placeholder="ej: DPTO_CNMBR = 'ANTIOQUIA' o ELSE">
      </div>`;
    }).join('');
  };

  window.addSymRule = function () {
    const layer = _getActiveLayer();
    if (!layer) return;
    layer.rules = Array.isArray(layer.rules) ? layer.rules : [];
    const f0 = Object.keys(layer.geoJson?.features?.[0]?.properties || {}).find(k => !k.startsWith('_')) || 'valor';
    const colors = ['#10b981', '#f59e0b', '#ef4444', '#3b82f6', '#8b5cf6'];
    layer.rules.push({
      label: `Regla ${layer.rules.length + 1}`,
      filter: layer.rules.length === 0 ? `${f0} > 0` : 'ELSE',
      color: colors[layer.rules.length % colors.length],
      strokeWidth: 1.5, fillOpacity: 0.65, visible: true,
      fillPattern: { type: 'solid' }
    });
    layer.symbologyType = 'rules';
    window.renderSymRulesList(layer);
    if (typeof refreshLayerOnMap === 'function') refreshLayerOnMap(layer);
    if (typeof debouncedSave === 'function') debouncedSave(layer);
    if (typeof layoutUpdateLegend === 'function') layoutUpdateLegend();
  };

  window.updateSymRule = function (idx, key, val) {
    const layer = _getActiveLayer();
    if (!layer || !layer.rules?.[idx]) return;
    const r = layer.rules[idx];
    if (key === 'pattern') {
      if (val === 'inherit') delete r.fillPattern;
      else if (val === 'solid') r.fillPattern = { type: 'solid' };
      else if (val === 'transparent') r.fillPattern = { type: 'transparent' };
      else r.fillPattern = { type: val, patternColor: r.color || '#38bdf8', size: layer.patternSize || 12, angle: 0 };
    } else {
      r[key] = val;
      if (key === 'color' && r.fillPattern && !['solid', 'transparent', 'none'].includes(r.fillPattern.type)) {
        r.fillPattern.patternColor = val;
      }
    }
    layer.symbologyType = 'rules';
    if (typeof refreshLayerOnMap === 'function') refreshLayerOnMap(layer);
    if (typeof debouncedSave === 'function') debouncedSave(layer);
    if (typeof layoutUpdateLegend === 'function') layoutUpdateLegend();
  };

  window.removeSymRule = function (idx) {
    const layer = _getActiveLayer();
    if (!layer || !Array.isArray(layer.rules)) return;
    layer.rules.splice(idx, 1);
    window.renderSymRulesList(layer);
    if (typeof refreshLayerOnMap === 'function') refreshLayerOnMap(layer);
    if (typeof debouncedSave === 'function') debouncedSave(layer);
    if (typeof layoutUpdateLegend === 'function') layoutUpdateLegend();
  };
  window.deleteSymRule = window.removeSymRule;

  // 2. BIVARIATE 3x3 COLORS (ArcGIS Pro)
  window.applyBivariateSymbology = function () {
    const layer = _getActiveLayer();
    if (!layer || !layer.geoJson) return;
    const fX = document.getElementById('symBivarX')?.value;
    const fY = document.getElementById('symBivarY')?.value;
    const palKey = document.getElementById('symBivarPalette')?.value || 'blue_pink';
    const matrix = _BIVAR_PALETTES[palKey] || _BIVAR_PALETTES.blue_pink;
    const feats = layer.geoJson.features || [];
    const xs = feats.map(f => parseFloat(f.properties?.[fX])).filter(Number.isFinite).sort((a, b) => a - b);
    const ys = feats.map(f => parseFloat(f.properties?.[fY])).filter(Number.isFinite).sort((a, b) => a - b);
    if (!xs.length || !ys.length) {
      if (typeof toast === 'function') toast('Selecciona 2 campos numéricos válidos.', 'error');
      return;
    }
    const q = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))];
    const breaksX = [q(xs, 0.333), q(xs, 0.666)];
    const breaksY = [q(ys, 0.333), q(ys, 0.666)];

    layer.symbologyType = 'bivariate';
    layer.bivariateConfig = { fX, fY, palKey, matrix, breaksX, breaksY };

    const gridPreview = document.getElementById('symBivarMatrixPreview');
    if (gridPreview) {
      gridPreview.innerHTML = [2, 1, 0].map(iy =>
        [0, 1, 2].map(ix => `<div style="background:${matrix[iy][ix]}" class="w-full h-5 rounded-xs border border-white/60" title="X:${ix+1} Y:${iy+1}"></div>`).join('')
      ).join('');
    }
    if (typeof refreshLayerOnMap === 'function') refreshLayerOnMap(layer);
    if (typeof layoutUpdateLegend === 'function') layoutUpdateLegend();
  };

  // 3. DOT DENSITY (ArcGIS Pro)
  window.applyDotDensitySymbology = function () {
    const layer = _getActiveLayer();
    if (!layer || !layer.geoJson) return;
    const field = document.getElementById('symDotField')?.value;
    const unitPerDot = Math.max(1, parseFloat(document.getElementById('symDotUnit')?.value || '1000'));
    const dotSize = Math.max(1.5, parseFloat(document.getElementById('symDotSize')?.value || '3'));
    const dotColor = document.getElementById('symDotColor')?.value || '#2563eb';

    layer.symbologyType = 'dot_density';
    layer.dotDensityConfig = { field, unitPerDot, dotSize, dotColor };

    _clearMapLayer(layer);
    const grp = L.featureGroup();
    const basePoly = L.geoJSON(layer.geoJson, {
      style: () => ({ color: layer.strokeColor || '#64748b', weight: 1, fillOpacity: 0.08, fillColor: '#f8fafc' })
    });
    grp.addLayer(basePoly);

    let seed = 1337;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

    (layer.geoJson.features || []).forEach(f => {
      const val = Math.max(0, parseFloat(f.properties?.[field]) || 0);
      const count = Math.min(250, Math.round(val / unitPerDot));
      if (count <= 0) return;
      if (f.geometry?.type === 'Point') {
        const [lng, lat] = f.geometry.coordinates;
        for (let k = 0; k < count; k++) {
          const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 0.04;
          L.circleMarker([lat + r * Math.sin(a), lng + r * Math.cos(a)], {
            radius: dotSize, fillColor: dotColor, color: dotColor, weight: 0, fillOpacity: 0.85
          }).addTo(grp);
        }
      } else if (typeof turf !== 'undefined') {
        const bb = turf.bbox(f);
        let placed = 0, tries = 0;
        while (placed < count && tries++ < count * 12) {
          const lng = bb[0] + rnd() * (bb[2] - bb[0]);
          const lat = bb[1] + rnd() * (bb[3] - bb[1]);
          if (turf.booleanPointInPolygon(turf.point([lng, lat]), f)) {
            L.circleMarker([lat, lng], {
              radius: dotSize, fillColor: dotColor, color: dotColor, weight: 0, fillOpacity: 0.85
            }).addTo(grp);
            placed++;
          }
        }
      }
    });

    layer.mapLayer = grp;
    _showMapLayer(layer);
    if (typeof layoutUpdateLegend === 'function') layoutUpdateLegend();
  };

  // 4. KERNEL HEATMAP (QGIS & ArcGIS Pro)
  window.applyHeatmapSymbology = function () {
    const layer = _getActiveLayer();
    if (!layer || !layer.geoJson) return;
    const weightField = document.getElementById('symHeatField')?.value || '';
    const radiusPx = Math.max(10, parseInt(document.getElementById('symHeatRadius')?.value || '28', 10));
    const rampKey = document.getElementById('symHeatRamp')?.value || 'inferno';
    const stops = _HEAT_RAMPS[rampKey] || _HEAT_RAMPS.inferno;

    const rv = document.getElementById('symHeatRadiusVal');
    if (rv) rv.textContent = radiusPx + ' px';

    layer.symbologyType = 'heatmap';
    layer.heatmapConfig = { weightField, radiusPx, rampKey };

    const pts = [];
    let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
    (layer.geoJson.features || []).forEach(f => {
      const c = f.geometry?.type === 'Point' ? f.geometry.coordinates
        : (typeof turf !== 'undefined' ? turf.centroid(f).geometry.coordinates : null);
      if (!c) return;
      const w = weightField ? Math.max(0.1, parseFloat(f.properties?.[weightField]) || 1) : 1;
      pts.push({ lng: c[0], lat: c[1], w });
      if (c[0] < minLng) minLng = c[0]; if (c[0] > maxLng) maxLng = c[0];
      if (c[1] < minLat) minLat = c[1]; if (c[1] > maxLat) maxLat = c[1];
    });
    if (!pts.length) return;

    const padLng = Math.max(0.05, (maxLng - minLng) * 0.15);
    const padLat = Math.max(0.05, (maxLat - minLat) * 0.15);
    minLng -= padLng; maxLng += padLng; minLat -= padLat; maxLat += padLat;

    const W = 256, H = 256;
    const field = new Float32Array(W * H);
    const sig = Math.max(4, radiusPx * 0.6);
    const sig2 = 2 * sig * sig;
    let mx = 0;

    pts.forEach(pt => {
      const px = ((pt.lng - minLng) / Math.max(1e-9, maxLng - minLng)) * W;
      const py = ((maxLat - pt.lat) / Math.max(1e-9, maxLat - minLat)) * H;
      const r = Math.ceil(sig * 2.5);
      const x0 = Math.max(0, Math.floor(px - r)), x1 = Math.min(W - 1, Math.ceil(px + r));
      const y0 = Math.max(0, Math.floor(py - r)), y1 = Math.min(H - 1, Math.ceil(py + r));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d2 = (x - px) ** 2 + (y - py) ** 2;
        const v = pt.w * Math.exp(-d2 / sig2);
        const idx = y * W + x;
        field[idx] += v;
        if (field[idx] > mx) mx = field[idx];
      }
    });

    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const norm = mx > 0 ? field[i] / mx : 0;
      if (norm < 0.04) continue;
      const [r, g, b] = _sampleHeatColor(stops, norm);
      img.data[i * 4] = r; img.data[i * 4 + 1] = g; img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = Math.round(Math.min(1, norm * 1.4) * 220);
    }
    ctx.putImageData(img, 0, 0);

    _clearMapLayer(layer);
    layer.mapLayer = L.imageOverlay(canvas.toDataURL('image/png'), [[minLat, minLng], [maxLat, maxLng]], { opacity: 0.88, interactive: false });
    _showMapLayer(layer);
  };

  // 5. INVERTED POLYGONS (QGIS)
  window.applyInvertedSymbology = function () {
    const layer = _getActiveLayer();
    if (!layer || !layer.geoJson) return;
    const color = document.getElementById('symInvColor')?.value || '#0f172a';
    const op = Math.max(0.1, Math.min(0.98, parseFloat(document.getElementById('symInvOpacity')?.value || '65') / 100));
    const ov = document.getElementById('symInvOpVal');
    if (ov) ov.textContent = Math.round(op * 100) + '%';

    layer.symbologyType = 'inverted';
    layer.invertedConfig = { color, opacity: op };

    const holes = [];
    (layer.geoJson.features || []).forEach(f => {
      if (f.geometry?.type === 'Polygon' && f.geometry.coordinates[0]) holes.push(f.geometry.coordinates[0]);
      else if (f.geometry?.type === 'MultiPolygon') f.geometry.coordinates.forEach(p => { if (p[0]) holes.push(p[0]); });
    });

    const outer = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
    const invGeo = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [outer, ...holes] } };

    _clearMapLayer(layer);
    layer.mapLayer = L.geoJSON(invGeo, {
      style: () => ({ fillColor: color, fillOpacity: op, color: layer.strokeColor || '#ffffff', weight: 1.5 })
    });
    _showMapLayer(layer);
  };

  // 6. ADVANCED RENDERING (Blend Mode, Scale Visibility, Vary by Attribute, Displacement, Draw Effects)
  window.applyAdvancedLayerRendering = function (targetLayer) {
    const layer = targetLayer || _getActiveLayer();
    if (!layer) return;

    if (!targetLayer) {
      layer.blendMode = document.getElementById('symAdvBlend')?.value || 'normal';
      layer.minZoomVis = parseInt(document.getElementById('symAdvMinZoom')?.value || '0', 10);
      layer.maxZoomVis = parseInt(document.getElementById('symAdvMaxZoom')?.value || '22', 10);
      layer.varyOpacityField = document.getElementById('symAdvVaryOpacity')?.value || '';
      layer.varyRotationField = document.getElementById('symAdvVaryRotation')?.value || '';
      layer.pointArrange = document.getElementById('symAdvPointArrange')?.value || 'none';
      layer.drawEffect = document.getElementById('symAdvDrawEffect')?.value || 'none';
    }

    const filterCss = layer.drawEffect === 'shadow'
      ? 'drop-shadow(0 3px 5px rgba(0,0,0,0.45))'
      : (layer.drawEffect === 'glow' ? `drop-shadow(0 0 6px ${layer.color || '#38bdf8'})` : '');

    if (layer.mapLayer) {
      const applyCss = (el) => {
        if (!el || !el.style) return;
        el.style.mixBlendMode = layer.blendMode || 'normal';
        if (filterCss) el.style.filter = filterCss;
        else el.style.filter = '';
      };
      if (layer.mapLayer._image) applyCss(layer.mapLayer._image);
      if (typeof layer.mapLayer.eachLayer === 'function') {
        layer.mapLayer.eachLayer(l => {
          applyCss(l._path);
          applyCss(l._icon);
        });
      }
    }

    if (!targetLayer && (layer.varyRotationField || layer.pointArrange !== 'none') && layer.geoJson) {
      _rebuildPointArrangeOrRotation(layer);
    } else if (!targetLayer && layer.varyOpacityField && typeof refreshLayerOnMap === 'function') {
      refreshLayerOnMap(layer);
    }

    _syncZoomVisibility();
  };

  function _rebuildPointArrangeOrRotation(layer) {
    const rotField = layer.varyRotationField;
    const arrange = layer.pointArrange || 'none';
    if (!rotField && arrange === 'none') {
      if (typeof refreshLayerOnMap === 'function') refreshLayerOnMap(layer);
      return;
    }
    _clearMapLayer(layer);
    const feats = layer.geoJson?.features || [];
    if (arrange === 'cluster') {
      const grp = L.featureGroup();
      const buckets = new Map();
      feats.forEach(f => {
        const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : null;
        if (!c) return;
        const key = `${c[0].toFixed(1)}|${c[1].toFixed(1)}`;
        if (!buckets.has(key)) buckets.set(key, { lng: c[0], lat: c[1], cnt: 0 });
        buckets.get(key).cnt++;
      });
      buckets.forEach(b => {
        const sz = Math.min(48, 22 + b.cnt * 2);
        L.marker([b.lat, b.lng], {
          icon: L.divIcon({
            className: 'qgis-cluster-marker',
            html: `<div style="width:${sz}px;height:${sz}px;border-radius:50%;background:${layer.color || '#2563eb'};color:#fff;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;box-shadow:0 3px 8px rgba(0,0,0,0.3);">${b.cnt}</div>`,
            iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2]
          })
        }).addTo(grp);
      });
      layer.mapLayer = grp;
      _showMapLayer(layer);
      return;
    }

    const seen = new Map();
    layer.mapLayer = L.geoJSON(layer.geoJson, {
      pointToLayer: (feat, latlng) => {
        let pt = latlng;
        if (arrange === 'displacement') {
          const k = `${latlng.lat.toFixed(3)}|${latlng.lng.toFixed(3)}`;
          const idx = seen.get(k) || 0;
          seen.set(k, idx + 1);
          if (idx > 0) {
            const ang = (idx * 2.4);
            const r = 0.015 * Math.ceil(idx / 6);
            pt = L.latLng(latlng.lat + r * Math.sin(ang), latlng.lng + r * Math.cos(ang));
          }
        }
        if (rotField) {
          const ang = parseFloat(feat.properties?.[rotField]) || 0;
          const col = layer.color || '#ef4444';
          return L.marker(pt, {
            icon: L.divIcon({
              className: 'arcgis-rot-marker',
              html: `<svg width="24" height="24" style="transform:rotate(${ang}deg);filter:drop-shadow(0 1px 3px rgba(0,0,0,0.35));"><polygon points="12,2 20,20 12,16 4,20" fill="${col}" stroke="#fff" stroke-width="1.5"/></svg>`,
              iconSize: [24, 24], iconAnchor: [12, 12]
            })
          });
        }
        return L.circleMarker(pt, { radius: layer.pointSize || 6, fillColor: layer.color || '#38bdf8', color: layer.strokeColor || '#fff', weight: 1.5, fillOpacity: 0.85 });
      }
    });
    _showMapLayer(layer);
  }

  function _syncZoomVisibility() {
    if (typeof state === 'undefined' || !state.map) return;
    const z = state.map.getZoom();
    (state.layers || []).forEach(l => {
      if (!l.mapLayer || l.visible === false) return;
      const minZ = l.minZoomVis ?? 0, maxZ = l.maxZoomVis ?? 22;
      const inRange = z >= minZ && z <= maxZ;
      const has = state.map.hasLayer(l.mapLayer);
      if (inRange && !has) l.mapLayer.addTo(state.map);
      else if (!inRange && has) state.map.removeLayer(l.mapLayer);
    });
  }

  function _attachZoomHook() {
    if (typeof state !== 'undefined' && state.map && !state.map._proSymZoomHooked) {
      state.map._proSymZoomHooked = true;
      state.map.on('zoomend', _syncZoomVisibility);
    } else {
      setTimeout(_attachZoomHook, 700);
    }
  }
  _attachZoomHook();

  window.populateAdvSymbologyDropdowns = function (layer, fields) {
    const opts = '<option value="">(Ninguno)</option>' + fields.map(f => `<option value="${f}">${f}</option>`).join('');
    ['symBivarX', 'symBivarY', 'symDotField'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = fields.map(f => `<option value="${f}">${f}</option>`).join('');
    });
    if (fields.length >= 2) {
      const bx = document.getElementById('symBivarX'), by = document.getElementById('symBivarY');
      if (bx && !bx.value) bx.value = fields[0];
      if (by) by.value = fields[1];
    }
    ['symHeatField', 'symAdvVaryOpacity', 'symAdvVaryRotation'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = opts;
    });
    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    setV('symAdvBlend', layer.blendMode || 'normal');
    setV('symAdvMinZoom', layer.minZoomVis ?? 0);
    setV('symAdvMaxZoom', layer.maxZoomVis ?? 22);
    setV('symAdvVaryOpacity', layer.varyOpacityField || '');
    setV('symAdvVaryRotation', layer.varyRotationField || '');
    setV('symAdvPointArrange', layer.pointArrange || 'none');
    setV('symAdvDrawEffect', layer.drawEffect || 'none');
    window.renderSymRulesList(layer);
  };
})();
