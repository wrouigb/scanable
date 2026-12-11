/*!
 * qr-swap.js: click "Proficiency" → upload a screenshot → scan its QR code →
 * redraw the page's big QR code with the same data. Static, client-side only.
 *
 * Needs (loaded before this file):
 *   jsQR              → global `jsQR`    (decoding)
 *   qrcode-generator  → global `qrcode`  (encoding)
 *
 * Optional settings on the <script> tag:
 *   data-target="#my-qr"        CSS selector of the big QR element (else auto-detect)
 *   data-trigger="Proficiency"  word that opens the modal
 *
 * Reusable API (window.QRSwap):
 *   QRSwap.scanFile(blob)              → Promise<string|null>  decoded text, or null
 *   QRSwap.replace(el, text, options?) → Element               redraws a QR in place
 *   QRSwap.findTarget()                → Element|null          the page's big QR
 *   QRSwap.open()                                              opens the modal
 */
(function () {
  'use strict';

  const script = document.currentScript;
  const CONFIG = {
    triggerWord: (script && script.dataset.trigger) || 'Proficiency',
    targetSelector: (script && script.dataset.target) || null,
    scanSizes: [1000, 1600, 2400], // longest side (px) tried in order: fast first, bigger only if needed
    qr: { ecLevel: 'M', margin: 4, dark: '#000000', light: '#ffffff' },
    updateLink: true,              // if the QR sits inside <a href>, point it at the new URL too
    toastMs: 3500,
  };

  /* =====================================================================
   * 1. CORE: decode / encode / replace (no UI; reuse these anywhere)
   * ===================================================================== */

  function isUrl(text) {
    try { return /^https?:$/.test(new URL(text).protocol); } catch { return false; }
  }

  function loadImage(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image.')); };
      img.src = url;
    });
  }

  /**
   * Decode a QR code from an image Blob/File.
   * Large images are drawn onto a downscaled canvas first so jsQR stays fast;
   * if nothing is found, it retries at a larger size (helps when the QR is
   * small inside a big screenshot).
   */
  async function scanFile(blob) {
    if (typeof jsQR !== 'function') throw new Error('The QR scanner library did not load (check your connection).');
    const img = await loadImage(blob);
    const w0 = img.naturalWidth, h0 = img.naturalHeight;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tried = new Set();

    for (const maxSide of CONFIG.scanSizes) {
      const scale = Math.min(1, maxSide / Math.max(w0, h0));
      const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
      if (tried.has(w)) continue; // image is already smaller than this size
      tried.add(w);

      canvas.width = w; canvas.height = h;
      ctx.fillStyle = '#fff';            // transparent PNGs → white background
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      const { data } = ctx.getImageData(0, 0, w, h);
      // attemptBoth also catches light-on-dark (dark-mode) QR codes
      const code = jsQR(data, w, h, { inversionAttempts: 'attemptBoth' });
      if (code && code.data) return code.data;
    }
    return null;
  }

  /** Build a QR matrix for `text` (UTF-8, auto version). Falls back to a lower error-correction level if the data is long. */
  function makeQr(text, ecLevel) {
    if (typeof qrcode !== 'function') throw new Error('The QR generator library did not load (check your connection).');
    qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s)); // exact UTF-8 bytes
    const levels = [ecLevel, 'L'].filter((v, i, a) => a.indexOf(v) === i);
    let lastErr;
    for (const level of levels) {
      try {
        const qr = qrcode(0, level); // 0 = smallest version that fits
        qr.addData(text, 'Byte');
        qr.make();
        return qr;
      } catch (e) { lastErr = e; }
    }
    throw new Error('That data is too long to fit in a QR code. (' + lastErr + ')');
  }

  /** QR matrix → crisp SVG string. `px` sets the intrinsic size (optional). */
  function qrToSvg(qr, { margin, dark, light }, px) {
    const n = qr.getModuleCount(), size = n + margin * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        let run = 1;                      // merge horizontal runs → smaller SVG
        while (c + run < n && qr.isDark(r, c + run)) run++;
        d += `M${c + margin} ${r + margin}h${run}v1h-${run}z`;
        c += run - 1;
      }
    }
    const dims = px ? ` width="${Math.round(px.w)}" height="${Math.round(px.h)}"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}"${dims} shape-rendering="crispEdges">` +
      `<rect width="${size}" height="${size}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
  }

  /** Paint a QR matrix onto an existing canvas, keeping its size. */
  function drawQrOnCanvas(qr, canvas, { margin, dark, light }) {
    const ctx = canvas.getContext('2d');
    const n = qr.getModuleCount(), size = n + margin * 2;
    const side = Math.min(canvas.width, canvas.height);
    const cell = side / size;
    const ox = (canvas.width - side) / 2, oy = (canvas.height - side) / 2;
    const edge = (i, o) => Math.round(o + i * cell);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = dark;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        const x0 = edge(c + margin, ox), y0 = edge(r + margin, oy);
        ctx.fillRect(x0, y0, edge(c + margin + 1, ox) - x0, edge(r + margin + 1, oy) - y0);
      }
    }
  }

  /**
   * Redraw the QR code shown by `target` so it encodes `text`.
   * Keeps the element's size, classes and position:
   *   <img>     → new src (same intrinsic size, so the layout doesn't shift)
   *   <canvas>  → repainted at its current resolution
   *   <svg>     → swapped for an <img> with the same id/class/style/size
   *   container → its contents replaced by a full-width <img>
   */
  function replace(target, text, options) {
    const o = Object.assign({}, CONFIG.qr, options);
    const qr = makeQr(text, o.ecLevel);
    const label = 'QR code: ' + text;
    const tag = target.tagName.toLowerCase();
    const toSrc = (px) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qrToSvg(qr, o, px));
    let el;

    if (tag === 'img') {
      const px = target.naturalWidth ? { w: target.naturalWidth, h: target.naturalHeight } : null;
      target.removeAttribute('srcset');  // srcset/<source> would override the new src
      target.removeAttribute('sizes');
      if (target.parentElement && target.parentElement.tagName === 'PICTURE') {
        target.parentElement.querySelectorAll('source').forEach((s) => s.remove());
      }
      target.src = toSrc(px);
      target.alt = label;
      el = target;
    } else if (tag === 'canvas') {
      drawQrOnCanvas(qr, target, o);
      target.setAttribute('role', 'img');
      target.setAttribute('aria-label', label);
      el = target;
    } else {
      const rect = target.getBoundingClientRect();
      const img = new Image();
      img.alt = label;
      if (tag === 'svg') {
        ['id', 'class', 'style'].forEach((a) => target.hasAttribute(a) && img.setAttribute(a, target.getAttribute(a)));
        img.src = toSrc({ w: rect.width, h: rect.height });
        target.replaceWith(img);
      } else {
        img.src = toSrc(null);
        img.style.cssText = 'display:block;width:100%;height:auto;';
        target.replaceChildren(img);
      }
      el = img;
    }

    if (CONFIG.updateLink && isUrl(text)) {
      const link = el.closest('a[href]');
      if (link) link.href = text;
    }
    el.setAttribute('data-qr-target', '');  // later swaps find it directly
    el.dispatchEvent(new CustomEvent('qrswap:replaced', { bubbles: true, detail: { text } }));
    return el;
  }

  /** The page's big QR: configured selector → [data-qr-target] → largest visible square image/canvas/svg (bonus if it mentions "qr"). */
  function findTarget() {
    if (CONFIG.targetSelector) {
      const el = document.querySelector(CONFIG.targetSelector);
      if (el) return el;
    }
    const marked = document.querySelector('[data-qr-target]');
    if (marked) return marked;

    let best = null, bestScore = 0;
    document.querySelectorAll('img, canvas, svg').forEach((el) => {
      if (el.tagName.toLowerCase() === 'svg' && el.parentElement && el.parentElement.closest('svg')) return;
      const r = el.getBoundingClientRect();
      if (r.width < 64 || r.height < 64) return;
      const ratio = r.width / r.height;
      if (ratio < 0.8 || ratio > 1.25) return;
      if (getComputedStyle(el).visibility === 'hidden') return;
      const hint = [el.id, el.getAttribute('class'), el.getAttribute('alt'), el.getAttribute('src')].join(' ');
      const score = r.width * r.height * (/qr/i.test(hint) ? 2 : 1);
      if (score > bestScore) { best = el; bestScore = score; }
    });
    return best;
  }

  let ui = null;
  const openModal = () => (ui || (ui = buildUi())).open();

  window.QRSwap = { scanFile, replace, findTarget, isUrl, open: openModal };

  /* =====================================================================
   * 2. UI: trigger word, modal and toast (lives in a shadow root so the
   *    page's CSS and the modal's CSS can't affect each other)
   * ===================================================================== */

  const CSS = `
    :host { all: initial; }
    *, *::before, *::after { box-sizing: border-box; }
    [hidden] { display: none !important; }
    dialog {
      width: min(420px, calc(100vw - 32px)); padding: 0; border: 0; border-radius: 14px;
      background: #fff; color: #1d1d1f; box-shadow: 0 24px 60px rgba(0,0,0,.25);
      font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    dialog::backdrop { background: rgba(15, 18, 25, .45); }
    .card { padding: 20px 22px 18px; display: grid; gap: 14px; }
    header { display: flex; align-items: center; justify-content: space-between; }
    h2 { margin: 0; font-size: 17px; font-weight: 600; }
    .x { border: 0; background: none; font-size: 22px; line-height: 1; color: #6e6e73; cursor: pointer; padding: 4px 6px; border-radius: 6px; }
    .x:hover { background: #f2f2f4; color: #1d1d1f; }
    .drop {
      position: relative; display: grid; place-items: center; min-height: 150px; padding: 12px;
      border: 1.5px dashed #c7c7cc; border-radius: 10px; background: #fafafa; cursor: pointer;
      text-align: center; color: #6e6e73; font-size: 14px; transition: border-color .15s, background .15s;
    }
    .drop:hover, .drop.over { border-color: #0a66ff; background: #f4f8ff; }
    .drop:focus-within { outline: 2px solid #0a66ff; outline-offset: 2px; }
    .drop input { position: absolute; width: 1px; height: 1px; opacity: 0; }
    .drop img { display: block; max-width: 100%; max-height: 220px; border-radius: 6px; }
    .drop .filled { display: grid; justify-items: center; }
    .drop .again { display: block; margin-top: 8px; font-size: 12px; }
    .status { margin: 0; min-height: 1.5em; font-size: 14px; color: #6e6e73; }
    .status.error { color: #c4271b; }
    footer { display: flex; justify-content: flex-end; gap: 8px; }
    .btn { font: inherit; font-size: 14px; font-weight: 500; padding: 8px 16px; border-radius: 8px; cursor: pointer; border: 1px solid #d2d2d7; background: #fff; color: #1d1d1f; }
    .btn:hover { background: #f5f5f7; }
    .btn.primary { background: #0a66ff; border-color: #0a66ff; color: #fff; }
    .btn.primary:hover { background: #0857d9; }
    .btn:disabled { opacity: .45; cursor: default; }
    .btn:focus-visible, .x:focus-visible { outline: 2px solid #0a66ff; outline-offset: 2px; }
    .toast {
      position: fixed; left: 50%; bottom: 28px; transform: translate(-50%, 12px); opacity: 0; pointer-events: none;
      max-width: min(520px, calc(100vw - 32px)); padding: 10px 16px; border-radius: 10px;
      background: #1d1d1f; color: #fff; box-shadow: 0 10px 30px rgba(0,0,0,.25);
      font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      transition: opacity .2s, transform .2s; z-index: 2147483647; overflow-wrap: anywhere;
    }
    .toast.show { opacity: 1; transform: translate(-50%, 0); }
    .toast small { display: block; opacity: .7; }
  `;

  const HTML = `
    <dialog aria-labelledby="t">
      <div class="card">
        <header>
          <h2 id="t">Replace QR code</h2>
          <button type="button" class="x" aria-label="Close">×</button>
        </header>
        <label class="drop">
          <input type="file" accept="image/*">
          <span class="empty">Choose a screenshot with a QR code<br><small>or drop / paste it here</small></span>
          <span class="filled" hidden><img alt="Uploaded image preview"><span class="again">Click to choose a different image</span></span>
        </label>
        <p class="status" role="status" aria-live="polite"></p>
        <footer>
          <button type="button" class="btn cancel">Cancel</button>
          <button type="button" class="btn primary scan" disabled>Scan &amp; replace</button>
        </footer>
      </div>
    </dialog>
    <div class="toast" role="status" aria-live="polite"></div>
  `;

  function buildUi() {
    const host = document.createElement('qr-swap-ui');
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${CSS}</style>${HTML}`;
    document.body.appendChild(host);

    const $ = (s) => root.querySelector(s);
    const dialog = $('dialog'), input = $('input'), drop = $('.drop');
    const empty = $('.empty'), filled = $('.filled'), preview = $('.filled img');
    const status = $('.status'), scanBtn = $('.scan'), toast = $('.toast');
    let file = null, previewUrl = null, toastTimer = 0;

    const setStatus = (msg, isError) => { status.textContent = msg || ''; status.classList.toggle('error', !!isError); };

    function setFile(f) {
      if (!f) return;
      if (!f.type.startsWith('image/')) { setStatus('That file isn’t an image. Please choose a PNG, JPG or similar.', true); return; }
      file = f;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(f);
      preview.src = previewUrl;
      empty.hidden = true; filled.hidden = false;
      scanBtn.disabled = false;
      setStatus('');
    }

    function reset() {
      file = null;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null;
      preview.removeAttribute('src');
      input.value = '';
      empty.hidden = false; filled.hidden = true;
      scanBtn.disabled = true; scanBtn.textContent = 'Scan & replace';
      setStatus('');
    }

    function showToast(main, sub) {
      toast.innerHTML = '';
      toast.append(main);
      if (sub) { const s = document.createElement('small'); s.textContent = sub; toast.append(s); }
      toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove('show'), CONFIG.toastMs);
    }

    // --- Scan → decode → re-encode → replace -------------------------------
    async function scanAndReplace() {
      if (!file) return;
      scanBtn.disabled = true; scanBtn.textContent = 'Scanning…';
      setStatus('Scanning…');
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); // let "Scanning…" paint

      try {
        const text = await scanFile(file);
        if (!text) {
          setStatus('No QR code found in this image. Try a sharper screenshot or crop closer to the code.', true);
          return;
        }
        const target = findTarget();
        if (!target) {
          setStatus('Found the QR code, but couldn’t find the QR on this page to replace. Add data-qr-target to it.', true);
          return;
        }
        replace(target, text);
        dialog.close();
        const short = text.length > 90 ? text.slice(0, 87) + '…' : text;
        showToast('QR code updated', isUrl(text) ? short : short + ' (text, not a link)');
      } catch (err) {
        setStatus(err.message || String(err), true);
      } finally {
        scanBtn.disabled = !file; scanBtn.textContent = 'Scan & replace';
      }
    }

    // --- Wiring ------------------------------------------------------------
    input.addEventListener('change', () => setFile(input.files[0]));
    scanBtn.addEventListener('click', scanAndReplace);
    $('.cancel').addEventListener('click', () => dialog.close());
    $('.x').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); }); // backdrop click
    dialog.addEventListener('close', reset);

    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => {
      e.preventDefault(); drop.classList.remove('over');
      setFile(e.dataTransfer.files[0]);
    });
    // Paste a screenshot straight from the clipboard while the modal is open
    document.addEventListener('paste', (e) => {
      if (!dialog.open) return;
      const item = [...(e.clipboardData ? e.clipboardData.items : [])].find((i) => i.type.startsWith('image/'));
      if (item) { e.preventDefault(); setFile(item.getAsFile()); }
    });

    return { open: () => { if (!dialog.open) { reset(); dialog.showModal(); } } };
  }

  /** Wrap the first "Proficiency" (preferring one inside a list item) in a clickable span. */
  function attachTrigger() {
    let trigger = document.querySelector('[data-qr-swap-trigger]');
    if (!trigger) {
      const word = CONFIG.triggerWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp('\\b' + word + '\\b');
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => re.test(n.nodeValue) && !n.parentElement.closest('script, style, textarea, title')
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
      });
      const matches = [];
      while (walker.nextNode()) matches.push(walker.currentNode);
      const node = matches.find((n) => n.parentElement.closest('li')) || matches[0];
      if (!node) { console.warn('[qr-swap] Trigger word "' + CONFIG.triggerWord + '" not found on the page.'); return; }

      const m = node.nodeValue.match(re);
      const wordNode = node.splitText(m.index);
      wordNode.splitText(m[0].length);
      trigger = document.createElement('span');
      wordNode.parentNode.insertBefore(trigger, wordNode);
      trigger.appendChild(wordNode);
    }

    trigger.setAttribute('data-qr-swap-trigger', '');
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('tabindex', '0');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.style.cursor = 'pointer';

    const open = (e) => { e.preventDefault(); openModal(); };
    trigger.addEventListener('click', open);
    trigger.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attachTrigger);
  else attachTrigger();
})();
