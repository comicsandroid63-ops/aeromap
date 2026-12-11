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
    'slic_obia', 'extract_multi_values', 'hypsometric_volume',
    'lulc_transition', 'landscape_fragstats', 'tree_detection_itd', 'uav_agri_indices',
    'geomorphons', 'flow_dinf', 'least_cost_corridor', 'sar_log_ratio',
    'destripe_filter', 'mnf_denoise', 'band_scatterplot_2d',
    'shalstab_fs', 'habitat_niche', 'sam_spectral', 'sky_view_factor', 'multi_viewshed'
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
    if (tool === 'lulc_transition') return {
      title: 'Matriz de Transición de Coberturas (T1 → T2)', subtitle: 'CAMBIO DE USO DEL SUELO', icon: 'compare_arrows',
      color: 'text-emerald-600', bg: 'bg-emerald-500/10', btn: 'Calcular Transiciones', btnColor: 'bg-emerald-600 hover:bg-emerald-700',
      desc: 'Cruza dos rásters clasificados (T1 y T2) y genera el mapa de transiciones + tabla exacta en ha, km² y %.',
      html: () => `${sel('srTransL2', 'Clasificación Fecha 2 (T2)', rOpts)}<div class="space-y-1"><label class="text-[10px] font-bold text-zinc-500 uppercase tracking-widest">Nombres de Clases (opcional, coma)</label><input id="srTransNames" type="text" placeholder="ej. Bosque, Pasto, Urbano" class="w-full bg-zinc-50 border border-zinc-200 rounded-xl p-2 text-xs font-bold"></div>`
    };
    if (tool === 'landscape_fragstats') return {
      title: 'Métricas de Paisaje (FRAGSTATS)', subtitle: 'ECOLOGÍA DEL PAISAJE', icon: 'forest',
      color: 'text-emerald-600', bg: 'bg-emerald-500/10', btn: 'Calcular Métricas', btnColor: 'bg-emerald-600 hover:bg-emerald-700',
      desc: 'Calcula Índice de Diversidad de Shannon (H\'), Simpson, Dominancia, Densidad de Borde (m/ha) y Cohesión de parches.',
      html: () => sel('srFragConn', 'Conectividad de Parches', '<option value="8">8 vecinos</option><option value="4">4 vecinos</option>')
    };
    if (tool === 'tree_detection_itd') return {
      title: 'Detección de Árboles y Copas (ITD sobre CHM)', subtitle: 'SILVICULTURA Y DRON', icon: 'park',
      color: 'text-lime-600', bg: 'bg-lime-500/10', btn: 'Detectar Árboles', btnColor: 'bg-lime-600 hover:bg-lime-700',
      desc: 'Detecta máximos locales en el CHM y segmenta copas individuales para obtener conteo, altura y área de copa en vector.',
      html: () => `<div class="grid grid-cols-2 gap-2">${num('srItdMinH', 'Altura mín. árbol (m)', 2.0, 0.2, 0.5)}${num('srItdWin', 'Radio búsqueda copa (px)', 2, 1, 1)}</div>`
    };
    if (tool === 'uav_agri_indices') return {
      title: 'Índices de Dron RGB y Agricultura', subtitle: 'DRON UAV · AGRICULTURA PRECISIÓN', icon: 'agriculture',
      color: 'text-lime-600', bg: 'bg-lime-500/10', btn: 'Calcular Índice UAV', btnColor: 'bg-lime-600 hover:bg-lime-700',
      desc: 'Calcula índices específicos para dron RGB (VARI, GLI, ExG sin NIR) y multiespectrales agrícolas (GNDVI, OSAVI, MCARI).',
      html: () => sel('srUavIdx', 'Índice Agrícola / Dron', '<option value="VARI">VARI · Visible Atmospherically Resistant (Solo RGB)</option><option value="GLI">GLI · Green Leaf Index (Solo RGB)</option><option value="EXG">ExG · Excess Green (2G - R - B, Solo RGB)</option><option value="GNDVI">GNDVI · Green NDVI (NIR - G)/(NIR + G)</option><option value="OSAVI">OSAVI · Optimized Soil Adjusted (L=0.16)</option><option value="MCARI">MCARI · Chlorophyll Absorption Ratio</option>')
    };
    if (tool === 'geomorphons') return {
      title: 'Clasificación de Geoformas (Geomorphons)', subtitle: 'GEOMORFOLOGÍA DEM · SAGA/GRASS', icon: 'terrain',
      color: 'text-amber-600', bg: 'bg-amber-500/10', btn: 'Clasificar Geoformas', btnColor: 'bg-amber-600 hover:bg-amber-700',
      desc: 'Clasifica el DEM en 10 geoformas del terreno (llanura, cima, cresta, hombro, espolón, ladera, concavidad, pie, valle, depresión).',
      html: () => `<div class="grid grid-cols-2 gap-2">${num('srGeoLook', 'Radio de búsqueda (px)', 5, 2, 1)}${num('srGeoFlat', 'Umbral de planicie (°)', 1.5, 0.1, 0.5)}</div>`
    };
    if (tool === 'flow_dinf') return {
      title: 'Flujo Multidireccional (D-Infinity)', subtitle: 'HIDROLOGÍA AVANZADA', icon: 'call_split',
      color: 'text-sky-600', bg: 'bg-sky-500/10', btn: 'Calcular Flujo D∞', btnColor: 'bg-sky-600 hover:bg-sky-700',
      desc: 'Calcula dirección de flujo continua (0–360°) y acumulación multidireccional D-Infinity sobre facetas triangulares.',
      html: () => sel('srDinfOut', 'Salida D∞', '<option value="acc">Acumulación Multidireccional (Log)</option><option value="dir">Ángulo de Flujo Continuo (0–360°)</option>')
    };
    if (tool === 'least_cost_corridor') return {
      title: 'Corredor de Mínimo Costo', subtitle: 'CONECTIVIDAD Y TRAZADO', icon: 'route',
      color: 'text-amber-600', bg: 'bg-amber-500/10', btn: 'Generar Corredor', btnColor: 'bg-amber-600 hover:bg-amber-700',
      desc: 'Suma dos superficies de costo acumulado (Costo A + Costo B) para delimitar franjas óptimas de corredores ecológicos o vías.',
      html: () => `${sel('srLccLayerB', 'Segunda Superficie de Costo (B)', rOpts)}${num('srLccPct', 'Franja óptima (% sobre mínimo, 0=continuo)', 15, 0, 5)}`
    };
    if (tool === 'sar_log_ratio') return {
      title: 'Cambio SAR Log-Ratio (10·log10(T2/T1))', subtitle: 'RADAR SENTINEL-1 MULTITEMPORAL', icon: 'radar',
      color: 'text-purple-600', bg: 'bg-purple-500/10', btn: 'Detectar Cambio SAR', btnColor: 'bg-purple-600 hover:bg-purple-700',
      desc: 'Detecta inundaciones o deforestación bajo nubes calculando el cociente logarítmico en dB entre dos escenas Sentinel-1.',
      html: () => `${sel('srSarLrLayer2', 'Escena SAR Fecha 2 (T2)', rOpts)}<div class="grid grid-cols-2 gap-2">${sel('srSarLrOut', 'Salida', '<option value="db">Log-Ratio (dB)</option><option value="mask">Máscara de Cambio (> |Umbral| dB)</option>')}${num('srSarLrThr', 'Umbral cambio (dB)', 3.0, 0.5, 0.5)}</div>`
    };
    if (tool === 'destripe_filter') return {
      title: 'Eliminación de Rayado (Destriping)', subtitle: 'CORRECCIÓN RADIOMÉTRICA', icon: 'view_week',
      color: 'text-indigo-600', bg: 'bg-indigo-500/10', btn: 'Eliminar Rayado', btnColor: 'bg-indigo-600 hover:bg-indigo-700',
      desc: 'Corrige rayado periódico horizontal o vertical igualando media y desviación estándar de cada línea al promedio global.',
      html: () => sel('srDestripeDir', 'Orientación del Rayado', '<option value="rows">Horizontal (Por filas)</option><option value="cols">Vertical (Por columnas)</option>')
    };
    if (tool === 'mnf_denoise') return {
      title: 'MNF (Minimum Noise Fraction)', subtitle: 'REDUCCIÓN DE RUIDO MULTIBANDA', icon: 'graphic_eq',
      color: 'text-indigo-600', bg: 'bg-indigo-500/10', btn: 'Calcular MNF1', btnColor: 'bg-indigo-600 hover:bg-indigo-700',
      desc: 'Separa señal espectral y ruido estimando la varianza del ruido por diferencias espaciales locales.',
      html: () => sel('srMnfOut', 'Componente a Extraer', '<option value="mnf1">MNF 1 (Máxima Señal / Ruido)</option><option value="snr">Mapa de Relación Señal/Ruido (SNR)</option>')
    };
    if (tool === 'band_scatterplot_2d') return {
      title: 'Gráfico de Dispersión Espectral 2D', subtitle: 'ESPACIO ESPECTRAL · BANDA X vs Y', icon: 'bubble_chart',
      color: 'text-teal-600', bg: 'bg-teal-500/10', btn: 'Generar Scatterplot 2D', btnColor: 'bg-teal-600 hover:bg-teal-700',
      desc: 'Grafica Banda X vs. Banda Y (ej. Rojo vs. NIR) para inspeccionar línea del suelo, nubes, agua y vegetación.',
      html: () => `<div class="grid grid-cols-2 gap-2">${num('srScatBx', 'Banda X (1..N)', 1, 1, 1)}${num('srScatBy', 'Banda Y (1..N)', 4, 1, 1)}</div>`
    };
    if (tool === 'shalstab_fs') return {
      title: 'Modelo Físico SHALSTAB / Factor de Seguridad (FS)', subtitle: 'GEOTECNIA · REMOCIÓN EN MASA', icon: 'landslide',
      color: 'text-rose-600', bg: 'bg-rose-500/10', btn: 'Calcular Susceptibilidad', btnColor: 'bg-rose-600 hover:bg-rose-700',
      desc: 'Modelo físico de talud infinito (SHALSTAB) combinando DEM, pendiente, flujo acumulado, cohesión, fricción y saturación.',
      html: () => `
        <div class="grid grid-cols-3 gap-2">${num('srShalCoh', 'Cohesión c (kPa)', 5, 0, 0.5)}${num('srShalPhi', 'Fricción φ (°)', 30, 5, 1)}${num('srShalGamma', 'Peso γs (kN/m³)', 18, 10, 0.5)}</div>
        <div class="grid grid-cols-3 gap-2">${num('srShalDepth', 'Profundidad z (m)', 1.5, 0.2, 0.1)}${num('srShalQT', 'Ratio q/T (1/m)', 0.002, 0.0001, 0.0005)}${sel('srShalOut', 'Salida', '<option value="fs">Factor de Seguridad (FS)</option><option value="unstable">Inestabilidad (FS < 1.0)</option>')}</div>`
    };
    if (tool === 'habitat_niche') return {
      title: 'Modelamiento de Idoneidad de Hábitat (Nicho)', subtitle: 'ECOLOGÍA · BIOCLIM / MAXENT', icon: 'eco',
      color: 'text-emerald-600', bg: 'bg-emerald-500/10', btn: 'Modelar Hábitat (0–1)', btnColor: 'bg-emerald-600 hover:bg-emerald-700',
      desc: 'Cruza puntos de presencia de una especie/cultivo con múltiples variables ráster para predecir probabilidad de idoneidad (0–1).',
      html: () => `
        <div class="grid grid-cols-2 gap-2">${sel('srHabPoints', 'Puntos de Presencia', vOpts)}${sel('srHabMethod', 'Modelo', '<option value="gauss">Gaussiano / Distancia Ambiental (0–1)</option><option value="bioclim">Envolvente Bioclimática</option>')}</div>
        <div class="space-y-1"><span class="text-[10px] font-bold uppercase text-zinc-500">Variables Ambientales Ráster</span>
          <div class="max-h-24 overflow-y-auto border rounded-xl p-2 bg-zinc-50 space-y-1">${_rasLayers().map(l => `<label class="flex items-center gap-2 text-xs"><input type="checkbox" class="sr-hab-chk accent-emerald-600" value="${l.id}" checked><span>${l.name}</span></label>`).join('')}</div>
        </div>`
    };
    if (tool === 'sam_spectral') return {
      title: 'Spectral Angle Mapper (SAM)', subtitle: 'CLASIFICACIÓN HIPERESPECTRAL', icon: 'architecture',
      color: 'text-indigo-600', bg: 'bg-indigo-500/10', btn: 'Clasificar por Ángulo (SAM)', btnColor: 'bg-indigo-600 hover:bg-indigo-700',
      desc: 'Clasifica cada píxel multibanda por el ángulo espectral θ (radianes) respecto a firmas de referencia (ROIs).',
      html: () => `${sel('srSamRoiLayer', 'Capa ROI con Firmas Puras', vOpts)}<div class="grid grid-cols-2 gap-2">${num('srSamMaxAngle', 'Ángulo Máx. (rad)', 0.45, 0.05, 0.05)}${sel('srSamOut', 'Salida SAM', '<option value="class">Clase más cercana</option><option value="angle">Ángulo mínimo θ (rad)</option>')}</div>`
    };
    if (tool === 'sky_view_factor') return {
      title: 'Sky View Factor (SVF — Visión del Cielo)', subtitle: 'CLIMA URBANO Y RADIACIÓN', icon: 'wb_twilight',
      color: 'text-amber-600', bg: 'bg-amber-500/10', btn: 'Calcular SVF (0–1)', btnColor: 'bg-amber-600 hover:bg-amber-700',
      desc: 'Calcula qué fracción del hemisferio celeste (0–1) es visible desde cada celda del DSM/DEM urbano o montañoso.',
      html: () => `<div class="grid grid-cols-2 gap-2">${num('srSvfRad', 'Radio búsqueda (px)', 6, 2, 1)}${sel('srSvfDirs', 'Direcciones Acimutales', '<option value="8">8 direcciones</option><option value="16" selected>16 direcciones</option>')}</div>`
    };
    if (tool === 'multi_viewshed') return {
      title: 'Cobertura Multi-Observador (Antenas / Torres)', subtitle: 'TELECOMUNICACIONES Y VISIBILIDAD', icon: 'cell_tower',
      color: 'text-cyan-600', bg: 'bg-cyan-500/10', btn: 'Calcular Cobertura', btnColor: 'bg-cyan-600 hover:bg-cyan-700',
      desc: 'Evalúa simultáneamente N torres/cámaras con altura de mástil configurable y calcula cuántas cubren cada píxel del DEM.',
      html: () => `${sel('srMvPoints', 'Capa de Torres / Observadores', vOpts)}<div class="grid grid-cols-3 gap-2">${num('srMvHeight', 'Altura mástil (m)', 15, 0, 1)}${num('srMvRange', 'Alcance máx (m, 0=todo)', 0, 0, 100)}${sel('srMvOut', 'Salida', '<option value="count">N° Torres Visibles</option><option value="bin">Cobertura (≥1 torre)</option>')}</div>`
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

    } else if (tool === 'lulc_transition') {
      const l2 = _rasLayers().find(l => String(l.id) === String(document.getElementById('srTransL2')?.value)) || sourceLayer;
      const names = (document.getElementById('srTransNames')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
      const g2 = await window._extractRasterGrid(l2, Math.max(w, h));
      const pxHa = (cellX * cellY) / 10000;
      const transMap = new Map();
      const out = new Float32Array(n);
      let validN = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const i2 = Math.min(g2.height - 1, Math.floor((y / h) * g2.height)) * g2.width + Math.min(g2.width - 1, Math.floor((x / w) * g2.width));
        const c1 = gA.values[i], c2 = g2.values[i2];
        if (!Number.isFinite(c1) || !Number.isFinite(c2)) { out[i] = NaN; continue; }
        const k1 = Math.round(c1), k2 = Math.round(c2);
        const code = k1 * 100 + k2;
        out[i] = code;
        transMap.set(code, (transMap.get(code) || 0) + 1);
        validN++;
      }
      emit(`Transicion_${sourceLayer.name}_a_${l2.name}`, out, 'categorical');
      const rows = Array.from(transMap.entries()).sort((a, b) => b[1] - a[1]).map(([code, cnt]) => {
        const k1 = Math.floor(code / 100), k2 = code % 100;
        const l1n = names[k1 - 1] || `Clase ${k1}`, l2n = names[k2 - 1] || `Clase ${k2}`;
        const ha = cnt * pxHa;
        return [l1n, l2n, cnt, ha.toFixed(2), (ha / 100).toFixed(4), ((cnt / Math.max(1, validN)) * 100).toFixed(1) + '%'];
      });
      window._lastLulcTransitions = rows;
      window.showRasterResultTableModal?.({
        title: 'Matriz de Transición de Coberturas (T1 → T2)',
        subtitle: `${sourceLayer.name} → ${l2.name}`,
        headers: ['Desde (T1)', 'Hacia (T2)', 'Píxeles', 'Área (ha)', 'Área (km²)', '%'],
        rows, csvName: `transicion_${sourceLayer.name}.csv`
      });

    } else if (tool === 'landscape_fragstats') {
      const conn8 = (document.getElementById('srFragConn')?.value || '8') === '8';
      const clsCounts = new Map();
      let validN = 0, edgePx = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const v = gA.values[y * w + x]; if (!Number.isFinite(v)) continue;
        const c = Math.round(v);
        clsCounts.set(c, (clsCounts.get(c) || 0) + 1); validN++;
        if (x + 1 < w && Number.isFinite(gA.values[y * w + x + 1]) && Math.round(gA.values[y * w + x + 1]) !== c) edgePx++;
        if (y + 1 < h && Number.isFinite(gA.values[(y + 1) * w + x]) && Math.round(gA.values[(y + 1) * w + x]) !== c) edgePx++;
      }
      const vis = new Uint8Array(n);
      let patchCount = 0;
      const dxs = conn8 ? [1, 1, 0, -1, -1, -1, 0, 1] : [1, 0, -1, 0];
      const dys = conn8 ? [0, 1, 1, 1, 0, -1, -1, -1] : [0, 1, 0, -1];
      for (let i = 0; i < n; i++) {
        if (vis[i] || !Number.isFinite(gA.values[i])) continue;
        patchCount++; vis[i] = 1;
        const c0 = Math.round(gA.values[i]), q = [i];
        for (let hd = 0; hd < q.length; hd++) {
          const cur = q[hd], cy = Math.floor(cur / w), cx = cur % w;
          for (let d = 0; d < dxs.length; d++) {
            const nx = cx + dxs[d], ny = cy + dys[d];
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const ni = ny * w + nx;
            if (!vis[ni] && Number.isFinite(gA.values[ni]) && Math.round(gA.values[ni]) === c0) { vis[ni] = 1; q.push(ni); }
          }
        }
      }
      let shannon = 0, simpsonSum = 0;
      clsCounts.forEach(cnt => { const p = cnt / Math.max(1, validN); shannon -= p * Math.log(p); simpsonSum += p * p; });
      const S = clsCounts.size;
      const dominance = S > 1 ? (Math.log(S) - shannon) : 0;
      const simpson = 1 - simpsonSum;
      const totalHa = (validN * cellX * cellY) / 10000;
      const edgeDensity = (edgePx * ((cellX + cellY) / 2)) / Math.max(1e-6, totalHa);
      const rows = [
        ['Clases (Richness)', S],
        ['Número de Parches (NP)', patchCount],
        ['Diversidad de Shannon (H\')', shannon.toFixed(4)],
        ['Diversidad de Simpson (1 - D)', simpson.toFixed(4)],
        ['Dominancia', dominance.toFixed(4)],
        ['Densidad de Borde (m/ha)', edgeDensity.toFixed(2)]
      ];
      window._lastFragstats = { S, patchCount, shannon, simpson, dominance, edgeDensity };
      window.showRasterResultTableModal?.({
        title: 'Métricas de Paisaje (FRAGSTATS)',
        subtitle: `${sourceLayer.name} · Área: ${totalHa.toFixed(2)} ha`,
        headers: ['Métrica de Paisaje', 'Valor'], rows, csvName: `fragstats_${sourceLayer.name}.csv`
      });

    } else if (tool === 'tree_detection_itd') {
      const minH = parseFloat(document.getElementById('srItdMinH')?.value) || 2.0;
      const rad = Math.max(1, Math.min(6, parseInt(document.getElementById('srItdWin')?.value || '2', 10) || 2));
      const trees = [];
      const pxArea = cellX * cellY;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const z = gA.values[y * w + x];
        if (!Number.isFinite(z) || z < minH) continue;
        let isMax = true;
        for (let dy = -rad; dy <= rad && isMax; dy++) for (let dx = -rad; dx <= rad; dx++) {
          if (dx === 0 && dy === 0) continue;
          const ny = y + dy, nx = x + dx;
          if (ny >= 0 && ny < h && nx >= 0 && nx < w && gA.values[ny * w + nx] > z) isMax = false;
        }
        if (isMax) {
          let crownPx = 1;
          for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
            const ny = y + dy, nx = x + dx;
            if ((dx || dy) && ny >= 0 && ny < h && nx >= 0 && nx < w && gA.values[ny * w + nx] >= z * 0.5) crownPx++;
          }
          const lng = b[0][1] + ((x + 0.5) / w) * (b[1][1] - b[0][1]);
          const lat = b[1][0] - ((y + 0.5) / h) * (b[1][0] - b[0][0]);
          trees.push(turf.point([lng, lat], { arbol_id: trees.length + 1, altura_m: Number(z.toFixed(2)), area_copa_m2: Math.round(crownPx * pxArea) }));
        }
      }
      if (trees.length && typeof window.addVectorLayer === 'function') {
        await window.addVectorLayer(turf.featureCollection(trees), `Arboles_ITD_${trees.length}`, { color: '#15803d' });
      }
      window._lastItdCount = trees.length;
      _toast(`ITD completado: ${trees.length} árbol(es) detectados (> ${minH} m)`, 'success');

    } else if (tool === 'uav_agri_indices') {
      const idx = document.getElementById('srUavIdx')?.value || 'VARI';
      const rB = gA.bands[0] || gA.values, gB = gA.bands[1] || gA.values, bB = gA.bands[2] || gA.values, nB = gA.bands[3] || gA.values;
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const R = rB[i], G = gB[i], B = bB[i], N = nB[i];
        if (!Number.isFinite(R)) { out[i] = NaN; continue; }
        if (idx === 'VARI') out[i] = (G - R) / Math.max(1e-5, G + R - B);
        else if (idx === 'GLI') out[i] = (2 * G - R - B) / Math.max(1e-5, 2 * G + R + B);
        else if (idx === 'EXG') out[i] = 2 * G - R - B;
        else if (idx === 'GNDVI') out[i] = (N - G) / Math.max(1e-5, N + G);
        else if (idx === 'OSAVI') out[i] = 1.16 * ((N - R) / Math.max(1e-5, N + R + 0.16));
        else out[i] = ((N - R) - 0.2 * (N - G)) * (N / Math.max(1e-5, R));
      }
      emit(`UAV_${idx}_${sourceLayer.name}`, out, 'diverging');

    } else if (tool === 'geomorphons') {
      const look = Math.max(2, Math.min(12, parseInt(document.getElementById('srGeoLook')?.value || '5', 10) || 5));
      const flatDeg = parseFloat(document.getElementById('srGeoFlat')?.value) || 1.5;
      const flatRad = (flatDeg * Math.PI) / 180;
      const dxs = [1, 1, 0, -1, -1, -1, 0, 1], dys = [0, 1, 1, 1, 0, -1, -1, -1];
      const avgCell = (cellX + cellY) / 2;
      const out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const z0 = gA.values[y * w + x];
        if (!Number.isFinite(z0)) { out[y * w + x] = NaN; continue; }
        let plus = 0, minus = 0;
        for (let d = 0; d < 8; d++) {
          let maxAng = -Infinity;
          for (let step = 1; step <= look; step++) {
            const nx = x + dxs[d] * step, ny = y + dys[d] * step;
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) break;
            const zn = gA.values[ny * w + nx];
            if (!Number.isFinite(zn)) continue;
            const ang = Math.atan2(zn - z0, Math.hypot(dxs[d] * step, dys[d] * step) * avgCell);
            if (ang > maxAng) maxAng = ang;
          }
          if (maxAng > flatRad) plus++;
          else if (maxAng < -flatRad) minus++;
        }
        if (plus === 0 && minus === 0) out[y * w + x] = 1;
        else if (minus >= 6) out[y * w + x] = 2;
        else if (plus <= 1 && minus >= 4) out[y * w + x] = 3;
        else if (plus === 0 && minus >= 2) out[y * w + x] = 4;
        else if (plus >= 6) out[y * w + x] = 10;
        else if (minus <= 1 && plus >= 4) out[y * w + x] = 9;
        else if (minus === 0 && plus >= 2) out[y * w + x] = 8;
        else if (plus > minus) out[y * w + x] = 7;
        else if (minus > plus) out[y * w + x] = 5;
        else out[y * w + x] = 6;
      }
      emit(`Geomorphons_${sourceLayer.name}`, out, 'categorical');

    } else if (tool === 'flow_dinf') {
      const outMode = document.getElementById('srDinfOut')?.value || 'acc';
      const dirArr = new Float32Array(n).fill(NaN);
      const acc = new Float32Array(n).fill(1);
      const order = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const z = gA.values[y * w + x];
        if (!Number.isFinite(z)) continue;
        const zL = gA.values[y * w + Math.max(0, x - 1)], zR = gA.values[y * w + Math.min(w - 1, x + 1)];
        const zU = gA.values[Math.max(0, y - 1) * w + x], zD = gA.values[Math.min(h - 1, y + 1) * w + x];
        const ang = (Math.atan2(zU - zD, zL - zR) * 180) / Math.PI;
        dirArr[y * w + x] = (ang + 360) % 360;
        order.push({ i: y * w + x, x, y, z });
      }
      order.sort((a, b) => b.z - a.z);
      const dxs = [1, 1, 0, -1, -1, -1, 0, 1], dys = [0, 1, 1, 1, 0, -1, -1, -1];
      order.forEach(({ i, x, y, z }) => {
        let sumDrop = 0;
        const downs = [];
        for (let d = 0; d < 8; d++) {
          const nx = x + dxs[d], ny = y + dys[d];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const zn = gA.values[ny * w + nx];
          if (Number.isFinite(zn) && zn < z) {
            const drop = (z - zn) / Math.hypot(dxs[d], dys[d]);
            downs.push({ ni: ny * w + nx, drop }); sumDrop += drop;
          }
        }
        if (sumDrop > 0) downs.forEach(dn => { acc[dn.ni] += acc[i] * (dn.drop / sumDrop); });
      });
      const out = outMode === 'dir' ? dirArr : acc.map(v => Math.log1p(v));
      emit(`DInf_${outMode}_${sourceLayer.name}`, out, outMode === 'dir' ? 'viridis' : 'diverging');

    } else if (tool === 'least_cost_corridor') {
      const lB = _rasLayers().find(l => String(l.id) === String(document.getElementById('srLccLayerB')?.value)) || sourceLayer;
      const pct = parseFloat(document.getElementById('srLccPct')?.value) || 0;
      const gB = await window._extractRasterGrid(lB, Math.max(w, h));
      const out = new Float32Array(n);
      let minC = Infinity;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const ib = Math.min(gB.height - 1, Math.floor((y / h) * gB.height)) * gB.width + Math.min(gB.width - 1, Math.floor((x / w) * gB.width));
        const c = (gA.values[i] ?? NaN) + (gB.values[ib] ?? NaN);
        out[i] = c;
        if (Number.isFinite(c) && c < minC) minC = c;
      }
      if (pct > 0 && Number.isFinite(minC)) {
        const thr = minC * (1 + pct / 100);
        for (let i = 0; i < n; i++) out[i] = Number.isFinite(out[i]) && out[i] <= thr ? 1 : 0;
      }
      emit(`LeastCostCorridor_${sourceLayer.name}`, out, pct > 0 ? 'categorical' : 'diverging');

    } else if (tool === 'sar_log_ratio') {
      const l2 = _rasLayers().find(l => String(l.id) === String(document.getElementById('srSarLrLayer2')?.value)) || sourceLayer;
      const outMode = document.getElementById('srSarLrOut')?.value || 'db';
      const thr = parseFloat(document.getElementById('srSarLrThr')?.value) || 3.0;
      const g2 = await window._extractRasterGrid(l2, Math.max(w, h));
      const out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const i2 = Math.min(g2.height - 1, Math.floor((y / h) * g2.height)) * g2.width + Math.min(g2.width - 1, Math.floor((x / w) * g2.width));
        const v1 = gA.values[i], v2 = g2.values[i2];
        if (!Number.isFinite(v1) || !Number.isFinite(v2) || v1 <= 0 || v2 <= 0) { out[i] = NaN; continue; }
        const lr = 10 * Math.log10(v2 / v1);
        out[i] = outMode === 'mask' ? (Math.abs(lr) >= thr ? 1 : 0) : lr;
      }
      emit(`SAR_LogRatio_${sourceLayer.name}`, out, outMode === 'mask' ? 'categorical' : 'diverging');

    } else if (tool === 'destripe_filter') {
      const dir = document.getElementById('srDestripeDir')?.value || 'rows';
      const vals = [];
      for (let i = 0; i < n; i++) if (Number.isFinite(gA.values[i])) vals.push(gA.values[i]);
      const gMean = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
      const gSd = Math.sqrt(vals.reduce((a, b) => a + (b - gMean) ** 2, 0) / Math.max(1, vals.length)) || 1;
      const out = new Float32Array(gA.values);
      const outer = dir === 'rows' ? h : w, inner = dir === 'rows' ? w : h;
      for (let o = 0; o < outer; o++) {
        const lineVals = [];
        for (let k = 0; k < inner; k++) {
          const idx = dir === 'rows' ? (o * w + k) : (k * w + o);
          if (Number.isFinite(gA.values[idx])) lineVals.push(gA.values[idx]);
        }
        if (!lineVals.length) continue;
        const lMean = lineVals.reduce((a, b) => a + b, 0) / lineVals.length;
        const lSd = Math.sqrt(lineVals.reduce((a, b) => a + (b - lMean) ** 2, 0) / lineVals.length) || 1;
        for (let k = 0; k < inner; k++) {
          const idx = dir === 'rows' ? (o * w + k) : (k * w + o);
          if (Number.isFinite(out[idx])) out[idx] = gMean + ((out[idx] - lMean) / lSd) * gSd;
        }
      }
      emit(`Destripe_${dir}_${sourceLayer.name}`, out, 'viridis');

    } else if (tool === 'mnf_denoise') {
      const mode = document.getElementById('srMnfOut')?.value || 'mnf1';
      const out = new Float32Array(n);
      const nB = gA.bands.length;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!Number.isFinite(gA.values[i])) { out[i] = NaN; continue; }
        let sig = 0, noise = 0;
        for (let bi = 0; bi < nB; bi++) {
          const bArr = gA.bands[bi];
          const v = bArr[i], vR = bArr[y * w + Math.min(w - 1, x + 1)] ?? v, vD = bArr[Math.min(h - 1, y + 1) * w + x] ?? v;
          const nEst = Math.abs(v - 0.5 * (vR + vD)) + 1e-4;
          sig += v / nEst; noise += nEst;
        }
        out[i] = mode === 'snr' ? (sig / Math.max(1e-4, noise)) : (sig / nB);
      }
      emit(`MNF_${mode}_${sourceLayer.name}`, out, 'viridis');

    } else if (tool === 'band_scatterplot_2d') {
      const bx = Math.max(0, (parseInt(document.getElementById('srScatBx')?.value || '1', 10) || 1) - 1);
      const by = Math.max(0, (parseInt(document.getElementById('srScatBy')?.value || '4', 10) || 4) - 1);
      const arrX = gA.bands[Math.min(bx, gA.bands.length - 1)] || gA.values;
      const arrY = gA.bands[Math.min(by, gA.bands.length - 1)] || gA.values;
      const pts = [];
      const step = Math.max(1, Math.floor(n / 600));
      for (let i = 0; i < n; i += step) if (Number.isFinite(arrX[i]) && Number.isFinite(arrY[i])) pts.push([arrX[i], arrY[i]]);
      const minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0])) || 1;
      const minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1])) || 1;
      const W = 420, H = 220, pad = 30;
      const circles = pts.map(([vx, vy]) => {
        const cx = pad + ((vx - minX) / Math.max(1e-6, maxX - minX)) * (W - pad * 2);
        const cy = H - pad - ((vy - minY) / Math.max(1e-6, maxY - minY)) * (H - pad * 2);
        return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="2.2" fill="#0d9488" opacity="0.65"/>`;
      }).join('');
      const svg = `<svg id="bandScatterSvg" viewBox="0 0 ${W} ${H}" class="w-full bg-white rounded-xl border"><line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="#94a3b8"/><line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H - pad}" stroke="#94a3b8"/>${circles}<text x="${W / 2}" y="${H - 8}" text-anchor="middle" font-size="10" font-weight="bold">Banda ${bx + 1}</text><text x="12" y="${H / 2}" font-size="10" font-weight="bold" transform="rotate(-90 12 ${H / 2})">Banda ${by + 1}</text></svg>`;
      window._lastBandScatterSvg = svg;
      let modal = document.getElementById('bandScatterModal');
      if (!modal) {
        modal = document.createElement('div'); modal.id = 'bandScatterModal';
        modal.className = 'fixed inset-0 z-[10080] bg-black/60 flex items-center justify-center p-4 font-sans';
        document.body.appendChild(modal);
      }
      modal.innerHTML = `<div class="bg-white rounded-2xl p-5 max-w-lg w-full space-y-3"><div class="flex justify-between items-center"><h3 class="text-sm font-black">Scatterplot Espectral 2D (Banda ${bx + 1} vs ${by + 1})</h3><button onclick="document.getElementById('bandScatterModal').style.display='none'" class="text-lg">×</button></div>${svg}</div>`;
      modal.style.display = 'flex';

    } else if (tool === 'shalstab_fs') {
      const coh = parseFloat(document.getElementById('srShalCoh')?.value) || 5;
      const phiRad = ((parseFloat(document.getElementById('srShalPhi')?.value) || 30) * Math.PI) / 180;
      const gammaS = parseFloat(document.getElementById('srShalGamma')?.value) || 18;
      const depthZ = Math.max(0.2, parseFloat(document.getElementById('srShalDepth')?.value) || 1.5);
      const qT = Math.max(1e-5, parseFloat(document.getElementById('srShalQT')?.value) || 0.002);
      const outMode = document.getElementById('srShalOut')?.value || 'fs';

      // D8 flow accumulation for specific catchment area a
      const dxs = [1, 1, 0, -1, -1, -1, 0, 1], dys = [0, 1, 1, 1, 0, -1, -1, -1];
      const down = new Int32Array(n).fill(-1), inDeg = new Int32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, z = gA.values[i]; if (!Number.isFinite(z)) continue;
        let bd = 0, bn = -1;
        for (let d = 0; d < 8; d++) {
          const nx = x + dxs[d], ny = y + dys[d];
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const zn = gA.values[ny * w + nx];
          if (Number.isFinite(zn)) { const dr = (z - zn) / Math.hypot(dxs[d], dys[d]); if (dr > bd) { bd = dr; bn = ny * w + nx; } }
        }
        if (bn >= 0) { down[i] = bn; inDeg[bn]++; }
      }
      const acc = new Float32Array(n).fill(1), q = [];
      for (let i = 0; i < n; i++) if (inDeg[i] === 0) q.push(i);
      for (let hd = 0; hd < q.length; hd++) { const u = q[hd], v = down[u]; if (v >= 0) { acc[v] += acc[u]; if (--inDeg[v] === 0) q.push(v); } }

      const avgCell = (cellX + cellY) / 2, gammaW = 9.81;
      const out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (!Number.isFinite(gA.values[i])) { out[i] = NaN; continue; }
        const zL = gA.values[y * w + Math.max(0, x - 1)], zR = gA.values[y * w + Math.min(w - 1, x + 1)];
        const zU = gA.values[Math.max(0, y - 1) * w + x], zD = gA.values[Math.min(h - 1, y + 1) * w + x];
        const theta = Math.max(0.02, Math.atan(Math.hypot((zR - zL) / (2 * cellX), (zD - zU) / (2 * cellY))));
        const aSpec = acc[i] * avgCell;
        const wSat = Math.min(1.0, (qT * aSpec) / Math.max(0.01, Math.sin(theta)));
        const cosT = Math.cos(theta), sinT = Math.sin(theta);
        const fs = (coh + Math.max(0.1, gammaS - wSat * gammaW) * depthZ * cosT * cosT * Math.tan(phiRad)) / Math.max(0.1, gammaS * depthZ * sinT * cosT);
        out[i] = outMode === 'unstable' ? (fs < 1.0 ? 1 : 0) : Math.min(5.0, fs);
      }
      emit(`SHALSTAB_${outMode}_${sourceLayer.name}`, out, outMode === 'unstable' ? 'categorical' : 'diverging');

    } else if (tool === 'habitat_niche') {
      const ptLyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('srHabPoints')?.value));
      if (!ptLyr?.geoJson?.features?.length) throw new Error('Selecciona una capa de puntos de presencia.');
      const method = document.getElementById('srHabMethod')?.value || 'gauss';
      const rIds = Array.from(document.querySelectorAll('.sr-hab-chk:checked')).map(c => c.value);
      const rLyrs = rIds.map(id => _rasLayers().find(l => String(l.id) === String(id))).filter(Boolean);
      if (!rLyrs.length) throw new Error('Selecciona al menos una variable ráster ambiental.');

      const grids = await Promise.all(rLyrs.map(rl => window._extractRasterGrid(rl, Math.max(w, h))));
      const envStats = grids.map(g => {
        const vals = [];
        ptLyr.geoJson.features.forEach(f => {
          const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
          const gb = g.bounds, fx = (c[0] - gb[0][1]) / Math.max(1e-9, gb[1][1] - gb[0][1]), fy = (gb[1][0] - c[1]) / Math.max(1e-9, gb[1][0] - gb[0][0]);
          if (fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1) {
            const v = g.values[Math.min(g.height - 1, Math.floor(fy * g.height)) * g.width + Math.min(g.width - 1, Math.floor(fx * g.width))];
            if (Number.isFinite(v)) vals.push(v);
          }
        });
        if (!vals.length) return { mn: 0, mx: 1, mean: 0.5, sd: 1 };
        const mn = Math.min(...vals), mx = Math.max(...vals);
        const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
        const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length) || Math.max(1e-3, (mx - mn) / 2);
        return { mn, mx, mean, sd };
      });

      const out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let sumZ2 = 0, inEnv = 0;
        for (let k = 0; k < grids.length; k++) {
          const g = grids[k], st = envStats[k];
          const v = g.values[Math.min(g.height - 1, Math.floor((y / h) * g.height)) * g.width + Math.min(g.width - 1, Math.floor((x / w) * g.width))];
          if (!Number.isFinite(v)) continue;
          sumZ2 += ((v - st.mean) / st.sd) ** 2;
          if (v >= st.mn && v <= st.mx) inEnv++;
        }
        out[y * w + x] = method === 'bioclim' ? (inEnv / grids.length) : Math.exp(-0.5 * (sumZ2 / grids.length));
      }
      emit(`Habitat_Nicho_${method}_${sourceLayer.name}`, out, 'viridis');

    } else if (tool === 'sam_spectral') {
      const roiLyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('srSamRoiLayer')?.value));
      if (!roiLyr?.geoJson?.features?.length) throw new Error('Selecciona una capa ROI con firmas de referencia.');
      const maxAng = parseFloat(document.getElementById('srSamMaxAngle')?.value) || 0.45;
      const outMode = document.getElementById('srSamOut')?.value || 'class';
      const nB = gA.bands.length;
      const sigs = roiLyr.geoJson.features.map((f, idx) => {
        const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
        const gx = Math.min(w - 1, Math.max(0, Math.floor(((c[0] - b[0][1]) / Math.max(1e-9, b[1][1] - b[0][1])) * w)));
        const gy = Math.min(h - 1, Math.max(0, Math.floor(((b[1][0] - c[1]) / Math.max(1e-9, b[1][0] - b[0][0])) * h)));
        const vec = gA.bands.map(bArr => bArr[gy * w + gx] || 0);
        const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
        return { cls: idx + 1, vec, norm };
      });
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (!Number.isFinite(gA.bands[0][i])) { out[i] = NaN; continue; }
        let pNormSq = 0;
        for (let bi = 0; bi < nB; bi++) pNormSq += (gA.bands[bi][i] || 0) ** 2;
        const pNorm = Math.sqrt(pNormSq) || 1;
        let bestCls = 0, minTheta = Infinity;
        for (const sg of sigs) {
          let dot = 0;
          for (let bi = 0; bi < nB; bi++) dot += (gA.bands[bi][i] || 0) * sg.vec[bi];
          const cosT = Math.max(-1, Math.min(1, dot / (pNorm * sg.norm)));
          const theta = Math.acos(cosT);
          if (theta < minTheta) { minTheta = theta; bestCls = sg.cls; }
        }
        out[i] = outMode === 'angle' ? minTheta : (minTheta <= maxAng ? bestCls : 0);
      }
      emit(`SAM_${outMode}_${sourceLayer.name}`, out, outMode === 'angle' ? 'viridis' : 'categorical');

    } else if (tool === 'sky_view_factor') {
      const rad = Math.max(2, Math.min(12, parseInt(document.getElementById('srSvfRad')?.value || '6', 10) || 6));
      const nDirs = parseInt(document.getElementById('srSvfDirs')?.value || '16', 10) || 16;
      const avgCell = (cellX + cellY) / 2;
      const out = new Float32Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const z0 = gA.values[y * w + x]; if (!Number.isFinite(z0)) { out[y * w + x] = NaN; continue; }
        let sumSin2 = 0;
        for (let d = 0; d < nDirs; d++) {
          const ang = (d / nDirs) * Math.PI * 2;
          const dx = Math.cos(ang), dy = Math.sin(ang);
          let maxSin = 0;
          for (let st = 1; st <= rad; st++) {
            const nx = Math.round(x + dx * st), ny = Math.round(y + dy * st);
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) break;
            const dz = gA.values[ny * w + nx] - z0;
            if (Number.isFinite(dz) && dz > 0) {
              const distM = st * avgCell;
              const s = dz / Math.hypot(distM, dz);
              if (s > maxSin) maxSin = s;
            }
          }
          sumSin2 += maxSin * maxSin;
        }
        out[y * w + x] = Math.max(0, Math.min(1, 1 - sumSin2 / nDirs));
      }
      emit(`SVF_${sourceLayer.name}`, out, 'viridis');

    } else if (tool === 'multi_viewshed') {
      const ptLyr = _vecLayers().find(l => String(l.id) === String(document.getElementById('srMvPoints')?.value));
      if (!ptLyr?.geoJson?.features?.length) throw new Error('Selecciona una capa de puntos de torres/observadores.');
      const mastH = parseFloat(document.getElementById('srMvHeight')?.value) || 15;
      const maxRangeM = parseFloat(document.getElementById('srMvRange')?.value) || 0;
      const outMode = document.getElementById('srMvOut')?.value || 'count';
      const out = new Float32Array(n).fill(0);

      for (const f of ptLyr.geoJson.features) {
        const c = f.geometry?.type === 'Point' ? f.geometry.coordinates : turf.centroid(f).geometry.coordinates;
        const ox = Math.min(w - 1, Math.max(0, Math.floor(((c[0] - b[0][1]) / Math.max(1e-9, b[1][1] - b[0][1])) * w)));
        const oy = Math.min(h - 1, Math.max(0, Math.floor(((b[1][0] - c[1]) / Math.max(1e-9, b[1][0] - b[0][0])) * h)));
        const oz = (gA.values[oy * w + ox] || 0) + mastH;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const i = y * w + x, tz = gA.values[i]; if (!Number.isFinite(tz)) continue;
          const distM = Math.hypot((x - ox) * cellX, (y - oy) * cellY);
          if (maxRangeM > 0 && distM > maxRangeM) continue;
          const steps = Math.max(1, Math.round(Math.max(Math.abs(x - ox), Math.abs(y - oy))));
          let visible = true;
          for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const ix = Math.round(ox + (x - ox) * t), iy = Math.round(oy + (y - oy) * t);
            const losZ = oz + (tz - oz) * t;
            if (gA.values[iy * w + ix] > losZ + 0.5) { visible = false; break; }
          }
          if (visible) out[i] += 1;
        }
      }
      if (outMode === 'bin') for (let i = 0; i < n; i++) out[i] = out[i] >= 1 ? 1 : 0;
      emit(`MultiViewshed_${outMode}_${sourceLayer.name}`, out, outMode === 'bin' ? 'categorical' : 'viridis');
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
