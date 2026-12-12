/* ═══════════════════════════════════════════════════════════════════════════
   AeroMap Pro Story Import — Automatic PDF / Word (.docx) → Map Story Generator
   Parses DOCX (via fflate + XML) & PDF (via PDF.js + canvas) into rich sections.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const _toast = (msg, type = 'info') => {
    if (typeof window.toast === 'function') window.toast(msg, type);
    else console.log(`[StoryImport][${type}]`, msg);
  };

  function _esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  async function _ensurePdfJs() {
    if (window.pdfjsLib) return window.pdfjsLib;
    await new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
      s.onload = resolve;
      s.onerror = () => reject(new Error('No se pudo cargar PDF.js'));
      document.head.appendChild(s);
    });
    if (window.pdfjsLib?.GlobalWorkerOptions) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    return window.pdfjsLib;
  }

  function _u8ToDataUrl(u8, mime) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < u8.length; i += chunk) {
      bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
    }
    return `data:${mime};base64,${btoa(bin)}`;
  }

  function _guessMime(path) {
    const ext = (path.split('.').pop() || '').toLowerCase();
    if (ext === 'png') return 'image/png';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'gif') return 'image/gif';
    return 'image/jpeg';
  }

  // Parse .docx (OOXML ZIP) locally using fflate
  async function _parseDocx(arrayBuf) {
    if (typeof fflate === 'undefined' || !fflate.unzipSync) {
      throw new Error('fflate no está disponible para leer archivos .docx');
    }
    const files = fflate.unzipSync(new Uint8Array(arrayBuf));
    const docBytes = files['word/document.xml'];
    if (!docBytes) throw new Error('El archivo .docx no contiene word/document.xml válido');

    const parser = new DOMParser();
    const docXml = parser.parseFromString(new TextDecoder('utf-8').decode(docBytes), 'application/xml');

    // Parse image relationships
    const relMap = new Map();
    const relsBytes = files['word/_rels/document.xml.rels'];
    if (relsBytes) {
      const relsXml = parser.parseFromString(new TextDecoder('utf-8').decode(relsBytes), 'application/xml');
      Array.from(relsXml.getElementsByTagName('Relationship')).forEach(rel => {
        const id = rel.getAttribute('Id');
        const tgt = rel.getAttribute('Target');
        if (id && tgt && /media\//i.test(tgt)) {
          const mediaPath = tgt.startsWith('word/') ? tgt : ('word/' + tgt.replace(/^\/+/, ''));
          const bytes = files[mediaPath];
          if (bytes) relMap.set(id, _u8ToDataUrl(bytes, _guessMime(mediaPath)));
        }
      });
    }

    // Fallback media list if relationships weren't inline
    const mediaList = Object.keys(files)
      .filter(k => /^word\/media\/.+\.(png|jpg|jpeg|webp|gif)$/i.test(k))
      .map(k => _u8ToDataUrl(files[k], _guessMime(k)));

    const sectionsRaw = [];
    let curSec = null;
    const ensureSec = (title) => {
      curSec = { title: title || 'Sección', paragraphs: [], imageUrl: null };
      sectionsRaw.push(curSec);
      return curSec;
    };

    const body = docXml.getElementsByTagName('w:body')[0] || docXml;
    const pNodes = Array.from(body.getElementsByTagName('w:p'));

    pNodes.forEach(p => {
      const pStyleEl = p.getElementsByTagName('w:pStyle')[0];
      const styleVal = (pStyleEl?.getAttribute('w:val') || '').toLowerCase();
      const texts = Array.from(p.getElementsByTagName('w:t')).map(t => t.textContent || '').join('').trim();

      // Detect embedded images in this paragraph
      let pImg = null;
      const blips = Array.from(p.getElementsByTagName('a:blip'));
      for (const b of blips) {
        const rId = b.getAttribute('r:embed') || b.getAttribute('embed');
        if (rId && relMap.has(rId)) { pImg = relMap.get(rId); break; }
      }

      const isHeading = /^(heading|title|titulo|subtitle|encabezado|título)/i.test(styleVal)
        || (texts.length > 2 && texts.length <= 90 && !/[.!?]$/.test(texts) && p.getElementsByTagName('w:b').length > 0 && p.getElementsByTagName('w:r').length <= 3);

      if (isHeading && texts) {
        ensureSec(texts);
        if (pImg && curSec) curSec.imageUrl = pImg;
      } else {
        if (!curSec) ensureSec('Introducción');
        if (texts) curSec.paragraphs.push(texts);
        if (pImg && !curSec.imageUrl) curSec.imageUrl = pImg;
      }
    });

    // Attach unused media sequentially if any section lacks an image
    let mIdx = 0;
    const usedImgs = new Set(sectionsRaw.map(s => s.imageUrl).filter(Boolean));
    const unusedImgs = mediaList.filter(u => !usedImgs.has(u));
    sectionsRaw.forEach(s => {
      if (!s.imageUrl && mIdx < unusedImgs.length) s.imageUrl = unusedImgs[mIdx++];
    });

    return sectionsRaw.filter(s => s.paragraphs.length > 0 || s.imageUrl || s.title);
  }

  // Parse .pdf using PDF.js (or clean fallback text extractor)
  async function _parsePdf(arrayBuf, includePageImages = true) {
    const sectionsRaw = [];
    let pdfjs = null;
    try { pdfjs = await _ensurePdfJs(); } catch (_) {}

    if (pdfjs) {
      const pdf = await pdfjs.getDocument({ data: new Uint8Array(arrayBuf) }).promise;
      const maxPages = Math.min(pdf.numPages, 25);

      for (let pNum = 1; pNum <= maxPages; pNum++) {
        const page = await pdf.getPage(pNum);
        const textContent = await page.getTextContent();
        const items = textContent.items || [];

        // Group items into lines by rounded Y
        const lineMap = new Map();
        const heights = [];
        items.forEach(it => {
          const str = (it.str || '').trim();
          if (!str) return;
          const h = Math.abs(it.transform?.[3] || it.height || 10);
          heights.push(h);
          const yKey = Math.round((it.transform?.[5] || 0) / 4) * 4;
          if (!lineMap.has(yKey)) lineMap.set(yKey, { y: yKey, maxH: h, parts: [] });
          const rec = lineMap.get(yKey);
          rec.maxH = Math.max(rec.maxH, h);
          rec.parts.push({ x: it.transform?.[4] || 0, str });
        });

        const sortedH = heights.slice().sort((a, b) => a - b);
        const medH = sortedH[Math.floor(sortedH.length / 2)] || 10;
        const lines = Array.from(lineMap.values())
          .sort((a, b) => b.y - a.y)
          .map(ln => ({
            h: ln.maxH,
            text: ln.parts.sort((a, b) => a.x - b.x).map(p => p.str).join(' ').replace(/\s+/g, ' ').trim()
          }))
          .filter(ln => ln.text.length > 0);

        let pageImg = null;
        if (includePageImages) {
          try {
            const vp = page.getViewport({ scale: 1.15 });
            const canvas = document.createElement('canvas');
            canvas.width = Math.min(900, Math.round(vp.width));
            canvas.height = Math.round((canvas.width / vp.width) * vp.height);
            const scaleFit = canvas.width / vp.width;
            await page.render({
              canvasContext: canvas.getContext('2d'),
              viewport: page.getViewport({ scale: 1.15 * scaleFit })
            }).promise;
            pageImg = canvas.toDataURL('image/jpeg', 0.78);
          } catch (_) {}
        }

        // Split page into heading-based sections or 1 section per page
        let pageHeading = null;
        const bodyParas = [];
        lines.forEach((ln, idx) => {
          const looksTitle = idx < 3 && (ln.h >= medH * 1.18 || (/^(\d+\.?\s+[A-ZÁÉÍÓÚ]|[A-ZÁÉÍÓÚ\s]{5,60}$)/.test(ln.text) && ln.text.length < 85));
          if (!pageHeading && looksTitle) pageHeading = ln.text;
          else bodyParas.push(ln.text);
        });

        sectionsRaw.push({
          title: pageHeading || `Página ${pNum}`,
          paragraphs: bodyParas.length ? [bodyParas.join(' ')] : [],
          imageUrl: pageImg
        });
      }
      return sectionsRaw;
    }

    // Fallback text extraction if offline / no PDF.js
    const rawStr = new TextDecoder('latin1').decode(new Uint8Array(arrayBuf));
    const matches = rawStr.match(/\(([^()]{4,200})\)/g) || [];
    const clean = matches.map(m => m.slice(1, -1).replace(/\\[nrt]/g, ' ').trim()).filter(s => /[a-zA-Z]{3}/.test(s));
    return [{ title: 'Documento PDF', paragraphs: clean.length ? clean : ['Documento PDF importado.'], imageUrl: null }];
  }

  function _parsePlainText(text) {
    const lines = String(text || '').split(/\r?\n/);
    const secs = [];
    let cur = null;
    lines.forEach(raw => {
      const l = raw.trim();
      if (!l) return;
      if (l.startsWith('#') || (l.length < 75 && /^[A-Z0-9ÁÉÍÓÚÑ\s.:-]{4,}$/.test(l))) {
        cur = { title: l.replace(/^#+\s*/, ''), paragraphs: [], imageUrl: null };
        secs.push(cur);
      } else {
        if (!cur) { cur = { title: 'Introducción', paragraphs: [], imageUrl: null }; secs.push(cur); }
        cur.paragraphs.push(l);
      }
    });
    return secs;
  }

  function _extractMetricsFromSections(sectionsRaw) {
    const kpis = [];
    const seen = new Set();
    const rx = /([A-Za-zÁÉÍÓÚñÑ\s]{3,28})[:\s-]+(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?\s*(?:ha|km²|km2|m²|m3|m³|%|hab\.?|t|mm|°C))/gi;
    const palette = ['#17525E', '#D99B26', '#C25634', '#2563eb', '#10b981', '#7c3aed'];
    const icons = ['layers', 'analytics', 'forest', 'water_drop', 'terrain', 'public'];

    sectionsRaw.forEach(s => {
      const txt = `${s.title} ${s.paragraphs.join(' ')}`;
      let m;
      while ((m = rx.exec(txt)) !== null && kpis.length < 6) {
        const lbl = m[1].trim().replace(/^[-•\d.\s]+/, '');
        const val = m[2].trim();
        if (lbl.length >= 3 && !seen.has(lbl.toLowerCase())) {
          seen.add(lbl.toLowerCase());
          const idx = kpis.length;
          kpis.push({ label: lbl, value: val, change: 'Documento', icon: icons[idx % icons.length], color: palette[idx % palette.length] });
        }
      }
    });
    return kpis;
  }

  function _buildStoryFromParsed(filename, sectionsRaw, opts = {}) {
    const themeId = opts.theme || 'midcentury';
    const themes = (typeof mhThemes !== 'undefined') ? mhThemes : {};
    const t = themes[themeId] || { bg: '#0f0f0f', text: '#ffffff', accent: '#38bdf8' };
    const baseTitle = (sectionsRaw[0]?.title && sectionsRaw[0].title.length <= 70)
      ? sectionsRaw[0].title
      : filename.replace(/\.(pdf|docx|doc|txt|md)$/i, '').replace(/[_-]+/g, ' ');

    const builtSections = [];
    const firstImg = sectionsRaw.find(s => s.imageUrl)?.imageUrl || null;
    const firstBody = sectionsRaw[0]?.paragraphs?.slice(0, 2).join(' ') || `Historia interactiva generada desde ${filename}`;

    builtSections.push({
      id: 'sec_0',
      type: 'cover',
      title: baseTitle,
      body: firstBody.slice(0, 240),
      bgColor: t.bg,
      textColor: t.text,
      accentColor: t.accent,
      imageUrl: firstImg,
      layout: 'center'
    });

    const startIdx = (sectionsRaw.length > 1 && sectionsRaw[0].title === baseTitle && sectionsRaw[0].paragraphs.length <= 2) ? 1 : 0;
    const layouts = ['left', 'right', 'center'];

    for (let i = startIdx; i < sectionsRaw.length; i++) {
      const sr = sectionsRaw[i];
      const bodyHtml = sr.paragraphs.map(p => `<p style="margin-bottom:8px;">${_esc(p)}</p>`).join('');
      builtSections.push({
        id: 'sec_' + builtSections.length,
        type: 'map',
        title: sr.title || `Sección ${builtSections.length}`,
        body: bodyHtml || '<p>Contenido extraído del documento.</p>',
        bgColor: null,
        textColor: null,
        imageUrl: opts.includeImages !== false ? (sr.imageUrl || null) : null,
        layout: sr.imageUrl ? layouts[(i - startIdx) % 2] : 'center'
      });
    }

    if (opts.extractMetrics !== false) {
      const kpis = _extractMetricsFromSections(sectionsRaw);
      if (kpis.length > 0) {
        builtSections.push({
          id: 'sec_' + builtSections.length,
          type: 'metrics',
          title: 'Indicadores Detectados del Documento',
          body: 'Métricas cuantitativas extraídas automáticamente del informe.',
          bgColor: null,
          textColor: null,
          metrics: kpis
        });
      }
    }

    return {
      id: 'mh_' + Date.now(),
      title: baseTitle,
      sections: builtSections,
      resources: [],
      theme: themeId,
      globalBg: t.bg,
      globalText: t.text,
      globalAccent: t.accent,
      organicMosaic: Boolean(t.organicWaves),
      updatedAt: new Date().toISOString()
    };
  }

  window.importDocumentToMapStory = async function (file, opts = {}) {
    if (!file) throw new Error('Archivo no válido');
    const name = file.name || 'documento';
    const ext = (name.split('.').pop() || '').toLowerCase();
    const buf = await file.arrayBuffer();

    let sectionsRaw;
    if (ext === 'docx') {
      sectionsRaw = await _parseDocx(buf);
    } else if (ext === 'pdf') {
      sectionsRaw = await _parsePdf(buf, opts.includeImages !== false);
    } else {
      sectionsRaw = _parsePlainText(new TextDecoder('utf-8').decode(buf));
    }

    if (!sectionsRaw || !sectionsRaw.length) {
      sectionsRaw = [{ title: name, paragraphs: ['No se detectó texto estructurado en el archivo.'], imageUrl: null }];
    }

    const story = _buildStoryFromParsed(name, sectionsRaw, opts);
    if (typeof saveMapHistoryToStorage === 'function') saveMapHistoryToStorage(story);
    if (typeof openMapHistoryDesigner === 'function') openMapHistoryDesigner(story.theme, story);
    if (typeof renderSavedMapHistories === 'function') renderSavedMapHistories();
    _toast(`Map Story creado automáticamente (${story.sections.length} secciones)`, 'success');
    return story;
  };

  window.openMHDocumentImportModal = function () {
    let modal = document.getElementById('mhDocImportModal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'mhDocImportModal';
      modal.style.zIndex = '100200';
      modal.className = 'fixed inset-0 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4';
      modal.innerHTML = `
        <div class="bg-white rounded-3xl shadow-2xl border border-zinc-200 w-full max-w-lg overflow-hidden">
          <div class="px-6 py-4 bg-zinc-900 text-white flex items-center justify-between">
            <div class="flex items-center gap-2.5">
              <span class="material-symbols-outlined text-amber-400">auto_awesome</span>
              <div>
                <h3 class="text-sm font-black uppercase tracking-wider">Crear Map Story desde PDF / Word</h3>
                <p class="text-[10px] text-zinc-400">Extrae capítulos, narrativa, imágenes y métricas automáticamente</p>
              </div>
            </div>
            <button type="button" onclick="document.getElementById('mhDocImportModal').style.display='none'" class="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold">✕</button>
          </div>

          <div class="p-6 space-y-4">
            <label for="mhDocFileInput" id="mhDocDropZone" class="flex flex-col items-center justify-center gap-2 p-6 border-2 border-dashed border-zinc-300 hover:border-amber-500 bg-zinc-50 hover:bg-amber-50/40 rounded-2xl cursor-pointer transition-all text-center">
              <span class="material-symbols-outlined text-3xl text-amber-600">upload_file</span>
              <div class="text-xs font-bold text-zinc-800" id="mhDocFileLabel">Haz clic o arrastra un archivo .PDF, .DOCX (Word) o .TXT</div>
              <div class="text-[10px] text-zinc-400">Detecta títulos, párrafos, imágenes incrustadas e indicadores</div>
              <input id="mhDocFileInput" type="file" accept=".pdf,.docx,.txt,.md" class="hidden">
            </label>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label class="block text-[9px] font-black uppercase text-zinc-500 mb-1">Estilo Visual (Tema)</label>
                <select id="mhDocThemeSelect" class="w-full bg-zinc-100 rounded-xl px-3 py-2 text-xs font-bold text-zinc-800 outline-none">
                  <option value="midcentury">Editorial TDG (Mid-Century)</option>
                  <option value="oscuro">Nocturno</option>
                  <option value="claro">Minimalista Claro</option>
                  <option value="naturaleza">Naturaleza / Tierra</option>
                  <option value="oceano">Océano</option>
                  <option value="bosque">Bosque</option>
                </select>
              </div>
              <div class="flex flex-col justify-center gap-1.5 pt-3">
                <label class="flex items-center gap-2 text-[11px] font-semibold text-zinc-700 cursor-pointer">
                  <input type="checkbox" id="mhDocIncludeImages" checked class="accent-amber-600 rounded">
                  <span>Incluir imágenes / páginas</span>
                </label>
                <label class="flex items-center gap-2 text-[11px] font-semibold text-zinc-700 cursor-pointer">
                  <input type="checkbox" id="mhDocExtractMetrics" checked class="accent-amber-600 rounded">
                  <span>Extraer tarjetas de métricas</span>
                </label>
              </div>
            </div>

            <div id="mhDocImportStatus" class="hidden text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2"></div>
          </div>

          <div class="px-6 py-3.5 bg-zinc-50 border-t border-zinc-200 flex justify-end gap-2">
            <button type="button" onclick="document.getElementById('mhDocImportModal').style.display='none'" class="px-4 py-2 text-xs font-bold text-zinc-600 hover:bg-zinc-200 rounded-xl">Cancelar</button>
            <button type="button" id="mhDocGenerateBtn" class="px-5 py-2 bg-zinc-900 hover:bg-black text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-sm flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[16px]">auto_stories</span>
              Generar Map Story
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      const inp = document.getElementById('mhDocFileInput');
      const lbl = document.getElementById('mhDocFileLabel');
      inp.onchange = () => {
        if (inp.files?.[0]) lbl.textContent = `Seleccionado: ${inp.files[0].name}`;
      };
      const dz = document.getElementById('mhDocDropZone');
      dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('border-amber-500'); };
      dz.ondragleave = () => dz.classList.remove('border-amber-500');
      dz.ondrop = (e) => {
        e.preventDefault(); dz.classList.remove('border-amber-500');
        if (e.dataTransfer?.files?.[0]) {
          inp.files = e.dataTransfer.files;
          lbl.textContent = `Seleccionado: ${e.dataTransfer.files[0].name}`;
        }
      };

      document.getElementById('mhDocGenerateBtn').onclick = async () => {
        const f = inp.files?.[0];
        if (!f) return _toast('Selecciona primero un archivo PDF o Word (.docx).', 'warning');
        const st = document.getElementById('mhDocImportStatus');
        const btn = document.getElementById('mhDocGenerateBtn');
        st.classList.remove('hidden');
        st.textContent = 'Analizando documento y construyendo secciones del Map Story...';
        btn.disabled = true;
        try {
          await window.importDocumentToMapStory(f, {
            theme: document.getElementById('mhDocThemeSelect')?.value || 'midcentury',
            includeImages: !!document.getElementById('mhDocIncludeImages')?.checked,
            extractMetrics: !!document.getElementById('mhDocExtractMetrics')?.checked
          });
          modal.style.display = 'none';
          st.classList.add('hidden');
        } catch (err) {
          console.error('[StoryImport]', err);
          st.textContent = 'Error procesando documento: ' + err.message;
        } finally {
          btn.disabled = false;
        }
      };
    }
    modal.style.display = 'flex';
  };
})();
