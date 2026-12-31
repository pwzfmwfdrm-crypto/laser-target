// Bildverarbeitung ohne DOM: Scheibe finden, entzerren, Einschüsse und Laserpulse erkennen.
// Graubild = {w, h, d: Float32Array}. H bildet Scheiben-mm auf Bildpixel ab (3x3, zeilenweise).
(() => {
  const TAU = Math.PI * 2;
  const mul = (A, B) => {
    const C = new Array(9).fill(0);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) C[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j];
    return C;
  };
  const inv = m => {
    const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D);
  };
  const apply = (m, x, y) => {
    const w = m[6] * x + m[7] * y + m[8];
    return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
  };
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  // Homographie aus vier Punktpaaren
  function fromPoints(src, dst) {
    const A = [], b = [];
    src.forEach(([x, y], i) => {
      const [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
    });
    const s = solve(A, b);
    return s && [...s, 1];
  }
  // Vier Griffe auf dem Rand des Spiegels: 12, 3, 6 und 9 Uhr
  const handles = r => [[0, -r], [r, 0], [0, r], [-r, 0]];
  const pointsOf = (H, r) => handles(r).map(p => apply(H, ...p));
  const fromHandles = (pts, r) => fromPoints(handles(r), pts);

  function gray(rgba, w, h) {
    const d = new Float32Array(w * h);
    for (let i = 0, j = 0; i < d.length; i++, j += 4) d[i] = .299 * rgba[j] + .587 * rgba[j + 1] + .114 * rgba[j + 2];
    return { w, h, d };
  }
  function shrink(g, max) {
    const f = Math.max(1, Math.ceil(Math.max(g.w, g.h) / max)), w = Math.floor(g.w / f), h = Math.floor(g.h / f), d = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let v = 0; v < f; v++) for (let u = 0; u < f; u++) s += g.d[(y * f + v) * g.w + x * f + u];
      d[y * w + x] = s / f / f;
    }
    return { w, h, d, f };
  }
  function at(g, x, y) {
    x = x < 0 ? 0 : x > g.w - 1.001 ? g.w - 1.001 : x; y = y < 0 ? 0 : y > g.h - 1.001 ? g.h - 1.001 : y;
    const i = x | 0, j = y | 0, a = x - i, b = y - j, k = j * g.w + i, d = g.d;
    return (d[k] * (1 - a) + d[k + 1] * a) * (1 - b) + (d[k + g.w] * (1 - a) + d[k + g.w + 1] * a) * b;
  }

  // ---- Spiegel (schwarzer Kreis) als Ellipse finden ----
  function dilate(m, w, h) {
    const o = new Uint8Array(m);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      if (m[i - 1] || m[i + 1] || m[i - w] || m[i + w]) o[i] = 1;
    }
    return o;
  }
  function flood(m, w, h, start, val, seen, out) {
    let n = 0; out[n++] = start; seen[start] = 1;
    for (let k = 0; k < n; k++) {
      const i = out[k], x = i % w;
      if (x > 0 && m[i - 1] === val && !seen[i - 1]) seen[i - 1] = 1, out[n++] = i - 1;
      if (x < w - 1 && m[i + 1] === val && !seen[i + 1]) seen[i + 1] = 1, out[n++] = i + 1;
      if (i >= w && m[i - w] === val && !seen[i - w]) seen[i - w] = 1, out[n++] = i - w;
      if (i < w * (h - 1) && m[i + w] === val && !seen[i + w]) seen[i + w] = 1, out[n++] = i + w;
    }
    return n;
  }
  function moments(m, w, x0, y0, x1, y1) {
    let n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (m[y * w + x]) { n++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y; }
    const cx = sx / n, cy = sy / n, a = xx / n - cx * cx, b = yy / n - cy * cy, c = xy / n - cx * cy;
    const q = Math.sqrt((a - b) ** 2 / 4 + c * c), l1 = (a + b) / 2 + q, l2 = Math.max(1e-9, (a + b) / 2 - q);
    return { cx, cy, a: 2 * Math.sqrt(l1), b: 2 * Math.sqrt(l2), phi: .5 * Math.atan2(2 * c, a - b), n };
  }
  function findBlack(g) {
    const s = shrink(g, 420), { w, h, d } = s, N = w * h, hist = new Float64Array(256);
    for (const v of d) hist[Math.max(0, Math.min(255, v | 0))]++;
    let sum = 0; hist.forEach((c, i) => sum += c * i);
    let wb = 0, sb = 0, best = 0, otsu = 128;
    for (let t = 0; t < 256; t++) {
      wb += hist[t]; sb += t * hist[t];
      if (!wb || wb === N) continue;
      const q = wb * (N - wb) * (sb / wb - (sum - sb) / (N - wb)) ** 2;
      if (q > best) best = q, otsu = t;
    }
    let top = null;
    for (const k of [.5, .65, .8, 1, 1.15]) {
      const T = otsu * k; let m = new Uint8Array(N);
      for (let i = 0; i < N; i++) m[i] = d[i] < T ? 1 : 0;
      m = dilate(m, w, h);
      const seen = new Uint8Array(N), q = new Int32Array(N);
      for (let i = 0; i < N; i++) if (m[i] && !seen[i]) {
        const n = flood(m, w, h, i, 1, seen, q);
        if (n < N * .003) continue;
        let x0 = w, x1 = 0, y0 = h, y1 = 0;
        for (let j = 0; j < n; j++) { const x = q[j] % w, y = (q[j] / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) continue;
        // Löcher (Ringlinien, Einschüsse) füllen: Hintergrund vom Rand her fluten
        const W = x1 - x0 + 3, Hh = y1 - y0 + 3, c = new Uint8Array(W * Hh);
        for (let j = 0; j < n; j++) c[((q[j] / w | 0) - y0 + 1) * W + q[j] % w - x0 + 1] = 1;
        const bg = new Uint8Array(W * Hh); flood(c, W, Hh, 0, 0, bg, new Int32Array(W * Hh));
        for (let j = 0; j < c.length; j++) c[j] = bg[j] ? 0 : 1;
        const e = moments(c, W, 0, 0, W - 1, Hh - 1);
        if (e.b / e.a < .4) continue;
        let inter = 0, uni = 0; const co = Math.cos(e.phi), si = Math.sin(e.phi);
        for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
          const u = ((x - e.cx) * co + (y - e.cy) * si) / e.a, v = (-(x - e.cx) * si + (y - e.cy) * co) / e.b, a = u * u + v * v <= 1, b = c[y * W + x];
          if (a && b) inter++; if (a || b) uni++;
        }
        const iou = inter / uni; if (iou < .88) continue;
        const el = { cx: e.cx + x0 - 1, cy: e.cy + y0 - 1, a: e.a - 1, b: e.b - 1, phi: e.phi };
        let con = 0;
        for (let t = 0; t < 48; t++) {
          const p = onEllipse(el, t / 48 * TAU, 1.12), r = onEllipse(el, t / 48 * TAU, .88);
          con += at(s, ...p) - at(s, ...r);
        }
        const sc = (iou - .8) * Math.sqrt(e.n) * Math.max(0, con / 48);
        if (!top || sc > top.sc) top = { sc, el };
      }
    }
    if (!top || top.sc <= 0) return null;
    const e = top.el, f = s.f;
    return { cx: (e.cx + .5) * f - .5, cy: (e.cy + .5) * f - .5, a: e.a * f, b: e.b * f, phi: e.phi };
  }
  const onEllipse = (e, t, k = 1) => {
    const u = Math.cos(t) * e.a * k, v = Math.sin(t) * e.b * k, c = Math.cos(e.phi), s = Math.sin(e.phi);
    return [e.cx + u * c - v * s, e.cy + u * s + v * c];
  };
  function fitEllipse(P, e0) {
    const S = e0.a, A = Array.from({ length: 5 }, () => new Array(5).fill(0)), b = new Array(5).fill(0);
    for (const [px, py] of P) {
      const x = (px - e0.cx) / S, y = (py - e0.cy) / S, r = [x * x, x * y, y * y, x, y];
      for (let i = 0; i < 5; i++) { b[i] += r[i]; for (let j = 0; j < 5; j++) A[i][j] += r[i] * r[j]; }
    }
    const s = solve(A, b); if (!s) return null;
    const [a, B, c, d, f] = s, D = 4 * a * c - B * B; if (D <= 0) return null;
    const x = (B * f - 2 * c * d) / D, y = (B * d - 2 * a * f) / D, F = 1 + a * x * x + B * x * y + c * y * y;
    const q = Math.sqrt((a - c) ** 2 + B * B), l1 = (a + c - q) / 2, l2 = (a + c + q) / 2;
    if (l1 <= 0 || F <= 0) return null;
    return { cx: e0.cx + x * S, cy: e0.cy + y * S, a: Math.sqrt(F / l1) * S, b: Math.sqrt(F / l2) * S, phi: .5 * Math.atan2(-B, c - a) };
  }
  // Rand subpixelgenau nachmessen. quality = Anteil brauchbarer Randpunkte
  function refine(g, e, span = .12, N = 144) {
    for (let pass = 0; pass < 2; pass++) {
      const P = [], step = Math.max(.6 / e.a, span / 40), K = Math.ceil(span / step);
      for (let i = 0; i < N; i++) {
        const t = i / N * TAU, v = [];
        for (let k = -K - 2; k <= K + 2; k++) v.push(at(g, ...onEllipse(e, t, 1 + k * step)));
        let bk = 0, bv = 0; const gr = [];
        for (let k = 2; k < v.length - 2; k++) { gr[k] = v[k + 1] + v[k + 2] - v[k - 1] - v[k - 2]; if (gr[k] > bv) bv = gr[k], bk = k; }
        if (bv < 24 || bk < 3 || bk > v.length - 4) continue;
        const l = gr[bk - 1], r = gr[bk + 1], den = l - 2 * bv + r, o = den ? .5 * (l - r) / den : 0;
        P.push(onEllipse(e, t, 1 + (bk - K - 2 + Math.max(-.5, Math.min(.5, o))) * step));
      }
      if (P.length < N * .35) return null;
      let Q = P, f = null;
      for (let it = 0; it < 5; it++) {
        f = fitEllipse(Q, e); if (!f) return null;
        const c = Math.cos(f.phi), s = Math.sin(f.phi);
        const R = P.map(([x, y]) => { const u = ((x - f.cx) * c + (y - f.cy) * s) / f.a, v = (-(x - f.cx) * s + (y - f.cy) * c) / f.b; return Math.abs(Math.hypot(u, v) - 1); });
        const med = [...R].sort((a, b) => a - b)[R.length >> 1], lim = Math.max(2.5 * med, .6 / f.a);
        Q = P.filter((_, i) => R[i] <= lim);
        if (Q.length < N * .3) return null;
      }
      e = { ...f, quality: Q.length / N }; span = Math.min(span, .05);
    }
    return e;
  }
  // Einheitskreis -> Ellipse, Mittelpunkt perspektivisch nach q verschoben, "oben" bleibt oben
  function ellipseH(e, qx, qy, r) {
    const c = Math.cos(e.phi), s = Math.sin(e.phi), A = [e.a * c, -e.b * s, e.cx, e.a * s, e.b * c, e.cy, 0, 0, 1];
    const t = Math.hypot(qx, qy); let H = A;
    if (t > 1e-9) {
      const u = qx / t, v = qy / t, R = [u, -v, 0, v, u, 0, 0, 0, 1], Rt = [u, v, 0, -v, u, 0, 0, 0, 1];
      H = mul(A, mul(R, mul([1, 0, t, 0, Math.sqrt(1 - t * t), 0, t, 0, 1], Rt)));
    }
    const w = H[8], X = H[2] / w, Y = H[5] / w;
    const a = H[0] - X * H[6], b = H[1] - X * H[7], cc = H[3] - Y * H[6], d = H[4] - Y * H[7];
    let dx = b, dy = -a; if (cc * dx + d * dy > 0) dx = -dx, dy = -dy;  // J*(dx,dy) zeigt im Bild nach oben
    const n = Math.hypot(dx, dy); dx /= n; dy /= n;                      // R*(0,-1) = (dx,dy)
    return mul(H, [-dy / r, -dx / r, 0, dx / r, -dy / r, 0, 0, 0, 1]);
  }
  // Perspektive aus den Ringlinien: der Mittelpunkt, bei dem alle Ringe auf Linien liegen, gewinnt
  function solvePose(g, e, t) {
    const r = t.black / 2, s = shrink(g, Math.max(g.w, g.h) * Math.min(1, 260 / e.a)), f = s.f;
    const el = { ...e, cx: (e.cx + .5) / f - .5, cy: (e.cy + .5) / f - .5, a: e.a / f, b: e.b / f };
    const rings = Object.values(t.rings).map(d => d / t.black).filter(k => Math.abs(k - 1) > .02 && k > .15);
    const M = 60, cs = Array.from({ length: M }, (_, i) => [Math.cos((i + .5) / M * TAU), Math.sin((i + .5) / M * TAU)]);
    const val = (qx, qy, lim = 25) => {
      const H = ellipseH(el, qx, qy, 1); let sum = 0, n = 0;
      for (const k of rings) {
        const dl = Math.max(3 / el.a, .012); let S = 0, m = 0;
        for (const [c, q] of cs) {
          const p = apply(H, c * k, q * k); if (p[0] < 3 || p[1] < 3 || p[0] > s.w - 4 || p[1] > s.h - 4) continue;
          const v = at(s, ...p) - .5 * (at(s, ...apply(H, c * (k - dl), q * (k - dl))) + at(s, ...apply(H, c * (k + dl), q * (k + dl))));
          S += Math.max(-lim, Math.min(lim, k < 1 ? v : -v)); m++;
        }
        if (m > M / 3) sum += S / m, n++;
      }
      return n ? sum / n : 0;
    };
    let best = { v: -1e9, x: 0, y: 0 }, S = 0, SS = 0, n = 0;
    const R = .2, st = .008;
    for (let y = -R; y <= R; y += st) for (let x = -R; x <= R; x += st) {
      if (x * x + y * y > R * R) continue;
      const v = val(x, y); S += v; SS += v * v; n++;
      if (v > best.v) best = { v, x, y };
    }
    const sd = Math.sqrt(Math.max(0, SS / n - (S / n) ** 2)), sure = best.v > S / n + 3.5 * sd && best.v > .8;
    if (!sure) return { H: ellipseH(e, 0, 0, r), rings: false, ellipse: e };
    const coarse = best.v; best.v = val(best.x, best.y, 90);
    for (let d = st / 2; d > .0001; d /= 2) for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]]) {
      const v = val(best.x + i * d, best.y + j * d, 90); if (v > best.v) best = { v, x: best.x + i * d, y: best.y + j * d };
    }
    return { H: ellipseH(e, best.x, best.y, r), rings: true, score: coarse, ellipse: e, q: [best.x, best.y] };
  }
  // Scheibentyp selbst erkennen: der Typ, dessen Ringe am besten auf Linien liegen
  function identify(g, types) {
    const e0 = findBlack(g), e = e0 && (refine(g, e0) || refine(g, e0, .2)); if (!e) return null;
    let best = null;
    for (const [id, t] of Object.entries(types)) { const p = solvePose(g, e, t); if (p.rings && (!best || p.score > best.score)) best = { ...p, id }; }
    return best || { ...solvePose(g, e, Object.values(types)[0]), id: null };
  }
  const rectSize = (ext, cal) => Math.round(Math.max(1000, Math.min(1400, 2 * ext / cal * 16)));
  function locate(g, t) {
    const e0 = findBlack(g); if (!e0) return null;
    const e = refine(g, e0) || refine(g, e0, .2); if (!e) return null;
    return solvePose(g, e, t);
  }
  // Kleine Kamerabewegung nachführen: gleiche Perspektive, neue Ellipse
  function track(g, pose, t) {
    const e = refine(g, pose.ellipse, .1, 96); if (!e || e.quality < .5) return null;
    const q = pose.q || [0, 0], o = pose.ellipse;
    // q ist in Ellipsenachsen angegeben; bei gedrehten Achsen mitdrehen
    const d = o.phi - e.phi, c = Math.cos(d), s = Math.sin(d);
    return { H: ellipseH(e, q[0] * c - q[1] * s, q[0] * s + q[1] * c, t.black / 2), ellipse: e, q: [q[0] * c - q[1] * s, q[0] * s + q[1] * c], rings: pose.rings };
  }

  // ---- Entzerren: quadratisches Bild, halbe Kantenlänge ext mm ----
  function rectify(rgba, w, h, H, ext, size) {
    const out = new Uint8ClampedArray(size * size * 4), k = 2 * ext / size;
    const M = mul(H, [k, 0, -ext + k / 2, 0, k, -ext + k / 2, 0, 0, 1]);
    for (let y = 0, o = 0; y < size; y++) for (let x = 0; x < size; x++, o += 4) {
      const [u, v] = apply(M, x, y);
      if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) { out[o] = out[o + 1] = out[o + 2] = 128; out[o + 3] = 0; continue; }
      const i = u | 0, j = v | 0, a = u - i, b = v - j, p = (j * w + i) * 4, q = p + w * 4;
      for (let c = 0; c < 3; c++) out[o + c] = (rgba[p + c] * (1 - a) + rgba[p + 4 + c] * a) * (1 - b) + (rgba[q + c] * (1 - a) + rgba[q + 4 + c] * a) * b;
      out[o + 3] = 255;
    }
    return out;
  }

  // ---- Einschüsse ----
  // Exakte quadrierte Distanz zum nächsten gesetzten Pixel (Felzenszwalb)
  function dist2(m, w, h) {
    const INF = 1e9, d = new Float32Array(w * h), n = Math.max(w, h), f = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1);
    for (let i = 0; i < d.length; i++) d[i] = m[i] ? 0 : INF;
    const line = (o, st, len) => {
      for (let i = 0; i < len; i++) f[i] = d[o + i * st];
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < len; q++) {
        let s;
        do { const p = v[k]; s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
        k++; v[k] = q; z[k] = s; z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[o + q * st] = (q - v[k]) ** 2 + f[v[k]]; }
    };
    for (let x = 0; x < w; x++) line(x, w, h);
    for (let y = 0; y < h; y++) line(y * w, 1, w);
    return d;
  }
  const inverse = m => m.map(v => v ? 0 : 1);
  const open = (m, w, h, r) => {
    const e = dist2(inverse(m), w, h), k = new Uint8Array(m.length);
    for (let i = 0; i < k.length; i++) k[i] = e[i] > r * r ? 1 : 0;
    const o = dist2(k, w, h);
    for (let i = 0; i < k.length; i++) k[i] = o[i] <= r * r ? 1 : 0;
    return k;
  };
  function findHoles(rgba, size, ext, t, cal, sens = .5) {
    const N = size * size, g = gray(rgba, size, size).d, mm = 2 * ext / size, rc = cal / 2 / mm, rb = t.black / 2 / mm, c0 = (size - 1) / 2;
    const zone = new Uint8Array(N); // 0 ungültig, 1 weiß, 2 schwarz
    for (let i = 0; i < N; i++) if (rgba[i * 4 + 3]) zone[i] = Math.hypot(i % size - c0, (i / size | 0) - c0) < rb ? 2 : 1;
    // Hintergrund je Zone: Median grober Kacheln, bilinear geglättet
    const T = Math.max(16, Math.round(rc * 5)), G = Math.ceil(size / T), bg = [null, new Float32Array(G * G).fill(NaN), new Float32Array(G * G).fill(NaN)];
    for (let z = 1; z < 3; z++) {
      const all = [];
      for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) {
        const v = [];
        for (let j = Math.max(0, y * T - T / 2 | 0); j < Math.min(size, (y + 1.5) * T); j += 2) for (let i = Math.max(0, x * T - T / 2 | 0); i < Math.min(size, (x + 1.5) * T); i += 2)
          if (zone[j * size + i] === z && Math.abs(Math.hypot(i - c0, j - c0) - rb) > 3) v.push(g[j * size + i]);
        if (v.length > 30) { v.sort((a, b) => a - b); all.push(bg[z][y * G + x] = v[v.length >> 1]); }
      }
      all.sort((a, b) => a - b); const med = all[all.length >> 1] ?? 128;
      // Lücken aus Nachbarn füllen
      for (let k = 0; k < G; k++) { const c = bg[z].slice(); for (let i = 0; i < c.length; i++) if (isNaN(c[i])) {
        let s = 0, n = 0; for (const j of [i - 1, i + 1, i - G, i + G]) if (j >= 0 && j < c.length && !isNaN(c[j])) s += c[j], n++;
        if (n) bg[z][i] = s / n; } }
      for (let i = 0; i < G * G; i++) if (isNaN(bg[z][i])) bg[z][i] = med;
    }
    const res = new Float32Array(N), ab = [];
    const GG = z => ({ w: G, h: G, d: bg[z] }), B = [null, GG(1), GG(2)];
    for (let i = 0; i < N; i++) if (zone[i]) {
      res[i] = g[i] - at(B[zone[i]], ((i % size) + .5) / T - .5, ((i / size | 0) + .5) / T - .5);
      if (i % 7 === 0) ab.push(Math.abs(res[i]));
    }
    ab.sort((a, b) => a - b);
    const noise = 1.48 * (ab[ab.length >> 1] || 1), con = Math.max(40, Math.abs(bg[1].reduce((a, b) => a + b) - bg[2].reduce((a, b) => a + b)) / G / G);
    const Tw = Math.max(4 * noise, con * (.42 - .34 * sens)), Tb = Math.max(4 * noise, con * (.26 - .22 * sens));
    const mask = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (zone[i] && Math.abs(res[i]) > (zone[i] === 1 ? Tw : Tb)) mask[i] = 1;
    // Ringlinien ausblenden: Auf einer Linie zählt ein Pixel nur, wenn beidseits der Linie auch etwas ist
    const radii = Object.values(t.rings).map(d => d / 2 / mm).filter(q => Math.abs(q - rb) > 2), lw = 2.6, raw = mask.slice();
    // Linie je Winkelabschnitt nachmessen (gewelltes Papier, Objektivverzeichnung)
    const SEC = 72, shift = radii.map(q => {
      const o = [];
      for (let k = 0; k < SEC; k++) {
        let b = 0, bo = 0;
        for (let e = -7; e <= 7; e++) {
          let v = 0; for (let j = 0; j < 12; j++) { const a = (k + j / 12) / SEC * TAU, i = Math.round(c0 + Math.sin(a) * (q + e)) * size + Math.round(c0 + Math.cos(a) * (q + e)); v += Math.max(-40, Math.min(40, res[i] || 0)); }
          v = (q < rb ? v : -v) / 12 - Math.abs(e) * .3; if (v > b) b = v, bo = e;
        }
        o.push(b > 6 ? bo : 0);
      }
      return o.map((_, k) => [-3, -2, -1, 0, 1, 2, 3].map(j => o[(k + j + SEC) % SEC]).sort((a, b) => a - b)[3]);
    });
    for (let i = 0; i < N; i++) if (raw[i]) {
      const x = i % size - c0, y = (i / size | 0) - c0, d = Math.hypot(x, y);
      for (let n = 0; n < radii.length; n++) { if (Math.abs(d - radii[n]) > lw + 8) continue;
        const q = radii[n] + shift[n][((Math.atan2(y, x) / TAU + 1) * SEC | 0) % SEC]; if (Math.abs(d - q) >= lw) continue;
        const p = k => raw[Math.round(c0 + y / d * k) * size + Math.round(c0 + x / d * k)];
        if (!p(q - lw - .7) || !p(q + lw + .7)) mask[i] = 0;
      }
    }
    const solid = open(mask, size, size, Math.max(1.5, rc * .55));
    const found = [], R = Math.ceil(rc), disc = [];
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= rc * rc) disc.push([x, y]);
    const free = solid.slice(), cover = (x, y) => { let s = 0; for (const [i, j] of disc) { const u = x + i, v = y + j; if (u >= 0 && v >= 0 && u < size && v < size) s += free[v * size + u]; } return s / disc.length; };
    // Zusammenhängende Flecken einzeln zerlegen; viel zu große sind Schatten, Pflaster o. Ä.
    const seen = new Uint8Array(N), q = new Int32Array(N);
    for (let i = 0; i < N; i++) if (solid[i] && !seen[i]) {
      const n = flood(solid, size, size, i, 1, seen, q); if (n < disc.length * .3 || n > disc.length * 14) continue;
      const px = q.slice(0, n);
      for (let k = 0; k < 14; k++) {
        let b = 0, sx = 0, sy = 0, m = 0; const st = n > 4000 ? 3 : 1;
        for (let j = 0; j < n; j += st) { const x = px[j] % size, y = px[j] / size | 0, c = cover(x, y); if (c > b + .01) b = c, sx = x, sy = y, m = 1; else if (c >= b - .01) sx += x, sy += y, m++; }
        if (b < (k ? .5 : .34)) break;
        let x = sx / m, y = sy / m; if (cover(Math.round(x), Math.round(y)) < b * .85) { x = sx / m; y = sy / m; let bb = 0; for (let j = 0; j < n; j += st) { const u = px[j] % size, v = px[j] / size | 0, c = cover(u, v); if (c > bb) bb = c, x = u, y = v; } }
        for (let it = 0; it < 3; it++) { // Schwerpunkt der noch freien Lochpixel
          let ax = 0, ay = 0, an = 0; const r = Math.ceil(rc * 1.2);
          for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) if (u * u + v * v <= r * r) { const X = Math.round(x) + u, Y = Math.round(y) + v; if (X >= 0 && Y >= 0 && X < size && Y < size && free[Y * size + X]) ax += X, ay += Y, an++; }
          if (an && k === 0 && n < disc.length * 1.5) x = ax / an, y = ay / an;
        }
        found.push([x, y, b]);
        const r = rc * 1.12, r1 = Math.ceil(r);
        for (let v = -r1; v <= r1; v++) for (let u = -r1; u <= r1; u++) if (u * u + v * v <= r * r) { const X = Math.round(x) + u, Y = Math.round(y) + v; if (X >= 0 && Y >= 0 && X < size && Y < size) free[Y * size + X] = 0; }
      }
    }
    // Einschüsse im Schwarz, bei denen nur der helle Papierrand sichtbar ist
    const S = 16, ringOf = (x, y, a, b) => { let hit = 0; for (let k = 0; k < S; k++) { const c = Math.cos(k / S * TAU), s = Math.sin(k / S * TAU); for (let r = a; r <= b; r += .08) { const X = Math.round(x + c * r * rc), Y = Math.round(y + s * r * rc); if (mask[Y * size + X] && res[Y * size + X] > 0) { hit++; break; } } } return hit; };
    const lines = Object.values(t.rings).map(d => d / 2 / mm).sort((a, b) => a - b), cand = [];
    if (rc >= 4) for (let y = Math.ceil(c0 - rb + rc); y < c0 + rb - rc; y++) for (let x = Math.ceil(c0 - rb + rc); x < c0 + rb - rc; x++) {
      const d = Math.hypot(x - c0, y - c0); if (d > rb - rc * 1.3) continue;
      if (ringOf(x, y, .75, 1.15) < 14) continue;
      const near = Math.min(Math.abs(x - c0), Math.abs(y - c0)) * mm < Math.max(cal * .6, t.black * .03), mid = lines.some((l, i) => i && Math.abs(d - (l + lines[i - 1]) / 2) * mm < Math.max(cal * .7, t.black * .035));
      if (near && mid && d > lines[0]) continue; // hier steht eine Ringzahl
      if (ringOf(x, y, 1.45, 1.9) > 6) continue;
      cand.push([x, y, ringOf(x, y, .85, 1.05)]);
    }
    cand.sort((a, b) => b[2] - a[2]);
    for (const c of cand) {
      if (found.some(f => Math.hypot(f[0] - c[0], f[1] - c[1]) < rc * 1.1)) continue;
      let sx = 0, sy = 0, n = 0; for (const p of cand) if (Math.hypot(p[0] - c[0], p[1] - c[1]) < rc * .6) sx += p[0], sy += p[1], n++;
      found.push([sx / n, sy / n, .6]);
    }
    return found.map(([x, y, q]) => ({ x: (x - c0) * mm, y: (y - c0) * mm, q })).filter(p => Math.hypot(p.x, p.y) < ext);
  }

  // ---- Laserpulse im Kamerabild ----
  // Vergleicht jedes Bild mit einem gleitenden Hintergrund. Ein Schuss = kleiner heller Fleck,
  // der plötzlich erscheint und schnell wieder verschwindet.
  class LaserDetector {
    constructor(o = {}) { this.sens = o.sens ?? .5; this.maxPulse = o.maxPulse ?? 700; this.pause = o.pause ?? 250; this.reset(); }
    reset() { this.bg = null; this.n = 0; this.ev = null; this.block = 0; this.noise = 3; this.state = 'lernt'; this.bad = 0; }
    process(px, w, h, t) {
      const N = w * h;
      if (!this.bg || this.w !== w || this.h !== h) {
        this.bg = new Float32Array(N * 3); this.w = w; this.h = h; this.s = new Float32Array(N); this.n = 0; this.ev = null;
        for (let i = 0, j = 0; i < N; i++, j += 4) { this.bg[i * 3] = px[j]; this.bg[i * 3 + 1] = px[j + 1]; this.bg[i * 3 + 2] = px[j + 2]; }
      }
      const { bg, s } = this, thr = Math.max(9 + (1 - this.sens) * 26, 6 * this.noise);
      let hot = 0, peak = 0, pi = 0, na = 0, nn = 0;
      for (let y = 0; y < h; y++) {
        // Zeilenmittel abziehen: gleicht Kunstlichtflimmern und Belichtungsregelung aus
        let m0 = 0, m1 = 0, m2 = 0;
        for (let x = 0; x < w; x += 2) {
          const i = y * w + x, j = i * 4, k = i * 3, a = px[j] - bg[k], b = px[j + 1] - bg[k + 1], c = px[j + 2] - bg[k + 2];
          m0 += a > 12 ? 12 : a < -12 ? -12 : a; m1 += b > 12 ? 12 : b < -12 ? -12 : b; m2 += c > 12 ? 12 : c < -12 ? -12 : c;
        }
        const q = Math.ceil(w / 2); m0 /= q; m1 /= q; m2 /= q;
        for (let x = 0; x < w; x++) {
          const i = y * w + x, j = i * 4, k = i * 3, a = px[j] - bg[k] - m0, b = px[j + 1] - bg[k + 1] - m1, c = px[j + 2] - bg[k + 2] - m2;
          const col = a > b ? a - Math.max(b, c) * .5 : b - Math.max(a, c) * .5, v = Math.max(a, b, col);
          s[i] = v; if (v > thr) { hot++; if (v > peak) peak = v, pi = i; }
          if ((i & 15) === 0) na += Math.abs(b), nn++;
        }
      }
      const noise = 1.25 * na / nn;
      this.n++;
      const learn = this.n < 12;
      let spot = null;
      const disturbed = hot > N * .012;
      if (!learn && !disturbed && peak > thr) spot = this.blob(w, h, pi, peak, thr);
      if (!disturbed) this.noise += (Math.min(noise, 12) - this.noise) * (learn ? .3 : .05);
      // Hintergrund nachführen; heller Fleck selbst wird während eines Ereignisses ausgespart
      const al = learn ? .3 : disturbed ? .25 : .06;
      for (let i = 0, j = 0, k = 0; i < N; i++, j += 4, k += 3) if (disturbed || learn || s[i] < thr * .5) { bg[k] += (px[j] - bg[k]) * al; bg[k + 1] += (px[j + 1] - bg[k + 1]) * al; bg[k + 2] += (px[j + 2] - bg[k + 2]) * al; }
      this.bad = disturbed ? this.bad + 1 : 0;
      this.state = learn ? 'lernt' : this.bad > 2 ? 'gestört' : 'bereit';
      if (learn) return null;
      if (disturbed) { this.ev = null; this.block = Math.max(this.block, t + 120); return null; }
      if (spot) {
        if (t < this.block) return null;
        if (!this.ev) this.ev = { t0: t, ...spot };
        else if (spot.peak * spot.area > this.ev.peak * this.ev.area * 1.6 && t - this.ev.t0 < 60) Object.assign(this.ev, spot);
        if (t - this.ev.t0 > this.maxPulse) { this.reset(); this.state = 'dauerlicht'; return { type: 'dauerlicht' }; }
        return null;
      }
      if (this.ev) { const e = this.ev; this.ev = null; this.block = t + this.pause; return { type: 'schuss', x: e.x, y: e.y, t: e.t0, area: e.area, peak: e.peak }; }
      return null;
    }
    blob(w, h, pi, peak, thr) {
      const lim = Math.max(thr * .6, peak * .35), s = this.s, max = Math.max(60, w * h * .006), q = [pi], seen = new Set(q);
      let sx = 0, sy = 0, sw = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      for (let k = 0; k < q.length; k++) {
        const i = q[k], x = i % w, y = i / w | 0, v = Math.min(s[i], peak); sx += x * v; sy += y * v; sw += v;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (q.length > max) return null;
        for (const [u, z] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (u >= 0 && z >= 0 && u < w && z < h) { const j = z * w + u; if (s[j] > lim && !seen.has(j)) seen.add(j), q.push(j); }
      }
      const W = x1 - x0 + 1, Hh = y1 - y0 + 1;
      if (q.length < 3 || Math.max(W, Hh) > 4 * Math.min(W, Hh) || q.length < W * Hh * .35) return null;
      return { x: sx / sw, y: sy / sw, area: q.length, peak };
    }
  }

  // ---- Künstliche Scheibe für Demo und Tests ----
  function render(t, H, w, h, o = {}) {
    const px = new Uint8ClampedArray(w * h * 4), I = inv(H), rb = t.black / 2, rs = Object.values(t.rings).map(d => d / 2), out = Math.max(...rs), nums = Object.entries(t.rings).filter(([n]) => n < 10);
    const rnd = o.rnd || Math.random, lw = o.line ?? t.black * .0025, holes = o.holes || [], cal = o.cal || 5.6, half = out * 1.1, SS = 2;
    const seg = [['a', 0, -1, 1, -1], ['b', 1, -1, 1, 0], ['c', 1, 0, 1, 1], ['d', 0, 1, 1, 1], ['e', 0, 0, 0, 1], ['f', 0, -1, 0, 0], ['g', 0, 0, 1, 0]].map(([n, ...p]) => [n, p]);
    const dig = { 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
    const nh = t.black * .022, sw = nh * .17, W = [];
    for (const [n, d] of nums) { const r = d / 2 - (t.rings[8] - t.rings[9]) / 4; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) W.push([a * r, b * r, dig[n]]); }
    const paper = (x, y) => {
      const r = Math.hypot(x, y);
      if (Math.abs(x) > half || Math.abs(y) > half) return o.wall ?? 120;
      let v = r < rb ? 28 : 226;
      for (const R of rs) if (Math.abs(r - R) < lw / 2 && R !== rb) v = r < rb ? 215 : 40;
      if (Math.abs(x) < nh * 2 || Math.abs(y) < nh * 2) for (const [a, b, c] of W) if (Math.abs(x - a) < nh && Math.abs(y - b) < nh * 1.4) for (const [n, p] of seg) if (c.includes(n)) {
        const X = (x - a) / nh + .5, Y = (y - b) / nh, q = sw / nh;
        if (X > p[0] - q / 2 && X < p[2] + q / 2 && Y > p[1] - q / 2 && Y < p[3] + q / 2) v = r < rb ? 215 : 40;
      }
      for (const q of holes) { const d = Math.hypot(x - q.x, y - q.y); if (d < cal * .42) v = q.fill ?? 62; else if (d < cal * .52) v = r < rb ? 150 : 175; }
      return v;
    };
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
      let v = 0;
      for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) v += paper(...apply(I, x - .5 + (a + .5) / SS, y - .5 + (b + .5) / SS));
      v = v / SS / SS * (1 + (o.shade ?? .25) * (x / w - .5) + (o.shade ?? .25) * .5 * (y / h - .5)) + (rnd() + rnd() - 1) * (o.noise ?? 5);
      px[i] = v * 1.02; px[i + 1] = v; px[i + 2] = v * .94; px[i + 3] = 255;
    }
    return px;
  }
  // Kamera-Pose für die Simulation: Abstand, Neigung, Drehung (mm bzw. Grad)
  function camera(w, h, f, dist, tilt, yaw, roll = 0, sx = 0, sy = 0) {
    const d = Math.PI / 180, ct = Math.cos(tilt * d), st = Math.sin(tilt * d), cy = Math.cos(yaw * d), s = Math.sin(yaw * d), cr = Math.cos(roll * d), sr = Math.sin(roll * d);
    const Rx = [1, 0, 0, 0, ct, -st, 0, st, ct], Ry = [cy, 0, s, 0, 1, 0, -s, 0, cy], Rz = [cr, -sr, 0, sr, cr, 0, 0, 0, 1], R = mul(Rz, mul(Rx, Ry));
    return mul([f, 0, w / 2, 0, f, h / 2, 0, 0, 1], [R[0], R[1], sx, R[3], R[4], sy, R[6], R[7], dist]);
  }
  globalThis.Vision = { mul, inv, apply, fromPoints, fromHandles, pointsOf, gray, shrink, findBlack, refine, solvePose, identify, rectSize, locate, track, ellipseH, rectify, findHoles, LaserDetector, render, camera };
})();
