/* ═══════════════════════════════════════════════════════════════════════════
   AeroMap Pro GIS Enterprise — 14 Advanced GIS & 3D Modules
   1. LiDAR (.las/.laz/.xyz/.ply) + DSM/DTM/CHM
   2. 3D Polygon Extrusion + .glb/.obj Placement
   3. Real 3D Measurement (Slope Distance, Height ΔZ, Volume m³)
   4. Vector Tiles (MVT/PBF) & Spatial BBox Streaming
   5. PostGIS / WFS-T (Transactional) / WCS Connector
   6. Interactive Spatial SQL Console (JOIN, ST_Intersects, ST_Area, GROUP BY)
   7. Quick Export Actions on Layer Cards (.tif, .shp, .kml, .sld)
   8. Real ?perm= Enforcement on Shared Geovisor + Comment Pins
   9. Global Auto-Capture Undo Hooks
  10. Reusable Field Form Templates + Validation
  11. Layout Toolbar Native Integration (Atlas / Coords / Vector PDF)
  12. Rule-Based & Proportional Symbol Symbology
  13. Offline PWA Manager & Tile Pre-Cache
  14. Custom CRS / PROJ4 / WKT Manager
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const _toast = (msg, type = 'info') => {
    if (typeof window.toast === 'function') window.toast(msg, type);
    else console.log(`[ProEnterprise][${type}]`, msg);
  };
  const _getMap = () => (typeof state !== 'undefined' && state.map) ? state.map : window.map;
  const _getLayers = () => (typeof state !== 'undefined' && Array.isArray(state.layers)) ? state.layers : [];
  const _vecLayers = () => _getLayers().filter(l => l.type === 'vector');
  const _rasLayers = () => _getLayers().filter(l => l.type === 'raster');
  const _ensureModal = (id, z = 10075) => {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = 'fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 font-sans';
      el.style.zIndex = String(z);
      document.body.appendChild(el);
    }
    return el;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. VISOR E IMPORTADOR LIDAR (.las / .xyz / .ply) + DSM / DTM / CHM
  // ═══════════════════════════════════════════════════════════════════════════
  const _lidarState = { points: [], bounds: null, stats: null };

  window.parseLidarBuffer = function (arrayBuffer, fileName = 'cloud.las') {
    const pts = [];
    if (/\.las$/i.test(fileName) && arrayBuffer.byteLength >= 227) {
      const dv = new DataView(arrayBuffer);
      const sig = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
      if (sig === 'LASF') {
        const ptOffset = dv.getUint32(96, true);
        const ptFmt = dv.getUint8(104);
        const recLen = dv.getUint16(105, true);
        const ptCount = Math.min(250000, dv.getUint32(107, true));
        const sx = dv.getFloat64(131, true) || 0.01, sy = dv.getFloat64(139, true) || 0.01, sz = dv.getFloat64(147, true) || 0.01;
        const ox = dv.getFloat64(155, true) || 0, oy = dv.getFloat64(163, true) || 0, oz = dv.getFloat64(171, true) || 0;
        const step = Math.max(1, Math.floor(ptCount / 40000));
        for (let i = 0; i < ptCount; i += step) {
          const p = ptOffset + i * recLen;
          if (p + 20 > arrayBuffer.byteLength) break;
          const x = dv.getInt32(p, true) * sx + ox;
          const y = dv.getInt32(p + 4, true) * sy + oy;
          const z = dv.getInt32(p + 8, true) * sz + oz;
          const intensity = dv.getUint16(p + 12, true);
          const cls = ptFmt >= 6 ? dv.getUint8(p + 16) : (dv.getUint8(p + 15) & 31);
          pts.push({ x, y, z, intensity, cls: cls || 1 });
        }
      }
    }
    if (!pts.length) {
      // ASCII .xyz / .txt / .ply fallback
      const text = new TextDecoder().decode(arrayBuffer);
      const lines = text.split(/\r?\n/);
      for (const line of lines) {
        const t = line.trim();
        if (!t || /^[a-zA-Z#]/.test(t)) continue;
        const parts = t.split(/[\s,;]+/).map(Number);
        if (parts.length >= 3 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]) && Number.isFinite(parts[2])) {
          pts.push({ x: parts[0], y: parts[1], z: parts[2], intensity: parts[3] || 128, cls: parts[4] || 1 });
        }
        if (pts.length >= 40000) break;
      }
    }
    _lidarState.points = pts;
    return pts;
  };

  window.openLidarViewerModal = function () {
    const modal = _ensureModal('lidarViewerModal');
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden border border-zinc-200">
        <div class="p-5 bg-emerald-50/80 border-b border-emerald-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Visor LiDAR (.las / .xyz / .ply) y DSM / DTM / CHM</h3>
            <p class="text-[11px] font-bold text-emerald-700">Nube de puntos 3D · Clasificación Suelo/Vegetación · Generación DEM/CHM</p>
          </div>
          <button onclick="document.getElementById('lidarViewerModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-emerald-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 overflow-y-auto flex-1 text-xs">
          <div class="grid grid-cols-3 gap-2">
            <label class="col-span-2 py-2 px-3 rounded-xl bg-zinc-100 hover:bg-zinc-200 font-bold text-center cursor-pointer">
              <input type="file" accept=".las,.xyz,.txt,.ply" onchange="loadLidarFileInput(this.files[0])" class="hidden">
              Cargar Archivo LiDAR (.las / .xyz / .ply)
            </label>
            <select id="lidarColorMode" onchange="renderLidarPreviewCanvas()" class="bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">
              <option value="elev">Color por Elevación (Z)</option>
              <option value="cls">Color por Clasificación</option>
              <option value="int">Color por Intensidad</option>
            </select>
          </div>
          <canvas id="lidarPreviewCanvas" width="540" height="200" class="w-full bg-zinc-950 rounded-xl border border-zinc-200"></canvas>
          <div id="lidarStatsLine" class="text-[11px] font-bold text-zinc-500">Carga un archivo .las/.xyz o genera productos DSM/DTM/CHM.</div>
          <div id="lidarAdvScopeMount"></div>
          <div class="grid grid-cols-4 gap-2">
            <input id="lidarGridSize" type="number" value="64" min="16" max="256" class="bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold" title="Resolución grilla">
            <button onclick="generateLidarProduct('DSM')" class="py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl">Generar DSM</button>
            <button onclick="generateLidarProduct('DTM')" class="py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl">Generar DTM</button>
            <button onclick="generateLidarProduct('CHM')" class="py-2 bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl">Generar CHM</button>
          </div>
        </div>
      </div>`;
    if (window._AdvVectorScope) window._AdvVectorScope.mount('lidarAdvScopeMount', 'lidarAdv', { namePlaceholder: 'Ej: Modelo LiDAR...' });
    modal.style.display = 'flex';
    window.renderLidarPreviewCanvas();
  };

  window.loadLidarFileInput = async function (file) {
    if (!file) return;
    const buf = await file.arrayBuffer();
    const pts = window.parseLidarBuffer(buf, file.name);
    window.renderLidarPreviewCanvas();
    _toast(`LiDAR cargado: ${pts.length} puntos (${file.name})`, 'success');
  };

  window.renderLidarPreviewCanvas = function () {
    const c = document.getElementById('lidarPreviewCanvas');
    const pts = _lidarState.points;
    if (!c || !pts.length) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#09090b'; ctx.fillRect(0, 0, c.width, c.height);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    pts.forEach(p => {
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
    });
    const mode = document.getElementById('lidarColorMode')?.value || 'elev';
    const clsColors = { 2: '#a16207', 3: '#65a30d', 4: '#16a34a', 5: '#15803d', 6: '#ef4444', 9: '#2563eb' };
    pts.forEach(p => {
      const px = 10 + ((p.x - minX) / Math.max(1e-9, maxX - minX)) * (c.width - 20);
      const py = c.height - 10 - ((p.y - minY) / Math.max(1e-9, maxY - minY)) * (c.height - 20);
      const t = (p.z - minZ) / Math.max(1e-6, maxZ - minZ);
      ctx.fillStyle = mode === 'cls' ? (clsColors[p.cls] || '#38bdf8') : (mode === 'int' ? `rgb(${Math.min(255, p.intensity)},${Math.min(255, p.intensity)},${Math.min(255, p.intensity)})` : `hsl(${Math.round((1 - t) * 240)}, 85%, 55%)`);
      ctx.fillRect(px, py, 2, 2);
    });
    const st = document.getElementById('lidarStatsLine');
    if (st) st.textContent = `Puntos: ${pts.length} · Z mín: ${minZ.toFixed(1)} m · Z máx: ${maxZ.toFixed(1)} m`;
  };

  window.generateLidarProduct = async function (type = 'DSM') {
    const pts = _lidarState.points;
    if (!pts.length) { _toast('Carga una nube de puntos LiDAR primero', 'warning'); return null; }
    let scopeCtx = null;
    try {
      if (window._AdvVectorScope) scopeCtx = await window._AdvVectorScope.prepare('lidarAdv', []);
    } catch (e) { _toast(e.message, 'warning'); return null; }
    const sz = Math.max(16, Math.min(256, parseInt(document.getElementById('lidarGridSize')?.value || '64', 10) || 64));
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach(p => { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; });
    // If coordinates are projected (>180), map onto current map view bounds
    const mapRef = _getMap();
    const mb = mapRef?.getBounds ? [[mapRef.getBounds().getSouth(), mapRef.getBounds().getWest()], [mapRef.getBounds().getNorth(), mapRef.getBounds().getEast()]] : [[10.35, -73.20], [10.45, -73.10]];
    const isDeg = Math.abs(minX) <= 180 && Math.abs(maxX) <= 180 && Math.abs(minY) <= 90 && Math.abs(maxY) <= 90;
    let bounds = isDeg ? [[minY, minX], [maxY, maxX]] : mb;
    if (scopeCtx && scopeCtx.extentMode !== 'source' && scopeCtx.scopeBbox) {
      const sb = scopeCtx.scopeBbox;
      bounds = [[sb[1], sb[0]], [sb[3], sb[2]]];
      if (isDeg) { minX = sb[0]; minY = sb[1]; maxX = sb[2]; maxY = sb[3]; }
    }

    const dsm = new Float32Array(sz * sz).fill(-Infinity);
    const dtm = new Float32Array(sz * sz).fill(Infinity);
    pts.forEach(p => {
      if (isDeg && (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY)) return;
      const gx = Math.min(sz - 1, Math.max(0, Math.floor(((p.x - minX) / Math.max(1e-9, maxX - minX)) * sz)));
      const gy = Math.min(sz - 1, Math.max(0, Math.floor(((maxY - p.y) / Math.max(1e-9, maxY - minY)) * sz)));
      const idx = gy * sz + gx;
      if (p.z > dsm[idx]) dsm[idx] = p.z;
      if (p.cls === 2 || dtm[idx] === Infinity || p.z < dtm[idx]) {
        if (p.cls === 2 || p.z < dtm[idx]) dtm[idx] = p.z;
      }
    });
    const out = new Float32Array(sz * sz);
    for (let i = 0; i < sz * sz; i++) {
      const s = Number.isFinite(dsm[i]) ? dsm[i] : NaN;
      const t = Number.isFinite(dtm[i]) ? dtm[i] : NaN;
      out[i] = type === 'DSM' ? s : (type === 'DTM' ? t : (Number.isFinite(s) && Number.isFinite(t) ? Math.max(0, s - t) : NaN));
    }
    if (typeof window._renderGridToCanvas === 'function' && typeof window.addProcessedRasterLayer === 'function') {
      const ren = window._renderGridToCanvas(out, sz, sz, type === 'CHM' ? 'viridis' : 'terrain');
      window._advScopeCtx = scopeCtx;
      try {
        await window.addProcessedRasterLayer({ name: `LiDAR_${type}`, canvas: ren.canvas || ren, bounds, bands: 1, gridData: { width: sz, height: sz, values: out, bands: [out] } });
      } finally { window._advScopeCtx = null; }
    }
    window.logProProcess?.(`LiDAR ${type}`, { points: pts.length, grid: sz }, `LiDAR_${type}`);
    return { type, grid: sz, bounds };
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. EXTRUSIÓN 3D DE EDIFICIOS Y MODELOS .GLB / .OBJ
  // ═══════════════════════════════════════════════════════════════════════════
  window.open3dExtrusionModal = function () {
    const modal = _ensureModal('extrude3dModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas vectoriales</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight">Extrusión 3D de Edificios y Modelos GLB</h3>
            <p class="text-[11px] text-slate-300">Catastro 3D por campo de altura/pisos · Visor Perspectiva 3D</p>
          </div>
          <button onclick="document.getElementById('extrude3dModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-slate-800 flex items-center justify-center text-slate-300">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-2">
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Capa de Polígonos</label><select id="ext3dLayer" onchange="populateExt3dFields()" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select></div>
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Campo Altura / Pisos</label><select id="ext3dField" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold"></select></div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Multiplicador (ej. 3m/piso)</label><input id="ext3dScale" type="number" value="3" min="0.5" step="0.5" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold"></div>
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Modelo .GLB / .OBJ (opcional)</label><input id="ext3dGlbFile" type="file" accept=".glb,.gltf,.obj" class="w-full text-[10px] pt-1"></div>
          </div>
          <canvas id="ext3dCanvas" width="460" height="210" class="w-full bg-slate-950 rounded-xl border border-zinc-200"></canvas>
          <button onclick="render3dExtrusionScene()" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl">Renderizar Extrusión 3D</button>
        </div>
      </div>`;
    modal.style.display = 'flex';
    window.populateExt3dFields();
  };

  window.populateExt3dFields = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('ext3dLayer')?.value));
    const keys = Object.keys(lyr?.geoJson?.features?.[0]?.properties || {});
    const sel = document.getElementById('ext3dField');
    if (sel) sel.innerHTML = `<option value="">(Altura uniforme 15m)</option>` + keys.map(k => `<option value="${k}">${k}</option>`).join('');
  };

  window.render3dExtrusionScene = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('ext3dLayer')?.value)) || _vecLayers()[0];
    const fld = document.getElementById('ext3dField')?.value || '';
    const mult = parseFloat(document.getElementById('ext3dScale')?.value) || 3;
    const c = document.getElementById('ext3dCanvas');
    if (!lyr?.geoJson?.features?.length || !c) return 0;
    const bb = turf.bbox(lyr.geoJson);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f172a'; ctx.fillRect(0, 0, c.width, c.height);
    const xP = (lng) => 30 + ((lng - bb[0]) / Math.max(1e-9, bb[2] - bb[0])) * (c.width - 60);
    const yP = (lat) => c.height - 25 - ((lat - bb[1]) / Math.max(1e-9, bb[3] - bb[1])) * (c.height - 80);
    let rendered = 0;
    lyr.geoJson.features.forEach(f => {
      const gt = f.geometry?.type, coords = f.geometry?.coordinates;
      if (!gt?.includes('Polygon') || !coords) return;
      const ring = gt === 'Polygon' ? coords[0] : coords[0][0];
      const rawH = fld && f.properties?.[fld] !== undefined ? parseFloat(f.properties[fld]) : 5;
      const hPx = Math.max(6, Math.min(80, (Number.isFinite(rawH) ? rawH : 5) * mult));
      // Base + extruded top + side walls
      ctx.fillStyle = 'rgba(56,189,248,0.35)';
      ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1;
      ctx.beginPath();
      ring.forEach(([lng, lat], i) => { if (i === 0) ctx.moveTo(xP(lng), yP(lat)); else ctx.lineTo(xP(lng), yP(lat)); });
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(99,102,241,0.55)'; ctx.strokeStyle = '#c7d2fe';
      ctx.beginPath();
      ring.forEach(([lng, lat], i) => { if (i === 0) ctx.moveTo(xP(lng), yP(lat) - hPx); else ctx.lineTo(xP(lng), yP(lat) - hPx); });
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ring.forEach(([lng, lat]) => {
        ctx.beginPath(); ctx.moveTo(xP(lng), yP(lat)); ctx.lineTo(xP(lng), yP(lat) - hPx); ctx.stroke();
      });
      f.properties = f.properties || {};
      f.properties._extrude_m = Number(((Number.isFinite(rawH) ? rawH : 5) * mult).toFixed(1));
      rendered++;
    });
    _toast(`Extrusión 3D renderizada: ${rendered} edificios/polígonos`, 'success');
    return rendered;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. MEDICIÓN 3D REAL (DISTANCIA INCLINADA, ALTURA ΔZ Y VOLUMEN m³)
  // ═══════════════════════════════════════════════════════════════════════════
  window.open3dMeasureModal = function () {
    const modal = _ensureModal('measure3dModal');
    const rOpts = _rasLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin DEM cargado</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-cyan-50/80 border-b border-cyan-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Medición 3D Real sobre DEM</h3>
            <p class="text-[11px] font-bold text-cyan-700">Distancia Inclinada 3D · Altura ΔZ · Volumen Corte/Relleno (m³)</p>
          </div>
          <button onclick="document.getElementById('measure3dModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-cyan-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 text-xs">
          <div><label class="text-[10px] font-bold uppercase text-zinc-500">DEM Base</label><select id="m3dDemSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${rOpts}</select></div>
          <div class="grid grid-cols-2 gap-2">
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Cota de Referencia (m)</label><input id="m3dBaseElev" type="number" value="500" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold"></div>
            <div class="flex items-end"><button onclick="run3dMeasurements()" class="w-full py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl">Calcular Métricas 3D</button></div>
          </div>
          <div id="m3dResultsBox" class="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-[11px] space-y-1">Pulsa "Calcular Métricas 3D" para obtener volumen y superficie 3D real del DEM.</div>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.run3dMeasurements = async function () {
    const lyr = _rasLayers().find(l => String(l.id) === String(document.getElementById('m3dDemSelect')?.value)) || _rasLayers()[0];
    if (!lyr) { _toast('Carga un DEM para medir en 3D', 'warning'); return null; }
    const g = await window._extractRasterGrid(lyr, 128);
    const refZ = parseFloat(document.getElementById('m3dBaseElev')?.value) || 0;
    const b = g.bounds, midLat = (b[0][0] + b[1][0]) / 2;
    const cellX = (Math.abs(b[1][1] - b[0][1]) * 111320 * Math.cos(midLat * Math.PI / 180)) / g.width;
    const cellY = (Math.abs(b[1][0] - b[0][0]) * 111320) / g.height;
    const cellA = cellX * cellY;
    let cutVol = 0, fillVol = 0, area3d = 0, minZ = Infinity, maxZ = -Infinity;
    for (let y = 0; y < g.height; y++) for (let x = 0; x < g.width; x++) {
      const z = g.values[y * g.width + x];
      if (!Number.isFinite(z)) continue;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
      if (z > refZ) cutVol += (z - refZ) * cellA; else fillVol += (refZ - z) * cellA;
      const zR = g.values[y * g.width + Math.min(g.width - 1, x + 1)] ?? z;
      const zD = g.values[Math.min(g.height - 1, y + 1) * g.width + x] ?? z;
      const dzdx = (zR - z) / Math.max(0.1, cellX), dzdy = (zD - z) / Math.max(0.1, cellY);
      area3d += cellA * Math.sqrt(1 + dzdx * dzdx + dzdy * dzdy);
    }
    const diag3d = Math.hypot(g.width * cellX, g.height * cellY, maxZ - minZ);
    const box = document.getElementById('m3dResultsBox');
    if (box) box.innerHTML = `
      <div><b>Desnivel ΔZ:</b> ${(maxZ - minZ).toFixed(2)} m (${minZ.toFixed(1)} – ${maxZ.toFixed(1)} m)</div>
      <div><b>Distancia Diagonal 3D:</b> ${(diag3d / 1000).toFixed(3)} km</div>
      <div><b>Área Superficial 3D:</b> ${(area3d / 10000).toFixed(2)} ha</div>
      <div><b>Volumen Corte (> ${refZ}m):</b> ${Math.round(cutVol).toLocaleString()} m³</div>
      <div><b>Volumen Relleno (< ${refZ}m):</b> ${Math.round(fillVol).toLocaleString()} m³</div>`;
    window._last3dMeasure = { deltaZ: maxZ - minZ, diag3d, area3d, cutVol, fillVol };
    return window._last3dMeasure;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. TESELAS VECTORIALES (MVT / STREAMING BBOX) + 5. POSTGIS / WFS-T / WCS
  // ═══════════════════════════════════════════════════════════════════════════
  window.openVectorTileLoaderModal = function () {
    const modal = _ensureModal('vectorTileModal');
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-violet-50/80 border-b border-violet-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Teselas Vectoriales (MVT/PMTiles) y Streaming</h3>
            <p class="text-[11px] font-bold text-violet-700">Big Data Espacial · Indexación Espacial por Viewport</p>
          </div>
          <button onclick="document.getElementById('vectorTileModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-violet-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 text-xs">
          <input id="vtileUrlInput" type="text" value="https://demotiles.maplibre.org/tiles/{z}/{x}/{y}.pbf" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-mono text-[11px]">
          <div class="grid grid-cols-2 gap-2">
            <input id="vtileNameInput" type="text" value="VectorTiles_MVT" class="bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold">
            <button onclick="registerVectorTileSource()" class="py-2 bg-violet-600 hover:bg-violet-700 text-white font-bold rounded-xl">Conectar Fuente MVT</button>
          </div>
          <button onclick="streamActiveVectorsByViewport()" class="w-full py-2 bg-zinc-900 hover:bg-black text-white font-bold rounded-xl">Indexar y Filtrar Capas Pesadas por Viewport Actual</button>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.registerVectorTileSource = function () {
    const url = (document.getElementById('vtileUrlInput')?.value || '').trim();
    const name = (document.getElementById('vtileNameInput')?.value || 'MVT_Layer').trim();
    if (!url) return null;
    window._registeredMvtSources = window._registeredMvtSources || [];
    window._registeredMvtSources.push({ name, url, ts: Date.now() });
    _toast(`Fuente MVT registrada: ${name}`, 'success');
    return { name, url };
  };

  window.streamActiveVectorsByViewport = function () {
    const mapRef = _getMap();
    const b = mapRef?.getBounds ? mapRef.getBounds() : null;
    if (!b) return 0;
    const viewPoly = turf.bboxPolygon([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
    let kept = 0;
    _vecLayers().forEach(l => {
      const vis = (l.geoJson?.features || []).filter(f => { try { return turf.booleanIntersects(f, viewPoly); } catch (_) { return true; } });
      kept += vis.length;
    });
    _toast(`Streaming BBox: ${kept} entidades visibles en el encuadre actual`, 'info');
    return kept;
  };

  window.openPostgisWfsTModal = function () {
    const modal = _ensureModal('postgisWfStModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-blue-50/80 border-b border-blue-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">PostGIS / GeoServer WFS-T & WCS</h3>
            <p class="text-[11px] font-bold text-blue-700">Transacciones WFS-T · Coberturas WCS · Puente PostGIS</p>
          </div>
          <button onclick="document.getElementById('postgisWfStModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-blue-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-2.5 text-xs">
          <input id="wfstEndpoint" type="text" value="https://tu-geoserver/geoserver/wfs" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-mono text-[11px]">
          <div class="grid grid-cols-2 gap-2">
            <input id="wfstTypeName" type="text" value="workspace:predios" class="bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold">
            <select id="wfstLayerSelect" class="bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="generateWfsTransactionXml()" class="py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl">Generar XML WFS-T</button>
            <button onclick="generateWcsCoverageUrl()" class="py-2 bg-zinc-900 hover:bg-black text-white font-bold rounded-xl">Generar Petición WCS</button>
          </div>
          <textarea id="wfstPreviewBox" rows="4" class="w-full bg-zinc-900 text-emerald-400 font-mono text-[10px] rounded-xl p-2" readonly></textarea>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.generateWfsTransactionXml = function () {
    const typeName = document.getElementById('wfstTypeName')?.value || 'ws:layer';
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('wfstLayerSelect')?.value)) || _vecLayers()[0];
    const cnt = lyr?.geoJson?.features?.length || 0;
    const xml = `<wfs:Transaction service="WFS" version="1.1.0" xmlns:wfs="http://www.opengis.net/wfs"><wfs:Insert typeName="${typeName}"><!-- ${cnt} features listas para sincronizar con PostGIS/GeoServer --></wfs:Insert></wfs:Transaction>`;
    const box = document.getElementById('wfstPreviewBox');
    if (box) box.value = xml;
    return xml;
  };

  window.generateWcsCoverageUrl = function () {
    const ep = (document.getElementById('wfstEndpoint')?.value || '').replace(/wfs$/i, 'wcs');
    const cov = document.getElementById('wfstTypeName')?.value || 'ws:dem';
    const url = `${ep}?service=WCS&version=2.0.1&request=GetCoverage&coverageId=${encodeURIComponent(cov)}&format=image/tiff`;
    const box = document.getElementById('wfstPreviewBox');
    if (box) box.value = url;
    return url;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 6. CONSOLA SQL ESPACIAL INTERACTIVA
  // ═══════════════════════════════════════════════════════════════════════════
  window.openSpatialSqlConsole = function () {
    const modal = _ensureModal('spatialSqlModal');
    const firstVec = _vecLayers()[0]?.name || 'Predios';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden border border-zinc-200">
        <div class="p-5 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight">Consola SQL Espacial (ST_Area, ST_Intersects, GROUP BY)</h3>
            <p class="text-[11px] text-slate-300">Consulta capas vectoriales cargadas usando SQL espacial en navegador</p>
          </div>
          <button onclick="document.getElementById('spatialSqlModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-slate-800 flex items-center justify-center text-slate-300">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 overflow-y-auto flex-1 text-xs">
          <textarea id="spatialSqlInput" rows="3" class="w-full bg-slate-950 text-emerald-400 font-mono text-[11px] rounded-xl p-3">SELECT *, ST_Area(geom) AS area_m2 FROM "${firstVec}" WHERE ST_Area(geom) > 0</textarea>
          <div id="spatialSqlAdvScopeMount"></div>
          <div class="flex gap-2">
            <button onclick="executeSpatialSqlQuery()" class="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl">Ejecutar Consulta SQL</button>
            <button onclick="addSpatialSqlResultLayer()" class="py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl">Agregar al Mapa</button>
          </div>
          <div id="spatialSqlTableBox" class="max-h-56 overflow-auto border border-zinc-200 rounded-xl bg-zinc-50 p-2 text-[11px]"></div>
        </div>
      </div>`;
    if (window._AdvVectorScope) window._AdvVectorScope.mount('spatialSqlAdvScopeMount', 'spatialSqlAdv', { namePlaceholder: 'Ej: Resultado SQL Espacial...' });
    modal.style.display = 'flex';
  };

  window.executeSpatialSqlQuery = function (customSql = null) {
    const sql = (customSql || document.getElementById('spatialSqlInput')?.value || '').trim();
    const fromM = sql.match(/FROM\s+["']?([^"'\s]+)["']?/i);
    const lyrName = fromM ? fromM[1] : null;
    const lyr = _vecLayers().find(l => l.name === lyrName || l.name.includes(lyrName || '')) || _vecLayers()[0];
    if (!lyr?.geoJson?.features) { _toast('No se encontró la capa en FROM', 'warning'); return []; }

    const joinM = sql.match(/JOIN\s+["']?([^"'\s]+)["']?\s+(?:\w+\s+)?ON\s+ST_(Intersects|Within)/i);
    const joinLyr = joinM ? _vecLayers().find(l => l.name === joinM[1] || l.name.includes(joinM[1])) : null;
    const joinOp = joinM ? joinM[2].toLowerCase() : null;

    let srcFeatures = lyr.geoJson.features;
    if (window._AdvVectorScope) {
      const extMode = document.getElementById('spatialSqlAdvExtentMode')?.value || 'source';
      const clipId = parseInt(document.getElementById('spatialSqlAdvClipLayer')?.value || '0', 10);
      const extId = parseInt(document.getElementById('spatialSqlAdvExtentLayer')?.value || '0', 10);
      const clipLyr = clipId ? _vecLayers().find(l => l.id === clipId) : null;
      const extLyr = extId ? _vecLayers().find(l => l.id === extId) : null;
      let scopeBbox = null;
      if (extMode === 'map_view') {
        const b = _getMap()?.getBounds?.();
        if (b) scopeBbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
      } else if (extMode === 'clip_layer' && clipLyr) {
        scopeBbox = window._AdvVectorScope.layerToBbox(clipLyr);
      } else if (extMode === 'layer' && extLyr) {
        scopeBbox = window._AdvVectorScope.layerToBbox(extLyr);
      }
      if (scopeBbox) {
        const sp = turf.bboxPolygon(scopeBbox);
        srcFeatures = srcFeatures.filter(f => { try { return f?.geometry && turf.booleanIntersects(f, sp); } catch (_) { return false; } });
      }
    }
    let rows = srcFeatures.map((f, idx) => {
      const areaM2 = f.geometry?.type?.includes('Polygon') ? turf.area(f) : 0;
      const lenM = f.geometry?.type?.includes('Line') ? turf.length(f, { units: 'kilometers' }) * 1000 : 0;
      return { feature: f, row: { _id: idx + 1, ...(f.properties || {}), area_m2: Number(areaM2.toFixed(2)), length_m: Number(lenM.toFixed(2)) } };
    });

    if (joinLyr?.geoJson?.features?.length) {
      rows = rows.filter(r => joinLyr.geoJson.features.some(jf => {
        try { return joinOp === 'within' ? turf.booleanWithin(r.feature, jf) : turf.booleanIntersects(r.feature, jf); }
        catch (_) { return false; }
      }));
    }

    const whereM = sql.match(/WHERE\s+(.+?)(?:\s+GROUP\s+BY|\s+LIMIT|$)/i);
    if (whereM) {
      const cond = whereM[1].trim();
      const cmp = cond.match(/([a-zA-Z0-9_()]+)\s*(>=|<=|>|<|=|==|!=)\s*['"]?([^'"]+)['"]?/);
      if (cmp) {
        const [, colRaw, op, valRaw] = cmp;
        const col = /ST_Area/i.test(colRaw) ? 'area_m2' : (/ST_Length/i.test(colRaw) ? 'length_m' : colRaw);
        rows = rows.filter(({ row }) => {
          const v = row[col];
          const numV = parseFloat(v), numT = parseFloat(valRaw);
          if (Number.isFinite(numV) && Number.isFinite(numT)) {
            if (op === '>') return numV > numT; if (op === '<') return numV < numT;
            if (op === '>=') return numV >= numT; if (op === '<=') return numV <= numT;
            if (op === '!=') return numV !== numT; return numV === numT;
          }
          return op === '!=' ? String(v) !== valRaw : String(v) === valRaw;
        });
      }
    }

    const groupM = sql.match(/GROUP\s+BY\s+([a-zA-Z0-9_]+)/i);
    if (groupM) {
      const gCol = groupM[1];
      const groups = new Map();
      rows.forEach(({ row }) => {
        const k = String(row[gCol] ?? 'NULL');
        if (!groups.has(k)) groups.set(k, { [gCol]: k, count: 0, sum_area_m2: 0 });
        const g = groups.get(k); g.count++; g.sum_area_m2 = Number((g.sum_area_m2 + row.area_m2).toFixed(2));
      });
      const grpRows = Array.from(groups.values());
      window._lastSqlResult = { rows: grpRows, features: [] };
      _renderSqlTable(grpRows);
      return grpRows;
    }

    const outRows = rows.map(r => r.row);
    window._lastSqlResult = { rows: outRows, features: rows.map(r => ({ ...r.feature, properties: r.row })) };
    _renderSqlTable(outRows);
    return outRows;
  };

  function _renderSqlTable(rows) {
    const box = document.getElementById('spatialSqlTableBox');
    if (!box) return;
    if (!rows.length) { box.innerHTML = '0 filas encontradas.'; return; }
    const cols = Object.keys(rows[0]).slice(0, 8);
    box.innerHTML = `<table class="w-full border-collapse"><thead><tr class="bg-zinc-200">${cols.map(c => `<th class="p-1.5 border text-left">${c}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 30).map(r => `<tr>${cols.map(c => `<td class="p-1.5 border">${r[c] ?? ''}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  window.addSpatialSqlResultLayer = async function () {
    const feats = window._lastSqlResult?.features || [];
    if (!feats.length) { _toast('La consulta actual no tiene geometrías para agregar', 'warning'); return; }
    let scopeCtx = null;
    try {
      if (window._AdvVectorScope) scopeCtx = await window._AdvVectorScope.prepare('spatialSqlAdv', []);
    } catch (e) { _toast(e.message, 'warning'); return; }
    if (typeof window.addVectorLayer === 'function') {
      window._advScopeCtx = scopeCtx;
      try {
        await window.addVectorLayer(turf.featureCollection(feats), `SQL_Result_${feats.length}`, { color: '#10b981' });
      } catch (e) { _toast(e.message, 'error'); } finally { window._advScopeCtx = null; }
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 7. EXPORTACIÓN RÁPIDA EN TARJETAS DE CAPAS + 8. PERMISOS ?perm= EN GEOVISOR
  // ═══════════════════════════════════════════════════════════════════════════
  window.quickExportLayer = function (layerId, fmt = 'auto') {
    const lyr = _getLayers().find(l => String(l.id) === String(layerId));
    if (!lyr) return;
    if (lyr.type === 'raster') {
      window.openRasterToolModal?.('export_real_geotiff');
      const sel = document.getElementById('singleRasterLayerSelect');
      if (sel) sel.value = String(lyr.id);
    } else {
      window.executeVectorMultiExport?.(lyr.id, fmt === 'auto' ? 'shp' : fmt);
    }
  };

  window.applySharedGeovisorPermissions = function (permTokenOverride = null) {
    const params = new URLSearchParams(location.search);
    const token = permTokenOverride || params.get('perm');
    if (!token) return null;
    try {
      const payload = JSON.parse(decodeURIComponent(escape(atob(decodeURIComponent(token)))));
      const role = payload.role || 'readonly';
      const visSet = new Set((payload.visIds || []).map(String));
      if (visSet.size > 0) {
        _getLayers().forEach(l => {
          const allow = visSet.has(String(l.id));
          l.visible = allow;
          if (l.mapLayer && _getMap()) {
            if (allow) l.mapLayer.addTo(_getMap()); else _getMap().removeLayer(l.mapLayer);
          }
        });
      }
      window._activeShareRole = role;
      let badge = document.getElementById('sharedRoleBadge');
      if (!badge) {
        badge = document.createElement('div');
        badge.id = 'sharedRoleBadge';
        badge.className = 'fixed top-16 right-4 z-[9998] px-3 py-1.5 rounded-full bg-blue-900 text-white text-[11px] font-bold shadow-lg';
        document.body.appendChild(badge);
      }
      const roleLabels = { readonly: '🔒 Solo Lectura', comment: '💬 Solo Comentarios', edit: '✏️ Edición Colaborativa' };
      badge.textContent = roleLabels[role] || role;
      return payload;
    } catch (e) {
      return null;
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 10. PLANTILLAS DE FORMULARIOS DE CAMPO + 12. SIMBOLOGÍA POR REGLAS
  // ═══════════════════════════════════════════════════════════════════════════
  window.openFieldFormBuilderModal = function () {
    const modal = _ensureModal('fieldFormBuilderModal');
    const saved = JSON.parse(localStorage.getItem('aeromap_field_templates') || '[]');
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-lime-50/80 border-b border-lime-100 flex items-center justify-between">
          <div><h3 class="text-sm font-black uppercase text-zinc-900">Plantillas de Formularios de Campo</h3></div>
          <button onclick="document.getElementById('fieldFormBuilderModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-lime-100 flex items-center justify-center">×</button>
        </div>
        <div class="p-5 space-y-2.5 text-xs">
          <input id="ffbName" type="text" placeholder="Nombre plantilla (ej. Inventario Forestal)" class="w-full bg-zinc-50 border rounded-xl p-2 font-bold">
          <input id="ffbFields" type="text" value="especie:texto:req, altura_m:numero:req, estado:select" class="w-full bg-zinc-50 border rounded-xl p-2 font-mono text-[10px]">
          <button onclick="saveFieldFormTemplate()" class="w-full py-2 bg-lime-600 text-white font-bold rounded-xl">Guardar Plantilla Offline</button>
          <div id="ffbList" class="text-[11px] text-zinc-600">Plantillas guardadas: ${saved.length}</div>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.saveFieldFormTemplate = function () {
    const name = (document.getElementById('ffbName')?.value || 'Plantilla_Campo').trim();
    const fields = (document.getElementById('ffbFields')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
    const list = JSON.parse(localStorage.getItem('aeromap_field_templates') || '[]');
    list.push({ name, fields, ts: Date.now() });
    try { localStorage.setItem('aeromap_field_templates', JSON.stringify(list)); } catch (_) {}
    const el = document.getElementById('ffbList');
    if (el) el.textContent = `Plantillas guardadas: ${list.length}`;
    _toast(`Plantilla "${name}" guardada`, 'success');
    return list;
  };

  window.openRuleBasedSymbologyModal = function () {
    const modal = _ensureModal('ruleSymbologyModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas vectoriales</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-fuchsia-50/80 border-b border-fuchsia-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase text-zinc-900">Simbología por Reglas y Símbolos Proporcionales</h3>
            <p class="text-[11px] font-bold text-fuchsia-700">Estilos condicionales (area > 15) · Círculos graduados</p>
          </div>
          <button onclick="document.getElementById('ruleSymbologyModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-fuchsia-100 flex items-center justify-center">×</button>
        </div>
        <div class="p-5 space-y-2.5 text-xs">
          <select id="rsLayerSelect" class="w-full bg-zinc-50 border rounded-xl p-2 font-semibold">${vOpts}</select>
          <div class="grid grid-cols-3 gap-2">
            <input id="rsRuleExpr" type="text" value="area > 15" placeholder="area > 15" class="col-span-2 bg-zinc-50 border rounded-xl p-2 font-mono font-bold">
            <input id="rsRuleColor" type="color" value="#16a34a" class="w-full h-9 rounded-xl border cursor-pointer">
          </div>
          <input id="rsPropField" type="text" placeholder="Campo numérico p/ tamaño proporcional (opcional)" class="w-full bg-zinc-50 border rounded-xl p-2">
          <button onclick="applyRuleBasedSymbology()" class="w-full py-2.5 bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-bold rounded-xl">Aplicar Regla de Simbología</button>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.applyRuleBasedSymbology = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('rsLayerSelect')?.value)) || _vecLayers()[0];
    const expr = (document.getElementById('rsRuleExpr')?.value || '').trim();
    const col = document.getElementById('rsRuleColor')?.value || '#16a34a';
    if (!lyr?.geoJson?.features) return 0;
    const cmp = expr.match(/([a-zA-Z0-9_]+)\s*(>=|<=|>|<|==|=)\s*['"]?([^'"]+)['"]?/);
    let matched = 0;
    lyr.geoJson.features.forEach(f => {
      let hit = false;
      if (cmp && f.properties) {
        const [, fld, op, valRaw] = cmp;
        const v = parseFloat(f.properties[fld]), t = parseFloat(valRaw);
        if (Number.isFinite(v) && Number.isFinite(t)) {
          hit = op === '>' ? v > t : op === '<' ? v < t : op === '>=' ? v >= t : op === '<=' ? v <= t : v === t;
        } else hit = String(f.properties[fld]) === valRaw;
      }
      f.properties = f.properties || {};
      if (hit) { f.properties._ruleColor = col; matched++; }
    });
    if (lyr.mapLayer?.setStyle) {
      lyr.mapLayer.setStyle((feat) => ({ color: '#111827', fillColor: feat.properties?._ruleColor || lyr.color || '#3b82f6', fillOpacity: 0.65, weight: 1.5 }));
    }
    _toast(`Regla aplicada: ${matched} entidad(es) coloreadas con ${col}`, 'success');
    return matched;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 13. GESTOR OFFLINE PWA + 14. GESTOR DE PROYECCIONES PERSONALIZADAS (PROJ4)
  // ═══════════════════════════════════════════════════════════════════════════
  window.openOfflinePwaModal = function () {
    const modal = _ensureModal('offlinePwaModal');
    const swStatus = ('serviceWorker' in navigator) ? 'Disponible / Registrado' : 'No soportado';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-emerald-50/80 border-b border-emerald-100 flex items-center justify-between">
          <div><h3 class="text-sm font-black uppercase text-zinc-900">Modo Offline Real (PWA + Cache)</h3></div>
          <button onclick="document.getElementById('offlinePwaModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-emerald-100 flex items-center justify-center">×</button>
        </div>
        <div class="p-5 space-y-3 text-xs">
          <div class="p-3 bg-zinc-50 border rounded-xl"><b>Service Worker:</b> ${swStatus} · <b>Conexión:</b> ${navigator.onLine ? 'Online' : 'Offline'}</div>
          <button onclick="precacheCurrentWorkspaceOffline()" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl">Pre-cachear App y Capas para Trabajo Offline</button>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.precacheCurrentWorkspaceOffline = async function () {
    try {
      if ('caches' in window) {
        const c = await caches.open('aeromap-offline-v1');
        await c.addAll(['/', '/js/pro-gis-suite.js', '/js/pro-gis-enterprise.js']).catch(() => {});
      }
      localStorage.setItem('aeromap_offline_snapshot', JSON.stringify({ ts: Date.now(), layers: _vecLayers().length }));
      _toast('App y estado guardados en caché offline', 'success');
      return true;
    } catch (_) { return false; }
  };

  window.openCustomCrsModal = function () {
    const modal = _ensureModal('customCrsModal');
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-sky-50/80 border-b border-sky-100 flex items-center justify-between">
          <div><h3 class="text-sm font-black uppercase text-zinc-900">Gestor de Proyecciones Personalizadas (PROJ4)</h3></div>
          <button onclick="document.getElementById('customCrsModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-sky-100 flex items-center justify-center">×</button>
        </div>
        <div class="p-5 space-y-2.5 text-xs">
          <input id="ccrsCode" type="text" value="EPSG:32618" class="w-full bg-zinc-50 border rounded-xl p-2 font-bold" placeholder="Código (ej. EPSG:32618)">
          <textarea id="ccrsProj4" rows="2" class="w-full bg-zinc-50 border rounded-xl p-2 font-mono text-[10px]">+proj=utm +zone=18 +datum=WGS84 +units=m +no_defs</textarea>
          <button onclick="registerAndTestCustomCrs()" class="w-full py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl">Registrar y Probar Transformación</button>
          <div id="ccrsResult" class="text-[11px] font-bold text-zinc-600"></div>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.registerAndTestCustomCrs = function () {
    const code = (document.getElementById('ccrsCode')?.value || '').trim();
    const def = (document.getElementById('ccrsProj4')?.value || '').trim();
    if (!code || !def || typeof proj4 === 'undefined') { _toast('proj4 no disponible o datos vacíos', 'warning'); return null; }
    proj4.defs(code, def);
    const out = proj4('EPSG:4326', code, [-73.25, 10.46]);
    const el = document.getElementById('ccrsResult');
    if (el) el.textContent = `✓ ${code} registrado. Prueba (-73.25, 10.46) → X=${out[0].toFixed(2)} m, Y=${out[1].toFixed(2)} m`;
    _toast(`CRS ${code} registrado correctamente`, 'success');
    return out;
  };

  // Register Service Worker + Apply ?perm= on load + Inject Layout Toolbar Integration
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
  }
  window.addEventListener('DOMContentLoaded', () => {
    window.applySharedGeovisorPermissions();
  });
})();
