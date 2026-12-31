// Scheiben (Maße in mm nach ISSF 6.3.4), Kaliber und Ringwertung.
// rings: Durchmesser je Ringwert. Koordinaten: Scheibenmitte 0/0, x nach rechts, y nach unten.
(() => {
  const steps = (from, inner, step, to) => {
    const r = {};
    for (let v = from, d = inner; v >= to; v--, d += step) r[v] = +d.toFixed(2);
    return r;
  };
  const TARGETS = {
    p25: { name: '25 m Präzision / 50 m Pistole', short: '25/50 m Präzision', black: 200, inner: 25, rings: steps(10, 50, 50, 1), cal: 5.6 },
    rf25: { name: '25 m Duell / Schnellfeuer', short: '25 m Duell', black: 500, inner: 50, rings: steps(10, 100, 80, 5), cal: 5.6 },
    ap10: { name: '10 m Luftpistole', short: '10 m Luftpistole', black: 59.5, inner: 5, rings: steps(10, 11.5, 16, 1), cal: 4.5 },
  };
  const CALIBERS = [
    [4.5, '4,5 mm (Luftpistole)'], [5.6, '.22 lfB (5,6 mm)'], [7.65, '.32 / 7,65 mm'],
    [9, '9 mm Luger'], [9.1, '.38 / .357'], [10.2, '.40 S&W'], [11.5, '.45 ACP'],
  ];
  const outer = t => Math.max(...Object.values(t.rings));

  // Ein Ring zählt, sobald der Einschuss seine Linie berührt.
  function score(t, x, y, cal) {
    const edge = Math.hypot(x, y) - cal / 2 - 1e-6;
    let v = 0;
    for (const [n, d] of Object.entries(t.rings)) if (edge <= d / 2) v = Math.max(v, +n);
    return { v, x: v === 10 && edge <= t.inner / 2 };
  }
  function stats(shots) {
    const n = shots.length;
    if (!n) return { n: 0, sum: 0, avg: 0, cx: 0, cy: 0, spread: 0, mr: 0, tens: 0, inner: 0 };
    const cx = shots.reduce((a, s) => a + s.x, 0) / n, cy = shots.reduce((a, s) => a + s.y, 0) / n;
    let spread = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++)
      spread = Math.max(spread, Math.hypot(shots[i].x - shots[j].x, shots[i].y - shots[j].y));
    const sum = shots.reduce((a, s) => a + s.v, 0);
    return {
      n, sum, avg: sum / n, cx, cy, spread,
      mr: shots.reduce((a, s) => a + Math.hypot(s.x - cx, s.y - cy), 0) / n,
      tens: shots.filter(s => s.v === 10).length, inner: shots.filter(s => s.in).length,
    };
  }
  // Kalibrierung: Korrektur = Scheibenmitte minus Schwerpunkt der Schüsse.
  function calibration(raw) {
    const s = stats(raw.map(p => ({ ...p, v: 0 })));
    return { dx: -s.cx, dy: -s.cy, spread: s.spread, mr: s.mr, n: raw.length };
  }
  globalThis.Targets = { TARGETS, CALIBERS, outer, score, stats, calibration };
})();
