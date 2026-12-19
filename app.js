'use strict';
const $ = (s) => document.querySelector(s);
const MAX_SIDE = 1200;          // resolução interna do desenho
const MAX_UNDO = 10;
const COLORS = ['#e53935','#ff7043','#ffb300','#fdd835','#9ccc65','#43a047','#26a69a','#29b6f6',
                '#1e88e5','#5e35b1','#ab47bc','#ec407a','#f5cba7','#e0ac69','#8d6e63','#5d4037','#bdbdbd','#212121'];

const st = { page: null, tool: 'fill', color: COLORS[0], size: 22, W: 0, H: 0, mask: null, undo: [], drawing: false, last: null, dirty: false };
const paint = $('#paint'), lines = $('#lines'), board = $('#board'), stage = $('#stage');
const pctx = paint.getContext('2d', { willReadFrequently: true });
const lctx = lines.getContext('2d', { willReadFrequently: true });

/* ---------- armazenamento local (progresso fica no aparelho) ---------- */
const db = {
  _p: null,
  open() {
    return this._p ||= new Promise((res, rej) => {
      const r = indexedDB.open('colorir-luz', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  },
  async get(k) { try { const d = await this.open(); return await new Promise((res) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null); }); } catch { return null; } },
  async set(k, v) { try { const d = await this.open(); await new Promise((res) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = res; }); } catch {} },
  async del(k) { try { const d = await this.open(); await new Promise((res) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = res; t.onerror = res; }); } catch {} },
};

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200); }
function show(id) { document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id)); }

/* ---------- galeria ---------- */
let album = (() => { try { return localStorage.getItem('album'); } catch { return null; } })() || ALBUMS[0].id;
function buildChips() {
  const c = $('#chips'); c.innerHTML = '';
  for (const a of ALBUMS) {
    const b = document.createElement('button'); b.className = 'chip' + (a.id === album ? ' active' : '');
    b.textContent = `${a.nome} (${PAGES.filter((p) => p.album === a.id).length})`;
    b.onclick = () => { album = a.id; try { localStorage.setItem('album', album); } catch {} buildChips(); buildHome(); $('#grid').scrollTop = 0; };
    c.appendChild(b);
  }
}
async function buildHome() {
  const grid = $('#grid'); grid.innerHTML = '';
  const frag = document.createDocumentFragment();
  await Promise.all(PAGES.filter((p) => p.album === album).map(async (p) => {
    const thumb = await db.get('thumb:' + p.id);
    const b = document.createElement('button'); b.className = 'card'; b.dataset.i = PAGES.indexOf(p);
    b.innerHTML = `<img alt="" loading="lazy" decoding="async" src="${thumb || p.src.replace('pages/', 'thumbs/')}"><b>${p.nome}</b>`;
    b.onclick = () => openPage(p);
    return b;
  })).then((bs) => bs.sort((a, b) => a.dataset.i - b.dataset.i).forEach((b) => frag.appendChild(b)));
  grid.appendChild(frag);
}

/* baixar todos os desenhos para usar sem internet */
$('#offlineBtn').onclick = async () => {
  const btn = $('#offlineBtn'); btn.disabled = true; let n = 0;
  for (const p of PAGES) { try { await fetch(p.src); await fetch(p.src.replace('pages/', 'thumbs/')); } catch { toast('Sem conexão. Tente de novo com internet.'); btn.disabled = false; return; } btn.textContent = `⬇ Baixando… ${++n}/${PAGES.length}`; }
  btn.textContent = '✅ Tudo salvo para usar sem internet'; localStorage.setItem('offlineAll', '1');
};
try { if (localStorage.getItem('offlineAll')) $('#offlineBtn').textContent = '✅ Tudo salvo para usar sem internet'; } catch {}

/* ---------- abrir desenho ---------- */
function loadImg(src) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }); }

async function openPage(p) {
  st.page = p; $('#pageName').textContent = p.nome; show('studio');
  const img = await loadImg(p.src);
  const nw = img.naturalWidth || 1000, nh = img.naturalHeight || 1000;
  const k = Math.min(1, MAX_SIDE / Math.max(nw, nh)) * (nw < 800 && nh < 800 ? MAX_SIDE / Math.max(nw, nh) : 1);
  const W = Math.round(nw * k), H = Math.round(nh * k);
  st.W = W; st.H = H;
  for (const c of [paint, lines]) { c.width = W; c.height = H; }
  lctx.fillStyle = '#fff'; lctx.fillRect(0, 0, W, H); lctx.drawImage(img, 0, 0, W, H);
  // máscara: pixels escuros = linha (barreira do balde)
  const d = lctx.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
  for (let i = 0, j = 0; j < m.length; i += 4, j++) m[j] = (d[i] + d[i + 1] + d[i + 2]) / 3 < 170 ? 1 : 0;
  st.mask = m;
  pctx.fillStyle = '#fff'; pctx.fillRect(0, 0, W, H);
  const saved = await db.get('paint:' + p.id);
  if (saved) { try { pctx.drawImage(await loadImg(saved), 0, 0, W, H); } catch {} }
  st.undo = []; st.dirty = false; updateUndo(); fit();
}

