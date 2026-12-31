{
const { TARGETS, CALIBERS, outer, score, stats, calibration } = Targets, V = Vision;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nf = (v, d = 1) => (+v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const when = t => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const r1 = v => Math.round(v * 10) / 10;

// ---------- Speicher: sofort auf dem Gerät, dazu im Claude-Konto, wenn verfügbar ----------
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem('st-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('st-' + k, JSON.stringify(v)); return true; } catch { return false; } } };
const set = Object.assign({ type: 'auto', cal: 9, sound: 'voice', laserSens: .5, last: 'p25', range: 'all', from: '' }, ls.get('settings', {}));
const saveSet = () => ls.set('settings', set);
let all = ls.get('sessions', {}), col = null, queue = Promise.resolve();
const valid = s => s && typeof s.id === 'string' && Number.isFinite(s.t) && TARGETS[s.type] && Array.isArray(s.shots) && s.shots.every(p => [p.x, p.y, p.v].every(Number.isFinite));
// Eine Karte ist eine ausgewertete Scheibe und gehört über sid zu einer Session. Beide liegen im selben Speicher.
const isSess = s => s && s.kind === 'session' && typeof s.id === 'string' && Number.isFinite(s.t) && (s.mode === 'foto' || s.mode === 'laser');
const known = s => valid(s) || isSess(s);
const cards = () => Object.values(all).filter(s => !s.del && valid(s) && s.shots.length).sort((a, b) => b.t - a.t);
const newId = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const push = s => { if (col) queue = queue.then(() => col.doc(s.id).set(JSON.parse(JSON.stringify(s)))).catch(() => { storeState('Speichern im Konto fehlgeschlagen. Die Daten liegen auf diesem Gerät.'); }); };
function put(s, sync = true) { s.u = Date.now(); all[s.id] = s; if (!ls.set('sessions', all)) storeState('Der Browser lässt hier kein Speichern zu.'); if (sync) push(s); }
// ---------- Sessions ----------
const IDLE = 12 * 36e5; // Eine vergessene Session gilt nach 12 Stunden als beendet
const getSess = id => { const s = all[id]; return isSess(s) && !s.del ? s : null; };
const cardsOf = sid => cards().filter(c => c.sid === sid).reverse();
const openSess = mode => Object.values(all).filter(s => isSess(s) && !s.del && s.mode === mode && !s.end && Date.now() - s.a < IDLE).sort((a, b) => b.a - a.a)[0] || null;
const touch = s => { s.a = Date.now(); put(s); };
const ensureSess = mode => { const s = openSess(mode) || { id: newId(), kind: 'session', mode, t: Date.now(), note: '' }; touch(s); return s; };
function endSess(s) { if (cardsOf(s.id).length) { s.end = Date.now(); put(s); } else put({ id: s.id, del: true, t: s.t }); }
// Karten nach Session bündeln, neueste zuerst. Ältere Karten ohne Session stehen für sich.
function bundles(list) {
  const m = new Map(); for (const c of list) { const s = getSess(c.sid), k = s ? s.id : c.id; if (!m.has(k)) m.set(k, { id: k, t: s ? s.t : c.t, mode: c.mode, note: s ? s.note : c.note, cards: [] }); m.get(k).cards.unshift(c); }
  return [...m.values()].sort((a, b) => b.t - a.t);
}
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const totals = list => { const a = stats(list.flatMap(c => c.shots)); return `${many(list.length, 'Karte', 'Karten')}, ${a.sum} Ringe mit ${a.n} Schuss`; };
function sessPanel(mode) {
  const s = openSess(mode), box = $(mode === 'foto' ? 'ph-sess' : 'la-sess');
  if (mode === 'foto') { $('ph-shoot').hidden = !s; $('ph-edit').hidden = !(P.saved && all[P.saved] && !all[P.saved].del); } else $('la-cam').textContent = s ? 'Kamera starten' : 'Session starten';
  if (!s) { box.innerHTML = '<p>Alle Karten eines Trainings kommen in eine Session. Am Ende siehst du das Schussbild über alle Karten.</p>' + (mode === 'foto' ? '<button class="btn main" data-a="start">Session starten</button>' : ''); }
  else { const c = cardsOf(s.id); box.innerHTML = `<div class="sess"><b>Laufende Session</b><p>Seit ${when(s.t)}. ${c.length ? totals(c) + '.' : 'Noch keine Karte.'}</p><div class="row">${c.length ? '<button class="btn" data-a="view">Auswertung</button>' : ''}<button class="btn" data-a="end">Session beenden</button></div></div>`; }
  box.onclick = e => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    if (a === 'start') { ensureSess(mode); return sessPanel(mode); }
    if (a === 'end') { const n = cardsOf(s.id).length; endSess(s); phMsg(''); if (!n) return sessPanel(mode); }
    sessionView(s.id);
  };
}
const storeState = t => $('store-state').textContent = t;
const APP = !!document.querySelector('link[rel=manifest]'); // installierbare Fassung ohne Claude-Konto
async function connect() {
  if (APP) { navigator.storage?.persist?.().catch(() => {}); $('backup').hidden = false; }
  storeState('Trainings werden auf diesem Gerät gespeichert.');
  try {
    const [db, user] = await Promise.all([window.claude?.use?.('db'), window.claude?.use?.('user')]);
    const id = db && await user?.id(); if (!id) return;
    const c = db.collection('data/users/' + id), snap = await c.get(), seen = new Set();
    for (const d of snap.docs) { const s = JSON.parse(JSON.stringify(d.data())); seen.add(s.id); if ((s.del || known(s)) && !(all[s.id]?.u >= s.u)) all[s.id] = s; else if (all[s.id]?.u > s.u) seen.delete(s.id); }
    col = c; ls.set('sessions', all);
    for (const s of Object.values(all)) if (!seen.has(s.id)) push(s);
    storeState('Trainings werden in deinem Claude-Konto gespeichert und sind auf allen Geräten da.');
    if (view === 'home' || view === 'stats') show(view);
  } catch { /* bleibt auf dem Gerät */ }
}

// ---------- Scheibe zeichnen ----------
function drawTarget(type, shots, o = {}) {
  const t = TARGETS[type], R = outer(t) / 2, e = o.view ? o.view.e : o.zoom ? t.black / 2 * 1.08 : o.ext || R * 1.04, rb = t.black / 2, cal = o.cal || 5.6, lw = e * .004;
  let s = `<svg viewBox="${(o.view?.x || 0) - e} ${(o.view?.y || 0) - e} ${2 * e} ${2 * e}" role="img" aria-label="Scheibe mit ${shots.length} Schüssen">`;
  if (o.img) s += `<image href="${o.img}" x="${-o.ext}" y="${-o.ext}" width="${2 * o.ext}" height="${2 * o.ext}"/>`;
  else s += `<rect x="${-e}" y="${-e}" width="${2 * e}" height="${2 * e}" fill="#f6f5f1"/><circle r="${rb}" fill="#161616"/>`;
  for (const [n, d] of Object.entries(t.rings)) s += `<circle r="${d / 2}" fill="none" stroke="${o.img ? '#1fb4ff' : d <= t.black ? '#d8d8d4' : '#333'}" stroke-width="${lw}" ${o.img ? 'opacity=".75"' : ''}/>`;
  if (!o.img && !o.mini) {
    s += `<circle r="${t.inner / 2}" fill="none" stroke="#d8d8d4" stroke-width="${lw * .6}"/>`;
    const ks = Object.keys(t.rings).map(Number), w = (t.rings[8] - t.rings[9]) / 2, fs = Math.min(w * .55, e * .06);
    for (const n of ks) if (n < 10) { const r = t.rings[n] / 2 - w / 2; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) s += `<text x="${a * r}" y="${b * r + fs * .35}" font-size="${fs}" text-anchor="middle" font-family="Barlow,sans-serif" fill="${r < rb ? '#d8d8d4' : '#333'}">${n}</text>`; }
  }
  const m = Math.max(cal / 2, e * (o.mini ? .05 : .016));
  shots.forEach((p, i) => {
    const on = o.sel === i || (o.last && i === shots.length - 1);
    // Beim Verschieben nur ein Ring, damit das Loch darunter sichtbar bleibt
    if (on && o.view) { s += `<circle data-i="${i}" cx="${p.x}" cy="${p.y}" r="${m}" fill="#ff3d0a" fill-opacity=".12" stroke="#ff3d0a" stroke-width="${e * .014}"/>`; return; }
    s += `<circle data-i="${i}" cx="${p.x}" cy="${p.y}" r="${m}" fill="${on ? '#ff3d0a' : o.raw ? '#8b8b88' : '#ff6a40'}" fill-opacity="${on ? 1 : .72}" stroke="#fff" stroke-width="${e * (on ? .009 : .004)}"/>`;
  });
  if (o.center && shots.length > 1) { const c = stats(o.center === true ? shots : o.center), k = e * .045; s += `<path d="M${c.cx - k} ${c.cy}h${2 * k}M${c.cx} ${c.cy - k}v${2 * k}" stroke="#fff" stroke-width="${e * .016}"/><path d="M${c.cx - k} ${c.cy}h${2 * k}M${c.cx} ${c.cy - k}v${2 * k}" stroke="#0a84d6" stroke-width="${e * .008}"/>`; }
  return s + '</svg>';
}
const where = (x, y) => { const a = [Math.abs(x) >= 1 && `${nf(Math.abs(x), 0)} mm ${x > 0 ? 'rechts' : 'links'}`, Math.abs(y) >= 1 && `${nf(Math.abs(y), 0)} mm ${y > 0 ? 'tief' : 'hoch'}`].filter(Boolean); return a.length ? a.join(', ') : 'genau in der Mitte'; };
const label = p => p.in ? '10x' : p.v;
const rate = (type, cal, x, y) => { const s = score(TARGETS[type], x, y, cal); return { x: r1(x), y: r1(y), v: s.v, in: s.x }; };

// Ringe über ein Kamerabild legen, optional mit vier ziehbaren Griffen
function overlay(stage, w, h, H, type, pts, onDrag) {
  let svg = stage.querySelector('svg'); if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); stage.append(svg); }
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`); stage.classList.toggle('align', !!pts);
  if (!H) { svg.innerHTML = ''; return; }
  const t = TARGETS[type], k = Math.max(w, h) / 500;
  const path = r => 'M' + Array.from({ length: 72 }, (_, i) => V.apply(H, Math.cos(i / 36 * Math.PI) * r, Math.sin(i / 36 * Math.PI) * r).map(r1).join(' ')).join('L') + 'Z';
  svg.innerHTML = Object.values(t.rings).map(d => `<path d="${path(d / 2)}" fill="none" stroke="#1fb4ff" stroke-width="${d === t.black ? 2 * k : k}" opacity=".85"/>`).join('') +
    (pts || []).map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="${22 * k}" fill="#fff" fill-opacity=".01"/><circle cx="${p[0]}" cy="${p[1]}" r="${9 * k}" fill="#ff3d0a" fill-opacity=".5" stroke="#fff" stroke-width="${2 * k}"/>`).join('');
  if (pts) svg.onpointerdown = e => {
    const m = svg.getScreenCTM().inverse(), pos = q => { const a = new DOMPoint(q.clientX, q.clientY).matrixTransform(m); return [a.x, a.y]; };
    const s = pos(e); let b = 0; pts.forEach((p, i) => { if (Math.hypot(p[0] - s[0], p[1] - s[1]) < Math.hypot(pts[b][0] - s[0], pts[b][1] - s[1])) b = i; });
    const o = [pts[b][0] - s[0], pts[b][1] - s[1]]; svg.setPointerCapture(e.pointerId);
    svg.onpointermove = q => { const p = pos(q); pts[b] = [p[0] + o[0], p[1] + o[1]]; onDrag(); };
    svg.onpointerup = svg.onpointercancel = () => svg.onpointermove = null;
  }; else svg.onpointerdown = null;
}
const defaultPts = (w, h) => { const r = Math.min(w, h) * .22; return [[w / 2, h / 2 - r], [w / 2 + r, h / 2], [w / 2, h / 2 + r], [w / 2 - r, h / 2]]; };
const typeOptions = auto => (auto ? '<option value="auto">Automatisch erkennen</option>' : '') + Object.entries(TARGETS).map(([k, t]) => `<option value="${k}">${t.name}</option>`).join('');
const chosen = id => set.type !== 'auto' ? set.type : id || set.last;
const calFor = type => type === 'ap10' ? 4.5 : +set.cal;

