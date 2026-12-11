/* ═══════════════════════════════════════════════════════════════════════════
   AeroMap Pro CRS — Universal Global Coordinate Reference Systems (EPSG)
   Registers WGS84 UTM 1N-60N / 1S-60S, ETRS89, NAD83, SIRGAS2000, MAGNA-SIRGAS,
   GDA94/2020, JGD2011, POSGAR, OSGB36, Lambert-93, etc. + Live epsg.io lookup.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const _CRS_CATALOG = [];

  function _addCrs(code, name, region, def) {
    _CRS_CATALOG.push({ code, name, region, def });
    if (typeof proj4 !== 'undefined' && def && !proj4.defs(code)) {
      proj4.defs(code, def);
    }
  }

  function _initAllGlobalCrs() {
    // 1. Global & World Projections
    _addCrs('EPSG:4326', 'WGS 84 (Geográficas Lon/Lat)', 'Global', '+proj=longlat +datum=WGS84 +no_defs');
    _addCrs('EPSG:3857', 'WGS 84 / Pseudo-Mercator (Web Mercator)', 'Global', '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs');
    _addCrs('EPSG:3395', 'WGS 84 / World Mercator', 'Global', '+proj=merc +lon_0=0 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs');
    _addCrs('EPSG:4258', 'ETRS89 (Geográficas Europa)', 'Europa', '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs');
    _addCrs('EPSG:4269', 'NAD83 (Geográficas Norteamérica)', 'Norteamérica', '+proj=longlat +datum=NAD83 +no_defs');
    _addCrs('EPSG:4674', 'SIRGAS 2000 (Geográficas Latinoamérica)', 'Latinoamérica', '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs');
    _addCrs('EPSG:54009', 'World Mollweide (Área Equivalente)', 'Global', '+proj=moll +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs');
    _addCrs('EPSG:54030', 'World Robinson', 'Global', '+proj=robin +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs');
    _addCrs('EPSG:3413', 'WGS 84 / NSIDC Sea Ice Polar Stereographic North', 'Global', '+proj=stere +lat_0=90 +lat_ts=70 +lon_0=-45 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs');
    _addCrs('EPSG:3031', 'WGS 84 / Antarctic Polar Stereographic', 'Global', '+proj=stere +lat_0=-90 +lat_ts=-71 +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs');

    // 2. All 60 WGS 84 UTM North Zones (EPSG:32601 - 32660)
    for (let z = 1; z <= 60; z++) {
      const zz = String(z).padStart(2, '0');
      _addCrs(`EPSG:326${zz}`, `WGS 84 / UTM Zone ${z}N`, 'UTM Norte (1N–60N)', `+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs`);
    }

    // 3. All 60 WGS 84 UTM South Zones (EPSG:32701 - 32760)
    for (let z = 1; z <= 60; z++) {
      const zz = String(z).padStart(2, '0');
      _addCrs(`EPSG:327${zz}`, `WGS 84 / UTM Zone ${z}S`, 'UTM Sur (1S–60S)', `+proj=utm +zone=${z} +south +datum=WGS84 +units=m +no_defs`);
    }

    // 4. Colombia (MAGNA-SIRGAS)
    _addCrs('EPSG:9377', 'MAGNA-SIRGAS / Origen Nacional (Colombia)', 'Colombia', '+proj=tmerc +lat_0=4 +lon_0=-73 +k=0.9992 +x_0=5000000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    _addCrs('EPSG:3114', 'MAGNA-SIRGAS / Colombia Far West', 'Colombia', '+proj=tmerc +lat_0=4.596200416666666 +lon_0=-80.07750791666666 +k=1 +x_0=1000000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    _addCrs('EPSG:3115', 'MAGNA-SIRGAS / Colombia West (Cali)', 'Colombia', '+proj=tmerc +lat_0=4.596200416666666 +lon_0=-77.07750791666666 +k=1 +x_0=1000000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    _addCrs('EPSG:3116', 'MAGNA-SIRGAS / Colombia Bogotá', 'Colombia', '+proj=tmerc +lat_0=4.596200416666666 +lon_0=-74.07750791666666 +k=1 +x_0=1000000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    _addCrs('EPSG:3117', 'MAGNA-SIRGAS / Colombia East-Central', 'Colombia', '+proj=tmerc +lat_0=4.596200416666666 +lon_0=-71.07750791666666 +k=1 +x_0=1000000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    _addCrs('EPSG:3118', 'MAGNA-SIRGAS / Colombia East', 'Colombia', '+proj=tmerc +lat_0=4.596200416666666 +lon_0=-68.07750791666666 +k=1 +x_0=1000000 +y_0=1000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');

    // 5. Latinoamérica (SIRGAS 2000, POSGAR 2007, PSAD56, México ITRF92)
    for (let z = 18; z <= 25; z++) {
      _addCrs(`EPSG:${31960 + z}`, `SIRGAS 2000 / UTM Zone ${z}S (Brasil/Perú/Chile)`, 'Latinoamérica', `+proj=utm +zone=${z} +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`);
    }
    for (let f = 1; f <= 7; f++) {
      const cm = -75 + f * 3;
      _addCrs(`EPSG:${5342 + f}`, `POSGAR 2007 / Argentina Faja ${f}`, 'Latinoamérica', `+proj=tmerc +lat_0=-90 +lon_0=${cm} +k=1 +x_0=${f * 1000000 + 500000} +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`);
    }
    _addCrs('EPSG:6362', 'Mexico ITRF92 / LCC', 'Latinoamérica', '+proj=lcc +lat_1=17.5 +lat_2=29.5 +lat_0=12 +lon_0=-102 +x_0=2500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    for (let z = 12; z <= 16; z++) {
      _addCrs(`EPSG:${4473 + z}`, `Mexico ITRF92 / UTM Zone ${z}N`, 'Latinoamérica', `+proj=utm +zone=${z} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`);
    }

    // 6. Europa (ETRS89 UTM 28N-38N, OSGB36, Lambert-93, Suiza, LAEA)
    for (let z = 28; z <= 38; z++) {
      _addCrs(`EPSG:258${z}`, `ETRS89 / UTM Zone ${z}N (España/Europa)`, 'Europa', `+proj=utm +zone=${z} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`);
    }
    _addCrs('EPSG:27700', 'OSGB36 / British National Grid (Reino Unido)', 'Europa', '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +datum=OSGB36 +units=m +no_defs');
    _addCrs('EPSG:2154', 'RGF93 / Lambert-93 (Francia)', 'Europa', '+proj=lcc +lat_1=49 +lat_2=44 +lat_0=46.5 +lon_0=3 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    _addCrs('EPSG:3035', 'ETRS89-extended / LAEA Europe', 'Europa', '+proj=laea +lat_0=52 +lon_0=10 +x_0=4321000 +y_0=3210000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    _addCrs('EPSG:2056', 'CH1903+ / LV95 (Suiza)', 'Europa', '+proj=somerc +lat_0=46.95240555555556 +lon_0=7.439583333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs');

    // 7. Norteamérica (NAD83 UTM 10N-19N, Canadá)
    for (let z = 10; z <= 19; z++) {
      _addCrs(`EPSG:269${z}`, `NAD83 / UTM Zone ${z}N (USA/Canadá)`, 'Norteamérica', `+proj=utm +zone=${z} +datum=NAD83 +units=m +no_defs`);
    }
    _addCrs('EPSG:3978', 'NAD83 / Canada Atlas Lambert', 'Norteamérica', '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs');

    // 8. Asia, Oceanía & África
    _addCrs('EPSG:6668', 'JGD2011 (Geográficas Japón)', 'Asia / Oceanía / África', '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs');
    _addCrs('EPSG:4490', 'CGCS2000 (Geográficas China)', 'Asia / Oceanía / África', '+proj=longlat +ellps=GRS80 +no_defs');
    _addCrs('EPSG:5179', 'Korea 2000 / Unified CS', 'Asia / Oceanía / África', '+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
    for (let z = 48; z <= 56; z++) {
      _addCrs(`EPSG:283${z}`, `GDA94 / MGA Zone ${z} (Australia)`, 'Asia / Oceanía / África', `+proj=utm +zone=${z} +south +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs`);
    }
    _addCrs('EPSG:7844', 'GDA2020 (Australia)', 'Asia / Oceanía / África', '+proj=longlat +ellps=GRS80 +no_defs');
    _addCrs('EPSG:2193', 'NZGD2000 / NZTM2000 (Nueva Zelanda)', 'Asia / Oceanía / África', '+proj=tmerc +lat_0=0 +lon_0=173 +k=0.9996 +x_0=1600000 +y_0=10000000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs');
  }

  window.syncAllCrsToProj4 = function () {
    if (typeof proj4 === 'undefined') return false;
    _CRS_CATALOG.forEach(c => {
      if (c.def && !proj4.defs(c.code)) proj4.defs(c.code, c.def);
    });
    return true;
  };

  _initAllGlobalCrs();
  if (!window.syncAllCrsToProj4()) {
    const _waitP4 = setInterval(() => {
      if (window.syncAllCrsToProj4()) clearInterval(_waitP4);
    }, 100);
    setTimeout(() => clearInterval(_waitP4), 15000);
  }

  window.getGlobalCrsCatalog = () => _CRS_CATALOG;

  // Fetch any arbitrary EPSG code from epsg.io on demand + cache in localStorage
  window.ensureCrsDef = async function (code) {
    const norm = String(code || '').trim().toUpperCase().startsWith('EPSG:')
      ? String(code).trim().toUpperCase()
      : `EPSG:${String(code).replace(/\D/g, '')}`;
    if (typeof proj4 !== 'undefined' && proj4.defs(norm)) return norm;

    const cached = localStorage.getItem(`crs_def_${norm}`);
    if (cached && typeof proj4 !== 'undefined') {
      proj4.defs(norm, cached);
      return norm;
    }

    const num = norm.split(':')[1];
    try {
      const resp = await fetch(`https://epsg.io/${num}.proj4`);
      if (resp.ok) {
        const def = (await resp.text()).trim();
        if (def.startsWith('+proj')) {
          if (typeof proj4 !== 'undefined') proj4.defs(norm, def);
          try { localStorage.setItem(`crs_def_${norm}`, def); } catch (_) {}
          if (!_CRS_CATALOG.some(c => c.code === norm)) _CRS_CATALOG.push({ code: norm, name: `${norm} (epsg.io)`, region: 'Personalizado', def });
          return norm;
        }
      }
    } catch (_) {}
    return null;
  };

  window.populateCrsSelect = function (selectEl, selectedCode = 'EPSG:4326') {
    if (!selectEl) return;
    const regions = ['Global', 'Colombia', 'Latinoamérica', 'Europa', 'Norteamérica', 'Asia / Oceanía / África', 'UTM Norte (1N–60N)', 'UTM Sur (1S–60S)'];
    const html = regions.map(reg => {
      const items = _CRS_CATALOG.filter(c => c.region === reg);
      if (!items.length) return '';
      return `<optgroup label="${reg}">${items.map(c => `<option value="${c.code}" ${c.code === selectedCode ? 'selected' : ''}>${c.code} — ${c.name}</option>`).join('')}</optgroup>`;
    }).join('');
    selectEl.innerHTML = html;
  };

  window.openGlobalCrsModal = function (onSelectCallback) {
    let modal = document.getElementById('globalCrsModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'globalCrsModal';
      modal.className = 'fixed inset-0 z-[10120] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4';
      modal.innerHTML = `
        <div class="bg-white rounded-2xl shadow-2xl border border-zinc-200 w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
          <div class="px-5 py-4 bg-zinc-900 text-white flex items-center justify-between">
            <div>
              <h3 class="text-sm font-black uppercase tracking-wider">Sistemas de Coordenadas del Mundo (EPSG)</h3>
              <p class="text-[10px] text-zinc-400">${_CRS_CATALOG.length} CRS pre-cargados + búsqueda online en epsg.io</p>
            </div>
            <button type="button" onclick="document.getElementById('globalCrsModal').style.display='none'" class="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold">✕</button>
          </div>
          <div class="p-3 border-b border-zinc-200 flex gap-2 bg-zinc-50">
            <input type="text" id="globalCrsSearchInput" placeholder="Buscar país, ciudad, UTM o código EPSG (ej: 25830, 31983, Japón)..." class="flex-1 px-3 py-2 text-xs border border-zinc-300 rounded-xl outline-none focus:border-black">
            <button type="button" id="globalCrsFetchBtn" class="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-[10px] font-black uppercase shrink-0">Buscar EPSG.io</button>
          </div>
          <div id="globalCrsList" class="flex-1 overflow-y-auto divide-y divide-zinc-100 p-2 text-xs custom-scrollbar"></div>
        </div>
      `;
      document.body.appendChild(modal);
    }
    window._globalCrsOnSelect = onSelectCallback || null;
    modal.style.display = 'flex';

    const renderList = (q = '') => {
      const ql = q.trim().toLowerCase();
      const filtered = ql
        ? _CRS_CATALOG.filter(c => c.code.toLowerCase().includes(ql) || c.name.toLowerCase().includes(ql) || c.region.toLowerCase().includes(ql))
        : _CRS_CATALOG;
      const box = document.getElementById('globalCrsList');
      box.innerHTML = filtered.slice(0, 120).map(c => `
        <button type="button" onclick="window._pickGlobalCrs('${c.code}')" class="w-full text-left px-3 py-2 hover:bg-indigo-50 rounded-lg flex items-center justify-between gap-2 transition-colors">
          <div><span class="font-mono font-black text-indigo-700">${c.code}</span> <span class="font-semibold text-zinc-800">${c.name}</span></div>
          <span class="text-[9px] font-bold uppercase px-2 py-0.5 rounded bg-zinc-100 text-zinc-500 shrink-0">${c.region}</span>
        </button>
      `).join('') || '<div class="p-4 text-center text-zinc-400">Sin coincidencias locales. Pulsa "Buscar EPSG.io" con el código numérico.</div>';
    };

    const inp = document.getElementById('globalCrsSearchInput');
    inp.value = '';
    inp.oninput = () => renderList(inp.value);
    document.getElementById('globalCrsFetchBtn').onclick = async () => {
      const code = await window.ensureCrsDef(inp.value);
      if (code) {
        renderList(code);
        if (typeof toast === 'function') toast(`CRS ${code} registrado en Proj4`, 'success');
      } else if (typeof toast === 'function') {
        toast('No se encontró ese código EPSG', 'error');
      }
    };
    renderList('');
  };

  window._pickGlobalCrs = function (code) {
    const modal = document.getElementById('globalCrsModal');
    if (modal) modal.style.display = 'none';
    if (typeof window._globalCrsOnSelect === 'function') {
      window._globalCrsOnSelect(code);
    } else if (typeof toast === 'function') {
      toast(`CRS seleccionado: ${code}`, 'info');
    }
  };

  // Auto-enhance existing CRS <select> elements on DOM ready
  document.addEventListener('DOMContentLoaded', () => {
    window.syncAllCrsToProj4?.();
    ['reprojectCrsSelect', 'exportCrsSelect', 'srProjCrs'].forEach(id => {
      const el = document.getElementById(id);
      if (el) window.populateCrsSelect(el, el.value || 'EPSG:4326');
    });
  });

  // 1-Click Multi-Country Demo Layer Loader
  window.loadCountryDemoLayers = async function () {
    const countries = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { pais: 'Colombia', codigo_epsg: 'EPSG:3116', continente: 'América del Sur', poblacion_m: 52.2 }, geometry: { type: 'Polygon', coordinates: [[[-79.0,-4.2],[-66.9,-4.2],[-66.9,12.5],[-79.0,12.5],[-79.0,-4.2]]] } },
        { type: 'Feature', properties: { pais: 'España', codigo_epsg: 'EPSG:25830', continente: 'Europa', poblacion_m: 48.1 }, geometry: { type: 'Polygon', coordinates: [[[-9.3,36.0],[3.3,36.0],[3.3,43.8],[-9.3,43.8],[-9.3,36.0]]] } },
        { type: 'Feature', properties: { pais: 'Brasil', codigo_epsg: 'EPSG:31983', continente: 'América del Sur', poblacion_m: 215.3 }, geometry: { type: 'Polygon', coordinates: [[[-73.9,-33.7],[-34.8,-33.7],[-34.8,5.2],[-73.9,5.2],[-73.9,-33.7]]] } },
        { type: 'Feature', properties: { pais: 'México', codigo_epsg: 'EPSG:6362', continente: 'América del Norte', poblacion_m: 128.9 }, geometry: { type: 'Polygon', coordinates: [[[-117.1,14.5],[-86.7,14.5],[-86.7,32.7],[-117.1,32.7],[-117.1,14.5]]] } },
        { type: 'Feature', properties: { pais: 'Estados Unidos', codigo_epsg: 'EPSG:26918', continente: 'América del Norte', poblacion_m: 334.9 }, geometry: { type: 'Polygon', coordinates: [[[-124.7,25.1],[-66.9,25.1],[-66.9,49.3],[-124.7,49.3],[-124.7,25.1]]] } },
        { type: 'Feature', properties: { pais: 'Japón', codigo_epsg: 'EPSG:32654', continente: 'Asia', poblacion_m: 124.5 }, geometry: { type: 'Polygon', coordinates: [[[129.5,31.0],[145.8,31.0],[145.8,45.5],[129.5,45.5],[129.5,31.0]]] } },
        { type: 'Feature', properties: { pais: 'Australia', codigo_epsg: 'EPSG:28356', continente: 'Oceanía', poblacion_m: 26.6 }, geometry: { type: 'Polygon', coordinates: [[[113.3,-43.6],[153.6,-43.6],[153.6,-10.7],[113.3,-10.7],[113.3,-43.6]]] } },
        { type: 'Feature', properties: { pais: 'Argentina', codigo_epsg: 'EPSG:5347', continente: 'América del Sur', poblacion_m: 46.2 }, geometry: { type: 'Polygon', coordinates: [[[-73.5,-55.1],[-53.6,-55.1],[-53.6,-21.8],[-73.5,-21.8],[-73.5,-55.1]]] } }
      ]
    };
    if (typeof addVectorLayer === 'function') {
      await addVectorLayer(countries, 'Paises_Mundo_CRS_Demo', { color: '#6366f1' });
    }
  };
})();
