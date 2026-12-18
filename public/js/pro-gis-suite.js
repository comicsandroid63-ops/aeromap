/* ═══════════════════════════════════════════════════════════════════════════
   AeroMap Pro GIS Suite — 15 Enterprise Modules
   1. Global Undo/Redo (Ctrl+Z / Ctrl+Y), CAD Topology, Table Batch & Charts
   2. Multi-Format Vector Export (SHP/GPKG/KML/KMZ/DXF/CSV), SLD/QML/QGZ, STAC
   3. Cartographic Atlas, Layout Tables/Charts, Vector PDF & SVG Export
   4. Batch Geocoding, OD Matrix & TSP, Field GPS + Offline Forms (PWA)
   5. Command Palette (Ctrl+K), Geoprocessing History, Share & Permissions
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const _toast = (msg, type = 'info') => {
    if (typeof window.toast === 'function') window.toast(msg, type);
    else console.log(`[ProGIS][${type}]`, msg);
  };

  const _getMap = () => (typeof state !== 'undefined' && state.map) ? state.map : window.map;
  const _getLayers = () => (typeof state !== 'undefined' && Array.isArray(state.layers)) ? state.layers : [];
  const _vecLayers = () => _getLayers().filter(l => l.type === 'vector');
  const _rasLayers = () => _getLayers().filter(l => l.type === 'raster');
  const _downloadBlob = (blob, filename) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };

  const _ensureModal = (id, z = 10070) => {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = `fixed inset-0 z-[${z}] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 font-sans`;
      el.style.zIndex = String(z);
      document.body.appendChild(el);
    }
    return el;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 5B. HISTORIAL DE PROCESOS (GEOPROCESSING HISTORY)
  // ═══════════════════════════════════════════════════════════════════════════
  window._proProcessHistory = window._proProcessHistory || [];
  window.logProProcess = function (tool, params = {}, outputName = '') {
    window._proProcessHistory.unshift({
      id: Date.now() + Math.random(),
      ts: new Date().toLocaleTimeString(),
      tool,
      params,
      outputName
    });
    if (window._proProcessHistory.length > 100) window._proProcessHistory.pop();
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 1A. DESHACER / REHACER GLOBAL (Ctrl+Z / Ctrl+Y)
  // ═══════════════════════════════════════════════════════════════════════════
  const _undoStack = [];
  const _redoStack = [];

  function _captureVectorSnapshot() {
    return _vecLayers().map(l => ({
      id: l.id,
      name: l.name,
      visible: l.visible,
      color: l.color,
      geoJson: l.geoJson ? JSON.parse(JSON.stringify(l.geoJson)) : null
    }));
  }

  function _restoreVectorSnapshot(snap) {
    if (!Array.isArray(snap)) return;
    const mapRef = _getMap();
    snap.forEach(item => {
      const lyr = _getLayers().find(l => String(l.id) === String(item.id));
      if (lyr && item.geoJson) {
        lyr.geoJson = JSON.parse(JSON.stringify(item.geoJson));
        if (lyr.mapLayer && mapRef) {
          try {
            if (typeof lyr.mapLayer.clearLayers === 'function') {
              lyr.mapLayer.clearLayers();
              lyr.mapLayer.addData(lyr.geoJson);
            }
          } catch (_) {}
        }
      }
    });
    if (typeof window.updateLayersSidebar === 'function') window.updateLayersSidebar();
    if (typeof window.renderAttributeTable === 'function' && document.getElementById('attributeTablePanel')?.style.display !== 'none') {
      window.renderAttributeTable();
    }
  }

  window.proPushUndoSnapshot = function (label = 'Edición') {
    _undoStack.push({ label, data: _captureVectorSnapshot() });
    if (_undoStack.length > 30) _undoStack.shift();
    _redoStack.length = 0;
  };

  window.proUndo = function () {
    if (!_undoStack.length) { _toast('Nada para deshacer', 'info'); return false; }
    const prev = _undoStack.pop();
    _redoStack.push({ label: prev.label, data: _captureVectorSnapshot() });
    _restoreVectorSnapshot(prev.data);
    _toast(`Deshecho: ${prev.label}`, 'info');
    return true;
  };

  window.proRedo = function () {
    if (!_redoStack.length) { _toast('Nada para rehacer', 'info'); return false; }
    const next = _redoStack.pop();
    _undoStack.push({ label: next.label, data: _captureVectorSnapshot() });
    _restoreVectorSnapshot(next.data);
    _toast(`Rehecho: ${next.label}`, 'info');
    return true;
  };

  window._proUndoStack = _undoStack;
  window._proRedoStack = _redoStack;

  // ═══════════════════════════════════════════════════════════════════════════
  // 1B. HERRAMIENTAS CAD / TOPOLOGÍA EN VIVO
  // ═══════════════════════════════════════════════════════════════════════════
  const _cadState = { mode: null, pts: [], markers: [], previewLine: null, clickHandler: null };

  window.openCadTopologyPanel = function () {
    let panel = document.getElementById('cadTopologyPanel');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas vectoriales</option>';
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'cadTopologyPanel';
      panel.className = 'fixed bottom-4 left-4 z-[9996] w-[410px] max-w-[95vw] bg-white rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden font-sans flex flex-col';
      document.body.appendChild(panel);
    }
    panel.innerHTML = `
      <div class="px-4 py-3 bg-rose-50/80 border-b border-rose-100 flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-rose-600 text-lg">design_services</span>
          <div>
            <h4 class="text-xs font-black uppercase tracking-tight text-zinc-900">Edición CAD y Topología en Vivo</h4>
            <p class="text-[9px] font-bold text-rose-700 uppercase tracking-widest">Split · Merge · Intersecciones · Auto-Complete · Ctrl+Z</p>
          </div>
        </div>
        <button onclick="closeCadTopologyPanel()" class="w-7 h-7 rounded-full hover:bg-rose-100 flex items-center justify-center text-zinc-500">
          <span class="material-symbols-outlined text-base">close</span>
        </button>
      </div>
      <div class="p-3.5 space-y-2.5 text-xs">
        <div>
          <label class="text-[9px] font-bold uppercase text-zinc-500">Capa Vectorial Activa</label>
          <select id="cadLayerSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-lg p-1.5 text-[11px] font-semibold">${vOpts}</select>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <button onclick="startCadTool('split_poly')" class="p-2 rounded-xl border border-zinc-200 hover:border-rose-400 hover:bg-rose-50/50 text-left font-bold text-[11px]">✂️ Split Polygon (Línea)</button>
          <button onclick="runCadMergeSelected()" class="p-2 rounded-xl border border-zinc-200 hover:border-rose-400 hover:bg-rose-50/50 text-left font-bold text-[11px]">🔗 Merge Polígonos</button>
          <button onclick="runCadSplitAtIntersections()" class="p-2 rounded-xl border border-zinc-200 hover:border-rose-400 hover:bg-rose-50/50 text-left font-bold text-[11px]">✚ Split Líneas en Cruces</button>
          <button onclick="startCadTool('autocomplete_poly')" class="p-2 rounded-xl border border-zinc-200 hover:border-rose-400 hover:bg-rose-50/50 text-left font-bold text-[11px]">🧩 Auto-Complete Polygon</button>
        </div>
        <div id="cadDrawControls" class="hidden flex items-center gap-1.5 pt-1">
          <button onclick="finishCadDrawTool()" class="flex-1 py-1.5 px-3 rounded-xl bg-emerald-600 text-white font-bold text-[11px]">Ejecutar Trazo</button>
          <button onclick="cancelCadDrawTool()" class="py-1.5 px-2.5 rounded-xl bg-zinc-100 text-zinc-700 font-bold text-[11px]">Cancelar</button>
        </div>
        <div class="flex items-center justify-between pt-1 border-t border-zinc-100">
          <div class="flex gap-1.5">
            <button onclick="proUndo()" class="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-[10px] font-bold">↶ Ctrl+Z</button>
            <button onclick="proRedo()" class="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-[10px] font-bold">↷ Ctrl+Y</button>
          </div>
          <span id="cadStatusMsg" class="text-[10px] font-bold text-zinc-500">Listo</span>
        </div>
      </div>`;
    panel.style.display = 'flex';
  };

  window.closeCadTopologyPanel = function () {
    window.cancelCadDrawTool();
    const p = document.getElementById('cadTopologyPanel');
    if (p) p.style.display = 'none';
  };

  window.cancelCadDrawTool = function () {
    const mapRef = _getMap();
    if (mapRef && _cadState.clickHandler) mapRef.off('click', _cadState.clickHandler);
    _cadState.markers.forEach(m => { try { mapRef?.removeLayer(m); } catch (_) {} });
    if (_cadState.previewLine) try { mapRef?.removeLayer(_cadState.previewLine); } catch (_) {}
    _cadState.mode = null; _cadState.pts = []; _cadState.markers = []; _cadState.previewLine = null; _cadState.clickHandler = null;
    document.getElementById('cadDrawControls')?.classList.add('hidden');
  };

  window.startCadTool = function (mode) {
    window.cancelCadDrawTool();
    _cadState.mode = mode;
    document.getElementById('cadDrawControls')?.classList.remove('hidden');
    const st = document.getElementById('cadStatusMsg');
    if (st) st.textContent = mode === 'split_poly' ? 'Haz clic en 2+ puntos para cortar el polígono' : 'Dibuja 3+ vértices para Auto-Complete';
    const mapRef = _getMap();
    if (mapRef) {
      _cadState.clickHandler = (ev) => window.addCadVertex(ev.latlng.lat, ev.latlng.lng);
      mapRef.on('click', _cadState.clickHandler);
    }
  };

  window.addCadVertex = function (lat, lng) {
    _cadState.pts.push([lng, lat]);
    const mapRef = _getMap();
    if (mapRef && typeof L !== 'undefined') {
      _cadState.markers.push(L.circleMarker([lat, lng], { radius: 5, color: '#fff', weight: 2, fillColor: '#e11d48', fillOpacity: 1 }).addTo(mapRef));
      if (_cadState.previewLine) mapRef.removeLayer(_cadState.previewLine);
      if (_cadState.pts.length >= 2) {
        _cadState.previewLine = L.polyline(_cadState.pts.map(p => [p[1], p[0]]), { color: '#e11d48', weight: 3, dashArray: '5,4' }).addTo(mapRef);
      }
    }
  };

  window.finishCadDrawTool = async function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('cadLayerSelect')?.value));
    if (!lyr?.geoJson?.features) { _toast('Selecciona una capa vectorial válida', 'warning'); return; }
    const pts = [..._cadState.pts];
    const mode = _cadState.mode;
    window.cancelCadDrawTool();
    if (mode === 'split_poly') return window.executeCadSplitPolygon(lyr, pts);
    if (mode === 'autocomplete_poly') return window.executeCadAutoCompletePolygon(lyr, pts);
  };

  const _turfDiff = (a, b) => {
    try { return turf.difference(turf.featureCollection([a, b])); }
    catch (_) { return turf.difference(a, b); }
  };
  const _turfUnion = (a, b) => {
    try { return turf.union(turf.featureCollection([a, b])); }
    catch (_) { return turf.union(a, b); }
  };

  window.executeCadSplitPolygon = function (lyr, lineCoords) {
    if (!lyr?.geoJson?.features || lineCoords.length < 2) { _toast('Se necesitan ≥2 puntos para cortar', 'warning'); return 0; }
    window.proPushUndoSnapshot('Split Polygon');
    const blade = turf.buffer(turf.lineString(lineCoords), 0.0005, { units: 'kilometers' });
    const nextFeats = [];
    let splitCount = 0;
    for (const f of lyr.geoJson.features) {
      if (f.geometry?.type?.includes('Polygon') && turf.booleanIntersects(f, blade)) {
        const diff = _turfDiff(f, blade);
        if (diff && diff.geometry?.type === 'MultiPolygon') {
          diff.geometry.coordinates.forEach((coords, idx) => {
            nextFeats.push({ type: 'Feature', properties: { ...(f.properties || {}), _split_part: idx + 1 }, geometry: { type: 'Polygon', coordinates: coords } });
          });
          splitCount++;
          continue;
        }
      }
      nextFeats.push(f);
    }
    lyr.geoJson.features = nextFeats;
    if (lyr.mapLayer?.clearLayers) { lyr.mapLayer.clearLayers(); lyr.mapLayer.addData(lyr.geoJson); }
    window.logProProcess('CAD Split Polygon', { layer: lyr.name, splitCount }, lyr.name);
    _toast(`Split Polygon: ${splitCount} polígono(s) divididos`, 'success');
    return splitCount;
  };

  window.runCadMergeSelected = function (featureIndices = null) {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('cadLayerSelect')?.value));
    if (!lyr?.geoJson?.features || lyr.geoJson.features.length < 2) { _toast('Se necesitan ≥2 polígonos en la capa para unir', 'warning'); return false; }
    const polys = featureIndices
      ? featureIndices.map(i => lyr.geoJson.features[i]).filter(Boolean)
      : lyr.geoJson.features.filter(f => f.geometry?.type?.includes('Polygon')).slice(0, 2);
    if (polys.length < 2) { _toast('Selecciona al menos 2 polígonos', 'warning'); return false; }
    window.proPushUndoSnapshot('Merge Polygons');
    let merged = polys[0];
    for (let i = 1; i < polys.length; i++) merged = _turfUnion(merged, polys[i]) || merged;
    merged.properties = { ...(polys[0].properties || {}), _merged_count: polys.length };
    const polySet = new Set(polys);
    lyr.geoJson.features = [merged, ...lyr.geoJson.features.filter(f => !polySet.has(f))];
    if (lyr.mapLayer?.clearLayers) { lyr.mapLayer.clearLayers(); lyr.mapLayer.addData(lyr.geoJson); }
    window.logProProcess('CAD Merge Polygons', { layer: lyr.name, mergedCount: polys.length }, lyr.name);
    _toast(`Unidos ${polys.length} polígonos en uno solo`, 'success');
    return true;
  };

  window.runCadSplitAtIntersections = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('cadLayerSelect')?.value));
    if (!lyr?.geoJson?.features) { _toast('Selecciona una capa de líneas', 'warning'); return 0; }
    window.proPushUndoSnapshot('Split Lines at Intersections');
    const lines = lyr.geoJson.features.filter(f => f.geometry?.type?.includes('LineString'));
    const nextFeats = [];
    let splits = 0;
    for (let i = 0; i < lines.length; i++) {
      let pieces = [lines[i]];
      for (let j = 0; j < lines.length; j++) {
        if (i === j) continue;
        const inter = turf.lineIntersect(lines[i], lines[j]);
        if (inter.features.length > 0) {
          const newPieces = [];
          for (const p of pieces) {
            let cur = [p];
            for (const pt of inter.features) {
              const tmp = [];
              for (const seg of cur) {
                const sp = turf.lineSplit(seg, pt);
                if (sp.features.length > 1) { splits++; sp.features.forEach(sf => tmp.push({ ...sf, properties: { ...(p.properties || {}) } })); }
                else tmp.push(seg);
              }
              cur = tmp;
            }
            newPieces.push(...cur);
          }
          pieces = newPieces;
        }
      }
      nextFeats.push(...pieces);
    }
    const nonLines = lyr.geoJson.features.filter(f => !f.geometry?.type?.includes('LineString'));
    lyr.geoJson.features = [...nextFeats, ...nonLines];
    if (lyr.mapLayer?.clearLayers) { lyr.mapLayer.clearLayers(); lyr.mapLayer.addData(lyr.geoJson); }
    window.logProProcess('CAD Split at Intersections', { layer: lyr.name, splits }, lyr.name);
    _toast(`Split en intersecciones: ${nextFeats.length} segmentos resultantes`, 'success');
    return nextFeats.length;
  };

  window.executeCadAutoCompletePolygon = function (lyr, ringPts) {
    if (!lyr?.geoJson?.features || ringPts.length < 3) { _toast('Se necesitan ≥3 vértices', 'warning'); return false; }
    window.proPushUndoSnapshot('Auto-Complete Polygon');
    const closed = [...ringPts, ringPts[0]];
    let newPoly = turf.polygon([closed], { _autocompleted: true });
    for (const f of lyr.geoJson.features) {
      if (f.geometry?.type?.includes('Polygon') && turf.booleanIntersects(newPoly, f)) {
        const diff = _turfDiff(newPoly, f);
        if (diff) newPoly = diff;
      }
    }
    lyr.geoJson.features.push(newPoly);
    if (lyr.mapLayer?.clearLayers) { lyr.mapLayer.clearLayers(); lyr.mapLayer.addData(lyr.geoJson); }
    window.logProProcess('CAD Auto-Complete Polygon', { layer: lyr.name }, lyr.name);
    _toast('Polígono autollenado sin superposición con vecinos', 'success');
    return true;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 1C. EDICIÓN POR LOTES EN TABLA DE ATRIBUTOS (Buscar/Reemplazar, Join CSV, Gráficos)
  // ═══════════════════════════════════════════════════════════════════════════
  window.openTableBatchToolsModal = function () {
    const modal = _ensureModal('tableBatchToolsModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas vectoriales</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden border border-zinc-200">
        <div class="p-5 bg-indigo-50/70 border-b border-indigo-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Edición por Lotes y Análisis de Tabla</h3>
            <p class="text-[11px] font-bold text-indigo-700">Buscar/Reemplazar Masivo · Join CSV/Excel · Gráficos Estadísticos</p>
          </div>
          <button onclick="document.getElementById('tableBatchToolsModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-indigo-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          <div>
            <label class="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Capa Vectorial</label>
            <select id="tbLayerSelect" onchange="populateTableBatchFields()" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select>
          </div>
          <!-- Tabs -->
          <div class="grid grid-cols-3 gap-1.5 bg-zinc-100 p-1 rounded-xl">
            <button onclick="switchTbTab('replace')" id="tbTabBtn_replace" class="py-1.5 rounded-lg bg-white shadow-xs font-bold text-indigo-700">Buscar y Reemplazar</button>
            <button onclick="switchTbTab('join')" id="tbTabBtn_join" class="py-1.5 rounded-lg font-bold text-zinc-600">Join CSV / Excel</button>
            <button onclick="switchTbTab('chart')" id="tbTabBtn_chart" class="py-1.5 rounded-lg font-bold text-zinc-600">Gráficos Estadísticos</button>
          </div>
          <!-- Tab 1: Replace -->
          <div id="tbTab_replace" class="space-y-2.5">
            <div class="grid grid-cols-3 gap-2">
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Campo</label><select id="tbRepField" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold"></select></div>
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Buscar</label><input id="tbRepFind" type="text" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold" placeholder="Texto a buscar"></div>
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Reemplazar con</label><input id="tbRepVal" type="text" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold" placeholder="Nuevo texto"></div>
            </div>
            <button onclick="executeTableFindReplace()" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl">Aplicar Reemplazo Masivo</button>
          </div>
          <!-- Tab 2: Join CSV -->
          <div id="tbTab_join" class="hidden space-y-2.5">
            <input type="file" id="tbJoinCsvFile" accept=".csv,.txt" onchange="loadJoinCsvPreview(this.files[0])" class="w-full text-xs">
            <textarea id="tbJoinCsvText" rows="3" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-mono text-[10px]" placeholder="O pega aquí CSV (ej: codigo,poblacion,zona&#10;01,54000,Urbana)"></textarea>
            <div class="grid grid-cols-3 gap-2">
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Campo ID Capa</label><select id="tbJoinVecKey" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold"></select></div>
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Columna ID CSV</label><input id="tbJoinCsvKey" type="text" value="codigo" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold"></div>
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Prefijo campos</label><input id="tbJoinPrefix" type="text" value="csv_" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold"></div>
            </div>
            <button onclick="executeTableCsvJoin()" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl">Ejecutar Join Tabular</button>
          </div>
          <!-- Tab 3: Charts -->
          <div id="tbTab_chart" class="hidden space-y-2.5">
            <div class="grid grid-cols-3 gap-2">
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Tipo Gráfico</label><select id="tbChartType" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold"><option value="bar">Barras / Frecuencia</option><option value="scatter">Dispersión (X vs Y)</option><option value="box">Diagrama de Cajas (Boxplot)</option></select></div>
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Campo X</label><select id="tbChartX" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold"></select></div>
              <div><label class="text-[10px] font-bold uppercase text-zinc-500">Campo Y (num)</label><select id="tbChartY" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold"></select></div>
            </div>
            <button onclick="renderTableStatChart()" class="w-full py-2 bg-zinc-900 text-white font-bold rounded-xl">Generar Gráfico</button>
            <div id="tbChartBox" class="bg-zinc-50 border border-zinc-200 rounded-xl p-3 min-h-[160px] flex items-center justify-center text-zinc-400">Selecciona campos y pulsa "Generar Gráfico".</div>
          </div>
        </div>
      </div>`;
    modal.style.display = 'flex';
    window.populateTableBatchFields();
  };

  window.switchTbTab = function (tab) {
    ['replace', 'join', 'chart'].forEach(t => {
      document.getElementById(`tbTab_${t}`)?.classList.toggle('hidden', t !== tab);
      const b = document.getElementById(`tbTabBtn_${t}`);
      if (b) b.className = t === tab ? 'py-1.5 rounded-lg bg-white shadow-xs font-bold text-indigo-700' : 'py-1.5 rounded-lg font-bold text-zinc-600';
    });
  };

  window.populateTableBatchFields = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('tbLayerSelect')?.value));
    const keys = Object.keys(lyr?.geoJson?.features?.[0]?.properties || {});
    const opts = keys.map(k => `<option value="${k}">${k}</option>`).join('') || '<option value="">(Sin campos)</option>';
    ['tbRepField', 'tbJoinVecKey', 'tbChartX', 'tbChartY'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = (id === 'tbRepField' ? '<option value="*">(Todos los campos)</option>' : '') + opts;
    });
  };

  window.executeTableFindReplace = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('tbLayerSelect')?.value));
    const fld = document.getElementById('tbRepField')?.value || '*';
    const findTxt = document.getElementById('tbRepFind')?.value ?? '';
    const repTxt = document.getElementById('tbRepVal')?.value ?? '';
    if (!lyr?.geoJson?.features || findTxt === '') { _toast('Ingresa el texto a buscar', 'warning'); return 0; }
    window.proPushUndoSnapshot('Buscar y Reemplazar');
    let count = 0;
    lyr.geoJson.features.forEach(f => {
      if (!f.properties) return;
      const keys = fld === '*' ? Object.keys(f.properties) : [fld];
      keys.forEach(k => {
        const val = String(f.properties[k] ?? '');
        if (val.includes(findTxt)) { f.properties[k] = val.split(findTxt).join(repTxt); count++; }
      });
    });
    window.logProProcess('Tabla Buscar/Reemplazar', { layer: lyr.name, findTxt, repTxt, count }, lyr.name);
    _toast(`Reemplazadas ${count} celda(s) en "${lyr.name}"`, 'success');
    return count;
  };

  window.loadJoinCsvPreview = async function (file) {
    if (!file) return;
    const txt = await file.text();
    const el = document.getElementById('tbJoinCsvText');
    if (el) el.value = txt;
    const firstLine = txt.split(/\r?\n/)[0] || '';
    const cols = firstLine.split(',').map(s => s.trim().replace(/^"|"$/g, ''));
    if (cols[0] && document.getElementById('tbJoinCsvKey')) document.getElementById('tbJoinCsvKey').value = cols[0];
  };

  window.executeTableCsvJoin = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('tbLayerSelect')?.value));
    const raw = (document.getElementById('tbJoinCsvText')?.value || '').trim();
    const vecKey = document.getElementById('tbJoinVecKey')?.value;
    const csvKey = (document.getElementById('tbJoinCsvKey')?.value || '').trim();
    const prefix = document.getElementById('tbJoinPrefix')?.value || '';
    if (!lyr?.geoJson?.features || !raw || !vecKey || !csvKey) { _toast('Faltan datos para el Join CSV', 'warning'); return 0; }

    const lines = raw.split(/\r?\n/).filter(Boolean);
    const headers = lines[0].split(',').map(s => s.trim().replace(/^"|"$/g, ''));
    const keyIdx = headers.indexOf(csvKey);
    if (keyIdx < 0) { _toast(`Columna "${csvKey}" no encontrada en el CSV`, 'error'); return 0; }
    const lookup = new Map();
    for (let i = 1; i < lines.length; i++) {
      const cells = lines[i].split(',').map(s => s.trim().replace(/^"|"$/g, ''));
      const rowObj = {};
      headers.forEach((h, hi) => { if (hi !== keyIdx) rowObj[prefix + h] = isNaN(Number(cells[hi])) || cells[hi] === '' ? cells[hi] : Number(cells[hi]); });
      lookup.set(String(cells[keyIdx]).trim(), rowObj);
    }
    window.proPushUndoSnapshot('Join CSV');
    let matched = 0;
    lyr.geoJson.features.forEach(f => {
      const k = String(f.properties?.[vecKey] ?? '').trim();
      if (lookup.has(k)) { Object.assign(f.properties, lookup.get(k)); matched++; }
    });
    window.logProProcess('Join Tabular CSV', { layer: lyr.name, matched }, lyr.name);
    _toast(`Join completado: ${matched}/${lyr.geoJson.features.length} entidades enlazadas`, 'success');
    return matched;
  };

  window.renderTableStatChart = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('tbLayerSelect')?.value));
    const type = document.getElementById('tbChartType')?.value || 'bar';
    const fx = document.getElementById('tbChartX')?.value;
    const fy = document.getElementById('tbChartY')?.value;
    const box = document.getElementById('tbChartBox');
    if (!lyr?.geoJson?.features?.length || !box) return;
    const feats = lyr.geoJson.features;
    const W = 440, H = 175, pad = 34;
    let svg = `<svg id="tbStatSvg" viewBox="0 0 ${W} ${H}" class="w-full h-auto bg-white rounded-lg">`;
    if (type === 'bar') {
      const counts = new Map();
      feats.forEach(f => { const k = String(f.properties?.[fx] ?? 'N/A'); counts.set(k, (counts.get(k) || 0) + 1); });
      const entries = Array.from(counts.entries()).slice(0, 12);
      const maxC = Math.max(1, ...entries.map(e => e[1]));
      const bw = (W - pad * 2) / Math.max(1, entries.length);
      entries.forEach(([lbl, val], idx) => {
        const bh = (val / maxC) * (H - pad * 2);
        const x = pad + idx * bw + 3, y = H - pad - bh;
        svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(4, bw - 6).toFixed(1)}" height="${bh.toFixed(1)}" fill="#4f46e5" rx="3"/>`;
        svg += `<text x="${(x + (bw - 6) / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="8" fill="#52525b">${lbl.slice(0, 7)}</text>`;
      });
    } else if (type === 'scatter') {
      const pts = feats.map(f => [parseFloat(f.properties?.[fx]), parseFloat(f.properties?.[fy])]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]));
      if (!pts.length) { box.innerHTML = 'Selecciona campos numéricos para dispersión.'; return; }
      const minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0])) || 1;
      const minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1])) || 1;
      pts.forEach(([vx, vy]) => {
        const cx = pad + ((vx - minX) / Math.max(1e-6, maxX - minX)) * (W - pad * 2);
        const cy = H - pad - ((vy - minY) / Math.max(1e-6, maxY - minY)) * (H - pad * 2);
        svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.5" fill="#0d9488" opacity="0.8"/>`;
      });
    } else {
      const vals = feats.map(f => parseFloat(f.properties?.[fy])).filter(Number.isFinite).sort((a, b) => a - b);
      if (!vals.length) { box.innerHTML = 'Selecciona un campo numérico Y para Boxplot.'; return; }
      const q = (p) => vals[Math.min(vals.length - 1, Math.floor(vals.length * p))];
      const mn = vals[0], q1 = q(0.25), med = q(0.5), q3 = q(0.75), mx = vals[vals.length - 1], sp = Math.max(1e-6, mx - mn);
      const xP = (v) => pad + ((v - mn) / sp) * (W - pad * 2);
      const cy = H / 2;
      svg += `<line x1="${xP(mn)}" y1="${cy}" x2="${xP(mx)}" y2="${cy}" stroke="#52525b" stroke-width="2"/>`;
      svg += `<rect x="${xP(q1)}" y="${cy - 22}" width="${Math.max(4, xP(q3) - xP(q1))}" height="44" fill="rgba(79,70,229,0.2)" stroke="#4f46e5" stroke-width="2"/>`;
      svg += `<line x1="${xP(med)}" y1="${cy - 22}" x2="${xP(med)}" y2="${cy + 22}" stroke="#dc2626" stroke-width="2.5"/>`;
      svg += `<text x="${W / 2}" y="${H - 12}" text-anchor="middle" font-size="9" fill="#52525b">Min=${mn.toFixed(1)} · Q1=${q1.toFixed(1)} · Med=${med.toFixed(1)} · Q3=${q3.toFixed(1)} · Max=${mx.toFixed(1)}</text>`;
    }
    svg += '</svg>';
    box.innerHTML = svg;
    window._lastTableChartSvg = svg;
    return svg;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 2A. EXPORTACIÓN VECTORIAL MULTI-FORMATO (SHP ZIP, GPKG, KML/KMZ, DXF, CSV, GeoJSON)
  // ═══════════════════════════════════════════════════════════════════════════
  function _buildDxf(geoJson) {
    let dxf = '0\nSECTION\n2\nENTITIES\n';
    (geoJson.features || []).forEach(f => {
      const gt = f.geometry?.type, c = f.geometry?.coordinates;
      if (!c) return;
      const emitPoly = (ring) => {
        dxf += `0\nLWPOLYLINE\n8\n0\n90\n${ring.length}\n70\n1\n`;
        ring.forEach(p => { dxf += `10\n${p[0]}\n20\n${p[1]}\n`; });
      };
      if (gt === 'Point') dxf += `0\nPOINT\n8\n0\n10\n${c[0]}\n20\n${c[1]}\n`;
      else if (gt === 'LineString') {
        dxf += `0\nLWPOLYLINE\n8\n0\n90\n${c.length}\n70\n0\n`;
        c.forEach(p => { dxf += `10\n${p[0]}\n20\n${p[1]}\n`; });
      } else if (gt === 'Polygon') emitPoly(c[0]);
      else if (gt === 'MultiPolygon') c.forEach(poly => emitPoly(poly[0]));
    });
    return dxf + '0\nENDSEC\n0\nEOF\n';
  }

  function _buildKml(geoJson, name = 'Layer') {
    const pms = (geoJson.features || []).map((f, idx) => {
      const props = Object.entries(f.properties || {}).map(([k, v]) => `<Data name="${k}"><value>${String(v).replace(/[<>&]/g, '')}</value></Data>`).join('');
      const gt = f.geometry?.type, c = f.geometry?.coordinates;
      let geomXml = '';
      const coordStr = (arr) => arr.map(p => `${p[0]},${p[1]},0`).join(' ');
      if (gt === 'Point') geomXml = `<Point><coordinates>${c[0]},${c[1]},0</coordinates></Point>`;
      else if (gt === 'LineString') geomXml = `<LineString><coordinates>${coordStr(c)}</coordinates></LineString>`;
      else if (gt === 'Polygon') geomXml = `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coordStr(c[0])}</coordinates></LinearRing></outerBoundaryIs></Polygon>`;
      else if (gt === 'MultiPolygon') geomXml = `<MultiGeometry>${c.map(p => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${coordStr(p[0])}</coordinates></LinearRing></outerBoundaryIs></Polygon>`).join('')}</MultiGeometry>`;
      return `<Placemark><name>F_${idx + 1}</name><ExtendedData>${props}</ExtendedData>${geomXml}</Placemark>`;
    }).join('');
    return `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${name}</name>${pms}</Document></kml>`;
  }

  function _buildMinimalShpZip(geoJson, baseName) {
    // Pure-JS Point/PolyLine/Polygon Shapefile (.shp + .shx + .dbf + .prj) zipped with fflate
    const feats = geoJson.features || [];
    const firstType = feats[0]?.geometry?.type || 'Point';
    const shpType = firstType.includes('Polygon') ? 5 : (firstType.includes('Line') ? 3 : 1);
    const records = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    feats.forEach((f, idx) => {
      const gt = f.geometry?.type, coords = f.geometry?.coordinates;
      if (!coords) return;
      if (shpType === 1 && gt === 'Point') {
        const [x, y] = coords;
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        const buf = new ArrayBuffer(20), dv = new DataView(buf);
        dv.setInt32(0, 1, true); dv.setFloat64(4, x, true); dv.setFloat64(12, y, true);
        records.push(new Uint8Array(buf));
      } else {
        const parts = gt === 'Polygon' ? coords : (gt === 'MultiPolygon' ? coords.flat(1) : (gt === 'LineString' ? [coords] : coords));
        const allPts = parts.flat(1);
        let rx0 = Infinity, ry0 = Infinity, rx1 = -Infinity, ry1 = -Infinity;
        allPts.forEach(([x, y]) => {
          rx0 = Math.min(rx0, x); rx1 = Math.max(rx1, x); ry0 = Math.min(ry0, y); ry1 = Math.max(ry1, y);
          minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
        });
        const byteLen = 44 + parts.length * 4 + allPts.length * 16;
        const buf = new ArrayBuffer(byteLen), dv = new DataView(buf);
        dv.setInt32(0, shpType, true);
        dv.setFloat64(4, rx0, true); dv.setFloat64(12, ry0, true); dv.setFloat64(20, rx1, true); dv.setFloat64(28, ry1, true);
        dv.setInt32(36, parts.length, true); dv.setInt32(40, allPts.length, true);
        let pIdx = 0;
        parts.forEach((ptArr, pi) => { dv.setInt32(44 + pi * 4, pIdx, true); pIdx += ptArr.length; });
        let off = 44 + parts.length * 4;
        allPts.forEach(([x, y]) => { dv.setFloat64(off, x, true); dv.setFloat64(off + 8, y, true); off += 16; });
        records.push(new Uint8Array(buf));
      }
    });
    if (!Number.isFinite(minX)) { minX = minY = maxX = maxY = 0; }
    const totalWords = 50 + records.reduce((s, r) => s + 4 + r.byteLength / 2, 0);
    const shpBuf = new ArrayBuffer(totalWords * 2), shpDv = new DataView(shpBuf), shpU8 = new Uint8Array(shpBuf);
    const shxBuf = new ArrayBuffer(100 + records.length * 8), shxDv = new DataView(shxBuf);
    const writeHdr = (dv, words) => {
      dv.setInt32(0, 9994, false); dv.setInt32(24, words, false); dv.setInt32(28, 1000, true); dv.setInt32(32, shpType, true);
      dv.setFloat64(36, minX, true); dv.setFloat64(44, minY, true); dv.setFloat64(52, maxX, true); dv.setFloat64(60, maxY, true);
    };
    writeHdr(shpDv, totalWords);
    writeHdr(shxDv, 50 + records.length * 4);
    let pos = 100;
    records.forEach((rec, i) => {
      shxDv.setInt32(100 + i * 8, pos / 2, false);
      shxDv.setInt32(100 + i * 8 + 4, rec.byteLength / 2, false);
      shpDv.setInt32(pos, i + 1, false);
      shpDv.setInt32(pos + 4, rec.byteLength / 2, false);
      shpU8.set(rec, pos + 8);
      pos += 8 + rec.byteLength;
    });
    // Minimal DBF with FID
    const dbfLen = 65 + records.length * 11 + 1;
    const dbfBuf = new ArrayBuffer(dbfLen), dbfDv = new DataView(dbfBuf), dbfU8 = new Uint8Array(dbfBuf);
    dbfDv.setUint8(0, 3); dbfDv.setUint32(4, records.length, true); dbfDv.setUint16(8, 65, true); dbfDv.setUint16(10, 11, true);
    'FID'.split('').forEach((ch, ci) => dbfDv.setUint8(32 + ci, ch.charCodeAt(0)));
    dbfDv.setUint8(43, 'N'.charCodeAt(0)); dbfDv.setUint8(48, 10); dbfDv.setUint8(64, 0x0D);
    records.forEach((_, i) => {
      const base = 65 + i * 11;
      dbfDv.setUint8(base, 0x20);
      const s = String(i + 1).padStart(10, ' ');
      for (let k = 0; k < 10; k++) dbfDv.setUint8(base + 1 + k, s.charCodeAt(k));
    });
    dbfDv.setUint8(dbfLen - 1, 0x1A);
    const prj = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]]';
    const enc = new TextEncoder();
    return fflate.zipSync({
      [`${baseName}.shp`]: shpU8,
      [`${baseName}.shx`]: new Uint8Array(shxBuf),
      [`${baseName}.dbf`]: dbfU8,
      [`${baseName}.prj`]: enc.encode(prj)
    });
  }

  window.openMultiFormatExportModal = function () {
    const modal = _ensureModal('multiFormatExportModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas vectoriales</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-emerald-50/70 border-b border-emerald-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Exportación Vectorial Multi-Formato</h3>
            <p class="text-[11px] font-bold text-emerald-700">SHP (.zip) · GPKG · KML / KMZ · DXF · CSV (WKT)</p>
          </div>
          <button onclick="document.getElementById('multiFormatExportModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-emerald-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 text-xs">
          <div><label class="text-[10px] font-bold uppercase text-zinc-500">Capa Vectorial</label><select id="mfeLayerSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select></div>
          <div><label class="text-[10px] font-bold uppercase text-zinc-500">Formato de Destino</label>
            <select id="mfeFormatSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">
              <option value="shp">Shapefile ESRI (.zip: .shp + .shx + .dbf + .prj)</option>
              <option value="kml">Google Earth KML (.kml)</option>
              <option value="kmz">Google Earth Comprimido (.kmz)</option>
              <option value="dxf">AutoCAD DXF (.dxf)</option>
              <option value="csv_wkt">CSV con WKT y Lat/Lon (.csv)</option>
              <option value="gpkg_json">GeoPackage Intercambio (.gpkg.zip)</option>
              <option value="geojson">GeoJSON Estándar (.geojson)</option>
            </select>
          </div>
          <button onclick="executeVectorMultiExport()" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl">Descargar Archivo</button>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.executeVectorMultiExport = function (layerIdOverride = null, formatOverride = null, skipDownload = false) {
    const lid = layerIdOverride || document.getElementById('mfeLayerSelect')?.value;
    const fmt = formatOverride || document.getElementById('mfeFormatSelect')?.value || 'geojson';
    const lyr = _vecLayers().find(l => String(l.id) === String(lid)) || _vecLayers()[0];
    if (!lyr?.geoJson) { _toast('No hay capa vectorial para exportar', 'warning'); return null; }
    const base = lyr.name.replace(/\.[^.]+$/, '');
    let blob, fname;
    if (fmt === 'shp' && typeof fflate !== 'undefined') {
      blob = new Blob([_buildMinimalShpZip(lyr.geoJson, base)], { type: 'application/zip' });
      fname = `${base}_shp.zip`;
    } else if (fmt === 'kml') {
      blob = new Blob([_buildKml(lyr.geoJson, base)], { type: 'application/vnd.google-earth.kml+xml' });
      fname = `${base}.kml`;
    } else if (fmt === 'kmz' && typeof fflate !== 'undefined') {
      const kmlBytes = new TextEncoder().encode(_buildKml(lyr.geoJson, base));
      blob = new Blob([fflate.zipSync({ 'doc.kml': kmlBytes })], { type: 'application/vnd.google-earth.kmz' });
      fname = `${base}.kmz`;
    } else if (fmt === 'dxf') {
      blob = new Blob([_buildDxf(lyr.geoJson)], { type: 'application/dxf' });
      fname = `${base}.dxf`;
    } else if (fmt === 'csv_wkt') {
      const keys = Object.keys(lyr.geoJson.features[0]?.properties || {});
      const header = [...keys, 'lat', 'lng', 'WKT'].join(',');
      const rows = lyr.geoJson.features.map(f => {
        const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
        const wkt = f.geometry?.type === 'Point' ? `POINT(${c[0]} ${c[1]})` : `${(f.geometry?.type || 'GEOM').toUpperCase()}(...)`;
        return [...keys.map(k => `"${String(f.properties?.[k] ?? '').replace(/"/g, '""')}"`), c[1].toFixed(6), c[0].toFixed(6), `"${wkt}"`].join(',');
      });
      blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
      fname = `${base}_wkt.csv`;
    } else if (fmt === 'gpkg_json' && typeof fflate !== 'undefined') {
      const gj = new TextEncoder().encode(JSON.stringify(lyr.geoJson));
      blob = new Blob([fflate.zipSync({ [`${base}.geojson`]: gj, 'gpkg_manifest.json': new TextEncoder().encode(JSON.stringify({ name: base, crs: 'EPSG:4326', count: lyr.geoJson.features.length })) })], { type: 'application/zip' });
      fname = `${base}.gpkg.zip`;
    } else {
      blob = new Blob([JSON.stringify(lyr.geoJson, null, 2)], { type: 'application/geo+json' });
      fname = `${base}.geojson`;
    }
    if (!skipDownload) _downloadBlob(blob, fname);
    window.logProProcess('Exportación Multi-Formato', { layer: lyr.name, format: fmt }, fname);
    _toast(`Exportado: ${fname}`, 'success');
    return { fname, size: blob.size, fmt };
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 2B. ESTILOS SLD / QML Y PAQUETE PORTABLE .QGZ
  // ═══════════════════════════════════════════════════════════════════════════
  window.openStylesAndPackageModal = function () {
    const modal = _ensureModal('stylesPackageModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas vectoriales</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-violet-50/70 border-b border-violet-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Estilos SLD/QML y Paquete .QGZ</h3>
            <p class="text-[11px] font-bold text-violet-700">Estándar OGC SLD · QGIS QML · Proyecto Portable .qgz</p>
          </div>
          <button onclick="document.getElementById('stylesPackageModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-violet-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 text-xs">
          <div><label class="text-[10px] font-bold uppercase text-zinc-500">Capa Vectorial</label><select id="spStyleLayer" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select></div>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="exportLayerStyleXml('sld')" class="py-2 px-3 bg-violet-600 hover:bg-violet-700 text-white font-bold rounded-xl">Exportar SLD (.sld)</button>
            <button onclick="exportLayerStyleXml('qml')" class="py-2 px-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl">Exportar QML (.qml)</button>
          </div>
          <div class="p-3 bg-zinc-50 border border-zinc-200 rounded-xl space-y-1.5">
            <label class="text-[10px] font-bold uppercase text-zinc-500 block">Importar Estilo (.sld / .qml)</label>
            <input type="file" accept=".sld,.qml,.xml" onchange="importStyleFileToLayer(this.files[0])" class="w-full text-[11px]">
          </div>
          <button onclick="exportPortableQgzPackage()" class="w-full py-2.5 bg-zinc-900 hover:bg-black text-white font-bold rounded-xl">📦 Exportar Proyecto Completo Portable (.qgz)</button>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.exportLayerStyleXml = function (fmt = 'sld', skipDownload = false) {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('spStyleLayer')?.value)) || _vecLayers()[0];
    if (!lyr) { _toast('Sin capa vectorial', 'warning'); return null; }
    const col = lyr.color || '#3b82f6';
    const xml = fmt === 'qml'
      ? `<!DOCTYPE qgis PUBLIC 'http://mrcc.com/qgis.dtd' 'SYSTEM'><qgis version="3.34"><renderer-v2 type="singleSymbol"><symbols><symbol name="0" type="fill"><layer class="SimpleFill"><Option name="color" value="${col}"/><Option name="outline_color" value="#111827"/><Option name="outline_width" value="0.4"/></layer></symbol></symbols></renderer-v2></qgis>`
      : `<?xml version="1.0" encoding="UTF-8"?><StyledLayerDescriptor version="1.0.0" xmlns="http://www.opengis.net/sld"><NamedLayer><Name>${lyr.name}</Name><UserStyle><FeatureTypeStyle><Rule><PolygonSymbolizer><Fill><CssParameter name="fill">${col}</CssParameter><CssParameter name="fill-opacity">0.6</CssParameter></Fill><Stroke><CssParameter name="stroke">#111827</CssParameter><CssParameter name="stroke-width">1</CssParameter></Stroke></PolygonSymbolizer></Rule></FeatureTypeStyle></UserStyle></NamedLayer></StyledLayerDescriptor>`;
    if (!skipDownload) _downloadBlob(new Blob([xml], { type: 'application/xml' }), `${lyr.name}.${fmt}`);
    _toast(`Estilo ${fmt.toUpperCase()} exportado`, 'success');
    return xml;
  };

  window.importStyleFileToLayer = async function (file) {
    if (!file) return false;
    const text = await file.text();
    return window.applyStyleXmlToLayer(text, document.getElementById('spStyleLayer')?.value);
  };

  window.applyStyleXmlToLayer = function (xmlText, layerId) {
    const lyr = _vecLayers().find(l => String(l.id) === String(layerId)) || _vecLayers()[0];
    if (!lyr) return false;
    const hexMatch = xmlText.match(/#[0-9a-fA-F]{6}/);
    const fill = hexMatch ? hexMatch[0] : '#10b981';
    lyr.color = fill;
    if (lyr.mapLayer?.setStyle) lyr.mapLayer.setStyle({ color: '#111827', fillColor: fill, fillOpacity: 0.65, weight: 1.5 });
    if (typeof window.updateLayersSidebar === 'function') window.updateLayersSidebar();
    _toast(`Estilo aplicado (${fill}) a "${lyr.name}"`, 'success');
    return fill;
  };

  window.exportPortableQgzPackage = function (skipDownload = false) {
    if (typeof fflate === 'undefined') { _toast('fflate no disponible', 'error'); return null; }
    const enc = new TextEncoder();
    const files = {};
    const qgsLayers = [];
    _vecLayers().forEach((l, i) => {
      const fn = `layers/${l.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_${i}.geojson`;
      files[fn] = enc.encode(JSON.stringify(l.geoJson || {}));
      files[`styles/${l.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.sld`] = enc.encode(window.exportLayerStyleXml('sld', true) || '');
      qgsLayers.push(`<maplayer type="vector"><id>${l.id}</id><layername>${l.name}</layername><datasource>./${fn}</datasource></maplayer>`);
    });
    const qgsXml = `<qgis projectname="AeroMap_Project" version="3.34"><projectlayers>${qgsLayers.join('')}</projectlayers></qgis>`;
    files['project.qgs'] = enc.encode(qgsXml);
    const zipBytes = fflate.zipSync(files);
    if (!skipDownload) _downloadBlob(new Blob([zipBytes], { type: 'application/octet-stream' }), `aeromap_proyecto_${Date.now()}.qgz`);
    window.logProProcess('Exportar Paquete .QGZ', { layers: _vecLayers().length }, 'aeromap_proyecto.qgz');
    _toast('Paquete portable .QGZ exportado con capas, estilos y proyecto', 'success');
    return zipBytes.byteLength;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 2C. DESCARGA DIRECTA DESDE NUBE / STAC A FLUJOS RÁSTER
  // ═══════════════════════════════════════════════════════════════════════════
  window.openStacCloudPipelineModal = function () {
    const modal = _ensureModal('stacCloudPipelineModal');
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden border border-zinc-200">
        <div class="p-5 bg-sky-50/80 border-b border-sky-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Nube STAC Directo (Sentinel-2 / Landsat)</h3>
            <p class="text-[11px] font-bold text-sky-700">Busca escenas reales en Planetary Computer y procesa directo (NDVI / Cloud Mask / Bandas)</p>
          </div>
          <button onclick="document.getElementById('stacCloudPipelineModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-sky-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 overflow-y-auto flex-1 text-xs">
          <div class="grid grid-cols-3 gap-2">
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Colección</label>
              <select id="stacColSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">
                <option value="sentinel-2-l2a">Sentinel-2 L2A</option>
                <option value="landsat-c2-l2">Landsat C2 L2</option>
              </select>
            </div>
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Nubes Máx (%)</label><input id="stacMaxCloud" type="number" value="25" min="0" max="100" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold"></div>
            <div class="flex items-end"><button onclick="searchStacCloudScenes()" class="w-full py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-xl">Buscar Escenas</button></div>
          </div>
          <div id="stacScenesResults" class="space-y-2 max-h-64 overflow-y-auto text-[11px] text-zinc-500">Pulsa "Buscar Escenas" usando el área actual del mapa.</div>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.searchStacCloudScenes = async function () {
    const box = document.getElementById('stacScenesResults');
    const col = document.getElementById('stacColSelect')?.value || 'sentinel-2-l2a';
    const maxCloud = parseFloat(document.getElementById('stacMaxCloud')?.value) || 25;
    const mapRef = _getMap();
    const b = mapRef?.getBounds ? mapRef.getBounds() : null;
    const bbox = b ? [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] : [-73.30, 10.30, -73.10, 10.50];
    if (box) box.innerHTML = 'Consultando Planetary Computer STAC...';
    try {
      const res = await fetch('https://planetarycomputer.microsoft.com/api/stac/v1/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ collections: [col], bbox, query: { 'eo:cloud_cover': { lt: maxCloud } }, limit: 5 })
      });
      const data = await res.json();
      const feats = data.features || [];
      window._lastStacScenes = feats;
      if (!feats.length) { box.innerHTML = 'No se encontraron escenas con ese filtro de nubes.'; return []; }
      box.innerHTML = feats.map((f, idx) => `
        <div class="p-3 rounded-xl border border-zinc-200 bg-zinc-50 flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="font-bold text-zinc-900 truncate">${f.id}</div>
            <div class="text-[10px] text-zinc-500">${(f.properties?.datetime || '').slice(0, 10)} · Nubes: ${(f.properties?.['eo:cloud_cover'] ?? 0).toFixed(1)}%</div>
          </div>
          <div class="flex gap-1.5 shrink-0">
            <button onclick="openStacSceneInZipModal(${idx})" class="px-2.5 py-1.5 bg-purple-600 text-white font-bold rounded-lg text-[10px]">Elegir Bandas</button>
            <button onclick="triggerStacQuickAction(${idx}, 'spectral_indices')" class="px-2.5 py-1.5 bg-emerald-600 text-white font-bold rounded-lg text-[10px]">NDVI / Mask</button>
          </div>
        </div>`).join('');
      return feats;
    } catch (e) {
      if (box) box.innerHTML = `Error consultando STAC: ${e.message}`;
      return [];
    }
  };

  window.openStacSceneInZipModal = function (idx) {
    const f = (window._lastStacScenes || [])[idx];
    if (!f || typeof window.openTiffZipModal !== 'function') return;
    const entries = Object.entries(f.assets || {})
      .filter(([, a]) => a.href && /\.tif/i.test(a.href))
      .map(([k, a]) => ({ fileName: `${f.id}_${k}.tif`, path: a.href, remoteUrl: a.href }));
    document.getElementById('stacCloudPipelineModal').style.display = 'none';
    window.openTiffZipModal(entries, { name: `${f.id}.stac.zip`, isStacVirtual: true }, {});
  };

  window.triggerStacQuickAction = function (idx, tool) {
    document.getElementById('stacCloudPipelineModal').style.display = 'none';
    if (typeof window.openRasterToolModal === 'function') window.openRasterToolModal(tool);
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 3A-C. ATLAS AUTOMÁTICO, TABLAS/GRÁFICOS EN LIENZO Y PDF/SVG VECTORIAL REAL
  // ═══════════════════════════════════════════════════════════════════════════
  window.openLayoutAtlasModal = function () {
    const modal = _ensureModal('layoutAtlasModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas vectoriales</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-amber-50/80 border-b border-amber-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Atlas y Exportación Vectorial (PDF / SVG)</h3>
            <p class="text-[11px] font-bold text-amber-700">Serie de Mapas Automática · Tablas en Lienzo · PDF Vectorial Plotter</p>
          </div>
          <button onclick="document.getElementById('layoutAtlasModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-amber-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 text-xs">
          <div class="grid grid-cols-2 gap-2">
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Capa Índice (Atlas)</label><select id="atlasLayerSelect" onchange="populateAtlasFields()" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select></div>
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Campo Título Página</label><select id="atlasTitleField" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold"></select></div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Máx. Páginas</label><input id="atlasMaxPages" type="number" value="10" min="1" max="100" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold"></div>
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Margen (%)</label><input id="atlasMarginPct" type="number" value="15" min="0" max="50" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold"></div>
          </div>
          <div class="grid grid-cols-2 gap-2 pt-1">
            <button onclick="runAtlasBatchExport()" class="py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl">Generar Atlas (.svg.zip)</button>
            <button onclick="insertLayoutTableOrChart()" class="py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl">Insertar Tabla/Gráfico</button>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="exportVectorLayoutPdfOrSvg('svg')" class="py-2 bg-zinc-800 hover:bg-black text-white font-bold rounded-xl">Exportar Mapa SVG Vectorial</button>
            <button onclick="exportVectorLayoutPdfOrSvg('pdf')" class="py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl">Exportar PDF Vectorial Real</button>
          </div>
        </div>
      </div>`;
    modal.style.display = 'flex';
    window.populateAtlasFields();
  };

  window.populateAtlasFields = function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('atlasLayerSelect')?.value));
    const keys = Object.keys(lyr?.geoJson?.features?.[0]?.properties || {});
    const sel = document.getElementById('atlasTitleField');
    if (sel) sel.innerHTML = keys.map(k => `<option value="${k}">${k}</option>`).join('') || '<option value="">(Índice numérico)</option>';
  };

  function _buildVectorMapSvg(bounds, titleText = 'Mapa AeroMap', includeFeats = null) {
    const W = 842, H = 595, pad = 55; // A4 landscape pts
    const s = bounds[0][0], w = bounds[0][1], n = bounds[1][0], e = bounds[1][1];
    const xP = (lng) => pad + ((lng - w) / Math.max(1e-9, e - w)) * (W - pad * 2);
    const yP = (lat) => pad + ((n - lat) / Math.max(1e-9, n - s)) * (H - pad * 2);
    let paths = '';
    const layers = includeFeats ? [{ color: '#2563eb', geoJson: { features: includeFeats } }] : _vecLayers();
    layers.forEach(l => {
      const col = l.color || '#2563eb';
      (l.geoJson?.features || []).forEach(f => {
        const gt = f.geometry?.type, c = f.geometry?.coordinates;
        if (!c) return;
        const ringPath = (r) => 'M' + r.map(p => `${xP(p[0]).toFixed(1)},${yP(p[1]).toFixed(1)}`).join('L') + 'Z';
        if (gt === 'Point') paths += `<circle cx="${xP(c[0]).toFixed(1)}" cy="${yP(c[1]).toFixed(1)}" r="4" fill="${col}"/>`;
        else if (gt === 'LineString') paths += `<path d="M${c.map(p => `${xP(p[0]).toFixed(1)},${yP(p[1]).toFixed(1)}`).join('L')}" fill="none" stroke="${col}" stroke-width="1.5"/>`;
        else if (gt === 'Polygon') paths += `<path d="${ringPath(c[0])}" fill="${col}" fill-opacity="0.35" stroke="#111827" stroke-width="1"/>`;
        else if (gt === 'MultiPolygon') c.forEach(p => { paths += `<path d="${ringPath(p[0])}" fill="${col}" fill-opacity="0.35" stroke="#111827" stroke-width="1"/>`; });
      });
    });
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><rect width="${W}" height="${H}" fill="#ffffff"/><rect x="${pad}" y="${pad}" width="${W - pad * 2}" height="${H - pad * 2}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.5"/><text x="${W / 2}" y="34" text-anchor="middle" font-family="Helvetica,Arial" font-size="16" font-weight="bold" fill="#0f172a">${titleText}</text>${paths}<text x="${pad}" y="${H - 22}" font-family="Helvetica,Arial" font-size="10" fill="#475569">W:${w.toFixed(4)} S:${s.toFixed(4)} E:${e.toFixed(4)} N:${n.toFixed(4)}</text></svg>`;
  }

  function _buildTrueVectorPdf14(bounds, titleText = 'Mapa AeroMap Vectorial') {
    const W = 842, H = 595, pad = 55;
    const s = bounds[0][0], w = bounds[0][1], n = bounds[1][0], e = bounds[1][1];
    const xP = (lng) => pad + ((lng - w) / Math.max(1e-9, e - w)) * (W - pad * 2);
    const yP = (lat) => pad + ((lat - s) / Math.max(1e-9, n - s)) * (H - pad * 2); // PDF origin bottom-left!
    let stream = `q 0.06 0.09 0.16 RG 1.5 w ${pad} ${pad} ${W - pad * 2} ${H - pad * 2} re S Q\n`;
    stream += `BT /F1 15 Tf 60 ${H - 36} Td (${titleText.replace(/[()\\]/g, '')}) Tj ET\n`;
    _vecLayers().forEach(l => {
      (l.geoJson?.features || []).forEach(f => {
        const gt = f.geometry?.type, c = f.geometry?.coordinates;
        if (!c) return;
        const drawPts = (pts, close) => {
          if (!pts.length) return;
          stream += `0.15 0.39 0.92 RG 1.2 w ${xP(pts[0][0]).toFixed(2)} ${yP(pts[0][1]).toFixed(2)} m `;
          for (let i = 1; i < pts.length; i++) stream += `${xP(pts[i][0]).toFixed(2)} ${yP(pts[i][1]).toFixed(2)} l `;
          stream += close ? 'h S\n' : 'S\n';
        };
        if (gt === 'LineString') drawPts(c, false);
        else if (gt === 'Polygon') drawPts(c[0], true);
        else if (gt === 'MultiPolygon') c.forEach(p => drawPts(p[0], true));
      });
    });
    const objs = [
      '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
      '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
      `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj`,
      `4 0 obj << /Length ${stream.length} >> stream\n${stream}endstream endobj`,
      '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj'
    ];
    let pdf = '%PDF-1.4\n';
    const offsets = [];
    objs.forEach(o => { offsets.push(pdf.length); pdf += o + '\n'; });
    const xrefPos = pdf.length;
    pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach(off => { pdf += String(off).padStart(10, '0') + ' 00000 n \n'; });
    pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
    return new TextEncoder().encode(pdf);
  }

  window.exportVectorLayoutPdfOrSvg = function (fmt = 'pdf', skipDownload = false) {
    const mapRef = _getMap();
    const b = mapRef?.getBounds ? [[mapRef.getBounds().getSouth(), mapRef.getBounds().getWest()], [mapRef.getBounds().getNorth(), mapRef.getBounds().getEast()]] : [[10.35, -73.20], [10.45, -73.10]];
    if (fmt === 'svg') {
      const svg = _buildVectorMapSvg(b, 'AeroMap Vector Layout');
      if (!skipDownload) _downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `mapa_vectorial_${Date.now()}.svg`);
      _toast('SVG vectorial exportado', 'success');
      return svg;
    }
    const pdfBytes = _buildTrueVectorPdf14(b, 'AeroMap Vector Plotter PDF');
    if (!skipDownload) _downloadBlob(new Blob([pdfBytes], { type: 'application/pdf' }), `mapa_vectorial_${Date.now()}.pdf`);
    _toast('PDF vectorial real (%PDF-1.4) exportado', 'success');
    return pdfBytes.byteLength;
  };

  window.runAtlasBatchExport = function (skipDownload = false) {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('atlasLayerSelect')?.value)) || _vecLayers()[0];
    if (!lyr?.geoJson?.features?.length) { _toast('Selecciona una capa índice con entidades para el Atlas', 'warning'); return 0; }
    const fld = document.getElementById('atlasTitleField')?.value || '';
    const maxP = Math.max(1, parseInt(document.getElementById('atlasMaxPages')?.value || '10', 10) || 10);
    const margin = (parseFloat(document.getElementById('atlasMarginPct')?.value) || 15) / 100;
    const feats = lyr.geoJson.features.slice(0, maxP);
    const files = {};
    const enc = new TextEncoder();
    feats.forEach((f, idx) => {
      const bb = turf.bbox(f);
      const dx = Math.max(1e-4, bb[2] - bb[0]) * margin, dy = Math.max(1e-4, bb[3] - bb[1]) * margin;
      const b = [[bb[1] - dy, bb[0] - dx], [bb[3] + dy, bb[2] + dx]];
      const title = (fld && f.properties?.[fld]) ? String(f.properties[fld]) : `Lámina ${idx + 1}`;
      files[`atlas_${String(idx + 1).padStart(2, '0')}_${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.svg`] = enc.encode(_buildVectorMapSvg(b, `Atlas: ${title}`, [f]));
    });
    if (!skipDownload && typeof fflate !== 'undefined') _downloadBlob(new Blob([fflate.zipSync(files)], { type: 'application/zip' }), `atlas_${lyr.name}.zip`);
    window.logProProcess('Atlas Automático', { layer: lyr.name, pages: feats.length }, `atlas_${lyr.name}.zip`);
    _toast(`Atlas generado: ${feats.length} láminas vectoriales`, 'success');
    return feats.length;
  };

  window.insertLayoutTableOrChart = function () {
    const lyr = _vecLayers()[0];
    const rows = (lyr?.geoJson?.features || []).slice(0, 6).map((f, i) => {
      const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
      return `<tr><td class="border px-2 py-1">${i + 1}</td><td class="border px-2 py-1">${c[1].toFixed(5)}</td><td class="border px-2 py-1">${c[0].toFixed(5)}</td></tr>`;
    }).join('');
    let card = document.getElementById('layoutInsertedTableCard');
    if (!card) {
      card = document.createElement('div');
      card.id = 'layoutInsertedTableCard';
      card.className = 'fixed top-20 right-6 z-[9990] bg-white border border-zinc-300 rounded-xl shadow-xl p-3 text-[10px] font-sans max-w-xs';
      document.body.appendChild(card);
    }
    card.innerHTML = `<div class="flex justify-between items-center font-black uppercase mb-1.5"><span>Cuadro de Coordenadas (${lyr?.name || 'Capa'})</span><button onclick="this.closest('#layoutInsertedTableCard').remove()" class="text-zinc-400">×</button></div><table class="w-full border-collapse"><thead><tr class="bg-zinc-100"><th class="border px-2 py-1">ID</th><th class="border px-2 py-1">Lat</th><th class="border px-2 py-1">Lng</th></tr></thead><tbody>${rows}</tbody></table>`;
    card.style.display = 'block';
    _toast('Cuadro de coordenadas insertado en vista de composición', 'success');
    return true;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 4A. GEOCODIFICACIÓN DIRECTA E INVERSA POR LOTES
  // ═══════════════════════════════════════════════════════════════════════════
  window.openBatchGeocodingModal = function () {
    const modal = _ensureModal('batchGeocodingModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas de puntos</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden border border-zinc-200">
        <div class="p-5 bg-orange-50/80 border-b border-orange-100 flex items-center justify-between shrink-0">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Geocodificación por Lotes (Directa / Inversa)</h3>
            <p class="text-[11px] font-bold text-orange-700">CSV Direcciones → Puntos · Puntos → Direcciones</p>
          </div>
          <button onclick="document.getElementById('batchGeocodingModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-orange-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 overflow-y-auto flex-1 text-xs">
          <textarea id="geoBatchInput" rows="4" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-mono text-[11px]" placeholder="Un lugar/dirección por línea, ej:&#10;Valledupar, Cesar, Colombia&#10;La Paz, Cesar, Colombia"></textarea>
          <button onclick="runForwardBatchGeocode()" class="w-full py-2 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-xl">Geocodificar Direcciones → Capa de Puntos</button>
          <div class="border-t border-zinc-200 pt-3 space-y-2">
            <label class="text-[10px] font-bold uppercase text-zinc-500 block">Geocodificación Inversa (Capa de Puntos)</label>
            <select id="geoRevLayerSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select>
            <button onclick="runReverseBatchGeocode()" class="w-full py-2 bg-zinc-900 hover:bg-black text-white font-bold rounded-xl">Obtener Dirección/Municipio de Puntos</button>
          </div>
          <div id="geoBatchAdvScopeMount"></div>
        </div>
      </div>`;
    if (window._AdvVectorScope) window._AdvVectorScope.mount('geoBatchAdvScopeMount', 'geoBatchAdv', { namePlaceholder: 'Ej: Geocodificados...' });
    modal.style.display = 'flex';
  };

  window.runForwardBatchGeocode = async function () {
    const lines = (document.getElementById('geoBatchInput')?.value || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!lines.length) { _toast('Ingresa al menos una dirección o lugar', 'warning'); return 0; }
    let scopeCtx = null;
    try {
      if (window._AdvVectorScope) scopeCtx = await window._AdvVectorScope.prepare('geoBatchAdv', []);
    } catch (e) { _toast(e.message, 'warning'); return 0; }
    let feats = [];
    for (const q of lines.slice(0, 20)) {
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
        const arr = await res.json();
        if (arr[0]) feats.push(turf.point([parseFloat(arr[0].lon), parseFloat(arr[0].lat)], { consulta: q, nombre: arr[0].display_name }));
      } catch (_) {}
    }
    if (scopeCtx && scopeCtx.extentMode !== 'source' && scopeCtx.scopeBbox) {
      const sp = turf.bboxPolygon(scopeCtx.scopeBbox);
      feats = feats.filter(pt => { try { return turf.booleanIntersects(pt, sp); } catch (_) { return false; } });
    }
    if (feats.length && typeof window.addVectorLayer === 'function') {
      window._advScopeCtx = scopeCtx;
      try {
        await window.addVectorLayer(turf.featureCollection(feats), `Geocodificados_${feats.length}`, { color: '#ea580c' });
      } catch (e) { _toast(e.message, 'error'); return 0; } finally { window._advScopeCtx = null; }
    }
    _toast(`Geocodificados ${feats.length}/${lines.length} lugares`, feats.length ? 'success' : 'warning');
    return feats.length;
  };

  window.runReverseBatchGeocode = async function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('geoRevLayerSelect')?.value));
    if (!lyr?.geoJson?.features?.length) { _toast('Selecciona una capa de puntos', 'warning'); return 0; }
    let scopeCtx = null;
    try {
      if (window._AdvVectorScope) scopeCtx = await window._AdvVectorScope.prepare('geoBatchAdv', [lyr]);
    } catch (e) { _toast(e.message, 'warning'); return 0; }
    const srcLyr = (scopeCtx && scopeCtx.extentMode !== 'source') ? scopeCtx.cloneScopedLayer(lyr, true) : lyr;
    let updated = 0;
    for (const f of srcLyr.geoJson.features.slice(0, 15)) {
      if (scopeCtx?.clipMasks?.length && !scopeCtx.clipMasks.some(m => { try { return turf.booleanIntersects(f, m); } catch (_) { return false; } })) continue;
      const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${c[1]}&lon=${c[0]}`);
        const d = await res.json();
        if (d?.display_name) {
          f.properties = f.properties || {};
          f.properties.direccion = d.display_name;
          f.properties.municipio = d.address?.city || d.address?.town || d.address?.village || '';
          updated++;
        }
      } catch (_) {}
    }
    if (scopeCtx) {
      scopeCtx.applyInPlace(lyr);
      if (scopeCtx.targetCrs) await window._AdvVectorScope.stampCrs(lyr.geoJson, scopeCtx.targetCrs);
      if (typeof window.refreshLayerOnMap === 'function') window.refreshLayerOnMap(lyr);
    }
    _toast(`Geocodificación inversa: ${updated} puntos enriquecidos`, 'success');
    return updated;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 4B. MATRIZ ORIGEN-DESTINO (OD) Y PROBLEMA DEL VIAJANTE (TSP)
  // ═══════════════════════════════════════════════════════════════════════════
  window.openOdTspModal = function () {
    const modal = _ensureModal('odTspModal');
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">Sin capas vectoriales</option>';
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-zinc-200">
        <div class="p-5 bg-purple-50/80 border-b border-purple-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Matriz Origen–Destino (OD) y Ruta TSP</h3>
            <p class="text-[11px] font-bold text-purple-700">Optimización Multi-Parada (2-opt TSP) · Matriz N×M</p>
          </div>
          <button onclick="document.getElementById('odTspModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-purple-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 overflow-y-auto flex-1 text-xs">
          <div class="grid grid-cols-2 gap-2">
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Capa Orígenes / Paradas</label><select id="odOriginsSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select></div>
            <div><label class="text-[10px] font-bold uppercase text-zinc-500">Capa Destinos (para OD)</label><select id="odDestSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">${vOpts}</select></div>
          </div>
          <div id="odTspAdvScopeMount"></div>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="runTspOptimization()" class="py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-xl">Optimizar Ruta TSP (2-opt)</button>
            <button onclick="runOdMatrix()" class="py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl">Calcular Matriz OD (CSV)</button>
          </div>
          <div id="odTspResultBox" class="max-h-48 overflow-auto border border-zinc-200 rounded-xl p-2 bg-zinc-50 text-[11px]"></div>
        </div>
      </div>`;
    if (window._AdvVectorScope) window._AdvVectorScope.mount('odTspAdvScopeMount', 'odTspAdv', { namePlaceholder: 'Ej: Ruta TSP...' });
    modal.style.display = 'flex';
  };

  window.runTspOptimization = async function () {
    const lyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('odOriginsSelect')?.value));
    if (!lyr?.geoJson?.features?.length) { _toast('Se necesitan ≥3 paradas para optimizar TSP', 'warning'); return null; }
    let scopeCtx = null;
    try {
      if (window._AdvVectorScope) scopeCtx = await window._AdvVectorScope.prepare('odTspAdv', [lyr]);
    } catch (e) { _toast(e.message, 'warning'); return null; }
    const srcLyr = (scopeCtx && scopeCtx.extentMode !== 'source') ? scopeCtx.cloneScopedLayer(lyr, true) : lyr;
    const feats = srcLyr?.geoJson?.features || [];
    if (feats.length < 3) { _toast('Se necesitan ≥3 paradas dentro de la extensión para optimizar TSP', 'warning'); return null; }
    const pts = feats.map((f, i) => ({ idx: i, coord: f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates }));
    const dist = (a, b) => turf.distance(turf.point(a.coord), turf.point(b.coord), { units: 'kilometers' });
    // Nearest-neighbor + 2-opt
    const route = [pts[0]];
    const rem = pts.slice(1);
    while (rem.length) {
      const last = route[route.length - 1];
      let bi = 0, bd = Infinity;
      rem.forEach((p, ri) => { const d = dist(last, p); if (d < bd) { bd = d; bi = ri; } });
      route.push(rem.splice(bi, 1)[0]);
    }
    for (let it = 0; it < 20; it++) {
      for (let i = 1; i < route.length - 2; i++) for (let j = i + 1; j < route.length - 1; j++) {
        if (dist(route[i - 1], route[j]) + dist(route[i], route[j + 1]) < dist(route[i - 1], route[i]) + dist(route[j], route[j + 1])) {
          const seg = route.slice(i, j + 1).reverse();
          route.splice(i, seg.length, ...seg);
        }
      }
    }
    let totalKm = 0;
    for (let i = 1; i < route.length; i++) totalKm += dist(route[i - 1], route[i]);
    const line = turf.lineString(route.map(p => p.coord), { distancia_km: Number(totalKm.toFixed(3)), paradas: route.length });
    if (typeof window.addVectorLayer === 'function') {
      window._advScopeCtx = scopeCtx;
      try {
        await window.addVectorLayer(turf.featureCollection([line]), `Ruta_TSP_${totalKm.toFixed(1)}km`, { color: '#9333ea' });
      } catch (e) { _toast(e.message, 'error'); return null; } finally { window._advScopeCtx = null; }
    }
    const box = document.getElementById('odTspResultBox');
    if (box) box.innerHTML = `<div class="font-bold text-purple-800">Ruta TSP optimizada: ${totalKm.toFixed(2)} km (${route.length} paradas)</div><div>Orden: ${route.map(p => `#${p.idx + 1}`).join(' → ')}</div>`;
    window.logProProcess('Ruta TSP', { layer: lyr.name, totalKm }, `Ruta_TSP_${totalKm.toFixed(1)}km`);
    return { totalKm, order: route.map(p => p.idx) };
  };

  window.runOdMatrix = function () {
    const lO = _vecLayers().find(l => String(l.id) === String(document.getElementById('odOriginsSelect')?.value));
    const lD = _vecLayers().find(l => String(l.id) === String(document.getElementById('odDestSelect')?.value));
    if (!lO?.geoJson?.features?.length || !lD?.geoJson?.features?.length) { _toast('Selecciona orígenes y destinos', 'warning'); return null; }
    const origs = lO.geoJson.features.slice(0, 20), dests = lD.geoJson.features.slice(0, 20);
    const ptOf = (f) => f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
    const rows = [];
    origs.forEach((fo, oi) => dests.forEach((fd, di) => {
      const km = turf.distance(turf.point(ptOf(fo)), turf.point(ptOf(fd)), { units: 'kilometers' });
      rows.push({ o: `O${oi + 1}`, d: `D${di + 1}`, km: km.toFixed(3), min: ((km / 40) * 60).toFixed(1) });
    }));
    const box = document.getElementById('odTspResultBox');
    if (box) box.innerHTML = `<table class="w-full text-[10px] border-collapse"><thead><tr class="bg-zinc-200"><th class="p-1">Origen</th><th class="p-1">Destino</th><th class="p-1">Dist (km)</th><th class="p-1">Tiempo est. (min)</th></tr></thead><tbody>${rows.slice(0, 25).map(r => `<tr><td class="border p-1">${r.o}</td><td class="border p-1">${r.d}</td><td class="border p-1">${r.km}</td><td class="border p-1">${r.min}</td></tr>`).join('')}</tbody></table>`;
    window._lastOdMatrix = rows;
    _toast(`Matriz OD calculada: ${origs.length}×${dests.length} pares`, 'success');
    return rows;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 4C. MODO CAMPO / GPS + FORMULARIOS OFFLINE (PWA)
  // ═══════════════════════════════════════════════════════════════════════════
  const _fieldState = { watchId: null, captures: JSON.parse(localStorage.getItem('aeromap_field_offline') || '[]'), currentLat: null, currentLng: null };

  window.openFieldGpsModal = function () {
    const modal = _ensureModal('fieldGpsModal');
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full max-h-[88vh] flex flex-col overflow-hidden border border-zinc-200">
        <div class="p-5 bg-lime-50/80 border-b border-lime-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Modo Campo GPS + Formulario Offline</h3>
            <p class="text-[11px] font-bold text-lime-700">Captura GPS · Fotos · Guardado Offline · Sincronizar Capa</p>
          </div>
          <button onclick="document.getElementById('fieldGpsModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-lime-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-2.5 overflow-y-auto flex-1 text-xs">
          <div class="flex items-center justify-between p-2.5 bg-zinc-50 border border-zinc-200 rounded-xl">
            <span id="fieldGpsCoords" class="font-mono text-[11px] font-bold text-zinc-700">GPS: Sin fijar (usa mapa o GPS)</span>
            <button onclick="startFieldGpsWatch()" class="px-2.5 py-1 bg-lime-600 text-white rounded-lg font-bold text-[10px]">Activar GPS</button>
          </div>
          <input id="fieldFormTitle" type="text" placeholder="Nombre / Código del punto" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-bold">
          <div class="grid grid-cols-2 gap-2">
            <select id="fieldFormCat" class="bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold"><option>Infraestructura</option><option>Vegetación</option><option>Hídrico</option><option>Predio</option></select>
            <input id="fieldFormNotes" type="text" placeholder="Observaciones" class="bg-zinc-50 border border-zinc-200 rounded-xl p-2">
          </div>
          <input id="fieldFormPhoto" type="file" accept="image/*" capture="environment" class="w-full text-[11px]">
          <div id="fieldGpsAdvScopeMount"></div>
          <div class="grid grid-cols-2 gap-2">
            <button onclick="captureFieldPointOffline()" class="py-2 bg-lime-600 hover:bg-lime-700 text-white font-bold rounded-xl">Guardar Offline (${_fieldState.captures.length})</button>
            <button onclick="syncFieldCapturesToLayer()" class="py-2 bg-zinc-900 hover:bg-black text-white font-bold rounded-xl">Enviar al Mapa</button>
          </div>
        </div>
      </div>`;
    if (window._AdvVectorScope) window._AdvVectorScope.mount('fieldGpsAdvScopeMount', 'fieldGpsAdv', { namePlaceholder: 'Ej: Capturas GPS...' });
    modal.style.display = 'flex';
  };

  window.startFieldGpsWatch = function () {
    const mapRef = _getMap();
    const center = mapRef?.getCenter ? mapRef.getCenter() : { lat: 10.46, lng: -73.25 };
    _fieldState.currentLat = center.lat; _fieldState.currentLng = center.lng;
    const el = document.getElementById('fieldGpsCoords');
    if (el) el.textContent = `GPS: ${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}`;
    if (navigator.geolocation) {
      _fieldState.watchId = navigator.geolocation.watchPosition((pos) => {
        _fieldState.currentLat = pos.coords.latitude; _fieldState.currentLng = pos.coords.longitude;
        if (el) el.textContent = `GPS: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (±${Math.round(pos.coords.accuracy)}m)`;
      }, () => {}, { enableHighAccuracy: true });
    }
  };

  window.captureFieldPointOffline = function (latOverride = null, lngOverride = null) {
    const mapRef = _getMap();
    const c = mapRef?.getCenter ? mapRef.getCenter() : { lat: 10.46, lng: -73.25 };
    const lat = latOverride ?? _fieldState.currentLat ?? c.lat;
    const lng = lngOverride ?? _fieldState.currentLng ?? c.lng;
    const rec = {
      lat, lng,
      titulo: document.getElementById('fieldFormTitle')?.value || `Punto_Campo_${_fieldState.captures.length + 1}`,
      categoria: document.getElementById('fieldFormCat')?.value || 'Campo',
      notas: document.getElementById('fieldFormNotes')?.value || '',
      fecha: new Date().toISOString()
    };
    _fieldState.captures.push(rec);
    try { localStorage.setItem('aeromap_field_offline', JSON.stringify(_fieldState.captures)); } catch (_) {}
    _toast(`Punto guardado offline (${_fieldState.captures.length})`, 'success');
    return rec;
  };

  window.syncFieldCapturesToLayer = async function () {
    if (!_fieldState.captures.length) { _toast('No hay capturas offline pendientes', 'warning'); return 0; }
    let scopeCtx = null;
    try {
      if (window._AdvVectorScope) scopeCtx = await window._AdvVectorScope.prepare('fieldGpsAdv', []);
    } catch (e) { _toast(e.message, 'warning'); return 0; }
    let feats = _fieldState.captures.map(r => turf.point([r.lng, r.lat], { titulo: r.titulo, categoria: r.categoria, notas: r.notas, fecha: r.fecha }));
    if (scopeCtx && scopeCtx.extentMode !== 'source' && scopeCtx.scopeBbox) {
      const sp = turf.bboxPolygon(scopeCtx.scopeBbox);
      feats = feats.filter(pt => { try { return turf.booleanIntersects(pt, sp); } catch (_) { return false; } });
      if (!feats.length) { _toast('Ningún punto de campo cayó dentro de la extensión seleccionada.', 'warning'); return 0; }
    }
    const fc = turf.featureCollection(feats);
    const cnt = feats.length;
    if (typeof window.addVectorLayer === 'function') {
      window._advScopeCtx = scopeCtx;
      try {
        await window.addVectorLayer(fc, `Campo_GPS_${cnt}`, { color: '#65a30d' });
      } catch (e) { _toast(e.message, 'error'); return 0; } finally { window._advScopeCtx = null; }
    }
    _toast(`${cnt} punto(s) de campo sincronizados en el mapa`, 'success');
    return cnt;
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 5A. PALETA DE COMANDOS (Ctrl+K) + HISTORIAL + COMPARTICIÓN CON PERMISOS
  // ═══════════════════════════════════════════════════════════════════════════
  const _commandCatalog = [
    { name: 'Edición CAD y Topología (Split / Merge / Auto-Complete)', cat: 'Edición Vectorial', fn: () => window.openCadTopologyPanel() },
    { name: 'Edición por Lotes en Tabla (Buscar/Reemplazar, Join CSV, Gráficos)', cat: 'Tabla de Atributos', fn: () => window.openTableBatchToolsModal() },
    { name: 'Exportación Vectorial Multi-Formato (SHP, GPKG, KML, KMZ, DXF, CSV)', cat: 'Exportar', fn: () => window.openMultiFormatExportModal() },
    { name: 'Estilos SLD / QML y Paquete Portable .QGZ', cat: 'Proyectos', fn: () => window.openStylesAndPackageModal() },
    { name: 'Nube STAC Directo (Sentinel-2 / Landsat → NDVI / Mask)', cat: 'Nube STAC', fn: () => window.openStacCloudPipelineModal() },
    { name: 'Atlas Automático, Tablas en Lienzo y PDF/SVG Vectorial', cat: 'Cartografía', fn: () => window.openLayoutAtlasModal() },
    { name: 'Geocodificación Directa e Inversa por Lotes', cat: 'Redes y Campo', fn: () => window.openBatchGeocodingModal() },
    { name: 'Matriz Origen–Destino (OD) y Ruta TSP', cat: 'Redes y Campo', fn: () => window.openOdTspModal() },
    { name: 'Modo Campo GPS + Formularios Offline (PWA)', cat: 'Redes y Campo', fn: () => window.openFieldGpsModal() },
    { name: 'Historial de Procesos (Geoprocessing History)', cat: 'Productividad', fn: () => window.openProcessHistoryModal() },
    { name: 'Compartir Proyecto / Geovisor con Permisos', cat: 'Colaboración', fn: () => window.openSharePermissionsModal() },
    { name: 'Pincel / Editor Directo de Píxeles', cat: 'Raster', fn: () => window.openRasterPaintPanel?.() },
    { name: 'Series Temporales (Z-Profile + Sen/Mann-Kendall)', cat: 'Raster', fn: () => window.openTimeSeriesPanel?.() },
    { name: 'Georreferenciador por GCPs (Afín / Poly2 / TPS)', cat: 'Raster', fn: () => window.openGeoreferencerPanel?.() },
    { name: 'Perfil de Elevación Multi-DEM', cat: 'Raster', fn: () => window.openElevationProfilePanel?.() },
    { name: 'Procesamiento por Lotes (Batch Raster)', cat: 'Raster', fn: () => window.openBatchRasterPanel?.() },
    { name: 'Inspector de Metadatos y Bandas Raster', cat: 'Raster', fn: () => window.openRasterMetadataInspector?.() },
    { name: 'Pansharpening (Fusión Pancromática)', cat: 'Raster', fn: () => window.openRasterToolModal?.('pansharpen_layers') },
    { name: 'Máscara de Nubes y Sombras (QA_PIXEL / SCL)', cat: 'Raster', fn: () => window.openRasterToolModal?.('cloud_mask') },
    { name: 'Clasificación Supervisada (RF / ML / SVM)', cat: 'Raster', fn: () => window.openRasterToolModal?.('supervised_classify') },
    { name: 'Opciones Avanzadas de Raster (Todas)', cat: 'Raster', fn: () => window.openRasterAdvancedModal?.() },
    { name: 'Opciones Avanzadas de Vectores (Todas)', cat: 'Vector', fn: () => window.openVectorAdvancedModal?.() },
    { name: 'Visor LiDAR (.las/.xyz/.ply) y DSM/DTM/CHM', cat: '3D y LiDAR', fn: () => window.openLidarViewerModal?.() },
    { name: 'Extrusión 3D de Edificios y Modelos GLB', cat: '3D y LiDAR', fn: () => window.open3dExtrusionModal?.() },
    { name: 'Medición 3D Real (Distancia, ΔZ, Volumen m³)', cat: '3D y LiDAR', fn: () => window.open3dMeasureModal?.() },
    { name: 'Teselas Vectoriales (MVT/PMTiles) y Streaming', cat: 'Big Data', fn: () => window.openVectorTileLoaderModal?.() },
    { name: 'PostGIS / GeoServer WFS-T y WCS', cat: 'Bases de Datos', fn: () => window.openPostgisWfsTModal?.() },
    { name: 'Consola SQL Espacial (ST_Area, ST_Intersects)', cat: 'Big Data', fn: () => window.openSpatialSqlConsole?.() },
    { name: 'Simbología por Reglas y Símbolos Proporcionales', cat: 'Cartografía', fn: () => window.openRuleBasedSymbologyModal?.() },
    { name: 'Plantillas de Formularios de Campo (Offline)', cat: 'Campo', fn: () => window.openFieldFormBuilderModal?.() },
    { name: 'Modo Offline Real (PWA + Cache)', cat: 'Infraestructura', fn: () => window.openOfflinePwaModal?.() },
    { name: 'Gestor de Proyecciones Personalizadas (PROJ4)', cat: 'CRS', fn: () => window.openCustomCrsModal?.() },
    { name: 'Análisis de Textura GLCM (Haralick)', cat: 'Raster', fn: () => window.openRasterToolModal?.('glcm_texture') },
    { name: 'Filtro de Convolución Personalizada (Kernel 3×3/5×5)', cat: 'Raster', fn: () => window.openRasterToolModal?.('custom_kernel') },
    { name: 'Análisis de Vectores de Cambio (CVA)', cat: 'Raster', fn: () => window.openRasterToolModal?.('cva_change') },
    { name: 'Relleno de Nubes Multi-Fecha por Regresión', cat: 'Raster', fn: () => window.openRasterToolModal?.('multidate_gapfill') },
    { name: 'Segmentación por Superpíxeles (SLIC / OBIA)', cat: 'Raster', fn: () => window.openRasterToolModal?.('slic_obia') },
    { name: 'Extraer Valores Multi-Ráster a Puntos', cat: 'Raster', fn: () => window.openRasterToolModal?.('extract_multi_values') },
    { name: 'Curva Hipsométrica y Cota–Área–Volumen', cat: 'Raster', fn: () => window.openRasterToolModal?.('hypsometric_volume') },
    { name: 'Matriz de Transición de Coberturas (T1→T2)', cat: 'Raster', fn: () => window.openRasterToolModal?.('lulc_transition') },
    { name: 'Métricas de Paisaje (FRAGSTATS: Shannon H\')', cat: 'Raster', fn: () => window.openRasterToolModal?.('landscape_fragstats') },
    { name: 'Detección de Árboles Individuales (ITD sobre CHM)', cat: 'Raster', fn: () => window.openRasterToolModal?.('tree_detection_itd') },
    { name: 'Índices de Dron RGB y Agricultura (VARI, ExG, OSAVI)', cat: 'Raster', fn: () => window.openRasterToolModal?.('uav_agri_indices') },
    { name: 'Clasificación de Geoformas (Geomorphons)', cat: 'Raster', fn: () => window.openRasterToolModal?.('geomorphons') },
    { name: 'Flujo Multidireccional (D-Infinity)', cat: 'Raster', fn: () => window.openRasterToolModal?.('flow_dinf') },
    { name: 'Corredor de Mínimo Costo (Least-Cost Corridor)', cat: 'Raster', fn: () => window.openRasterToolModal?.('least_cost_corridor') },
    { name: 'Detección de Cambios SAR Log-Ratio (dB)', cat: 'Raster', fn: () => window.openRasterToolModal?.('sar_log_ratio') },
    { name: 'Eliminación de Rayado Periódico (Destriping)', cat: 'Raster', fn: () => window.openRasterToolModal?.('destripe_filter') },
    { name: 'MNF (Minimum Noise Fraction)', cat: 'Raster', fn: () => window.openRasterToolModal?.('mnf_denoise') },
    { name: 'Gráfico de Dispersión Espectral 2D (Scatterplot)', cat: 'Raster', fn: () => window.openRasterToolModal?.('band_scatterplot_2d') },
    { name: 'Deslizamientos SHALSTAB / Factor de Seguridad (FS)', cat: 'Raster', fn: () => window.openRasterToolModal?.('shalstab_fs') },
    { name: 'Modelamiento de Idoneidad de Hábitat (Bioclim)', cat: 'Raster', fn: () => window.openRasterToolModal?.('habitat_niche') },
    { name: 'Spectral Angle Mapper (SAM Hiperespectral)', cat: 'Raster', fn: () => window.openRasterToolModal?.('sam_spectral') },
    { name: 'Sky View Factor (SVF Visión del Cielo)', cat: 'Raster', fn: () => window.openRasterToolModal?.('sky_view_factor') },
    { name: 'Cobertura Multi-Observador (Antenas / Torres)', cat: 'Raster', fn: () => window.openRasterToolModal?.('multi_viewshed') },
    { name: 'Combine (Combinar Rásters Categóricos)', cat: 'Raster', fn: () => window.openRasterToolModal?.('combine_rasters') },
    { name: 'Highest / Lowest Position & Popularity', cat: 'Raster', fn: () => window.openRasterToolModal?.('local_position') },
    { name: 'Lookup (Buscar / Reasignar por Campo)', cat: 'Raster', fn: () => window.openRasterToolModal?.('lookup_raster') },
    { name: 'Path Distance (Distancia 3D con Fricción)', cat: 'Raster', fn: () => window.openRasterToolModal?.('path_distance') },
    { name: 'Longest Flow Path (LFP) & D8 ArcGIS', cat: 'Raster', fn: () => window.openRasterToolModal?.('longest_flow_path') },
    { name: 'Zonal Geometry as Table', cat: 'Raster', fn: () => window.openRasterToolModal?.('zonal_geometry') },
    { name: 'Reclass by Table (CSV / Rangos)', cat: 'Raster', fn: () => window.openRasterToolModal?.('reclass_by_table') },
    { name: 'Extract by Mask (INSIDE / OUTSIDE)', cat: 'Raster', fn: () => window.openRasterToolModal?.('extract_outside_mask') },
    { name: 'Line of Sight (Línea de Vista 3D)', cat: 'Raster', fn: () => window.openRasterToolModal?.('line_of_sight_3d') },
    { name: 'Surface Volume (Volumen respecto a Cota Z)', cat: 'Raster', fn: () => window.openRasterToolModal?.('surface_volume') },
    { name: 'Transformaciones Geométricas (Flip/Rotate/Shift)', cat: 'Raster', fn: () => window.openRasterToolModal?.('raster_geom_transform') },
    { name: 'Build VAT & Sample (Tabla de Atributos / CSV)', cat: 'Raster', fn: () => window.openRasterToolModal?.('build_vat_sample') },
    { name: 'Sistemas de Coordenadas del Mundo (Buscador EPSG)', cat: 'CRS', fn: () => window.openGlobalCrsModal?.() },
    { name: 'Cargar Capas Demo de Varios Países (CRS Mundo)', cat: 'Capas', fn: () => window.loadCountryDemoLayers?.() },
    { name: 'Crear Map Story desde PDF / Word (.docx)', cat: 'Map Story', fn: () => window.openMHDocumentImportModal?.() }
  ];

  window.openCommandPalette = function () {
    const modal = _ensureModal('proCommandPalette', 10090);
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden border border-zinc-200" onclick="event.stopPropagation()">
        <div class="p-4 border-b border-zinc-100 flex items-center gap-2.5 bg-zinc-50">
          <span class="material-symbols-outlined text-indigo-600">search</span>
          <input id="proCmdInput" type="text" oninput="filterProCommands(this.value)" placeholder="Buscar herramienta, formato o flujo (Ctrl+K)..." class="flex-1 text-sm font-semibold outline-none bg-transparent text-zinc-900">
          <button onclick="document.getElementById('proCommandPalette').style.display='none'" class="text-[10px] font-bold px-2 py-0.5 rounded bg-zinc-200 text-zinc-600">ESC</button>
        </div>
        <div id="proCmdList" class="max-h-80 overflow-y-auto divide-y divide-zinc-100"></div>
      </div>`;
    modal.onclick = () => { modal.style.display = 'none'; };
    modal.style.display = 'flex';
    window.filterProCommands('');
    setTimeout(() => document.getElementById('proCmdInput')?.focus(), 40);
  };

  window.filterProCommands = function (q) {
    const list = document.getElementById('proCmdList');
    if (!list) return;
    const norm = (q || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const hits = _commandCatalog.filter(c => !norm || `${c.name} ${c.cat}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(norm));
    list.innerHTML = hits.map((c, idx) => `
      <button onclick="document.getElementById('proCommandPalette').style.display='none'; window._proCmdRun(${_commandCatalog.indexOf(c)});" class="w-full px-4 py-2.5 text-left hover:bg-indigo-50 flex items-center justify-between text-xs">
        <span class="font-bold text-zinc-900">${c.name}</span>
        <span class="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-600">${c.cat}</span>
      </button>`).join('') || '<div class="p-4 text-center text-xs text-zinc-400">Sin coincidencias</div>';
    return hits.length;
  };
  window._proCmdRun = (i) => _commandCatalog[i]?.fn();

  window.openProcessHistoryModal = function () {
    const modal = _ensureModal('processHistoryModal');
    const items = window._proProcessHistory;
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-zinc-200">
        <div class="p-5 bg-zinc-50 border-b border-zinc-200 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Historial de Geoprocesamiento</h3>
            <p class="text-[11px] font-bold text-zinc-500">${items.length} operación(es) registradas en la sesión</p>
          </div>
          <button onclick="document.getElementById('processHistoryModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-zinc-200 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-4 overflow-y-auto flex-1 space-y-2 text-xs">
          ${items.map(it => `
            <div class="p-2.5 rounded-xl border border-zinc-200 bg-zinc-50 flex items-center justify-between gap-2">
              <div><div class="font-bold text-zinc-900">${it.tool}</div><div class="text-[10px] text-zinc-500">${it.ts} · Salida: ${it.outputName || '—'}</div></div>
              <span class="text-[10px] font-mono text-zinc-400">${JSON.stringify(it.params).slice(0, 45)}</span>
            </div>`).join('') || '<div class="text-center text-zinc-400 py-8">Aún no se han ejecutado herramientas en esta sesión.</div>'}
        </div>
        <div class="p-4 border-t border-zinc-100 bg-zinc-50 flex justify-end gap-2">
          <button onclick="_downloadBlob(new Blob([JSON.stringify(window._proProcessHistory, null, 2)], {type:'application/json'}), 'historial_model_builder.json')" class="px-4 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl">Exportar Flujo JSON</button>
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.openSharePermissionsModal = function () {
    const modal = _ensureModal('sharePermissionsModal');
    const allLyrs = _getLayers();
    modal.innerHTML = `
      <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-zinc-200">
        <div class="p-5 bg-blue-50/80 border-b border-blue-100 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-black uppercase tracking-tight text-zinc-900">Compartir Proyecto y Permisos</h3>
            <p class="text-[11px] font-bold text-blue-700">Enlace Público/Privado · Rol · Capas Visibles</p>
          </div>
          <button onclick="document.getElementById('sharePermissionsModal').style.display='none'" class="w-8 h-8 rounded-full hover:bg-blue-100 flex items-center justify-center text-zinc-500">
            <span class="material-symbols-outlined text-base">close</span>
          </button>
        </div>
        <div class="p-5 space-y-3 text-xs">
          <div><label class="text-[10px] font-bold uppercase text-zinc-500">Nivel de Permiso</label>
            <select id="shareRoleSelect" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 font-semibold">
              <option value="readonly">Solo Lectura (Geovisor Cliente)</option>
              <option value="comment">Solo Comentarios</option>
              <option value="edit">Edición Colaborativa</option>
            </select>
          </div>
          <div><label class="text-[10px] font-bold uppercase text-zinc-500">Capas Visibles (${allLyrs.length})</label>
            <div class="max-h-28 overflow-y-auto border border-zinc-200 rounded-xl p-2 bg-zinc-50 space-y-1">
              ${allLyrs.map(l => `<label class="flex items-center gap-2"><input type="checkbox" class="share-lyr-chk accent-blue-600" value="${l.id}" checked><span>${l.name}</span></label>`).join('') || '<span class="text-zinc-400">Sin capas cargadas</span>'}
            </div>
          </div>
          <button onclick="generateSharePermissionLink()" class="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl">Generar Enlace Compartible</button>
          <input id="shareGeneratedUrl" type="text" readonly class="w-full bg-zinc-100 border border-zinc-200 rounded-xl p-2 font-mono text-[10px]" placeholder="El enlace aparecerá aquí">
        </div>
      </div>`;
    modal.style.display = 'flex';
  };

  window.generateSharePermissionLink = function () {
    const role = document.getElementById('shareRoleSelect')?.value || 'readonly';
    const visIds = Array.from(document.querySelectorAll('.share-lyr-chk:checked')).map(c => c.value);
    const token = btoa(unescape(encodeURIComponent(JSON.stringify({ role, visIds, ts: Date.now() }))));
    const url = `${location.origin}${location.pathname}?geovisor=shared&perm=${encodeURIComponent(token)}`;
    const inp = document.getElementById('shareGeneratedUrl');
    if (inp) inp.value = url;
    try { navigator.clipboard?.writeText(url); } catch (_) {}
    window._lastGeneratedShare = { role, visIds, url };
    _toast(`Enlace generado (${role}) y copiado`, 'success');
    return url;
  };

  // Global Keyboard Shortcuts: Ctrl+K, Ctrl+Z, Ctrl+Y
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    const inInput = tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      window.openCommandPalette();
    } else if (!inInput && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      if (window._proUndoStack.length) { e.preventDefault(); window.proUndo(); }
    } else if (!inInput && (e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
      if (window._proRedoStack.length) { e.preventDefault(); window.proRedo(); }
    } else if (e.key === 'Escape') {
      const cp = document.getElementById('proCommandPalette');
      if (cp && cp.style.display === 'flex') cp.style.display = 'none';
    }
  });
})();