// ---------- Ansichten ----------
let view = 'home';
function show(v) {
  if (view === 'laser' && v !== 'laser') stopLaser();
  view = v; for (const s of document.querySelectorAll('main>section')) s.hidden = s.id !== 'v-' + v;
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.v === v || ((v === 'detail' || v === 'session') && b.dataset.v === 'stats'));
  if (v === 'home') home(); if (v === 'stats') statsView(); if (v === 'photo') sessPanel('foto'); if (v === 'laser') sessPanel('laser');
}
const go = v => { show(v); scrollTo(0, 0); };
document.querySelector('nav').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.v); };
$('go-photo').onclick = () => go('photo'); $('go-laser').onclick = () => go('laser');
function home() {
  const b = bundles(cards())[0], c = b?.cards.at(-1), open = b && getSess(b.id) && openSess(b.mode)?.id === b.id;
  $('home-target').innerHTML = drawTarget(c?.type || (set.type === 'auto' ? set.last : set.type), b ? b.cards.filter(q => q.type === c.type).flatMap(q => q.shots) : [], { cal: c?.cal });
  $('home-last').textContent = b ? `${open ? 'Laufende' : 'Letzte'} Session vom ${when(b.t)}: ${totals(b.cards)}.` : 'Noch keine Session gespeichert.';
}
$('set-type').innerHTML = typeOptions(true); $('ph-type').innerHTML = typeOptions();
$('set-cal').innerHTML = CALIBERS.map(([v, n]) => `<option value="${v}">${n}</option>`).join('');
$('set-type').value = set.type; $('set-cal').value = set.cal; $('set-sound').value = set.sound; $('la-sens').value = set.laserSens;
$('set-type').onchange = e => { set.type = e.target.value; saveSet(); home(); };
$('set-cal').onchange = e => { set.cal = +e.target.value; saveSet(); };
$('set-sound').onchange = e => { set.sound = e.target.value; saveSet(); };