function fit() {
  if (!st.W) return;
  const r = stage.getBoundingClientRect(), pw = r.width - 24, ph = r.height - 8;
  const s = Math.min(pw / st.W, ph / st.H);
  board.style.width = Math.floor(st.W * s) + 'px'; board.style.height = Math.floor(st.H * s) + 'px';
}
addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250));

/* ---------- desfazer ---------- */
function snap() { st.undo.push(pctx.getImageData(0, 0, st.W, st.H)); if (st.undo.length > MAX_UNDO) st.undo.shift(); updateUndo(); }
function updateUndo() { $('#undoBtn').style.opacity = st.undo.length ? 1 : .4; }
$('#undoBtn').onclick = () => { const s = st.undo.pop(); if (s) { pctx.putImageData(s, 0, 0); st.dirty = true; queueSave(); } updateUndo(); };

/* ---------- balde de tinta ---------- */
function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }

function floodFill(sx, sy) {
  const { W, H, mask: m } = st;
  // se tocou na linha, procura o pixel livre mais próximo (até 5px)
  if (m[sy * W + sx]) {
    let found = false;
    for (let r = 1; r <= 5 && !found; r++) for (let dy = -r; dy <= r && !found; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = sx + dx, y = sy + dy;
      if (x >= 0 && y >= 0 && x < W && y < H && !m[y * W + x]) { sx = x; sy = y; found = true; break; }
    }
    if (!found) return false;
  }
  snap();
  let reg = new Uint8Array(W * H); const stack = [sx, sy];
  while (stack.length) {
    const y = stack.pop(), x = stack.pop(), row = y * W;
    if (reg[row + x] || m[row + x]) continue;
    let l = x, r = x;
    while (l > 0 && !m[row + l - 1] && !reg[row + l - 1]) l--;
    while (r < W - 1 && !m[row + r + 1] && !reg[row + r + 1]) r++;
    for (let k = l; k <= r; k++) reg[row + k] = 1;
    for (const ny of [y - 1, y + 1]) {
      if (ny < 0 || ny >= H) continue;
      let span = false;
      for (let k = l; k <= r; k++) {
        const j = ny * W + k, ok = !m[j] && !reg[j];
        if (ok && !span) { stack.push(k, ny); span = true; } else if (!ok) span = false;
      }
    }
  }
  // engrossa 2px sobre a linha para não deixar frestas brancas nas bordas suavizadas
  for (let pass = 0; pass < 2; pass++) {
    const nr = reg.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (m[i] && !reg[i] && (reg[i - 1] || reg[i + 1] || reg[i - W] || reg[i + W])) nr[i] = 1;
    }
    reg = nr;
  }
  const img = pctx.getImageData(0, 0, W, H), d = img.data, [cr, cg, cb] = hexRGB(st.color);
  for (let i = 0, j = 0; j < reg.length; i += 4, j++) if (reg[j]) { d[i] = cr; d[i + 1] = cg; d[i + 2] = cb; d[i + 3] = 255; }
  pctx.putImageData(img, 0, 0);
  return true;
}

/* ---------- lápis / borracha (funciona com dedo e com caneta de tablet) ---------- */
function pos(e) { const r = paint.getBoundingClientRect(); return [(e.clientX - r.left) * st.W / r.width, (e.clientY - r.top) * st.H / r.height]; }
function strokeTo(x, y, pressure) {
  const w = st.size * (pressure && pressure !== .5 ? .4 + pressure * 1.2 : 1);
  pctx.lineCap = pctx.lineJoin = 'round'; pctx.lineWidth = w;
  pctx.strokeStyle = st.tool === 'eraser' ? '#fff' : st.color;
  pctx.beginPath(); pctx.moveTo(st.last[0], st.last[1]); pctx.lineTo(x, y); pctx.stroke(); st.last = [x, y];
}
paint.addEventListener('pointerdown', (e) => {
  if (!st.mask) return; e.preventDefault();
  const [x, y] = pos(e);
  if (st.tool === 'fill') {
    if (floodFill(Math.round(x), Math.round(y))) { st.dirty = true; queueSave(); }
    return;
  }
  snap(); paint.setPointerCapture(e.pointerId); st.drawing = true; st.last = [x, y]; strokeTo(x + .01, y, e.pressure);
});
paint.addEventListener('pointermove', (e) => {
  if (!st.drawing) return; e.preventDefault();
  for (const ev of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) { const [x, y] = pos(ev); strokeTo(x, y, ev.pressure); }
});
const endStroke = () => { if (st.drawing) { st.drawing = false; st.dirty = true; queueSave(); } };
paint.addEventListener('pointerup', endStroke); paint.addEventListener('pointercancel', endStroke);

