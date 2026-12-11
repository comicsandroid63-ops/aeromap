/* ═══════════════════════════════════════════════════════════════════════════
   AeroMap Pro Raster Advanced — 7 Specialized ENVI/SNAP/SAGA/QGIS Engines
   1. GLCM Haralick Texture (Entropy, Contrast, Homogeneity, Dissimilarity, Variance)
   2. Custom Convolution Kernel (3x3 / 5x5 editable matrix + presets)
   3. Change Vector Analysis (CVA Magnitude & Direction)
   4. Multi-Temporal Regression Gap Fill (T2 clouds filled from clean T1)
   5. SLIC Superpixels / OBIA Segmentation
   6. Extract Multi Values to Points (Existing or Random/Stratified sampling)
   7. Hypsometric Curve & Elevation-Area-Volume Table (Reservoirs)
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const _toast = (msg, type = 'info') => {
    if (typeof window.toast === 'function') window.toast(msg, type);
    else console.log(`[RasterAdv][${type}]`, msg);
  };
  const _getLayers = () => (typeof state !== 'undefined' && Array.isArray(state.layers)) ? state.layers : [];
  const _rasLayers = () => _getLayers().filter(l => l.type === 'raster');
  const _vecLayers = () => _getLayers().filter(l => l.type === 'vector');

  const _ADV_TOOLS = new Set([
    'glcm_texture', 'custom_kernel', 'cva_change', 'multidate_gapfill',
    'slic_obia', 'extract_multi_values', 'hypsometric_volume'
  ]);

  const _KERNEL_PRESETS = {
    sharpen: '0,-1,0\n-1,5,-1\n0,-1,0',
    lowpass: '1,1,1\n1,1,1\n1,1,1',
    laplacian: '0,1,0\n1,-4,1\n0,1,0',
    gaussian: '1,2,1\n2,4,2\n1,2,1',
    sobel_x: '-1,0,1\n-2,0,2\n-1,0,1',
    laplacian5: '0,0,-1,0,0\n0,-1,-2,-1,0\n-1,-2,16,-2,-1\n0,-1,-2,-1,0\n0,0,-1,0,0'
  };

  window.onCustomKernelPresetChange = function (val) {
    const ta = document.getElementById('srKernMatrix');
    if (ta && _KERNEL_PRESETS[val]) ta.value = _KERNEL_PRESETS[val];
  };

  function _buildToolConfig(tool) {
    const rOpts = _rasLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">(Sin rásters)</option>';
    const vOpts = _vecLayers().map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">(Sin puntos)</option>';
    const sel = (id, lbl, opts) => `<div class="space-y-1"><label class="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">${lbl}</label><select id="${id}" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 text-xs font-semibold outline-none">${opts}</select></div>`;
    const num = (id, lbl, val, min = 0, step = 'any') => `<div class="space-y-1"><label class="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">${lbl}</label><input id="${id}" type="number" value="${val}" min="${min}" step="${step}" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 text-xs font-bold outline-none"></div>`;

    if (tool === 'glcm_texture') return {
      title: 'Análisis de Textura (GLCM — Haralick)', subtitle: 'TEXTURA ESPACIAL · ENVI / SNAP', icon: 'texture',
      color: 'text-indigo-600', bg: 'bg-indigo-500/10', btn: 'Calcular Textura GLCM', btnColor: 'bg-indigo-600 hover:bg-indigo-700',
      desc: 'Calcula métricas de matriz de co-ocurrencia de niveles de gris (Entropía, Contraste, Homogeneidad, Disimilitud, Varianza).',
      html: () => `
        <div class="grid grid-cols-2 gap-2">
          ${sel('srGlcmMetric', 'Métrica Haralick', '<option value="entropy">Entropía (Entropy)</option><option value="contrast">Contraste (Contrast)</option><option value="homogeneity">Homogeneidad (IDM)</option><option value="dissimilarity">Disimilitud (Dissimilarity)</option><option value="variance">Varianza GLCM</option>')}
          ${sel('srGlcmWin', 'Ventana Móvil', '<option value="3" selected>3 × 3 px</option><option value="5">5 × 5 px</option><option value="7">7 × 7 px</option>')}
        </div>
        <div class="grid grid-cols-2 gap-2">
          ${sel('srGlcmLevels', 'Niveles de Cuantización', '<option value="16" selected>16 niveles</option><option value="32">32 niveles</option><option value="64">64 niveles</option>')}
          ${sel('srGlcmDir', 'Dirección', '<option value="omni">Omnidireccional (0°/45°/90°/135°)</option><option value="horiz">Horizontal (0°)</option><option value="vert">Vertical (90°)</option>')}
        </div>`
    };
    if (tool === 'custom_kernel') return {
      title: 'Filtro de Convolución Personalizada', subtitle: 'FRECUENCIA Y CONVOLUCIÓN N×N', icon: 'blur_linear',
      color: 'text-indigo-600', bg: 'bg-indigo-500/10', btn: 'Aplicar Convolución', btnColor: 'bg-indigo-600 hover:bg-indigo-700',
      desc: 'Edita la matriz de pesos 3×3 o 5×5 para aplicar filtros paso alto, paso bajo, Laplaciano, Gaussiano o direccionales.',
      html: () => `
        <div class="grid grid-cols-2 gap-2">
          ${sel('srKernPreset', 'Preset de Kernel', '<option value="sharpen">Paso Alto (Realce / Sharpen)</option><option value="lowpass">Paso Bajo (Suavizado Media)</option><option value="laplacian">Laplaciano 3×3 (Bordes)</option><option value="gaussian">Gaussiano 3×3</option><option value="sobel_x">Realce Direccional (Sobel X)</option><option value="laplacian5">Laplaciano 5×5</option>')}
          <div class="flex items-end pb-1.5"><label class="flex items-center gap-2 text-xs font-semibold cursor-pointer"><input type="checkbox" id="srKernNorm" checked class="accent-indigo-600"> Auto-normalizar por suma</label></div>
        </div>
        <div class="space-y-1">
          <label class="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Matriz de Pesos (filas separadas por Enter, valores por coma)</label>
          <textarea id="srKernMatrix" rows="4" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 text-xs font-mono font-bold">0,-1,0
-1,5,-1
0,-1,0</textarea>
        </div>`
    };
    if (tool === 'cva_change') return {
      title: 'Análisis de Vectores de Cambio (CVA)', subtitle: 'DETECCIÓN MULTIBANDA T1 vs T2', icon: 'swap_calls',
      color: 'text-emerald-600', bg: 'bg-emerald-500/10', btn: 'Calcular CVA', btnColor: 'bg-emerald-600 hover:bg-emerald-700',
      desc: 'Calcula magnitud euclidiana ||T2 - T1|| y dirección angular del cambio espectral usando múltiples bandas simultáneamente.',
      html: () => `
        ${sel('srCvaLayer2', 'Imagen Fecha 2 (T2)', rOpts)}
        <div class="grid grid-cols-2 gap-2">
          ${sel('srCvaOut', 'Salida CVA', '<option value="magnitude">Magnitud del Cambio ||ΔV||</option><option value="angle">Dirección / Ángulo (°)</option><option value="mask">Máscara de Cambio (> Umbral)</option>')}
          ${num('srCvaThr', 'Umbral de Cambio (si es máscara)', 25, 0, 1)}
        </div>`
    };
    if (tool === 'multidate_gapfill') return {
      title: 'Relleno de Nubes Multi-Fecha (Regresión)', subtitle: 'REPARACIÓN MULTITEMPORAL', icon: 'auto_fix_high',
      color: 'text-emerald-600', bg: 'bg-emerald-500/10', btn: 'Rellenar por Regresión', btnColor: 'bg-emerald-600 hover:bg-emerald-700',
      desc: 'Ajusta regresión lineal T2 = a·T1 + b sobre píxeles despejados y rellena huecos/nubes de T2 usando la escena limpia T1.',
      html: () => `
        ${sel('srMgfRefLayer', 'Imagen Limpia de Referencia (T1)', rOpts)}
        ${sel('srMgfGapType', 'Huecos a Rellenar en T2', '<option value="nan_zero">NoData (NaN) y Ceros (= 0)</option><option value="nan_only">Solo NoData (NaN)</option>')}`
    };
    if (tool === 'slic_obia') return {
      title: 'Segmentación por Superpíxeles (SLIC / OBIA)', subtitle: 'ANÁLISIS ORIENTADO A OBJETOS', icon: 'apps',
      color: 'text-emerald-600', bg: 'bg-emerald-500/10', btn: 'Segmentar Objetos', btnColor: 'bg-emerald-600 hover:bg-emerald-700',
      desc: 'Agrupa píxeles espectralmente homogéneos y espacialmente cercanos en superpíxeles/objetos para clasificación OBIA.',
      html: () => `
        <div class="grid grid-cols-3 gap-2">
          ${num('srSlicK', 'N° Superpíxeles K', 36, 4, 4)}
          ${num('srSlicComp', 'Compacidad (m)', 15, 1, 1)}
          ${num('srSlicIters', 'Iteraciones', 4, 1, 1)}
        </div>
        ${sel('srSlicOut', 'Visualización de Salida', '<option value="id">IDs de Objeto (Categórico)</option><option value="mean">Valor Medio por Objeto</option>')}`
    };
    if (tool === 'extract_multi_values') return {
      title: 'Extraer Valores Multi-Ráster a Puntos', subtitle: 'MUESTREO Y EXTRACCIÓN', icon: 'scatter_plot',
      color: 'text-teal-600', bg: 'bg-teal-500/10', btn: 'Extraer a Tabla de Puntos', btnColor: 'bg-teal-600 hover:bg-teal-700',
      desc: 'Extrae simultáneamente los valores de múltiples capas ráster hacia los atributos de una capa de puntos o genera muestreo aleatorio.',
      html: () => `
        <div class="grid grid-cols-2 gap-2">
          ${sel('srEmvMode', 'Origen de Puntos', '<option value="existing">Capa de Puntos Existente</option><option value="random">Generar Muestreo Aleatorio (N pts)</option>')}
          ${num('srEmvCount', 'N puntos (si es aleatorio)', 30, 5, 5)}
        </div>
        <div id="srEmvVecWrap">${sel('srEmvPointLayer', 'Capa Vectorial de Puntos', vOpts)}</div>
        <div class="space-y-1">
          <span class="text-[10px] font-bold uppercase text-zinc-500">Rásters a Extraer (${_rasLayers().length})</span>
          <div class="max-h-28 overflow-y-auto border border-zinc-200 rounded-xl p-2 bg-zinc-50 space-y-1">
            ${_rasLayers().map(l => `<label class="flex items-center gap-2 text-xs"><input type="checkbox" class="sr-emv-chk accent-teal-600" value="${l.id}" checked><span>${l.name}</span></label>`).join('')}
          </div>
        </div>`
    };
    if (tool === 'hypsometric_volume') return {
      title: 'Curva Hipsométrica y Cota–Área–Volumen', subtitle: 'EMBALSES E HIDRÁULICA DEM', icon: 'water_drop',
      color: 'text-sky-600', bg: 'bg-sky-500/10', btn: 'Calcular Curva y Volumen', btnColor: 'bg-sky-600 hover:bg-sky-700',
      desc: 'Calcula la curva hipsométrica y tabla Cota (m) vs. Área Inundada (ha) vs. Volumen Acumulado (m³) de un DEM.',
      html: () => `<div class="grid grid-cols-2 gap-2">${num('srHypSteps', 'Intervalos de Cota', 15, 5, 1)}${num('srHypCellM', 'Tamaño celda (m, 0 = auto)', 0, 0, 1)}</div>`
    };
    return null;
  }

  async function _executeAdvTool(tool, sourceLayer) {
    const gA = await window._extractRasterGrid(sourceLayer, 160);
    const w = gA.width, h = gA.height, n = w * h, b = gA.bounds;
    const midLat = (b[0][0] + b[1][0]) / 2;
    const cellX = (Math.abs(b[1][1] - b[0][1]) * 111320 * Math.max(0.1, Math.cos(midLat * Math.PI / 180))) / w;
    const cellY = (Math.abs(b[1][0] - b[0][0]) * 111320) / h;

    const emit = (name, vals, pal = 'viridis') => {
      const ren = window._renderGridToCanvas(vals, w, h, pal);
      window.addProcessedRasterLayer({
        name, canvas: ren.canvas || ren, bounds: b, bands: 1,
        gridData: { width: w, height: h, values: vals, bands: [vals] }
      });
    };

    if (tool === 'glcm_texture') {
      const metric = document.getElementById('srGlcmMetric')?.value || 'entropy';
      const win = Math.max(3, parseInt(document.getElementById('srGlcmWin')?.value || '3', 10) || 3);
      const levels = Math.max(8, parseInt(document.getElementById('srGlcmLevels')?.value || '16', 10) || 16);
      const dir = document.getElementById('srGlcmDir')?.value || 'omni';
      const r = Math.floor(win / 2);

      let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < n; i++) if (Number.isFinite(gA.values[i])) { if (gA.values[i] < mn) mn = gA.values[i]; if (gA.values[i] > mx) mx = gA.values[i]; }
      const sp = Math.max(1e-9, mx - mn);
      const qArr = new Uint8Array(n);
      for (let i = 0; i < n; i++) qArr[i] = Number.isFinite(gA.values[i]) ? Math.min(levels - 1, Math.floor(((gA.values[i] - mn) / sp) * (levels - 1))) : 0;

      const shifts = dir === 'horiz' ? [[1, 0]] : (dir === 'vert' ? [[0, 1]] : [[1, 0], [0, 1], [1, 1], [-1, 1]]);
      const out = new Float32Array(n);
      const glcm = new Float32Array(levels * levels);

      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!Number.isFinite(gA.values[y * w + x])) { out[y * w + x] = NaN; continue; }
        glcm.fill(0);
        let pairs = 0;
        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
          const ny = y + dy, nx = x + dx;
          if (ny < 0 || ny >= h || nx < 0 || nx >= w) continue;
          const q1 = qArr[ny * w + nx];
          for (const [sx, sy] of shifts) {
            const py = ny + sy, px = nx + sx;
            if (py < Math.max(0, y - r) || py > Math.min(h - 1, y + r) || px < Math.max(0, x - r) || px > Math.min(w - 1, x + r)) continue;
            const q2 = qArr[py * w + px];
            glcm[q1 * levels + q2] += 1;
            glcm[q2 * levels + q1] += 1;
            pairs += 2;
          }
        }
        if (pairs === 0) continue;
        let val = 0, meanI = 0;
        if (metric === 'variance') {
          for (let i = 0; i < levels; i++) {
            let rowSum = 0;
            for (let j = 0; j < levels; j++) rowSum += glcm[i * levels + j] / pairs;
            meanI += i * rowSum;
          }
        }
        for (let i = 0; i < levels; i++) for (let j = 0; j < levels; j++) {
          const p = glcm[i * levels + j] / pairs;
          if (p <= 0) continue;
          if (metric === 'entropy') val -= p * Math.log2(p);
          else if (metric === 'contrast') val += p * (i - j) * (i - j);
          else if (metric === 'homogeneity') val += p / (1 + Math.abs(i - j));
          else if (metric === 'dissimilarity') val += p * Math.abs(i - j);
          else val += p * (i - meanI) * (i - meanI);
        }
        out[y * w + x] = val;
      }
      emit(`GLCM_${metric}_${win}x${win}_${sourceLayer.name}`, out, 'viridis');

    } else if (tool === 'custom_kernel') {
      const raw = (document.getElementById('srKernMatrix')?.value || '0,-1,0\n-1,5,-1\n0,-1,0').trim();
      const normSum = !!document.getElementById('srKernNorm')?.checked;
      const rows = raw.split(/\r?\n/).map(r => r.split(/[,\s]+/).map(Number).filter(Number.isFinite)).filter(r => r.length > 0);
      const kh = rows.length, kw = rows[0]?.length || 0;
      if (kh < 3 || kw < 3 || kh % 2 === 0 || kw % 2 === 0) throw new Error('El kernel debe ser una matriz impar (3×3 o 5×5).');
      let kSum = 0;
      rows.forEach(r => r.forEach(v => kSum += v));
      const div = (normSum && Math.abs(kSum) > 1e-6) ? kSum : 1;
      const ry = Math.floor(kh / 2), rx = Math.floor(kw / 2);
      const out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!Number.isFinite(gA.values[y * w + x])) { out[y * w + x] = NaN; continue; }
        let acc = 0;
        for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
          const ny = Math.max(0, Math.min(h - 1, y + dy)), nx = Math.max(0, Math.min(w - 1, x + dx));
          const v = gA.values[ny * w + nx];
          acc += (Number.isFinite(v) ? v : 0) * (rows[dy + ry][dx + rx] || 0);
        }
        out[y * w + x] = acc / div;
      }
      emit(`Kernel_${kw}x${kh}_${sourceLayer.name}`, out, 'viridis');

    } else if (tool === 'cva_change') {
      const l2 = _rasLayers().find(l => String(l.id) === String(document.getElementById('srCvaLayer2')?.value)) || sourceLayer;
      const outMode = document.getElementById('srCvaOut')?.value || 'magnitude';
      const thr = parseFloat(document.getElementById('srCvaThr')?.value) || 25;
      const g2 = await window._extractRasterGrid(l2, Math.max(w, h));
      const nB = Math.min(gA.bands.length, g2.bands.length);
      const out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const i2 = Math.min(g2.height - 1, Math.floor((y / h) * g2.height)) * g2.width + Math.min(g2.width - 1, Math.floor((x / w) * g2.width));
        let sumSq = 0;
        const diffs = [];
        for (let bi = 0; bi < nB; bi++) {
          const d = (g2.bands[bi][i2] ?? 0) - (gA.bands[bi][i] ?? 0);
          diffs.push(d); sumSq += d * d;
        }
        const mag = Math.sqrt(sumSq);
        if (outMode === 'angle') {
          const d0 = diffs[0] || 0, d1 = diffs[1] ?? d0;
          out[i] = (Math.atan2(d1, d0) * 180) / Math.PI;
        } else if (outMode === 'mask') {
          out[i] = mag >= thr ? 1 : 0;
        } else out[i] = mag;
      }
      emit(`CVA_${outMode}_${sourceLayer.name}`, out, outMode === 'mask' ? 'categorical' : 'diverging');

    } else if (tool === 'multidate_gapfill') {
      const refL = _rasLayers().find(l => String(l.id) === String(document.getElementById('srMgfRefLayer')?.value)) || sourceLayer;
      const gapType = document.getElementById('srMgfGapType')?.value || 'nan_zero';
      const gRef = await window._extractRasterGrid(refL, Math.max(w, h));
      const isGap = (v) => !Number.isFinite(v) || (gapType === 'nan_zero' && v === 0);
      let sX = 0, sY = 0, sXX = 0, sXY = 0, cnt = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const iR = Math.min(gRef.height - 1, Math.floor((y / h) * gRef.height)) * gRef.width + Math.min(gRef.width - 1, Math.floor((x / w) * gRef.width));
        const vT2 = gA.values[i], vT1 = gRef.values[iR];
        if (!isGap(vT2) && Number.isFinite(vT1)) { sX += vT1; sY += vT2; sXX += vT1 * vT1; sXY += vT1 * vT2; cnt++; }
      }
      const slope = cnt > 2 ? (cnt * sXY - sX * sY) / Math.max(1e-9, cnt * sXX - sX * sX) : 1;
      const intercept = cnt > 2 ? (sY - slope * sX) / cnt : 0;
      const out = new Float32Array(gA.values);
      let filled = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!isGap(out[i])) continue;
        const iR = Math.min(gRef.height - 1, Math.floor((y / h) * gRef.height)) * gRef.width + Math.min(gRef.width - 1, Math.floor((x / w) * gRef.width));
        if (Number.isFinite(gRef.values[iR])) { out[i] = slope * gRef.values[iR] + intercept; filled++; }
      }
      emit(`RegGapFill_${sourceLayer.name}`, out, 'viridis');
      _toast(`Regresión T2 = ${slope.toFixed(3)}·T1 + ${intercept.toFixed(2)} (${filled} px rellenados)`, 'success');

    } else if (tool === 'slic_obia') {
      const K = Math.max(4, Math.min(200, parseInt(document.getElementById('srSlicK')?.value || '36', 10) || 36));
      const m = Math.max(1, parseFloat(document.getElementById('srSlicComp')?.value) || 15);
      const iters = Math.max(1, Math.min(10, parseInt(document.getElementById('srSlicIters')?.value || '4', 10) || 4));
      const outMode = document.getElementById('srSlicOut')?.value || 'id';
      const S = Math.max(2, Math.sqrt(n / K));
      const seeds = [];
      for (let y = Math.floor(S / 2); y < h; y += Math.max(2, Math.round(S))) {
        for (let x = Math.floor(S / 2); x < w; x += Math.max(2, Math.round(S))) {
          seeds.push({ x, y, v: gA.values[y * w + x] || 0 });
        }
      }
      const labels = new Int32Array(n).fill(0);
      const dists = new Float32Array(n);
      for (let it = 0; it < iters; it++) {
        dists.fill(Infinity);
        seeds.forEach((sd, sIdx) => {
          const y0 = Math.max(0, Math.floor(sd.y - S)), y1 = Math.min(h - 1, Math.ceil(sd.y + S));
          const x0 = Math.max(0, Math.floor(sd.x - S)), x1 = Math.min(w - 1, Math.ceil(sd.x + S));
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const i = y * w + x;
            const dc = Math.abs((gA.values[i] || 0) - sd.v);
            const ds = Math.hypot(x - sd.x, y - sd.y);
            const D = Math.sqrt(dc * dc + ((ds / S) * m) ** 2);
            if (D < dists[i]) { dists[i] = D; labels[i] = sIdx + 1; }
          }
        });
        const sums = seeds.map(() => ({ sx: 0, sy: 0, sv: 0, c: 0 }));
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const lb = labels[y * w + x] - 1;
          if (lb >= 0) { sums[lb].sx += x; sums[lb].sy += y; sums[lb].sv += (gA.values[y * w + x] || 0); sums[lb].c++; }
        }
        seeds.forEach((sd, idx) => { if (sums[idx].c > 0) { sd.x = sums[idx].sx / sums[idx].c; sd.y = sums[idx].sy / sums[idx].c; sd.v = sums[idx].sv / sums[idx].c; } });
      }
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = outMode === 'mean' ? (seeds[Math.max(0, labels[i] - 1)]?.v || 0) : labels[i];
      emit(`SLIC_OBIA_K${seeds.length}_${sourceLayer.name}`, out, outMode === 'mean' ? 'viridis' : 'categorical');

    } else if (tool === 'extract_multi_values') {
      const mode = document.getElementById('srEmvMode')?.value || 'existing';
      const cnt = Math.max(5, parseInt(document.getElementById('srEmvCount')?.value || '30', 10) || 30);
      const rIds = Array.from(document.querySelectorAll('.sr-emv-chk:checked')).map(c => c.value);
      const rLyrs = rIds.map(id => _rasLayers().find(l => String(l.id) === String(id))).filter(Boolean);
      if (!rLyrs.length) throw new Error('Selecciona al menos un ráster para extraer.');

      let ptLayer = mode === 'existing' ? _vecLayers().find(l => String(l.id) === String(document.getElementById('srEmvPointLayer')?.value)) : null;
      let feats;
      if (ptLayer?.geoJson?.features?.length) {
        feats = ptLayer.geoJson.features;
      } else {
        feats = Array.from({ length: cnt }, (_, idx) => {
          const lat = b[0][0] + Math.random() * (b[1][0] - b[0][0]);
          const lng = b[0][1] + Math.random() * (b[1][1] - b[0][1]);
          return turf.point([lng, lat], { punto_id: idx + 1 });
        });
      }
      const grids = await Promise.all(rLyrs.map(async rl => ({ name: rl.name.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 14), g: await window._extractRasterGrid(rl, 160) })));
      feats.forEach(f => {
        const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
        f.properties = f.properties || {};
        grids.forEach(({ name, g }) => {
          const gb = g.bounds, fx = (c[0] - gb[0][1]) / Math.max(1e-9, gb[1][1] - gb[0][1]), fy = (gb[1][0] - c[1]) / Math.max(1e-9, gb[1][0] - gb[0][0]);
          if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) {
            const gx = Math.min(g.width - 1, Math.max(0, Math.floor(fx * g.width))), gy = Math.min(g.height - 1, Math.max(0, Math.floor(fy * g.height)));
            const v = g.values[gy * g.width + gx];
            f.properties[name] = Number.isFinite(v) ? Number(v.toFixed(3)) : null;
          }
        });
      });
      if (!ptLayer && typeof window.addVectorLayer === 'function') {
        await window.addVectorLayer(turf.featureCollection(feats), `Muestreo_MultiRaster_${feats.length}`, { color: '#0d9488' });
      }
      window._lastExtractMultiValues = { count: feats.length, rasters: grids.length, sample: feats[0]?.properties };
      _toast(`Valores de ${grids.length} ráster(s) extraídos en ${feats.length} punto(s)`, 'success');

    } else if (tool === 'hypsometric_volume') {
      const steps = Math.max(5, Math.min(50, parseInt(document.getElementById('srHypSteps')?.value || '15', 10) || 15));
      const customCell = parseFloat(document.getElementById('srHypCellM')?.value) || 0;
      const pxAreaM2 = customCell > 0 ? (customCell * customCell) : (cellX * cellY);
      let mn = Infinity, mx = -Infinity, validN = 0;
      for (let i = 0; i < n; i++) if (Number.isFinite(gA.values[i])) { if (gA.values[i] < mn) mn = gA.values[i]; if (gA.values[i] > mx) mx = gA.values[i]; validN++; }
      const sp = Math.max(1e-6, mx - mn);
      const rows = [];
      for (let s = 0; s <= steps; s++) {
        const elev = mn + (s / steps) * sp;
        let areaM2 = 0, volM3 = 0;
        for (let i = 0; i < n; i++) {
          const z = gA.values[i];
          if (Number.isFinite(z) && z <= elev) { areaM2 += pxAreaM2; volM3 += (elev - z) * pxAreaM2; }
        }
        rows.push([elev.toFixed(2), (areaM2 / 10000).toFixed(3), ((areaM2 / Math.max(1, validN * pxAreaM2)) * 100).toFixed(1) + '%', Math.round(volM3).toLocaleString()]);
      }
      window._lastHypsometricRows = rows;
      if (typeof window.showRasterResultTableModal === 'function') {
        window.showRasterResultTableModal({
          title: 'Curva Hipsométrica y Cota–Área–Volumen',
          subtitle: `${sourceLayer.name} · Cota ${mn.toFixed(1)} m a ${mx.toFixed(1)} m`,
          headers: ['Cota (m)', 'Área Inundada (ha)', '% Cuenca', 'Volumen Acumulado (m³)'],
          rows,
          csvName: `curva_hipsometrica_${sourceLayer.name}.csv`
        });
      }
    }
    window.logProProcess?.(`Raster: ${tool}`, { layer: sourceLayer.name }, sourceLayer.name);
    window.closeRasterToolModal?.();
  }

  // Hook cleanly into openRasterToolModal and _runArcgisRasterEngine
  window.addEventListener('DOMContentLoaded', () => {
    const origOpen = window.openRasterToolModal;
    const origRun = window._runArcgisRasterEngine;
    if (typeof origOpen === 'function') {
      window.openRasterToolModal = function (tool) {
        if (_ADV_TOOLS.has(tool)) {
          window._currentRasterTool = tool;
          const modal = document.getElementById('singleRasterModal');
          const sel = document.getElementById('singleRasterLayerSelect');
          const dynParams = document.getElementById('singleRasterDynamicParams');
          const titleEl = document.getElementById('singleRasterModalTitle');
          const subEl = document.getElementById('singleRasterModalSubtitle');
          const iconEl = document.getElementById('singleRasterModalIcon');
          const descEl = document.getElementById('singleRasterModalDesc');
          const execBtn = document.getElementById('singleRasterExecuteBtn');
          const iconBg = document.getElementById('singleRasterModalIconBg');
          const rLyrs = _rasLayers();
          if (sel) sel.innerHTML = rLyrs.map(l => `<option value="${l.id}">${l.name}</option>`).join('') || '<option value="">(Demo automático)</option>';
          const cfg = _buildToolConfig(tool);
          if (cfg && modal && dynParams) {
            if (titleEl) titleEl.textContent = cfg.title;
            if (subEl) subEl.textContent = cfg.subtitle;
            if (iconEl) iconEl.textContent = cfg.icon;
            if (descEl) descEl.textContent = cfg.desc;
            if (execBtn) {
              execBtn.innerHTML = `<span class="material-symbols-outlined text-sm">play_arrow</span> ${cfg.btn}`;
              execBtn.className = `px-5 py-2.5 ${cfg.btnColor} text-white text-xs font-bold rounded-xl transition-all shadow-sm flex items-center gap-2`;
            }
            if (iconBg) iconBg.className = `w-10 h-10 rounded-xl ${cfg.bg} flex items-center justify-center ${cfg.color} shadow-2xs`;
            dynParams.innerHTML = cfg.html();
            document.getElementById('singleRasterNotice')?.classList.add('hidden');
            if (tool === 'custom_kernel') {
              document.getElementById('srKernPreset')?.addEventListener('change', (e) => window.onCustomKernelPresetChange(e.target.value));
            }
            if (tool === 'extract_multi_values') {
              const em = document.getElementById('srEmvMode');
              em?.addEventListener('change', () => document.getElementById('srEmvVecWrap')?.classList.toggle('hidden', em.value !== 'existing'));
            }
            // Ensure _arcgisRasterToolsSet & _currentRasterTool accept it
            window._advCurrentTool = tool;
            modal.style.display = 'flex';
            return;
          }
        }
        window._advCurrentTool = null;
        return origOpen.apply(this, arguments);
      };
    }

    const origExec = window.executeRasterToolModal;
    if (typeof origExec === 'function') {
      window.executeRasterToolModal = async function () {
        if (window._advCurrentTool && _ADV_TOOLS.has(window._advCurrentTool)) {
          const tool = window._advCurrentTool;
          const lid = document.getElementById('singleRasterLayerSelect')?.value;
          const src = _rasLayers().find(l => String(l.id) === String(lid)) || _rasLayers()[0];
          if (!src) { _toast('Carga una capa ráster primero', 'warning'); return; }
          try {
            await _executeAdvTool(tool, src);
          } catch (e) {
            _toast(`Error: ${e.message}`, 'error');
          } finally {
            window._advCurrentTool = null;
          }
          return;
        }
        return origExec.apply(this, arguments);
      };
    }
    window._executeAdvRasterToolDirect = _executeAdvTool;
  });
})();