// ---------- Modus 1: beschossene Scheibe ----------
const P = { sel: -1, zoom: false, undo: [] };
const phMsg = t => { $('ph-msg').hidden = !t; $('ph-msg').textContent = t || ''; };
const phShow = id => { for (const k of ['start', 'align', 'result']) $('ph-' + k).hidden = k !== id; };
const later = () => new Promise(r => setTimeout(r, 40));
async function openFile(e) {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  phMsg('Foto wird geladen …'); const url = URL.createObjectURL(f), im = new Image(); im.src = url;
  try { await im.decode(); } catch { URL.revokeObjectURL(url); return phMsg('Dieses Bild kann der Browser nicht öffnen. Bitte ein JPEG oder PNG wählen.'); }
  const k = Math.min(1, 2200 / Math.max(im.naturalWidth, im.naturalHeight)), c = $('ph-canvas');
  c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
  c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
  P.demo = false; analyse();
}
$('ph-cam').onchange = $('ph-file').onchange = openFile;
$('ph-demo').onclick = async () => {
  phMsg('Beispiel wird gezeichnet …'); await later();
  const c = $('ph-canvas'), H = V.camera(1100, 1400, 1100, 720, 14, -11, 2), g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 95;
  const holes = Array.from({ length: 10 }, (_, i) => ({ x: g() + 12, y: g() - 8, fill: i % 2 ? 70 : 95 })); c.width = 1100; c.height = 1400;
  c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(V.render(TARGETS.p25, H, 1100, 1400, { holes, cal: 9 }), 1100, 1400), 0, 0);
  P.demo = true; analyse();
};
async function analyse() {
  phShow(''); phMsg('Scheibe wird gesucht …'); await later();
  const c = $('ph-canvas'); P.px = c.getContext('2d').getImageData(0, 0, c.width, c.height); P.w = c.width; P.h = c.height; P.t = Date.now(); P.saved = null; $('ph-note').value = '';
  const g = V.gray(P.px.data, P.w, P.h), id = P.demo ? 'p25' : null;
  const pose = V.identify(g, !id && set.type !== 'auto' ? { [set.type]: TARGETS[set.type] } : TARGETS);
  P.type = id || chosen(pose?.id); P.cal = P.demo ? 9 : calFor(P.type);
  if (!pose) { P.pts = defaultPts(P.w, P.h); phMsg('Ich habe den schwarzen Spiegel nicht sicher gefunden. Bitte richte die Punkte selbst aus.'); return align(); }
  P.H = pose.H; P.unsure = !pose.rings; if (pose.id && !P.demo) { set.last = P.type; saveSet(); }
  await evaluate();
}
function align() {
  P.H ||= V.fromHandles(P.pts, TARGETS[P.type].black / 2); P.pts ||= V.pointsOf(P.H, TARGETS[P.type].black / 2);
  $('ph-type').value = P.type; phShow('align');
  const draw = () => { const H = V.fromHandles(P.pts, TARGETS[P.type].black / 2); if (H) P.H = H; overlay($('ph-stage'), P.w, P.h, P.H, P.type, P.pts, draw); }; draw();
  $('ph-type').onchange = e => { P.type = e.target.value; P.cal = calFor(P.type); draw(); };
}
$('ph-realign').onclick = () => { P.pts = null; phMsg(''); align(); };
$('ph-align-ok').onclick = () => { P.unsure = false; set.last = P.type; saveSet(); evaluate(); };
async function evaluate() {
  phShow(''); phMsg('Einschüsse werden gesucht …'); await later();
  const t = TARGETS[P.type]; P.ext = outer(t) / 2 * 1.06; const n = V.rectSize(P.ext, P.cal);
  P.rect = V.rectify(P.px.data, P.w, P.h, P.H, P.ext, n); P.n = n;
  const c = document.createElement('canvas'); c.width = c.height = n; c.getContext('2d').putImageData(new ImageData(P.rect, n, n), 0, 0); P.img = c.toDataURL('image/jpeg', .85);
  detect(); phMsg(P.unsure ? 'Die Ringlinien waren nicht klar zu erkennen. Bitte prüfe, ob die blauen Ringe passen, sonst „Ausrichten“.' : ''); phShow('result');
}
function detect() {
  P.shots = V.findHoles(P.rect, P.n, P.ext, TARGETS[P.type], P.cal, +$('ph-sens').value).map(h => rate(P.type, P.cal, h.x, h.y)).sort((a, b) => b.v - a.v || Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  P.sel = -1; P.undo = []; phDraw();
}
$('ph-sens').onchange = detect;
function phDraw() {
  // Das SVG-Element bleibt bestehen: Wird es unter dem Finger ersetzt, bricht die Berührung ab
  const box = $('ph-target'), n = document.createElement('div'); n.innerHTML = drawTarget(P.type, P.shots, { img: P.img, ext: P.ext, cal: P.cal, sel: P.sel, zoom: P.zoom, view: P.view });
  const neu = n.firstChild, old = box.querySelector('svg');
  if (old) { old.setAttribute('viewBox', neu.getAttribute('viewBox')); old.setAttribute('aria-label', neu.getAttribute('aria-label')); old.innerHTML = neu.innerHTML; } else box.append(neu);
  // Löschen direkt am markierten Schuss anbieten
  let del = box.querySelector('button'); if (!del) { del = document.createElement('button'); del.id = 'ph-pop'; del.textContent = 'Löschen'; del.onclick = () => $('ph-del').click(); box.append(del); }
  const s = P.shots[P.sel], e = P.zoom ? TARGETS[P.type].black / 2 * 1.08 : P.ext, X = s && (s.x + e) / 2 / e, Y = s && (s.y + e) / 2 / e;
  del.hidden = !s || !!P.view || X < 0 || X > 1 || Y < 0 || Y > 1;
  if (s) { del.style.left = `clamp(52px,${X * 100}%,calc(100% - 52px))`; del.style.top = `calc(${Y * 100}% + ${Y < .2 ? 18 : -62}px)`; }
  phText();
}
function phText() {
  const a = stats(P.shots); $('ph-sum').textContent = a.sum; $('ph-of').textContent = `von ${a.n * 10} Ringen`;
  $('ph-info').textContent = `${a.n} Schuss, ${TARGETS[P.type].short}. ` + (a.n > 1 ? `Schwerpunkt ${where(a.cx, a.cy)}, Streukreis ${nf(a.spread, 0)} mm.` : '');
  $('ph-list').innerHTML = P.shots.map((p, i) => `<button data-i="${i}" class="${i === P.sel ? 'on' : ''}">${label(p)}</button>`).join('');
  $('ph-del').disabled = P.sel < 0; $('ph-undo').disabled = !P.undo.length; $('ph-zoom').textContent = P.zoom ? 'Ganze Scheibe' : 'Vergrößern';
  $('ph-save').disabled = !a.n || P.demo; $('ph-save').textContent = P.demo ? 'Beispiel wird nicht gespeichert' : P.saved ? 'Änderungen speichern' : 'Karte speichern';
}
const keep = () => { P.undo.push(JSON.stringify(P.shots)); if (P.undo.length > 50) P.undo.shift(); };
// Gesten: Doppeltipp auf einen Schuss markiert ihn, auf freie Stelle fügt einen hinzu, Antippen und Halten zoomt heran und verschiebt
const HOLD = 350, DOUBLE = 350;
let holding = null, lastTap = null;
const phBox = $('ph-target');
phBox.addEventListener('touchmove', e => { if (holding && e.cancelable) e.preventDefault(); }, { passive: false });
phBox.oncontextmenu = e => e.preventDefault();
const setView = v => { const s = phBox.querySelector('svg'); s.setAttribute('viewBox', `${v.x - v.e} ${v.y - v.e} ${2 * v.e} ${2 * v.e}`); };
function grabShot(i, q) {
  const b = phBox.getBoundingClientRect(), p = P.shots[i], full = P.zoom ? TARGETS[P.type].black / 2 * 1.08 : P.ext, e = Math.min(full * .6, Math.max(P.cal * 4, P.ext / 6)), mm = 2 * e / b.width;
  // Der Schuss erscheint über dem Finger, am oberen Rand darunter, damit er sichtbar bleibt
  const fx = q.clientX - b.x, fy = q.clientY - b.y, gap = 80, sy = fy > gap + 40 ? fy - gap : fy + gap, sx = Math.max(50, Math.min(b.width - 50, fx));
  const view = { x: p.x - (sx - b.width / 2) * mm, y: p.y - (sy - b.width / 2) * mm, e };
  holding = { i, id: q.pointerId, x0: q.clientX, y0: q.clientY, px: p.x, py: p.y, mm, moved: false }; P.sel = i; P.view = view; phDraw(); navigator.vibrate?.(15);
  const h = holding, t0 = performance.now(), from = { x: 0, y: 0, e: full };
  const step = t => { if (holding !== h) return; const k = matchMedia('(prefers-reduced-motion:reduce)').matches ? 1 : Math.min(1, Math.max(0, (t - t0) / 160)), m = 1 - (1 - k) ** 3; setView({ x: from.x + (view.x - from.x) * m, y: from.y + (view.y - from.y) * m, e: from.e + (view.e - from.e) * m }); if (k < 1) requestAnimationFrame(step); };
  setView(from); requestAnimationFrame(step);
}
function dragShot(q) {
  const h = holding; if (!h.moved && Math.hypot(q.clientX - h.x0, q.clientY - h.y0) < 3) return;
  if (!h.moved) { keep(); h.moved = true; }
  const p = P.shots[h.i] = rate(P.type, P.cal, h.px + (q.clientX - h.x0) * h.mm, h.py + (q.clientY - h.y0) * h.mm), c = phBox.querySelector(`[data-i="${h.i}"]`);
  c.setAttribute('cx', p.x); c.setAttribute('cy', p.y); phText();
}
phBox.onpointerdown = e => {
  if (!e.isPrimary || holding || e.target.closest('button')) return;
  const svg = phBox.querySelector('svg'), m = svg.getScreenCTM().inverse(), at = new DOMPoint(e.clientX, e.clientY).matrixTransform(m), tol = Math.max(P.cal * .8, 22 * m.a);
  let b = -1, bd = tol, far = false; P.shots.forEach((p, i) => { const d = Math.hypot(p.x - at.x, p.y - at.y); if (d < bd) bd = d, b = i; });
  const timer = b >= 0 && setTimeout(() => { lastTap = null; grabShot(b, e); }, HOLD);
  const mv = q => { if (q.pointerId !== e.pointerId) return; if (holding) return dragShot(q); if (Math.hypot(q.clientX - e.clientX, q.clientY - e.clientY) > 10) far = true, clearTimeout(timer); };
  const up = q => {
    if (q.pointerId !== e.pointerId) return;
    clearTimeout(timer); removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (holding) { holding = null; P.view = null; phDraw(); return; }
    if (far || q.type === 'pointercancel') { lastTap = null; return; }
    if (lastTap && q.timeStamp - lastTap.t < DOUBLE && Math.hypot(q.clientX - lastTap.x, q.clientY - lastTap.y) < 30) { lastTap = null; if (b >= 0 && bd < Math.max(P.cal * .6, 16 * m.a)) { P.sel = b; return phDraw(); } keep(); P.shots.push(rate(P.type, P.cal, at.x, at.y)); P.sel = P.shots.length - 1; return phDraw(); }
    lastTap = { t: q.timeStamp, x: q.clientX, y: q.clientY }; if (b < 0 && P.sel >= 0) { P.sel = -1; phDraw(); }
  };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
};
$('ph-list').onclick = e => { const b = e.target.closest('button'); if (b) { P.sel = P.sel === +b.dataset.i ? -1 : +b.dataset.i; phDraw(); } };
$('ph-del').onclick = () => { keep(); P.shots.splice(P.sel, 1); P.sel = -1; phDraw(); };
$('ph-undo').onclick = () => { P.shots = JSON.parse(P.undo.pop()); P.sel = -1; phDraw(); };
$('ph-zoom').onclick = () => { P.zoom = !P.zoom; phDraw(); };
$('ph-new').onclick = () => { phMsg(''); phShow('start'); sessPanel('foto'); };
$('ph-edit').onclick = () => { phMsg(''); phShow('result'); phDraw(); };
$('ph-save').onclick = () => {
  const old = P.saved && all[P.saved], sid = old ? old.sid : ensureSess('foto').id, id = P.saved || newId();
  put({ id, sid, t: P.t, mode: 'foto', type: P.type, cal: P.cal, note: $('ph-note').value.trim(), shots: P.shots }); P.saved = id;
  const a = stats(P.shots), n = cardsOf(sid).findIndex(c => c.id === id) + 1; phShow('start'); sessPanel('foto'); scrollTo(0, 0);
  phMsg(`Karte ${n} gespeichert: ${a.sum} Ringe mit ${a.n} Schuss. Fotografiere die nächste Karte oder beende die Session.`);
};

// ---------- Modus 2: Lasertraining ----------
const L = { on: false };
const laMsg = t => { $('la-msg').hidden = !t; $('la-msg').textContent = t || ''; };
let audio = null;
function sound(text, f = 880) {
  if (set.sound === 'off') return;
  if (set.sound === 'voice' && window.speechSynthesis && text) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'de-DE'; u.rate = 1.15; speechSynthesis.speak(u); return; }
  if (!audio) return; const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .15); o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + .16);
}
function demoCam() {
  const w = 800, h = 600, c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }), H = V.camera(w, h, 700, 760, 9, -12, 1);
  const base = new ImageData(V.render(TARGETS.p25, H, w, h, { noise: 4 }), w, h), pulses = [];
  const tick = () => { x.putImageData(base, 0, 0); const p = pulses[0]; if (p) { if (p.n-- > 0) { const g = x.createRadialGradient(p.x, p.y, 0, p.x, p.y, 9); g.addColorStop(0, '#fff'); g.addColorStop(.35, '#ff3030'); g.addColorStop(1, 'rgba(255,0,0,0)'); x.globalCompositeOperation = 'lighter'; x.fillStyle = g; x.fillRect(p.x - 10, p.y - 10, 20, 20); x.globalCompositeOperation = 'source-over'; } else if (p.n < -14) pulses.shift(); } };
  tick(); const iv = setInterval(tick, 33), n = () => (Math.random() + Math.random() + Math.random() - 1.5) * 60;
  return { el: c, w, h, demo: true, stop: () => clearInterval(iv), fire(px, py) { pulses.push({ x: px, y: py, n: 3 }); }, random() { this.fire(...V.apply(H, 34 + n(), -26 + n())); } };
}
async function openCamera() {
  ls.set('resume', 'laser'); // Beim ersten Erlauben lädt die Seite neu; danach geht es hier weiter
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
  ls.set('resume', null); const v = $('la-video'); v.srcObject = s; await v.play();
  const tr = s.getVideoTracks()[0]; tr.onended = () => { if (L.on) { stopLaser(); laMsg('Die Kamera wurde beendet. Bitte neu starten.'); } };
  return { el: v, get w() { return v.videoWidth; }, get h() { return v.videoHeight; }, track: tr, stop: () => { s.getTracks().forEach(t => t.stop()); v.srcObject = null; } };
}
async function startLaser(demo) {
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { /* ohne Ton */ }
  laMsg(demo ? 'Demo wird vorbereitet …' : 'Kamera wird gestartet …'); await later(); let src;
  try { src = demo ? demoCam() : await openCamera(); } catch (e) {
    return laMsg(e?.name === 'NotFoundError' ? 'An diesem Gerät wurde keine Kamera gefunden.' : APP ? 'Die Kamera ist nicht freigegeben. Versuche es noch einmal und erlaube den Zugriff. Kommt keine Frage, erlaube die Kamera in den iPhone-Einstellungen bei Safari.' : 'Die Kamera ist hier nicht freigegeben. In der Claude-App geht die Live-Kamera nicht: Öffne diesen Link in Safari oder Chrome und erlaube dort die Kamera. Ausprobieren kannst du den Modus auch ohne Kamera.');
  }
  if (view !== 'laser') return src.stop();
  Object.assign(L, { on: true, src, pose: null, type: demo ? 'p25' : chosen(), phase: 'wahl', raw: [], cal: null, card: null, sid: demo ? null : ensureSess('laser').id, aligning: false, lost: 0, tTrack: 0, tLight: 0, ev: 0, bright: false, auto: null, zoom: false, det: new V.LaserDetector({ sens: +$('la-sens').value }) });
  L.no = demo ? 1 : cardsOf(L.sid).length + 1;
  const st = $('la-stage'); st.querySelector('canvas')?.remove(); $('la-video').hidden = !!demo; if (demo) st.prepend(src.el);
  laMsg(''); $('la-start').hidden = true; $('la-live').hidden = false; $('la-demo-row').hidden = !demo; phase('wahl');
  const old = ls.get('calib', null); $('la-reuse').hidden = demo || !(old && Date.now() - old.t < 12 * 36e5); if (old) $('la-reuse').textContent = `Letzte Kalibrierung verwenden (${when(old.t)})`;
  try { L.lock = await navigator.wakeLock?.request('screen'); } catch { /* Bildschirm bleibt nicht zwingend an */ }
  const run = ++L.ev, loop = () => { if (!L.on || L.ev !== run) return; try { frame(); } catch (e) { console.error(e); } next(); };
  L.run = run; const next = () => { const v = $('la-video'); if (!demo && v.requestVideoFrameCallback) v.requestVideoFrameCallback(loop); else if (demo) setTimeout(loop, 33); else requestAnimationFrame(loop); }; next();
}
const work = document.createElement('canvas'), wx = work.getContext('2d', { willReadFrequently: true });
const grab = (max) => { const { el, w, h } = L.src, k = Math.min(1, max / Math.max(w, h)); work.width = Math.round(w * k); work.height = Math.round(h * k); wx.drawImage(el, 0, 0, work.width, work.height); return { g: V.gray(wx.getImageData(0, 0, work.width, work.height).data, work.width, work.height), k: work.width / w }; };
const scalePose = (p, k) => ({ ...p, H: V.mul([k, 0, 0, 0, k, 0, 0, 0, 1], p.H), ellipse: p.ellipse && { ...p.ellipse, cx: p.ellipse.cx * k, cy: p.ellipse.cy * k, a: p.ellipse.a * k, b: p.ellipse.b * k } });
function setPose(p) {
  L.pose = p; const R = outer(TARGETS[L.type]) / 2 * 1.2; let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
  for (let i = 0; i < 24; i++) { const [x, y] = V.apply(p.H, Math.cos(i / 12 * Math.PI) * R, Math.sin(i / 12 * Math.PI) * R); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(L.src.w, Math.ceil(x1)); y1 = Math.min(L.src.h, Math.ceil(y1));
  const k = Math.min(1, 460 / Math.max(x1 - x0, y1 - y0)); L.roi = { x: x0, y: y0, w: x1 - x0, h: y1 - y0, W: Math.round((x1 - x0) * k), Hh: Math.round((y1 - y0) * k) }; L.det.reset(); drawOverlay();
}
const drawOverlay = () => overlay($('la-stage'), L.src.w, L.src.h, L.pose?.H, L.type, L.aligning ? L.pts : null, dragAlign);
function status(text, k = '') { if ($('la-status').textContent !== text) $('la-status').textContent = text; $('la-dot').className = k; }
const roiC = document.createElement('canvas'), rx = roiC.getContext('2d', { willReadFrequently: true });
function frame() {
  const now = performance.now(), { src } = L; if (!src.w || L.aligning) return;
  if (L.dim && (L.dim[0] !== src.w || L.dim[1] !== src.h)) L.pose = null; L.dim = [src.w, src.h]; // Handy gedreht
  if (!L.pose) {
    if (now - L.tTrack < 500) return; L.tTrack = now; status('Scheibe wird gesucht …');
    const { g, k } = grab(1280), fixed = L.phase !== 'wahl', only = fixed ? L.type : set.type !== 'auto' ? set.type : null, p = V.identify(g, only ? { [only]: TARGETS[only] } : TARGETS);
    if (!p) { if (++L.lost > 6) status('Keine Scheibe erkannt. Näher heran, oder „Ausrichten“ antippen.', 'bad'); return; }
    if (!fixed && !src.demo) { L.type = chosen(p.id); if (p.id) { set.last = p.id; saveSet(); } }
    L.lost = 0; setPose(scalePose(p, 1 / k)); return;
  }
  const r = L.roi; if (roiC.width !== r.W || roiC.height !== r.Hh) { roiC.width = r.W; roiC.height = r.Hh; }
  rx.drawImage(src.el, r.x, r.y, r.w, r.h, 0, 0, r.W, r.Hh); const px = rx.getImageData(0, 0, r.W, r.Hh).data;
  const e = L.det.process(px, r.W, r.Hh, now);
  if (e?.type === 'schuss') { const [x, y] = V.apply(V.inv(L.pose.H), r.x + (e.x + .5) * r.w / r.W - .5, r.y + (e.y + .5) * r.h / r.Hh - .5); shot(x, y); }
  if (now - L.tLight > 1000) { L.tLight = now; light(px); }
  if (!L.pose.manual && !L.det.ev && now - L.tTrack > 1500) {
    L.tTrack = now; const { g, k } = grab(960), p = V.track(g, scalePose(L.pose, k), TARGETS[L.type]);
    if (!p) { if (++L.lost > 3) { L.lost = 0; L.pose = null; drawOverlay(); return; } }
    else { L.lost = 0; const q = scalePose(p, 1 / k), a = V.apply(q.H, 0, 0), b = V.apply(L.pose.H, 0, 0), d = Math.hypot(a[0] - b[0], a[1] - b[1]) / L.pose.ellipse.a; if (d > .012) setPose(q); }
  }
  const s = e?.type === 'dauerlicht' ? 'dauerlicht' : L.det.state; if (s === 'dauerlicht') L.hold = now + 3000;
  if (now < (L.hold || 0)) status('Dauerlicht auf der Scheibe. Der Laser muss kurz pulsen.', 'bad');
  else if (L.lost > 1) status('Scheibe verdeckt oder Kamera bewegt', 'bad');
  else if (s === 'gestört') status('Bild unruhig: Handy bewegt oder Licht wechselt', 'bad');
  else if (s === 'lernt') status('Einen Moment …');
  else if (L.bright) status('Bild zu hell, der Laser geht unter. Licht dimmen.', 'bad');
  else status(`${TARGETS[L.type].short}: bereit`, 'ok');
}
// Überstrahltes Papier schluckt den Laserpunkt: Belichtung senken, sonst Hinweis
async function light(px) {
  let hi = 0, n = 0; for (let i = 0; i < px.length; i += 64) { n++; if (Math.min(px[i], px[i + 1], px[i + 2]) > 248) hi++; }
  L.bright = hi / n > .15; if (!L.bright || !L.src.track) return;
  try { const c = L.src.track.getCapabilities?.().exposureCompensation; if (!c || L.exp <= c.min) return; L.exp = Math.max(c.min, (L.exp ?? L.src.track.getSettings().exposureCompensation ?? 0) - Math.max(c.step || .3, .5)); await L.src.track.applyConstraints({ advanced: [{ exposureCompensation: L.exp }] }); } catch { /* nicht einstellbar */ }
}
function phase(p) {
  L.phase = p; $('la-choose').hidden = p !== 'wahl'; $('la-run').hidden = p === 'wahl'; $('la-live').classList.toggle('run', p !== 'wahl'); $('la-recal').hidden = p === 'kal'; $('la-end').textContent = L.src.demo ? 'Demo beenden' : p === 'wahl' ? 'Kamera beenden' : 'Session beenden'; if (p !== 'wahl') laDraw();
}
const calibrate = () => { L.raw = []; phase('kal'); sound('Kalibrierung. Zehn Schuss.'); };
$('la-cal').onclick = $('la-recal').onclick = calibrate;
$('la-skip').onclick = () => { L.cal = null; phase('train'); };
$('la-reuse').onclick = () => { L.cal = ls.get('calib', null); phase('train'); };
function shot(x, y) {
  if (L.phase === 'wahl') return;
  if (L.phase === 'kal') {
    L.raw.push({ x, y }); sound(String(L.raw.length), 660);
    if (L.raw.length < 10) return laDraw();
    L.cal = { ...calibration(L.raw), t: Date.now() }; if (!L.src.demo) ls.set('calib', L.cal); phase('train'); sound('Kalibriert. Feuer frei.', 1200); return;
  }
  const p = rate(L.type, calFor(L.type), x + (L.cal?.dx || 0), y + (L.cal?.dy || 0)); p.t = Date.now();
  L.card ||= { id: newId(), sid: L.sid, t: Date.now(), mode: 'laser', type: L.type, cal: calFor(L.type), note: '', shots: [] };
  L.card.calib = L.cal ? { dx: r1(L.cal.dx), dy: r1(L.cal.dy) } : null; L.card.shots.push(p); store(); laDraw(); sound(p.v ? String(p.v) : 'Fehler', 500 + p.v * 60);
}
// Karte abschließen, die Kamera läuft für die nächste weiter
function closeCard() {
  clearTimeout(L.sync); const c = L.card; L.card = null; if (!c) return; if (c.shots.length) L.no++;
  if (!L.src.demo) { if (!c.shots.length) c.del = true; put(c); const s = getSess(L.sid); if (s) touch(s); }
}
$('la-next').onclick = () => { closeCard(); laDraw(); sound(`Karte ${L.no}`, 1200); $('la-run').scrollIntoView({ block: 'start' }); };
function store() { if (!L.src.demo && L.card) { put(L.card, false); clearTimeout(L.sync); const s = L.card; L.sync = setTimeout(() => push(s), 2500); } }
function laDraw() {
  if (L.phase === 'kal') {
    $('la-big').textContent = L.raw.length; $('la-of').textContent = 'von 10'; $('la-info').textContent = 'Kalibrierung: Ziele jedes Mal gleich auf die Mitte. Wo die Punkte liegen, ist egal.';
    $('la-target').innerHTML = drawTarget(L.type, L.raw, { cal: calFor(L.type), raw: true, last: true, zoom: L.zoom }); $('la-list').innerHTML = ''; $('la-calinfo').textContent = $('la-sum').textContent = ''; $('la-next').hidden = true; $('la-undo').disabled = !L.raw.length;
  } else {
    const s = L.card?.shots || [], a = stats(s), l = s[s.length - 1];
    $('la-big').textContent = l ? label(l) : '–'; $('la-of').textContent = '';
    $('la-info').textContent = l ? `Karte ${L.no}: ${a.sum} Ringe mit ${a.n} Schuss, Schnitt ${nf(a.avg)}. ${a.n > 1 ? `Schwerpunkt ${where(a.cx, a.cy)}.` : ''}` : `Karte ${L.no}: bereit für den ersten Schuss.`;
    const done = L.src.demo ? [] : cardsOf(L.sid); $('la-next').hidden = false; $('la-next').disabled = !s.length; $('la-sum').textContent = done.length ? `Session: ${totals(done)}.` : '';
    $('la-target').innerHTML = drawTarget(L.type, s, { cal: calFor(L.type), last: true, center: true, zoom: L.zoom });
    $('la-list').innerHTML = s.slice(-20).map((p, i, q) => `<span class="${i === q.length - 1 ? 'on' : ''}">${label(p)}</span>`).join('');
    $('la-calinfo').textContent = L.cal ? `Kalibriert: Dein Schwerpunkt lag ${where(-L.cal.dx, -L.cal.dy)}, Streukreis ${nf(L.cal.spread, 0)} mm. Jeder Schuss wird um diese Abweichung korrigiert. Gilt für diese Distanz und solange der Laser im Lauf bleibt.` : 'Ohne Kalibrierung: Schüsse zählen dort, wo der Laser auftrifft.';
    $('la-undo').disabled = !s.length;
  }
  $('la-zoom').textContent = L.zoom ? 'Ganze Scheibe' : 'Vergrößern';
}
$('la-undo').onclick = () => { if (L.phase === 'kal') L.raw.pop(); else { L.card.shots.pop(); store(); } laDraw(); };
$('la-zoom').onclick = () => { L.zoom = !L.zoom; laDraw(); };
$('la-sens').onchange = e => { set.laserSens = +e.target.value; saveSet(); if (L.det) L.det.sens = set.laserSens; };
$('la-cam').onclick = () => startLaser(false); $('la-demo').onclick = () => startLaser(true);
$('la-shot').onclick = () => L.src.random(); $('la-ten').onclick = () => { for (let i = 0; i < 10; i++) L.src.random(); };
$('la-stage').onclick = e => { if (!L.src?.demo || L.aligning || !L.on) return; const b = $('la-stage').getBoundingClientRect(); L.src.fire((e.clientX - b.x) / b.width * L.src.w, (e.clientY - b.y) / b.height * L.src.h); };
function dragAlign() { const H = V.fromHandles(L.pts, TARGETS[L.type].black / 2); if (H) L.pose = { H, manual: true }; drawOverlay(); }
$('la-align').onclick = () => {
  if (!L.src.w) return;
  if (!L.aligning) { L.pts = L.pose ? V.pointsOf(L.pose.H, TARGETS[L.type].black / 2) : defaultPts(L.src.w, L.src.h); L.aligning = true; if (!L.pose) dragAlign(); drawOverlay(); $('la-align').textContent = 'Fertig'; status('Punkte auf den Rand des schwarzen Spiegels ziehen'); }
  else { L.aligning = false; $('la-align').textContent = 'Ausrichten'; setPose(L.pose); }
};
function stopLaser() {
  if (!L.on) return; L.on = false; L.ev++; L.src.stop(); L.lock?.release?.().catch(() => {}); L.exp = undefined; $('la-align').textContent = 'Ausrichten';
  closeCard();
  $('la-live').hidden = true; $('la-start').hidden = false; sessPanel('laser');
}
$('la-end').onclick = () => {
  const s = getSess(L.sid), end = L.phase !== 'wahl' && !L.src.demo; stopLaser();
  if (end && s) { const n = cardsOf(s.id).length; endSess(s); if (n) return sessionView(s.id); sessPanel('laser'); } scrollTo(0, 0);
};

// ---------- Statistik ----------
function since() {
  if (set.range === 'date') { const [y, m, d] = (set.from || '').split('-').map(Number); return y ? new Date(y, m - 1, d).getTime() : 0; }
  if (!+set.range) return 0; const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - set.range); return d.getTime();
}
function statsView() {
  $('st-range').value = set.range; $('st-from').value = set.from; $('st-from-l').hidden = set.range !== 'date';
  const from = since(), S = cards(), types = [...new Set(S.map(s => s.type))], cur = types.includes($('st-type').value) ? $('st-type').value : types[0];
  $('st-type').innerHTML = (types.length ? types : ['p25']).map(k => `<option value="${k}">${TARGETS[k].short}</option>`).join(''); if (cur) $('st-type').value = cur;
  const m = $('st-mode').value, F = S.filter(s => s.type === cur && (!m || s.mode === m) && s.t >= from), B = $('st-body');
  if (!F.length) { B.innerHTML = `<div class="empty">${S.length ? '<h3>Keine Karten in dieser Auswahl</h3><p>Wähle einen längeren Zeitraum oder einen anderen Modus.</p>' : '<h3>Noch keine Karten</h3><p>Starte eine Session und speichere Karten. Punkte und Schussbild erscheinen dann hier.</p>'}</div>`; return; }
  const G = bundles(F), perCard = F.length <= 40;
  const shots = F.flatMap(s => s.shots), a = stats(shots), ks = Object.keys(TARGETS[cur].rings).map(Number).sort((x, y) => y - x), dist = [...ks, 0].map(v => [v, shots.filter(p => p.v === v).length]).filter(([v, n]) => v || n), mx = Math.max(...dist.map(d => d[1]));
  B.innerHTML = `<div class="pad kpi"><div><b>${nf(a.avg, 2)}</b><span>Ringe im Schnitt</span></div><div><b>${a.n}</b><span>Schuss auf ${many(F.length, 'Karte', 'Karten')} in ${many(G.length, 'Session', 'Sessions')}</span></div><div><b>${nf(a.tens / a.n * 100, 0)} %</b><span>Zehner, davon ${a.inner} Innenzehner</span></div></div>
  <div class="pad"><h3>Schnitt je ${perCard ? 'Karte' : 'Session'}</h3><svg id="trend"></svg><p class="hint" id="trend-tip">Punkt antippen für Details.</p>
  <h3>Schussbild</h3><p>Schwerpunkt aller Schüsse: ${where(a.cx, a.cy)}.${a.n > 600 ? ' Eingezeichnet sind die letzten 600 Schüsse.' : ''}</p></div><div class="target">${drawTarget(cur, shots.slice(0, 600), { cal: F[0].cal, center: shots })}</div>
  <div class="pad"><h3>Verteilung der Ringe</h3><div class="bars">${dist.map(([v, n]) => `<div title="${n} Schuss"><span>${v}</span><i style="width:${n / mx * 100}%"></i><b>${n}</b></div>`).join('')}</div>
  <h3>Sessions</h3><ul class="list">${G.map(sessRow).join('')}</ul><button class="btn" id="st-csv" hidden>Als CSV-Datei speichern</button></div>`;
  trend(perCard ? [...F].reverse() : G.map(g => ({ t: g.t, shots: g.cards.flatMap(c => c.shots) })).reverse());
  B.querySelector('.list').onclick = e => { const b = e.target.closest('button'); if (b) sessionView(b.dataset.id); };
  const csv = () => '\ufeffSession;Karte;Datum;Modus;Scheibe;Kaliber mm;Schuss;Ring;Innenzehner;x mm;y mm\r\n' + F.flatMap(s => s.shots.map((p, i) => [when(getSess(s.sid)?.t ?? s.t), cardNo(s), when(s.t), s.mode === 'laser' ? 'Laser' : 'Scharf', TARGETS[s.type].short, nf(s.cal), i + 1, p.v, p.in ? 'ja' : 'nein', nf(p.x), nf(p.y)].join(';'))).join('\r\n'), cb = $('st-csv');
  if (APP) { cb.hidden = false; cb.onclick = () => saveFile('schiesstraining.csv', csv(), 'text/csv'); }
  else window.claude?.use?.('downloads').then(d => { if (!d) return; cb.hidden = false; cb.onclick = () => d.save({ filename: 'schiesstraining.csv', data: csv() }).catch(() => {}); }).catch(() => {});
}
const row = (s, n) => { const a = stats(s.shots); return `<li><button data-id="${esc(s.id)}"><div class="target">${drawTarget(s.type, s.shots.slice(0, 60), { cal: s.cal, mini: true })}</div><div>Karte ${n}<small>${a.n} Schuss, Schnitt ${nf(a.avg)}${s.note ? ', ' + esc(s.note) : ''}</small></div><strong>${a.sum}</strong></button></li>`; };
const sessRow = g => { const a = stats(g.cards.flatMap(c => c.shots)); return `<li><button data-id="${esc(g.id)}"><div class="target">${drawTarget(g.cards[0].type, g.cards.flatMap(c => c.shots).slice(0, 90), { cal: g.cards[0].cal, mini: true })}</div><div>${when(g.t)}<small>${g.mode === 'laser' ? 'Laser' : 'Scharf'}, ${many(g.cards.length, 'Karte', 'Karten')}, ${a.n} Schuss${g.note ? ', ' + esc(g.note) : ''}</small></div><strong>${nf(a.avg)}</strong></button></li>`; };
const cardNo = c => c.sid ? cardsOf(c.sid).findIndex(q => q.id === c.id) + 1 : 1;
$('st-mode').onchange = $('st-type').onchange = statsView;
$('st-range').onchange = e => { set.range = e.target.value; if (set.range === 'date' && !set.from) { const d = new Date(); set.from = `${d.getFullYear()}-01-01`; } saveSet(); statsView(); };
$('st-from').onchange = e => { set.from = e.target.value; saveSet(); statsView(); };
// ---------- Auswertung einer Session ----------
function sessionView(id) {
  const s = getSess(id); if (!s) return detail(id);
  go('session'); const C = cardsOf(id), a = stats(C.flatMap(c => c.shots)), types = [...new Set(C.map(c => c.type))], open = openSess(s.mode)?.id === id, D = $('v-session');
  D.innerHTML = `<div class="pad"><h2>${s.mode === 'laser' ? 'Laser-Session' : 'Session'}</h2><p class="sub">${when(s.t)}, ${many(C.length, 'Karte', 'Karten')}${open ? ', läuft noch' : ''}</p></div>
  <div class="score"><div><strong>${nf(a.avg)}</strong><span>Ringe im Schnitt</span></div><p>${a.sum} von ${a.n * 10} Ringen mit ${a.n} Schuss. ${many(a.tens, 'Zehner', 'Zehner')}, davon ${many(a.inner, 'Innenzehner', 'Innenzehner')}.</p></div>
  ${types.map(k => { const q = C.filter(c => c.type === k), sh = q.flatMap(c => c.shots), b = stats(sh); return `<div class="pad"><h3>Schussbild${types.length > 1 ? ' ' + TARGETS[k].short : ''}</h3><p>${b.n > 1 ? `Schwerpunkt ${where(b.cx, b.cy)}. Streukreis ${nf(b.spread, 0)} mm, im Mittel ${nf(b.mr, 0)} mm vom Schwerpunkt entfernt.` : 'Nur ein Schuss.'}</p></div><div class="target">${drawTarget(k, sh, { cal: q[0].cal, center: true })}</div>`; }).join('')}
  <div class="pad"><h3>Karten</h3><ul class="list">${C.map((c, i) => row(c, i + 1)).join('')}</ul>
  <label>Notiz<input id="s-note" type="text" maxlength="120" placeholder="z. B. Vereinstraining" value="${esc(s.note)}"></label>
  <button class="btn main" id="s-go">${open ? 'Weitere Karte' : 'Session fortsetzen'}</button>${open ? '<button class="btn" id="s-end">Session beenden</button>' : ''}<button class="btn" id="s-stats">Zur Statistik</button><button class="btn" id="s-del">Session löschen</button></div>`;
  D.querySelector('.list').onclick = e => { const b = e.target.closest('button'); if (b) detail(b.dataset.id); };
  $('s-note').onchange = e => { s.note = e.target.value.trim(); put(s); }; $('s-stats').onclick = () => go('stats');
  $('s-go').onclick = () => { if (!open) { const o = openSess(s.mode); if (o) endSess(o); s.end = null; touch(s); } if (s.mode === 'foto' && !$('ph-start').hidden) phMsg(''); go(s.mode === 'laser' ? 'laser' : 'photo'); };
  if (open) $('s-end').onclick = () => { endSess(s); phMsg(''); sessionView(id); };
  $('s-del').onclick = e => { if (e.target.dataset.sure) { for (const c of C) put({ id: c.id, del: true, t: c.t }); put({ id, del: true, t: s.t }); go('stats'); } else { e.target.dataset.sure = 1; e.target.textContent = `Mit ${many(C.length, 'Karte', 'Karten')} löschen? Noch einmal tippen`; } };
}
function trend(F) {
  const svg = $('trend'), W = svg.clientWidth, H = 210, v = F.map(s => stats(s.shots).avg), lo = Math.max(0, Math.floor(Math.min(...v) - .5)), hi = 10, x = i => F.length < 2 ? W / 2 : 34 + i * (W - 50) / (F.length - 1), y = q => 14 + (hi - q) / (hi - lo) * (H - 44);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); const step = hi - lo > 5 ? 2 : 1; let s = '';
  for (let q = hi; q >= lo; q -= step) s += `<path d="M30 ${y(q)}H${W}" stroke="var(--line)"/><text x="0" y="${y(q) + 4}">${q}</text>`;
  const day = i => new Date(F[i].t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  s += F.length < 2 ? `<text x="${W / 2}" y="${H - 6}" text-anchor="middle">${day(0)}</text>` : `<text x="34" y="${H - 6}">${day(0)}</text><text x="${W}" y="${H - 6}" text-anchor="end">${day(F.length - 1)}</text>`;
  s += `<path d="M${v.map((q, i) => x(i) + ' ' + y(q)).join('L')}" fill="none" stroke="var(--hit)" stroke-width="2" stroke-linejoin="round"/>` + v.map((q, i) => `<circle cx="${x(i)}" cy="${y(q)}" r="${F.length > 60 ? 3 : 4.5}" fill="var(--hit)" stroke="var(--bg)" stroke-width="2"/>`).join('');
  svg.innerHTML = s; svg.onpointermove = svg.onpointerdown = e => { const p = e.clientX - svg.getBoundingClientRect().x; let b = 0; F.forEach((_, i) => { if (Math.abs(x(i) - p) < Math.abs(x(b) - p)) b = i; }); $('trend-tip').textContent = `${when(F[b].t)}: Schnitt ${nf(v[b], 2)} mit ${F[b].shots.length} Schuss`; };
}
function detail(id) {
  const s = all[id]; if (!s || s.del) return go('stats'); go('detail'); const a = stats(s.shots), D = $('v-detail'), in_ = getSess(s.sid);
  const series = []; for (let i = 0; i < s.shots.length; i += 10) series.push(s.shots.slice(i, i + 10));
  D.innerHTML = `<div class="pad"><h2>${in_ ? `Karte ${cardNo(s)}` : s.mode === 'laser' ? 'Lasertraining' : 'Beschossene Scheibe'}</h2><p class="sub">${when(s.t)}, ${TARGETS[s.type].short}, ${nf(s.cal)} mm</p></div>
  <div class="score"><div><strong>${a.sum}</strong><span>von ${a.n * 10} Ringen</span></div><p>Schnitt ${nf(a.avg, 2)} mit ${a.n} Schuss. ${a.n > 1 ? `Schwerpunkt ${where(a.cx, a.cy)}, Streukreis ${nf(a.spread, 0)} mm.` : ''}</p></div>
  <div class="target">${drawTarget(s.type, s.shots, { cal: s.cal, center: true })}</div>
  <div class="pad">${s.calib ? `<p class="hint">Mit Kalibrierung geschossen: ${where(s.calib.dx, s.calib.dy)} korrigiert.</p>` : ''}
  ${s.mode === 'laser' ? series.map((q, i) => `<h3>Serie ${i + 1}: ${stats(q).sum} Ringe</h3><div class="chips">${q.map(p => `<span>${label(p)}</span>`).join('')}</div>`).join('') : `<div class="chips">${s.shots.map(p => `<span>${label(p)}</span>`).join('')}</div>`}
  <label>Notiz<input id="d-note" type="text" maxlength="120" value="${esc(s.note)}"></label>
  <button class="btn main" id="d-stats">${in_ ? 'Zur Session' : 'Zur Statistik'}</button><button class="btn" id="d-del">Karte löschen</button></div>`;
  $('d-note').onchange = e => { s.note = e.target.value.trim(); put(s); }; const back = () => in_ && cardsOf(s.sid).length ? sessionView(s.sid) : go('stats'); $('d-stats').onclick = back;
  $('d-del').onclick = e => { if (e.target.dataset.sure) { put({ id: s.id, del: true, t: s.t }); back(); } else { e.target.dataset.sure = 1; e.target.textContent = 'Wirklich löschen? Noch einmal tippen'; } };
}
// ---------- Sicherung als Datei (installierte Fassung) ----------
async function saveFile(name, data, type) {
  const f = new File([data], name, { type });
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$('bk-save').onclick = () => saveFile('schiesstraining-sicherung.json', JSON.stringify({ app: 'schiesstraining', v: 1, sessions: cards(), groups: Object.values(all).filter(s => isSess(s) && !s.del) }), 'application/json');
$('bk-load').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; let n = 0;
  try { const d = JSON.parse(await f.text()); if (d.app !== 'schiesstraining' || !Array.isArray(d.sessions)) throw 0; for (const s of d.sessions) if (valid(s) && !(all[s.id] && !all[s.id].del)) { put(s); n++; } for (const s of Array.isArray(d.groups) ? d.groups : []) if (isSess(s) && !(all[s.id] && !all[s.id].del) && cardsOf(s.id).length) put(s); $('bk-msg').textContent = `${many(n, 'Karte', 'Karten')} übernommen.`; home(); }
  catch { $('bk-msg').textContent = 'Diese Datei ist keine Sicherung dieser App.'; }
};
addEventListener('resize', () => { if (view === 'stats') statsView(); });
addEventListener('visibilitychange', () => { if (document.hidden && L.card && L.on) { store(); clearTimeout(L.sync); if (!L.src.demo) push(L.card); } });
const resume = ls.get('resume', null); ls.set('resume', null);
show(resume === 'laser' ? 'laser' : 'home'); connect();
}