/* ---------- salvar progresso e exportar ---------- */
function composite() {
  const c = document.createElement('canvas'); c.width = st.W; c.height = st.H; const x = c.getContext('2d');
  x.drawImage(paint, 0, 0); x.globalCompositeOperation = 'multiply'; x.drawImage(lines, 0, 0); return c;
}
function queueSave() { clearTimeout(queueSave._t); queueSave._t = setTimeout(saveProgress, 600); }
async function saveProgress() {
  if (!st.page || !st.dirty) return; st.dirty = false;
  await db.set('paint:' + st.page.id, paint.toDataURL('image/png'));
  const t = document.createElement('canvas'); t.width = 360; t.height = Math.round(360 * st.H / st.W);
  t.getContext('2d').drawImage(composite(), 0, 0, t.width, t.height);
  await db.set('thumb:' + st.page.id, t.toDataURL('image/jpeg', .8));
}
$('#saveBtn').onclick = async () => {
  await saveProgress();
  const blob = await new Promise((r) => composite().toBlob(r, 'image/png'));
  const file = new File([blob], `${st.page.id}-colorido.png`, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Meu desenho' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Desenho salvo! 🎉');
};
$('#backBtn').onclick = async () => { await saveProgress(); show('home'); st.page = null; buildHome(); };
$('#clearBtn').onclick = async () => {
  if (!confirm('Apagar tudo e começar de novo?')) return;
  snap(); pctx.fillStyle = '#fff'; pctx.fillRect(0, 0, st.W, st.H);
  await db.del('paint:' + st.page.id); await db.del('thumb:' + st.page.id); st.dirty = false;
};
addEventListener('pagehide', saveProgress);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveProgress(); });

/* ---------- barra de ferramentas ---------- */
document.querySelectorAll('.tool[data-tool]').forEach((b) => b.onclick = () => {
  st.tool = b.dataset.tool; document.querySelectorAll('.tool[data-tool]').forEach((x) => x.classList.toggle('active', x === b));
  paint.style.cursor = st.tool === 'fill' ? 'cell' : 'crosshair';
});
document.querySelectorAll('#sizes button').forEach((b) => b.onclick = () => {
  st.size = +b.dataset.size; document.querySelectorAll('#sizes button').forEach((x) => x.classList.toggle('active', x === b));
  if (st.tool === 'fill') $('.tool[data-tool=brush]').click();
});
function buildPalette() {
  const pal = $('#palette');
  COLORS.forEach((c, i) => {
    const b = document.createElement('button'); b.className = 'sw' + (i === 0 ? ' active' : ''); b.style.background = c; b.setAttribute('aria-label', c);
    b.onclick = () => selectColor(c, b); pal.appendChild(b);
  });
  const cu = document.createElement('label'); cu.className = 'sw custom'; cu.innerHTML = '<input type="color" value="#ff0000">';
  cu.querySelector('input').oninput = (e) => selectColor(e.target.value, cu); pal.appendChild(cu);
}
function selectColor(c, el) {
  st.color = c; document.querySelectorAll('.sw').forEach((x) => x.classList.toggle('active', x === el));
  if (st.tool === 'eraser') $('.tool[data-tool=brush]').click();
}

/* ---------- instalar como app (PWA) ---------- */
let deferred;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#installBtn').hidden = false; });
$('#installBtn').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#installBtn').hidden = true; };
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (isIOS && !navigator.standalone) {
  const b = $('#installBtn'); b.hidden = false; b.textContent = '📲 Como instalar no iPhone/iPad';
  b.onclick = () => alert('Toque no botão Compartilhar (quadrado com seta) e depois em "Adicionar à Tela de Início".');
}
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));

buildPalette(); buildChips(); buildHome();
