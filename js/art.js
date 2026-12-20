// Illustrations: the lands of the journey, the game backdrops, Pip's place, the free-play
// world, the celebration burst and the interface icons. Cut-paper style: flowing layered
// shapes, each with a soft offset shadow. Everything is plain SVG built as strings from the
// few helpers at the top, with seeded randomness so a picture is the same every time.
const ART = (() => {
  /* ---------- helpers ---------- */
  const f = n => Math.round(n * 10) / 10;
  // a small seeded random number generator (mulberry32)
  function rng(a) {
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const hexRgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, t) => '#' + hexRgb(a).map((v, i) => Math.round(v + (hexRgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');

  // A smooth curve through points (Catmull-Rom as cubic Beziers).
  function curve(pts, closed = false, moveTo = true) {
    const n = pts.length;
    if (n < 2) return '';
    const P = i => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
    let d = moveTo ? `M${f(pts[0][0])} ${f(pts[0][1])}` : ` L${f(pts[0][0])} ${f(pts[0][1])}`;
    const segs = closed ? n : n - 1;
    for (let i = 0; i < segs; i++) {
      const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
      d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
    }
    return closed ? d + 'Z' : d;
  }
  // a rounded organic blob
  function blob(cx, cy, rx, ry, wob, r, n = 9) {
    const pts = [], a0 = r() * 6.283;
    for (let k = 0; k < n; k++) {
      const a = a0 + k / n * 6.283, m = 1 + (r() - 0.5) * 2 * wob;
      pts.push([cx + Math.cos(a) * rx * m, cy + Math.sin(a) * ry * m]);
    }
    return curve(pts, true);
  }
  // a wavy line from x0 to x1 around y
  function ridge(x0, x1, y, amp, r, n = 6) {
    const pts = [];
    for (let k = 0; k <= n; k++) pts.push([x0 + (x1 - x0) * k / n, y + (k === 0 || k === n ? 0.4 : 1) * (r() - 0.5) * 2 * amp]);
    return pts;
  }
  // a band of ground: wavy top edge, filled down to yBottom
  const band = (x0, x1, y, amp, r, yBottom, n = 6) => curve(ridge(x0, x1, y, amp, r, n)) + ` L${x1} ${yBottom} L${x0} ${yBottom}Z`;
  // a band hanging down from yTop with a wavy bottom edge around y
  const drape = (x0, x1, yTop, y, amp, r, n = 6) => `M${x0} ${f(yTop)} L${x1} ${f(yTop)}` + curve(ridge(x0, x1, y, amp, r, n).reverse(), false, false) + 'Z';
  // a fluffy cloud edge along y, hanging down from yTop
  function fluff(x0, x1, yTop, y, r, bumps = 9) {
    const pts = [];
    for (let k = 0; k <= bumps * 2; k++) pts.push([x0 + (x1 - x0) * k / (bumps * 2), y + (k % 2 ? 16 + r() * 10 : -2 + r() * 6)]);
    return `M${x0} ${f(yTop)} L${x1} ${f(yTop)}` + curve(pts.reverse(), false, false) + 'Z';
  }
  // a tapering curved shape along a quadratic centre line: trunks, branches, blades, fronds
  function taper(x0, y0, x1, y1, bend, w0, w1, n = 8, edge = null) {
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const cx = (x0 + x1) / 2 - dy / len * bend, cy = (y0 + y1) / 2 + dx / len * bend;
    const at = t => [(1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1, (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1];
    const A = [], B = [];
    for (let k = 0; k <= n; k++) {
      const t = k / n, p = at(t), q = at(Math.min(1, t + 0.02)), o = at(Math.max(0, t - 0.02));
      let tx = q[0] - o[0], ty = q[1] - o[1];
      const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      const w = (edge ? edge(t) : w0 + (w1 - w0) * t) / 2;
      A.push([p[0] - ty * w, p[1] + tx * w]); B.push([p[0] + ty * w, p[1] - tx * w]);
    }
    return curve(A) + curve(B.reverse(), false, false) + 'Z';
  }
  const SHADE = 'rgba(30,38,70,.16)';
  // a paper layer: the shape with its soft shadow just below
  const paper = (d, fill, dy = 4, shadow = SHADE, extra = '') => `<path d="${d}" fill="${shadow}" transform="translate(0 ${dy})"/><path d="${d}" fill="${fill}"${extra}/>`;
  const star5 = (cx, cy, R, inner = 0.48, rot = -90) => {
    const pts = [];
    for (let k = 0; k < 10; k++) { const a = (rot + k * 36) * Math.PI / 180, rr = k % 2 ? R * inner : R; pts.push(`${f(cx + Math.cos(a) * rr)} ${f(cy + Math.sin(a) * rr)}`); }
    return 'M' + pts.join(' L') + 'Z';
  };
  // a four-pointed twinkle
  const twinkle = (x, y, r) => `M${f(x)} ${f(y - r)} Q${f(x + r * 0.16)} ${f(y - r * 0.16)} ${f(x + r)} ${f(y)} Q${f(x + r * 0.16)} ${f(y + r * 0.16)} ${f(x)} ${f(y + r)} Q${f(x - r * 0.16)} ${f(y + r * 0.16)} ${f(x - r)} ${f(y)} Q${f(x - r * 0.16)} ${f(y - r * 0.16)} ${f(x)} ${f(y - r)}Z`;

  /* ---------- props: each stands on (x, y) at scale s ---------- */
  function gumTree(x, y, s, r, P = {}) {
    const trunk = P.trunk || '#E8DCC8', bark = P.bark || '#B89E80';
    const leaves = P.leaves || ['#3F7D4E', '#55985C', '#73B268'];
    const lean = (r() - 0.5) * 14 * s, H = 84 * s;
    const X = (dx, h) => x + dx * s + lean * h;
    const left = [[X(-8, 0), y], [X(-5, 0.3), y - H * 0.3], [X(-4, 0.62), y - H * 0.62], [X(-2.4, 0.9), y - H * 0.9]];
    const right = [[X(2.4, 0.9), y - H * 0.9], [X(4, 0.6), y - H * 0.6], [X(5, 0.3), y - H * 0.3], [X(9, 0), y]];
    let o = `<path d="${curve(left)}${curve(right, false, false)}Z" fill="${trunk}"/>`;
    o += `<path d="${taper(X(0, 0.5), y - H * 0.5, X(17, 0.78), y - H * 0.82, -5 * s, 4.5 * s, 1.5 * s)}" fill="${trunk}"/>`;
    o += `<path d="${taper(X(-1, 0.58), y - H * 0.58, X(-15, 0.82), y - H * 0.84, 4 * s, 4 * s, 1.4 * s)}" fill="${trunk}"/>`;
    o += `<path d="M${f(X(-3, 0.2))} ${f(y - H * 0.2)} q${f(2 * s)} ${f(-9 * s)} ${f(1 * s)} ${f(-17 * s)} M${f(X(3, 0.42))} ${f(y - H * 0.42)} q${f(-2 * s)} ${f(-7 * s)} 0 ${f(-13 * s)}" stroke="${bark}" stroke-width="${f(1.8 * s)}" fill="none" stroke-linecap="round" opacity=".7"/>`;
    const cy = y - H * 0.95;
    const clumps = [[-21, 5, 21, 14, 0], [21, 2, 22, 15, 0], [-5, -11, 24, 17, 1], [13, -17, 18, 13, 2], [-22, -12, 15, 11, 1], [3, 8, 20, 12, 1], [-9, -23, 15, 10, 2]];
    clumps.forEach(([dx, dy, rx, ry, k]) => {
      o += paper(blob(X(dx, 0.95), cy + dy * s, rx * s, ry * s, 0.16, r, 8), leaves[k], 3 * s);
    });
    return o;
  }

  function treeFern(x, y, s, r, P = {}) {
    const trunk = P.trunk || '#5E4232', fronds = P.fronds || ['#3E8F45', '#55A84C', '#74C25A', '#8FD166'];
    const H = 52 * s, lean = (r() - 0.5) * 8 * s, tx = x + lean, ty = y - H;
    let o = `<path d="${taper(x, y, tx, ty, (r() - 0.5) * 5 * s, 15 * s, 11 * s)}" fill="${trunk}"/>`;
    for (let k = -2; k <= 2; k++) o += `<path d="${taper(tx + k * 3 * s, ty + 2 * s, tx + k * 6 * s, ty + (17 + Math.abs(k) * -2) * s, k * 2 * s, 5 * s, 0)}" fill="${k % 2 ? '#8A6A3E' : '#A0804A'}"/>`;
    for (let k = 0; k < 5; k++) o += `<path d="M${f(x - 5 * s + lean * k / 5)} ${f(y - (6 + k * 10) * s)} q${f(5 * s)} ${f(-4 * s)} ${f(10 * s)} 0" stroke="#3E2A20" stroke-width="${f(1.8 * s)}" fill="none" stroke-linecap="round" opacity=".55"/>`;
    // lacy fronds: a jagged edge makes the little leaflets
    const frond = (ang, len, droop, col) => {
      const a = ang * Math.PI / 180, ex = tx + Math.cos(a) * len * s, ey = ty + Math.sin(a) * len * s + droop * s;
      const edge = t => 11 * s * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.04)), 0.55) * (0.45 + 0.55 * Math.abs(Math.sin(t * 52)));
      return `<path d="${taper(tx, ty, ex, ey, (Math.cos(a) > 0 ? -1 : 1) * 13 * s, 0, 0, 30, edge)}" fill="${col}"/>`;
    };
    [[-178, 50, 30, 0], [-2, 50, 30, 0], [-160, 52, 14, 0], [-20, 52, 14, 0], [-140, 48, 0, 1], [-40, 48, 0, 1],
      [-120, 42, -6, 2], [-60, 42, -6, 2], [-100, 34, -6, 3], [-80, 34, -6, 3], [-170, 40, 26, 2], [-10, 40, 26, 2]]
      .forEach(([a, l, d, k]) => { o += frond(a + (r() - 0.5) * 6, l, d, fronds[k]); });
    o += `<ellipse cx="${f(tx)}" cy="${f(ty + 2 * s)}" rx="${f(7 * s)}" ry="${f(4 * s)}" fill="#4A3326"/>`;
    return o;
  }
  function fern(x, y, s, r, cols = ['#3E9A48', '#55AE52', '#6CC05C']) {
    let o = '';
    [[-160, 28, 10, 0], [-20, 28, 10, 0], [-135, 32, 2, 1], [-45, 32, 2, 1], [-112, 30, -2, 2], [-68, 30, -2, 2], [-90, 24, 0, 1]].forEach(([ang, len, droop, k]) => {
      const a = (ang + (r() - 0.5) * 10) * Math.PI / 180, ex = x + Math.cos(a) * len * s, ey = y + Math.sin(a) * len * s + droop * s;
      const edge = t => 8 * s * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.04)), 0.6) * (0.45 + 0.55 * Math.abs(Math.sin(t * 34)));
      o += `<path d="${taper(x, y, ex, ey, (Math.cos(a) > 0 ? -1 : 1) * 8 * s, 0, 0, 22, edge)}" fill="${cols[k]}"/>`;
    });
    // a curled-up new frond
    o += `<path d="M${f(x + 2 * s)} ${f(y)} q${f(3 * s)} ${f(-14 * s)} ${f(10 * s)} ${f(-18 * s)} q${f(5 * s)} ${f(-2 * s)} ${f(4 * s)} ${f(3 * s)} q${f(-2 * s)} ${f(3 * s)} ${f(-4 * s)} 0" fill="none" stroke="#7CC85E" stroke-width="${f(2.6 * s)}" stroke-linecap="round"/>`;
    return o;
  }

  function pine(x, y, s, r, snow = false, P = {}) {
    const cols = P.cols || ['#2E6B58', '#3B8068', '#4F9878'];
    let o = `<path d="${taper(x, y, x, y - 18 * s, 0, 7 * s, 6 * s)}" fill="#6E5040"/>`;
    const tiers = [[0, 46, 26], [22, 38, 21], [40, 30, 16], [55, 20, 10]];
    tiers.forEach(([dy, w, h], k) => {
      const by = y - 12 * s - dy * s, top = by - h * s - 14 * s;
      const pts = [[x, top], [x + w * 0.35 * s, by - h * 0.45 * s], [x + w * 0.5 * s, by + 2 * s], [x + w * 0.12 * s, by - 3 * s], [x, by + 1 * s], [x - w * 0.12 * s, by - 3 * s], [x - w * 0.5 * s, by + 2 * s], [x - w * 0.35 * s, by - h * 0.45 * s]];
      o += paper(curve(pts, true), cols[k % cols.length], 3 * s);
      if (snow) o += `<path d="${curve([[x - w * 0.27 * s, by - h * 0.62 * s], [x, top + 2 * s], [x + w * 0.27 * s, by - h * 0.62 * s], [x + w * 0.1 * s, by - h * 0.5 * s], [x, by - h * 0.66 * s], [x - w * 0.12 * s, by - h * 0.48 * s]], true)}" fill="#fff"/>`;
    });
    return o;
  }

  function palm(x, y, s, r) {
    const lean = (r() > 0.5 ? 1 : -1) * (14 + r() * 8) * s, tx = x + lean, ty = y - 74 * s;
    let o = `<path d="${taper(x, y, tx, ty, lean * 0.5, 9 * s, 5 * s, 12)}" fill="#B98D5E"/>`;
    for (let k = 1; k < 7; k++) {
      const t = k / 7, px = x + lean * t * t * 0.8 + lean * 0.2 * t, py = y - 74 * s * t;
      o += `<path d="M${f(px - 4 * s)} ${f(py)} q${f(4 * s)} ${f(-3 * s)} ${f(8 * s)} 0" stroke="#9A7046" stroke-width="${f(1.6 * s)}" fill="none" stroke-linecap="round"/>`;
    }
    const leaf = (ang, len, col) => {
      const a = ang * Math.PI / 180, ex = tx + Math.cos(a) * len * s, ey = ty + Math.sin(a) * len * s + 14 * s;
      const edge = t => 10 * s * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.8);
      return `<path d="${taper(tx, ty, ex, ey, (ang > -90 ? -1 : 1) * 12 * s, 0, 0, 14, edge)}" fill="${col}"/>`;
    };
    [[-175, 44, '#3E8E57'], [-5, 44, '#3E8E57'], [-140, 42, '#57A665'], [-40, 42, '#57A665'], [-110, 34, '#6DB86F'], [-70, 34, '#6DB86F']].forEach(([a, l, c]) => { o += leaf(a, l, c); });
    o += `<circle cx="${f(tx - 4 * s)}" cy="${f(ty + 4 * s)}" r="${f(4.5 * s)}" fill="#7A5232"/><circle cx="${f(tx + 4 * s)}" cy="${f(ty + 5 * s)}" r="${f(4.5 * s)}" fill="#8A6038"/>`;
    return o;
  }

  function bush(x, y, s, r, cols = ['#4F9A5A', '#66AD66', '#83C276'], flowers = null) {
    let o = '';
    [[-14, -10, 17, 13, 0], [12, -11, 17, 13, 0], [0, -20, 18, 15, 1], [-6, -6, 15, 10, 2], [10, -4, 12, 9, 1]].forEach(([dx, dy, rx, ry, k]) => {
      o += paper(blob(x + dx * s, y + dy * s, rx * s, ry * s, 0.14, r, 7), cols[k], 3 * s);
    });
    if (flowers) for (let k = 0; k < 5; k++) o += `<circle cx="${f(x + (r() - 0.5) * 34 * s)}" cy="${f(y - 6 * s - r() * 20 * s)}" r="${f(2.6 * s)}" fill="${flowers}"/>`;
    return o;
  }

  // wattle: a soft bush covered in golden puffs
  function wattle(x, y, s, r) {
    let o = bush(x, y, s, r, ['#5E8F4A', '#709E52', '#86B05E']);
    for (let k = 0; k < 16; k++) {
      const a = r() * 6.28, d = Math.sqrt(r());
      o += `<circle cx="${f(x + Math.cos(a) * d * 26 * s)}" cy="${f(y - 13 * s + Math.sin(a) * d * 14 * s)}" r="${f((2.2 + r() * 1.6) * s)}" fill="${r() > 0.4 ? '#F9C823' : '#FFDD55'}"/>`;
    }
    return o;
  }

  function rock(x, y, s, r, cols = ['#A7A39C', '#8E8981', '#C9C5BD']) {
    const d = blob(x, y - 12 * s, 24 * s, 14 * s, 0.13, r, 8);
    let o = paper(d, cols[0], 4 * s);
    o += `<path d="${blob(x - 6 * s, y - 18 * s, 12 * s, 5 * s, 0.2, r, 6)}" fill="${cols[2]}" opacity=".8"/>`;
    o += `<path d="M${f(x + 6 * s)} ${f(y - 4 * s)} q${f(4 * s)} ${f(-6 * s)} ${f(12 * s)} ${f(-7 * s)}" stroke="${cols[1]}" stroke-width="${f(2.4 * s)}" fill="none" stroke-linecap="round"/>`;
    return o;
  }

  function grass(x, y, s, r, col = '#4E9A52') {
    let o = '';
    for (let k = 0; k < 5; k++) {
      const a = -90 + (k - 2) * 18 + (r() - 0.5) * 10, l = (12 + r() * 8) * s, rad = a * Math.PI / 180;
      o += `<path d="${taper(x + (k - 2) * 2.5 * s, y, x + (k - 2) * 2.5 * s + Math.cos(rad) * l, y + Math.sin(rad) * l, (k - 2) * 2 * s, 3.2 * s, 0)}" fill="${col}"/>`;
    }
    return o;
  }

  function flower(x, y, s, r, col = '#F7A8C4', centre = '#FFD54A') {
    let o = `<path d="${taper(x, y, x + (r() - 0.5) * 4 * s, y - 16 * s, 3 * s, 2 * s, 1.4 * s)}" fill="#4E9A52"/>`;
    const cx = x, cy = y - 17 * s;
    for (let k = 0; k < 5; k++) {
      const a = k * 72 * Math.PI / 180;
      o += `<ellipse cx="${f(cx + Math.cos(a) * 4 * s)}" cy="${f(cy + Math.sin(a) * 4 * s)}" rx="${f(3.6 * s)}" ry="${f(2.6 * s)}" transform="rotate(${k * 72} ${f(cx + Math.cos(a) * 4 * s)} ${f(cy + Math.sin(a) * 4 * s)})" fill="${col}"/>`;
    }
    return o + `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(2.4 * s)}" fill="${centre}"/>`;
  }

  function mushroom(x, y, s, r) {
    const w = (14 + r() * 4) * s;
    let o = `<path d="${taper(x, y, x, y - 13 * s, 1 * s, 7 * s, 6 * s)}" fill="#F6EBDD"/>`;
    const cap = `M${f(x - w)} ${f(y - 12 * s)} C${f(x - w)} ${f(y - 30 * s)} ${f(x + w)} ${f(y - 30 * s)} ${f(x + w)} ${f(y - 12 * s)} C${f(x + w * 0.5)} ${f(y - 9 * s)} ${f(x - w * 0.5)} ${f(y - 9 * s)} ${f(x - w)} ${f(y - 12 * s)}Z`;
    o += paper(cap, '#E2574C', 3 * s);
    [[-0.45, -19, 2.4], [0.2, -23, 2], [0.55, -16, 1.8], [-0.05, -15, 1.5]].forEach(([dx, dy, rr]) => { o += `<ellipse cx="${f(x + dx * w)}" cy="${f(y + dy * s)}" rx="${f(rr * s)}" ry="${f(rr * 0.8 * s)}" fill="#FFF4EA"/>`; });
    return o;
  }

  function log(x, y, s, r) {
    const d = `M${f(x - 34 * s)} ${f(y - 2 * s)} C${f(x - 36 * s)} ${f(y - 18 * s)} ${f(x + 30 * s)} ${f(y - 20 * s)} ${f(x + 32 * s)} ${f(y - 12 * s)} C${f(x + 34 * s)} ${f(y - 2 * s)} ${f(x - 20 * s)} ${f(y + 2 * s)} ${f(x - 34 * s)} ${f(y - 2 * s)}Z`;
    let o = paper(d, '#8A6248', 3 * s);
    o += `<ellipse cx="${f(x + 31 * s)}" cy="${f(y - 7 * s)}" rx="${f(5 * s)}" ry="${f(7 * s)}" fill="#D8B58C"/><ellipse cx="${f(x + 31 * s)}" cy="${f(y - 7 * s)}" rx="${f(2.2 * s)}" ry="${f(3.4 * s)}" fill="none" stroke="#B48A62" stroke-width="${f(1.2 * s)}"/>`;
    o += `<path d="${blob(x - 10 * s, y - 15 * s, 16 * s, 4 * s, 0.25, r, 7)}" fill="#6FAE5A"/>`;
    return o;
  }

  function shell(x, y, s, r, col = '#F7B9A5') {
    let o = `<path d="M${f(x)} ${f(y)} L${f(x - 9 * s)} ${f(y - 9 * s)} Q${f(x)} ${f(y - 19 * s)} ${f(x + 9 * s)} ${f(y - 9 * s)}Z" fill="${col}"/>`;
    for (let k = -2; k <= 2; k++) o += `<path d="M${f(x)} ${f(y - 1 * s)} L${f(x + k * 3.6 * s)} ${f(y - 13 * s + Math.abs(k) * 1.6 * s)}" stroke="${mix(col, '#7A3B2E', 0.35)}" stroke-width="${f(1 * s)}" stroke-linecap="round"/>`;
    return o;
  }

  function starfish(x, y, s, r, col = '#F2895A') {
    const pts = [];
    for (let k = 0; k < 10; k++) { const a = (-90 + k * 36 + r() * 6) * Math.PI / 180, rr = k % 2 ? 5 * s : 13 * s; pts.push([x + Math.cos(a) * rr, y - 10 * s + Math.sin(a) * rr]); }
    return paper(curve(pts, true), col, 2 * s) + `<circle cx="${f(x)}" cy="${f(y - 10 * s)}" r="${f(1.6 * s)}" fill="${mix(col, '#fff', 0.5)}"/>`;
  }

  function sandcastle(x, y, s) {
    const c = '#E8BF78', d = '#C99A52';
    let o = `<path d="M${f(x - 30 * s)} ${f(y)} L${f(x - 27 * s)} ${f(y - 22 * s)} L${f(x + 27 * s)} ${f(y - 22 * s)} L${f(x + 30 * s)} ${f(y)}Z" fill="${d}" transform="translate(0 ${f(3 * s)})" opacity=".5"/>`;
    o += `<path d="M${f(x - 30 * s)} ${f(y)} L${f(x - 27 * s)} ${f(y - 22 * s)} L${f(x + 27 * s)} ${f(y - 22 * s)} L${f(x + 30 * s)} ${f(y)}Z" fill="${c}"/>`;
    const tower = (tx, w, h) => {
      let t = `<path d="M${f(tx - w)} ${f(y - 20 * s)} L${f(tx - w)} ${f(y - h * s)} l${f(w * 0.4)} 0 l0 ${f(-4 * s)} l${f(w * 0.4)} 0 l0 ${f(4 * s)} l${f(w * 0.4)} 0 l0 ${f(-4 * s)} l${f(w * 0.4)} 0 l0 ${f(4 * s)} l${f(w * 0.4)} 0 L${f(tx + w)} ${f(y - 20 * s)}Z" fill="${c}" stroke="${d}" stroke-width="${f(1.4 * s)}" stroke-linejoin="round"/>`;
      return t;
    };
    o += tower(x - 18 * s, 9 * s, 38) + tower(x + 18 * s, 9 * s, 38) + tower(x, 11 * s, 50);
    o += `<path d="M${f(x)} ${f(y - 54 * s)} l0 ${f(-14 * s)}" stroke="#8A6A4A" stroke-width="${f(1.6 * s)}"/><path d="M${f(x)} ${f(y - 68 * s)} q${f(7 * s)} ${f(2 * s)} ${f(12 * s)} ${f(-1 * s)} q${f(-5 * s)} ${f(4 * s)} ${f(-12 * s)} ${f(6 * s)}Z" fill="#F2715A"/>`;
    o += `<path d="M${f(x - 4 * s)} ${f(y - 2 * s)} q${f(4 * s)} ${f(-9 * s)} ${f(8 * s)} 0Z" fill="${d}"/>`;
    return o;
  }

  function umbrella(x, y, s) {
    const cols = ['#F2715A', '#FFF7EA'];
    let o = `<path d="M${f(x)} ${f(y)} L${f(x + 4 * s)} ${f(y - 58 * s)}" stroke="#7A6A5A" stroke-width="${f(2.4 * s)}" stroke-linecap="round"/>`;
    const cx = x + 4 * s, cy = y - 58 * s, R = 34 * s;
    for (let k = 0; k < 6; k++) {
      const a0 = Math.PI + k * Math.PI / 6, a1 = a0 + Math.PI / 6;
      o += `<path d="M${f(cx)} ${f(cy - 10 * s)} L${f(cx + Math.cos(a0) * R)} ${f(cy + Math.sin(a0) * R * 0.55 + 8 * s)} Q${f(cx + Math.cos((a0 + a1) / 2) * R * 0.92)} ${f(cy + Math.sin((a0 + a1) / 2) * R * 0.55 + 4 * s)} ${f(cx + Math.cos(a1) * R)} ${f(cy + Math.sin(a1) * R * 0.55 + 8 * s)}Z" fill="${cols[k % 2]}"/>`;
    }
    return `<g opacity="1">${o}</g>` + `<ellipse cx="${f(x + 6 * s)}" cy="${f(y + 2 * s)}" rx="${f(26 * s)}" ry="${f(5 * s)}" fill="${SHADE}"/>`;
  }

  function cloud(x, y, s, r, col = '#FFFFFF', under = 'rgba(120,140,200,.25)') {
    const pts = [[x - 40 * s, y], [x - 34 * s, y - 14 * s], [x - 18 * s, y - 22 * s], [x - 2 * s, y - 32 * s], [x + 18 * s, y - 26 * s], [x + 32 * s, y - 16 * s], [x + 42 * s, y - 2 * s], [x + 30 * s, y + 6 * s], [x - 28 * s, y + 6 * s]];
    const d = curve(pts.map(([px, py]) => [px + (r() - 0.5) * 4 * s, py + (r() - 0.5) * 4 * s]), true);
    return `<path d="${d}" fill="${under}" transform="translate(0 ${f(4 * s)})"/><path d="${d}" fill="${col}"/>`;
  }

  function sheep(x, y, s, r) {
    let o = `<path d="M${f(x - 8 * s)} ${f(y)} l0 ${f(-8 * s)} M${f(x + 8 * s)} ${f(y)} l0 ${f(-8 * s)}" stroke="#4A4048" stroke-width="${f(3 * s)}" stroke-linecap="round"/>`;
    o += paper(blob(x, y - 14 * s, 17 * s, 11 * s, 0.22, r, 10), '#FFFDF6', 3 * s);
    o += `<ellipse cx="${f(x + 16 * s)}" cy="${f(y - 16 * s)}" rx="${f(6 * s)}" ry="${f(7.5 * s)}" fill="#4A4048"/><circle cx="${f(x + 18 * s)}" cy="${f(y - 18 * s)}" r="${f(1.2 * s)}" fill="#fff"/>`;
    return o;
  }

  function reeds(x, y, s, r) {
    let o = '';
    for (let k = 0; k < 4; k++) {
      const dx = (k - 1.5) * 5 * s, h = (26 + r() * 14) * s, bend = (r() - 0.5) * 8 * s;
      o += `<path d="${taper(x + dx, y, x + dx + bend, y - h, bend * 0.4, 2.4 * s, 1 * s)}" fill="#5E8E48"/>`;
      if (k % 2 === 0) o += `<path d="${taper(x + dx + bend * 0.7, y - h * 0.72, x + dx + bend * 0.95, y - h * 0.98, 0, 5 * s, 4 * s)}" fill="#8A5A3A"/>`;
    }
    return o;
  }

  function lily(x, y, s, r, bloom = true) {
    const R = 13 * s, gap = 0.5;
    const a0 = r() * 6.28;
    let o = `<path d="M${f(x)} ${f(y)} L${f(x + Math.cos(a0) * R)} ${f(y + Math.sin(a0) * R * 0.5)} A${f(R)} ${f(R * 0.5)} 0 1 1 ${f(x + Math.cos(a0 + gap) * R)} ${f(y + Math.sin(a0 + gap) * R * 0.5)}Z" fill="#4FA865"/>`;
    if (bloom) o += `<path d="${blob(x + 2 * s, y - 4 * s, 5 * s, 4 * s, 0.3, r, 6)}" fill="#F7A8C4"/><circle cx="${f(x + 2 * s)}" cy="${f(y - 5 * s)}" r="${f(1.6 * s)}" fill="#FFE07A"/>`;
    return o;
  }

  function snowman(x, y, s, r) {
    let o = paper(blob(x, y - 14 * s, 17 * s, 15 * s, 0.06, r, 8), '#FFFFFF', 3 * s, 'rgba(90,120,170,.22)');
    o += paper(blob(x, y - 38 * s, 12 * s, 11 * s, 0.06, r, 8), '#FFFFFF', 3 * s, 'rgba(90,120,170,.22)');
    o += `<circle cx="${f(x - 4 * s)}" cy="${f(y - 41 * s)}" r="${f(1.6 * s)}" fill="#2A2742"/><circle cx="${f(x + 4 * s)}" cy="${f(y - 41 * s)}" r="${f(1.6 * s)}" fill="#2A2742"/>`;
    o += `<path d="M${f(x)} ${f(y - 37 * s)} l${f(9 * s)} ${f(2 * s)} l${f(-9 * s)} ${f(2 * s)}Z" fill="#F28A3A"/>`;
    o += `<path d="M${f(x - 12 * s)} ${f(y - 29 * s)} q${f(12 * s)} ${f(6 * s)} ${f(24 * s)} 0 l0 ${f(4 * s)} q${f(-12 * s)} ${f(6 * s)} ${f(-24 * s)} 0Z" fill="#E2574C"/>`;
    o += `<path d="M${f(x - 15 * s)} ${f(y - 22 * s)} l${f(-12 * s)} ${f(-10 * s)} M${f(x + 15 * s)} ${f(y - 22 * s)} l${f(12 * s)} ${f(-10 * s)}" stroke="#7A5A42" stroke-width="${f(2 * s)}" stroke-linecap="round"/>`;
    return o;
  }

  function mountain(x, y, w, h, r, cols = ['#8EA6C8', '#7690B8', '#FFFFFF']) {
    const pk = x + (r() - 0.5) * w * 0.2;
    const pts = [[x - w / 2, y], [x - w * 0.3, y - h * 0.45], [pk - w * 0.06, y - h * 0.92], [pk, y - h], [pk + w * 0.07, y - h * 0.9], [x + w * 0.28, y - h * 0.5], [x + w / 2, y]];
    const d = curve(pts) + 'Z';
    let o = paper(d, cols[0], 5, 'rgba(40,60,110,.18)');
    o += `<path d="${curve([[pk, y - h], [pk + w * 0.07, y - h * 0.9], [x + w * 0.28, y - h * 0.5], [x + w / 2, y]])} L${f(pk + w * 0.02)} ${f(y)}Z" fill="${cols[1]}" opacity=".55"/>`;
    o += `<path d="${curve([[pk - w * 0.16, y - h * 0.66], [pk - w * 0.06, y - h * 0.92], [pk, y - h], [pk + w * 0.07, y - h * 0.9], [pk + w * 0.15, y - h * 0.68], [pk + w * 0.08, y - h * 0.72], [pk + w * 0.02, y - h * 0.64], [pk - w * 0.05, y - h * 0.72], [pk - w * 0.1, y - h * 0.62]], true)}" fill="${cols[2]}"/>`;
    return o;
  }

  function moon(x, y, R, glow = null) {
    const halo = glow ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R * 2.4)}" fill="${glow}"/>` : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(R * 1.6)}" fill="#FFF3C4" opacity=".08"/>`;
    return `${halo}<path d="M${f(x + R * 0.35)} ${f(y - R * 0.94)} A${f(R)} ${f(R)} 0 1 0 ${f(x + R * 0.35)} ${f(y + R * 0.94)} A${f(R * 1.3)} ${f(R * 1.3)} 0 0 1 ${f(x + R * 0.35)} ${f(y - R * 0.94)}Z" fill="#FFF0BC"/><circle cx="${f(x - R * 0.45)}" cy="${f(y - R * 0.2)}" r="${f(R * 0.12)}" fill="#F2DE9C"/><circle cx="${f(x - R * 0.3)}" cy="${f(y + R * 0.4)}" r="${f(R * 0.08)}" fill="#F2DE9C"/>`;
  }

  function rainbow(cx, cy, R, w) {
    const cols = ['#F26D6D', '#F7A541', '#F9D74A', '#6CC46A', '#4FA9E8', '#8E73E0'];
    return cols.map((c, k) => { const rr = R - k * w; return `<path d="M${f(cx - rr)} ${f(cy)} A${f(rr)} ${f(rr)} 0 0 1 ${f(cx + rr)} ${f(cy)}" fill="none" stroke="${c}" stroke-width="${f(w + 0.6)}"/>`; }).join('');
  }

  /* ---------- the journey map ----------
     layout: { W, H, lands: [{ si, top, bottom }], pts: [{ x, y, si, gate }] } with y going
     down the page; land 0 is at the bottom. Returns the scenery and the trail. */
  const LANDS = [
    { name: 'beach', accent: '#F2715A', ground: ['#F7E0A6', '#F2D18C', '#FBEBC0'], top: '#B9DB86', trail: { edge: '#C99560', fill: '#E3B67E', deco: 'planks' } },
    { name: 'forest', accent: '#2F9A62', ground: ['#74B45A', '#68A852', '#84C065'], foot: '#68A852', top: '#A6D27A', trail: { edge: '#B58C5E', fill: '#DDB98A', deco: 'pebbles' } },
    { name: 'hills', accent: '#E39A17', ground: ['#B5D978', '#A6D06C', '#C3E188'], foot: '#A6D06C', top: '#BDE3A6', trail: { edge: '#C39A64', fill: '#EBCF9C', deco: 'pebbles' } },
    { name: 'river', accent: '#8B6CF0', ground: ['#9ED68E', '#8DCB82', '#B2E09E'], foot: '#8DCB82', top: '#D3E9F1', trail: { edge: '#BB9A70', fill: '#EFD9B0', deco: 'pebbles' } },
    { name: 'snow', accent: '#3E8BD6', ground: ['#EEF5FB', '#E2EDF8', '#F8FBFE'], foot: '#F8FBFE', top: '#5D5BA8', trail: { edge: '#B9CDE6', fill: '#FFFFFF', deco: 'prints' } },
    { name: 'sky', accent: '#F5B81F', ground: ['#2E2F73', '#3A3C86', '#26265E'], top: '#1C1C4A', trail: { edge: 'rgba(255,236,170,.35)', fill: 'rgba(255,244,205,.9)', deco: 'stars' } }
  ];

  function mapScene(layout) {
    const { W, H, lands, pts } = layout;
    const r = rng(7);
    let bg = '', props = [];
    const prop = (y, svg) => props.push([y, svg]);
    // how far a spot is from the trail, so props keep out of the way
    const trailPts = [];
    const Q = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
    for (let k = 0; k < pts.length - 1; k++) {
      const p0 = Q(k - 1), p1 = Q(k), p2 = Q(k + 1), p3 = Q(k + 2);
      for (let t = 0; t < 1; t += 0.08) {
        const t2 = t * t, t3 = t2 * t;
        const c = (a, b, c2, d) => 0.5 * (2 * b + (-a + c2) * t + (2 * a - 5 * b + 4 * c2 - d) * t2 + (-a + 3 * b - 3 * c2 + d) * t3);
        trailPts.push([c(p0.x, p1.x, p2.x, p3.x), c(p0.y, p1.y, p2.y, p3.y)]);
      }
    }
    const clear = (x, y, d) => trailPts.every(([px, py]) => Math.hypot(px - x, (py - y) * 1.1) > d);
    const placed = [];
    const scatter = (land, n, minD, fn, edges = false, y0 = land.top + 40, y1 = land.bottom - 20, gap = 34) => {
      for (let k = 0, tries = 0; k < n && tries < n * 40; tries++) {
        const y = y0 + r() * (y1 - y0);
        const x = edges ? (r() < 0.5 ? 10 + r() * 76 : W - 10 - r() * 76) : 14 + r() * (W - 28);
        if (!clear(x, y, minD) || placed.some(([px, py]) => Math.hypot(px - x, py - y) < gap)) continue;
        if (land.avoid && y > land.avoid[0] && y < land.avoid[1]) continue;
        placed.push([x, y]);
        prop(y, fn(x, y)); k++;
      }
    };

    lands.forEach(land => {
      const L = LANDS[land.si], top = land.top, bot = land.bottom, h = bot - top;
      const g = L.ground;
      // base colour, with soft wavy layers for depth
      bg += `<rect x="0" y="${f(top - 2)}" width="${W}" height="${f(h + 4)}" fill="${g[0]}"/>`;
      if (L.name === 'beach') {
        bg += paper(band(-10, W + 10, top + h * 0.12, 18, r, bot, 5), g[2], 4);
        bg += paper(band(-10, W + 10, top + h * 0.42, 14, r, bot, 6), g[0], 4);
        bg += paper(band(-10, W + 10, bot - 270, 10, r, bot, 6), g[1], 4);
        // the sea along the bottom
        bg += `<path d="${band(-10, W + 10, bot - 200, 12, r, bot + 10, 7)}" fill="#E9FBFF"/>`;
        bg += `<path d="${band(-10, W + 10, bot - 190, 10, r, bot + 10, 7)}" fill="#5CC2E6"/>`;
        bg += `<path d="${band(-10, W + 10, bot - 120, 10, r, bot + 10, 7)}" fill="#46AEDA"/>`;
        bg += `<path d="${band(-10, W + 10, bot - 55, 8, r, bot + 10, 7)}" fill="#3A9ACB"/>`;
        for (let k = 0; k < 9; k++) {
          const wx = 20 + r() * (W - 60), wy = bot - 170 + r() * 150;
          bg += `<path d="M${f(wx)} ${f(wy)} q8 -6 16 0 t16 0" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>`;
        }
        // grassy dunes at the top, leading into the forest
        bg += paper(band(-10, W + 10, top + 40, 16, r, top + h * 0.12 + 10, 5) , L.top, 4);
        bg += `<rect x="0" y="${f(top - 2)}" width="${W}" height="44" fill="${L.top}"/>`;
        const shore = bot - 215;
        scatter(land, 8, 52, (x, y) => (r() < 0.5 ? shell(x, y, 1.1, r, r() < 0.5 ? '#F7B9A5' : '#FBD7C2') : starfish(x, y, 0.9, r)), false, top + 60, shore);
        scatter(land, 5, 55, (x, y) => grass(x, y, 1, r, '#7DAE52'), false, top + 30, top + h * 0.45);
        prop(bot - 250, sandcastle(clear(320, bot - 250, 70) ? 320 : 80, bot - 250, 1.2));
        prop(top + h * 0.5, umbrella(clear(70, top + h * 0.5, 70) ? 70 : 330, top + h * 0.5, 1));
        scatter(land, 4, 70, (x, y) => palm(x, y, 1.05, r), true, top + 60, shore - 30);
        bg += `<g transform="translate(${clear(330, bot - 110, 60) ? 330 : 70} ${f(bot - 110)})"><path d="M-18 6 Q0 16 20 6 L16 -2 L-14 -2Z" fill="#F2715A"/><path d="M0 -2 L0 -36" stroke="#6E5040" stroke-width="2"/><path d="M2 -34 Q18 -18 4 -6Z" fill="#fff"/></g>`;
      } else if (L.name === 'forest') {
        bg += paper(band(-10, W + 10, top + h * 0.15, 20, r, bot, 5), g[2], 4);
        bg += paper(band(-10, W + 10, top + h * 0.45, 20, r, bot, 5), g[0], 4);
        bg += paper(band(-10, W + 10, top + h * 0.75, 18, r, bot, 5), g[1], 4);
        // dappled light
        for (let k = 0; k < 10; k++) bg += `<path d="${blob(r() * W, top + r() * h, 16 + r() * 14, 6 + r() * 4, 0.2, r, 6)}" fill="#fff" opacity=".1"/>`;
        bg += paper(band(-10, W + 10, top + 30, 14, r, top + h * 0.16, 5), L.top, 4);
        scatter(land, 6, 64, (x, y) => treeFern(x, y, 1 + r() * 0.25, r), true);
        scatter(land, 5, 66, (x, y) => gumTree(x, y, 1.1 + r() * 0.25, r), true);
        scatter(land, 7, 46, (x, y) => fern(x, y, 1 + r() * 0.3, r));
        scatter(land, 6, 46, (x, y) => mushroom(x, y, 0.9 + r() * 0.3, r));
        scatter(land, 2, 70, (x, y) => log(x, y, 1, r));
        scatter(land, 8, 40, (x, y) => grass(x, y, 1, r, '#3F8A4C'));
        scatter(land, 5, 44, (x, y) => bush(x, y, 0.8, r, ['#3E8A4F', '#55A05E', '#6CB46C']));
      } else if (L.name === 'hills') {
        for (let k = 0; k < 4; k++) bg += paper(band(-10, W + 10, top + h * (0.1 + k * 0.24), 34, r, bot, 3), k % 2 ? g[1] : g[2], 5);
        for (let k = 0; k < 5; k++) {
          const left = k % 2 === 0, hy = top + h * (0.14 + k * 0.18), hw = 150 + r() * 60, hh = 70 + r() * 40, hx = left ? -20 : W + 20, hb = Math.min(hy + hh, bot);
          bg += paper(`M${f(hx - hw)} ${f(hb)} C${f(hx - hw)} ${f(hy - hh * 0.3)} ${f(hx - hw * 0.4)} ${f(hy - hh)} ${f(hx)} ${f(hy - hh)} C${f(hx + hw * 0.4)} ${f(hy - hh)} ${f(hx + hw)} ${f(hy - hh * 0.3)} ${f(hx + hw)} ${f(hb)}Z`, k % 2 ? '#A3CF68' : '#B9DD7E', 5);
        }
        scatter(land, 6, 58, (x, y) => rock(x, y, 0.9 + r() * 0.5, r));
        scatter(land, 5, 58, (x, y) => wattle(x, y, 0.95 + r() * 0.2, r));
        scatter(land, 2, 76, (x, y) => gumTree(x, y, 1.1, r, { leaves: ['#4C8A4E', '#62A05A', '#7DB46A'] }), true);
        scatter(land, 3, 56, (x, y) => sheep(x, y, 1.05, r));
        scatter(land, 9, 40, (x, y) => (r() < 0.55 ? flower(x, y, 0.9, r, r() < 0.5 ? '#F7A8C4' : '#FFFFFF') : grass(x, y, 1, r, '#6FA84E')));
      } else if (L.name === 'river') {
        bg += paper(band(-10, W + 10, top + h * 0.2, 18, r, bot, 5), g[2], 4);
        bg += paper(band(-10, W + 10, top + h * 0.7, 16, r, bot, 5), g[1], 4);
        // the rainbow in the distance, near the top of the land
        bg += `<g opacity=".9">${rainbow(W / 2, top + h * 0.3, 170, 10)}</g>`;
        bg += cloud(60, top + h * 0.3, 0.9, r, '#FFFFFF') + cloud(W - 60, top + h * 0.3 + 4, 0.8, r, '#FFFFFF');
        bg += paper(band(-10, W + 10, top + h * 0.3, 10, r, bot, 6), g[0], 4);
        // the river crossing the land
        const ry = land.river || top + h * 0.55, wob = ridge(-20, W + 20, ry - 30, 12, r, 5), wob2 = wob.map(([x, y]) => [x, y + 60 + (r() - 0.5) * 10]);
        const river = curve(wob) + curve(wob2.reverse(), false, false) + 'Z';
        bg += `<path d="${river}" fill="#6FA65A" stroke="#6FA65A" stroke-width="10"/><path d="${river}" fill="#3E9ED0" transform="translate(0 4)"/><path d="${river}" fill="#5DC0E8"/>`;
        for (let k = 0; k < 8; k++) { const wx = 20 + r() * (W - 40), wy = ry - 12 + r() * 26; bg += `<path d="M${f(wx)} ${f(wy)} q7 -4 14 0" fill="none" stroke="#E6F8FF" stroke-width="2.6" stroke-linecap="round" opacity=".8"/>`; }
        // a little bridge where the trail crosses the water
        const cross = trailPts.reduce((b, p) => (Math.abs(p[1] - ry) < Math.abs(b[1] - ry) ? p : b), trailPts[0]);
        land.bridge = cross;
        for (let k = 0, n = 0; k < 30 && n < 4; k++) { const lx = 20 + r() * (W - 40), ly = ry - 6 + r() * 14; if (Math.abs(lx - cross[0]) > 60) { prop(ly, lily(lx, ly, 1, r)); n++; } }
        land.avoid = [ry - 44, ry + 40];
        scatter(land, 6, 50, (x, y) => flower(x, y, 0.95, r, r() < 0.5 ? '#F2A0C0' : '#FFD54A'));
        scatter(land, 5, 50, (x, y) => reeds(x, y, 1, r));
        scatter(land, 4, 52, (x, y) => bush(x, y, 0.9, r, ['#4E9A5A', '#66AD66', '#83C276'], '#F7A8C4'));
        scatter(land, 2, 76, (x, y) => gumTree(x, y, 1.05, r), true);
        // Pip's burrow in the river bank
        bg += `<g transform="translate(${clear(352, ry - 46, 40) ? 352 : 48} ${f(ry - 46)})"><path d="M-22 6 C-22 -16 22 -16 22 6Z" fill="#7A5A42"/><path d="M-15 6 C-15 -8 15 -8 15 6Z" fill="#3A2A22"/></g>`;
      } else if (L.name === 'snow') {
        bg += `<rect x="0" y="${f(top - 2)}" width="${W}" height="${f(h * 0.6)}" fill="url(#dusk)"/>`;
        bg += mountain(40, top + h * 0.42, 220, 190, r, ['#9DB2D6', '#7F96C2', '#FFFFFF']);
        bg += mountain(370, top + h * 0.44, 240, 210, r, ['#A9BDDD', '#8AA1CB', '#FFFFFF']);
        // the big mountain: the trail climbs it to the gate at the summit
        const sy = top + 26, base = top + h * 0.72;
        const body = curve([[-60, base], [30, base - h * 0.2], [110, sy + h * 0.2], [176, sy + 18], [200, sy], [226, sy + 16], [290, sy + h * 0.2], [370, base - h * 0.2], [460, base]]) + `L460 ${f(bot)} L-60 ${f(bot)}Z`;
        bg += paper(body, '#E7EFF9', 6, 'rgba(60,80,140,.2)');
        bg += `<path d="${curve([[200, sy], [226, sy + 16], [290, sy + h * 0.2], [370, base - h * 0.2], [460, base]])} L460 ${f(bot)} L210 ${f(bot)} C 240 ${f(base)} 236 ${f(sy + h * 0.3)} 200 ${f(sy)}Z" fill="#C9D7EC" opacity=".55"/>`;
        for (let k = 0; k < 7; k++) { const ry2 = sy + h * (0.16 + r() * 0.42), rx2 = r() < 0.5 ? 60 + r() * 70 : 270 + r() * 70; bg += `<path d="${blob(rx2, ry2, 16 + r() * 10, 6 + r() * 3, 0.3, r, 6)}" fill="#A6B4CE" opacity=".6"/>`; }
        bg += paper(band(-10, W + 10, top + h * 0.78, 16, r, bot, 5), g[1], 5, 'rgba(70,100,160,.16)');
        bg += paper(band(-10, W + 10, top + h * 0.9, 12, r, bot, 5), g[2], 5, 'rgba(70,100,160,.12)');
        scatter(land, 6, 60, (x, y) => pine(x, y, 1 + r() * 0.3, r, true), true, top + h * 0.5, bot - 20);
        scatter(land, 3, 64, (x, y) => pine(x, y, 0.75, r, true), true, top + h * 0.25, top + h * 0.5);
        scatter(land, 1, 70, (x, y) => snowman(x, y, 1, r), false, top + h * 0.75, bot - 30);
        for (let k = 0; k < 30; k++) bg += `<circle cx="${f(r() * W)}" cy="${f(top + r() * h)}" r="${f(1.5 + r() * 2)}" fill="#fff" opacity=".85"/>`;
      } else if (L.name === 'sky') {
        bg += `<rect x="0" y="${f(top - 2)}" width="${W}" height="${f(h + 4)}" fill="url(#night)"/>`;
        // stars, with the Southern Cross
        for (let k = 0; k < 70; k++) bg += `<circle cx="${f(r() * W)}" cy="${f(top + r() * (h - 160))}" r="${f(0.8 + r() * 1.6)}" fill="#FFF6D8" opacity="${f(0.4 + r() * 0.6)}"/>`;
        for (let k = 0; k < 10; k++) bg += `<path class="twinkle" style="animation-delay:-${f(r() * 3)}s" d="${twinkle(r() * W, top + 40 + r() * (h - 220), 5 + r() * 4)}" fill="#FFF3C4"/>`;
        const cx = 306, cy = top + 200;
        [[0, 60, 11], [-36, 0, 9], [0, -58, 10], [32, -10, 8], [12, 16, 5]].forEach(([dx, dy, rr]) => { bg += `<circle cx="${cx + dx}" cy="${f(cy + dy)}" r="${rr * 2.6}" fill="url(#glow)"/><path d="${star5(cx + dx, cy + dy, rr, 0.42)}" fill="#FFF7DC"/>`; });
        bg += moon(84, top + 150, 34, 'url(#glow)');
        // a shooting star
        bg += `<path d="M120 ${f(top + h * 0.45)} l90 -34" stroke="url(#shoot)" stroke-width="3" stroke-linecap="round"/><path d="${twinkle(212, top + h * 0.45 - 35, 6)}" fill="#FFF3C4"/>`;
        // the cloud bank at the bottom, with clouds for the stops to sit on
        bg += `<path d="${band(-10, W + 10, bot - 130, 26, r, bot + 4, 8)}" fill="#7C78C8" opacity=".5"/>`;
        bg += paper(fluff(-10, W + 10, bot - 90, bot + 10, r, 7), '#B9B4EA', 5, 'rgba(40,40,100,.2)');
        bg += paper(fluff(-10, W + 10, bot - 40, bot + 44, r, 8), '#E6E3FA', 5, 'rgba(40,40,100,.18)');
        pts.filter(p => p.si === land.si).forEach(p => { bg += cloud(p.x, p.y + 30, p.gate ? 1.3 : 0.95, r, '#ECEAFC', 'rgba(20,20,70,.3)'); });
      }
      if (land.si > 0 && L.foot) bg += paper(drape(-10, W + 10, bot - 46, bot + 16, 14, r), L.foot, 5);
    });

    // the trail: one smooth path through every stop, styled by land
    let trail = '';
    if (pts.length > 1) {
      const P = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
      const segs = {};
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2), li = p2.si;
        if (!segs[li]) segs[li] = `M${f(p1.x)} ${f(p1.y)}`;
        segs[li] += ` C${f(p1.x + (p2.x - p0.x) / 6)} ${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)} ${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)} ${f(p2.y)}`;
      }
      Object.values(segs).forEach(d => { trail += `<path d="${d}" fill="none" stroke="rgba(30,38,70,.14)" stroke-width="40" stroke-linecap="round" transform="translate(0 5)"/>`; });
      Object.entries(segs).forEach(([li, d]) => {
        const T = LANDS[li].trail;
        trail += `<path d="${d}" fill="none" stroke="${T.edge}" stroke-width="36" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${T.fill}" stroke-width="27" stroke-linecap="round"/>`;
        if (T.deco === 'planks') trail += `<path d="${d}" fill="none" stroke="${T.edge}" stroke-width="27" stroke-dasharray="2.5 11" opacity=".75"/>`;
        else if (T.deco === 'pebbles') trail += `<path d="${d}" fill="none" stroke="#fff" stroke-width="5" stroke-dasharray="1 26" stroke-linecap="round" opacity=".55"/>`;
        else if (T.deco === 'prints') trail += `<path d="${d}" fill="none" stroke="#C9D9EE" stroke-width="7" stroke-dasharray="1 20" stroke-linecap="round"/>`;
        else if (T.deco === 'stars') trail += `<path d="${d}" fill="none" stroke="#FFE38A" stroke-width="6" stroke-dasharray="1 18" stroke-linecap="round"/>`;
      });
      // the bridge over the river
      lands.forEach(land => {
        if (!land.bridge) return;
        const [bx, by] = land.bridge;
        trail += `<g transform="translate(${f(bx)} ${f(by)})"><path d="M-34 14 Q0 -10 34 14 L34 24 Q0 0 -34 24Z" fill="#9A6A44"/><path d="M-30 13 Q0 -8 30 13" fill="none" stroke="#C99560" stroke-width="18" stroke-dasharray="4 4"/><path d="M-36 -4 Q0 -30 36 -4" fill="none" stroke="#7A5232" stroke-width="4" stroke-linecap="round"/><path d="M-30 -2 L-30 14 M-10 -16 L-10 4 M10 -16 L10 4 M30 -2 L30 14" stroke="#7A5232" stroke-width="3.5" stroke-linecap="round"/></g>`;
      });
    }
    if (layout.names) lands.forEach(land => {
      const y = land.si === 0 ? land.bottom - 236 : land.bottom - 26;
      const x = [96, W - 96, 124, W - 124, 80, W - 80].find(cx => clear(cx - 52, y - 62, 34) && clear(cx + 52, y - 62, 34) && clear(cx, y - 24, 30) && clear(cx, y - 62, 34));
      if (x) prop(y, signpost(layout.names[land.si], x, y, LANDS[land.si].accent));
    });
    props.sort((a, b) => a[0] - b[0]);
    const defs = `<defs>
      <linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#151541"/><stop offset=".6" stop-color="#2C2D78"/><stop offset="1" stop-color="#5B57AE"/></linearGradient>
      <linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5D5BA8"/><stop offset=".55" stop-color="#B49AD8"/><stop offset="1" stop-color="#F6C9C2"/></linearGradient>
      <linearGradient id="shoot" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#FFF3C4" stop-opacity="0"/><stop offset="1" stop-color="#FFF3C4"/></linearGradient>
      <radialGradient id="glow"><stop offset="0" stop-color="#FFF3C4" stop-opacity=".45"/><stop offset=".45" stop-color="#FFF3C4" stop-opacity=".14"/><stop offset="1" stop-color="#FFF3C4" stop-opacity="0"/></radialGradient>
    </defs>`;
    return { back: defs + bg, trail, front: props.map(p => p[1]).join('') };
  }

  // Where everything goes on the map. The journey climbs from the beach at the bottom to the
  // stars at the top, so the first stop is near the bottom of the page.
  function mapLayout(events, nLands) {
    const W = 400, GAP = 104, LAND_GAP = 214, BOTTOM = 330, TOP = 430, RIVER = 3, RIVER_GAP = 96;
    const firstOf = si => events.findIndex(e => e.section === si);
    const lastOf = si => events.length - 1 - [...events].reverse().findIndex(e => e.section === si);
    const off = [];
    let y = BOTTOM, riverOff = null;
    events.forEach((ev, i) => {
      if (i && ev.section !== events[i - 1].section) y += LAND_GAP - GAP;
      off.push(y);
      y += GAP;
      if (ev.section === RIVER && i === Math.floor((firstOf(RIVER) + lastOf(RIVER)) / 2)) { riverOff = off[i] + (GAP + RIVER_GAP) / 2; y += RIVER_GAP; }
    });
    const H = Math.round(y - GAP + TOP);
    const pts = events.map((ev, i) => {
      const si = ev.section, k = i - firstOf(si), gate = ev.kind === 'gate';
      return { x: gate ? 200 : Math.round(200 + 104 * Math.sin(k * 1.15 + si * 1.9 + 0.5)), y: H - off[i], si, gate, i };
    });
    const lands = [];
    for (let si = 0; si < nLands; si++) {
      const first = firstOf(si), last = lastOf(si);
      if (first < 0) continue;
      lands.push({ si, bottom: si === 0 ? H : (pts[first - 1].y + pts[first].y) / 2, top: si === nLands - 1 ? 0 : (pts[last].y + pts[last + 1].y) / 2, river: si === RIVER && riverOff ? H - riverOff : null });
    }
    // the trail starts at the jetty and ends just past the last gate
    const trail = [{ x: 236, y: pts[0].y + 170, si: 0 }].concat(pts, [{ x: 200, y: pts[pts.length - 1].y - 100, si: lands[lands.length - 1].si }]);
    return { W, H, lands, pts, trail };
  }

  // a wooden signpost with the land's name
  function signpost(text, x, y, accent) {
    const w = Math.max(120, text.length * 11 + 34);
    return `<g class="sign" transform="translate(${f(x)} ${f(y)})"><ellipse cx="0" cy="2" rx="20" ry="5" fill="${SHADE}"/><path d="M-3 2 L-3 -40 L3 -40 L3 2Z" fill="#7A5232"/>` +
      `<path d="M${-w / 2} -74 Q${-w / 2} -80 ${-w / 2 + 6} -80 L${w / 2 - 6} -80 Q${w / 2} -80 ${w / 2} -74 L${w / 2} -48 Q${w / 2} -42 ${w / 2 - 6} -42 L${-w / 2 + 6} -42 Q${-w / 2} -42 ${-w / 2} -48Z" fill="${SHADE}" transform="translate(0 4)"/>` +
      `<path d="M${-w / 2} -74 Q${-w / 2} -80 ${-w / 2 + 6} -80 L${w / 2 - 6} -80 Q${w / 2} -80 ${w / 2} -74 L${w / 2} -48 Q${w / 2} -42 ${w / 2 - 6} -42 L${-w / 2 + 6} -42 Q${-w / 2} -42 ${-w / 2} -48Z" fill="#B98A5A"/>` +
      `<path d="M${-w / 2 + 8} -70 L${w / 2 - 8} -70" stroke="#A47548" stroke-width="1.5" opacity=".6"/><circle cx="${-w / 2 + 9}" cy="-61" r="2" fill="#7A5232"/><circle cx="${w / 2 - 9}" cy="-61" r="2" fill="#7A5232"/>` +
      `<text y="-54" fill="#FFF8EC">${text}</text><path d="M${-w / 2 + 4} -44 L${w / 2 - 4} -44" stroke="${accent}" stroke-width="3" stroke-linecap="round"/></g>`;
  }

  /* ---------- stops on the trail ---------- */
  function stopSvg(kind, state, label, accent, opts = {}) {
    const r = rng(label.length * 31 + label.charCodeAt(0));
    if (kind === 'gate') {
      const lit = state !== 'later';
      const post = lit ? '#8A5E3E' : '#BDB2A2', top = lit ? accent : mix(accent, '#D9D3C7', 0.62);
      let o = `<ellipse cx="0" cy="12" rx="62" ry="12" fill="${SHADE}"/>`;
      o += `<path d="M-52 10 L-52 -46 Q-52 -60 -38 -60 L-30 -60 L-30 10Z" fill="${post}"/><path d="M52 10 L52 -46 Q52 -60 38 -60 L30 -60 L30 10Z" fill="${post}"/>`;
      o += `<path d="M-60 -52 Q0 -102 60 -52 L60 -38 Q0 -86 -60 -38Z" fill="${top}"/>`;
      if (lit) {
        const fl = ['#F2715A', '#F9C823', '#4FB3E8', '#6CC46A', '#B88BF0'];
        for (let k = 0; k < 7; k++) { const t = (k + 0.5) / 7, x = -48 + 96 * t, y = -44 - Math.sin(t * Math.PI) * 30; o += `<path d="M${f(x - 6)} ${f(y)} L${f(x + 6)} ${f(y)} L${f(x)} ${f(y + 11)}Z" fill="${fl[k % 5]}"/>`; }
        o += `<path d="M-48 -44 Q0 -84 48 -44" fill="none" stroke="#fff" stroke-width="1.6" opacity=".7"/>`;
      }
      o += `<circle cx="0" cy="-18" r="27" fill="${lit ? '#FFF8E6' : '#EEEAE0'}" stroke="${lit ? '#F5B81F' : '#D6CEBF'}" stroke-width="5"/>`;
      o += `<path d="${star5(0, -18, 15, 0.46)}" fill="${state === 'done' ? '#F5B81F' : lit ? '#FFD45C' : '#D6CEBF'}"/>`;
      if (state === 'done') o += `<path d="M58 -60 L58 -100" stroke="#6E4E3A" stroke-width="3" stroke-linecap="round"/><path class="flag" d="M58 -100 Q72 -96 84 -100 Q78 -91 84 -82 Q72 -86 58 -82Z" fill="${accent}"/>`;
      return o;
    }
    const later = state === 'later', done = state === 'done';
    const fill = later ? '#F4F1EA' : done ? '#FFF8E6' : '#FFFFFF';
    const rim = later ? '#DAD3C4' : done ? '#F2B53A' : accent;
    const ink = later ? '#B8B0A0' : '#2A2742';
    if (kind === 'game') {
      const pts = [];
      for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283, rr = k % 2 ? 26 : 32; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
      const d = curve(pts, true);
      return `<path d="${d}" fill="${SHADE}" transform="translate(0 5)"/><path d="${d}" fill="${later ? fill : mix(rim, '#ffffff', done ? 0.55 : 0.82)}" stroke="${rim}" stroke-width="${state === 'now' ? 5 : 4}" stroke-linejoin="round"/><text y="11" class="icon">${label}</text>`;
    }
    if (kind === 'sight') {
      const w = Math.max(64, label.length * 19 + 30);
      const d = `M${-w / 2 + 18} -24 H${w / 2 - 18} Q${w / 2} -24 ${w / 2} -6 V6 Q${w / 2} 24 ${w / 2 - 18} 24 H${-w / 2 + 18} Q${-w / 2} 24 ${-w / 2} 6 V-6 Q${-w / 2} -24 ${-w / 2 + 18} -24Z`;
      return `<path d="${d}" fill="${SHADE}" transform="translate(0 5)"/><path d="${d}" fill="${fill}" stroke="${rim}" stroke-width="${state === 'now' ? 6 : 4.5}"/><text y="9" class="word" fill="${ink}">${label}</text>`;
    }
    const d = blob(0, 0, 31, 30, 0.035, r, 10);
    return `<path d="${d}" fill="${SHADE}" transform="translate(0 5)"/><path d="${d}" fill="${fill}" stroke="${rim}" stroke-width="${state === 'now' ? 6 : 4.5}"/><text y="12" class="big" fill="${ink}">${label}</text>`;
  }

  /* ---------- backdrops behind the games ---------- */
  const THEMES = {
    beach: { sky: ['#BFE8F7', '#EAF8FC'], hills: ['#F8E4B0', '#F1D38F', '#5CC2E6'], sun: true },
    forest: { sky: ['#CDEBD8', '#EEF8EE'], hills: ['#A8D48A', '#8CC36F', '#6DAE5C'], sun: false },
    hills: { sky: ['#CFEAF8', '#F3FAF0'], hills: ['#CBE49A', '#B3D77D', '#98C86A'], sun: true },
    river: { sky: ['#D3ECF6', '#F2F9F4'], hills: ['#B8E2A4', '#9DD58C', '#6CC3E3'], sun: false, rainbow: true },
    snow: { sky: ['#D9E4F6', '#F4F7FC'], hills: ['#FFFFFF', '#EAF1FA', '#D8E5F4'], sun: false, peaks: true },
    sky: { sky: ['#2A2B70', '#5C58AE'], hills: ['#E6E3FA', '#C9C4F0', '#A9A2E4'], night: true },
    letters: { sky: ['#FFE3D6', '#FFF6EE'], hills: ['#FFD2C0', '#FFBCA4', '#FFA486'], sun: true },
    sounds: { sky: ['#CDF0EA', '#F0FBF8'], hills: ['#A6E3D7', '#83D4C5', '#5DC2B1'], sun: false },
    words: { sky: ['#D9E3FF', '#F3F6FF'], hills: ['#C0D0FF', '#A4BAFB', '#8AA4F5'], sun: true },
    writing: { sky: ['#EADCFD', '#F8F3FF'], hills: ['#DCC6FB', '#CBADF7', '#B892F2'], sun: false }
  };
  function backdrop(theme) {
    const T = THEMES[theme] || THEMES.hills, r = rng(theme.length * 97);
    let o = `<defs><linearGradient id="bd-${theme}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T.sky[0]}"/><stop offset="1" stop-color="${T.sky[1]}"/></linearGradient></defs>`;
    o += `<rect x="-200" y="-200" width="800" height="1200" fill="url(#bd-${theme})"/>`;
    if (T.night) {
      for (let k = 0; k < 40; k++) o += `<circle cx="${f(r() * 400)}" cy="${f(r() * 560)}" r="${f(0.8 + r() * 1.4)}" fill="#FFF6D8" opacity="${f(0.4 + r() * 0.6)}"/>`;
      o += moon(330, 90, 22);
    } else {
      if (T.sun) o += `<circle cx="336" cy="92" r="48" fill="#FFF8DD" opacity=".7"/><circle cx="336" cy="92" r="30" fill="#FFD86B"/>`;
      o += `<g class="drift">${cloud(84, 120, 0.9, r, '#FFFFFF', 'rgba(140,160,210,.18)')}</g><g class="drift slow">${cloud(250, 190, 0.6, r, '#FFFFFF', 'rgba(140,160,210,.18)')}</g>`;
    }
    if (T.rainbow) o += `<g opacity=".55">${rainbow(200, 700, 230, 9)}</g>`;
    if (T.peaks) o += mountain(110, 690, 280, 200, r, ['#C4D3EA', '#A9BCDD', '#FFFFFF']) + mountain(300, 700, 300, 240, r, ['#B8C9E5', '#9DB2D8', '#FFFFFF']);
    o += paper(band(-20, 420, 672, 22, r, 900, 4), T.hills[0], 5, 'rgba(30,38,70,.08)');
    o += paper(band(-20, 420, 730, 18, r, 900, 4), T.hills[1], 5, 'rgba(30,38,70,.08)');
    o += paper(band(-20, 420, 782, 14, r, 900, 4), T.hills[2], 5, 'rgba(30,38,70,.08)');
    return `<svg class="backdrop" viewBox="0 0 400 800" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${o}</svg>`;
  }

  /* ---------- Pip's place: the yard backgrounds ---------- */
  function scene(name) {
    const r = rng(name.length * 13 + 5);
    let o = '';
    if (name === 'beach') {
      o += `<rect width="400" height="400" fill="#BFE8F7"/><circle cx="96" cy="70" r="34" fill="#FFD86B"/>`;
      o += cloud(290, 80, 0.8, r);
      o += `<path d="${band(-10, 410, 168, 6, r, 260, 5)}" fill="#4FB3D9"/><path d="${band(-10, 410, 190, 6, r, 260, 5)}" fill="#3E9ECA"/>`;
      for (let k = 0; k < 6; k++) o += `<path d="M${f(20 + r() * 340)} ${f(178 + r() * 30)} q8 -5 16 0" stroke="#fff" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".7"/>`;
      o += `<path d="${band(-10, 410, 224, 8, r, 420, 5)}" fill="#E9FBFF"/>` + paper(band(-10, 410, 232, 10, r, 420, 5), '#F6DFA6', 4);
      o += paper(band(-10, 410, 320, 14, r, 420, 5), '#F2D18C', 4);
      o += shell(60, 360, 1.4, r) + starfish(340, 372, 1.2, r) + palm(370, 300, 1.2, r);
    } else if (name === 'night') {
      o += `<rect width="400" height="400" fill="#22305E"/>`;
      for (let k = 0; k < 40; k++) o += `<circle cx="${f(r() * 400)}" cy="${f(r() * 200)}" r="${f(0.8 + r() * 1.6)}" fill="#FFF3C4" opacity="${f(0.5 + r() * 0.5)}"/>`;
      o += moon(300, 70, 30);
      o += paper(band(-10, 410, 210, 20, r, 420, 4), '#2E5E4E', 5, 'rgba(0,0,0,.25)') + paper(band(-10, 410, 290, 16, r, 420, 5), '#244B3E', 5, 'rgba(0,0,0,.25)');
      o += pine(40, 250, 1.3, r, false, { cols: ['#173A30', '#1E4A3C', '#265646'] }) + pine(370, 240, 1.1, r, false, { cols: ['#173A30', '#1E4A3C', '#265646'] });
      for (let k = 0; k < 8; k++) o += `<circle cx="${f(r() * 400)}" cy="${f(220 + r() * 160)}" r="2.4" fill="#F6F08A" opacity=".8"/>`;
    } else if (name === 'snow') {
      o += `<rect width="400" height="400" fill="#DCEBF6"/>`;
      o += mountain(110, 230, 260, 170, r) + mountain(300, 240, 300, 200, r, ['#A9BDDD', '#8AA1CB', '#FFFFFF']);
      o += paper(band(-10, 410, 230, 12, r, 420, 5), '#FFFFFF', 5, 'rgba(70,100,160,.18)') + paper(band(-10, 410, 320, 12, r, 420, 5), '#F2F7FC', 5, 'rgba(70,100,160,.14)');
      o += pine(40, 300, 1.2, r, true) + pine(372, 290, 1.1, r, true);
      for (let k = 0; k < 30; k++) o += `<circle cx="${f(r() * 400)}" cy="${f(r() * 400)}" r="${f(1.4 + r() * 2)}" fill="#fff"/>`;
    } else if (name === 'creek') {
      o += `<rect width="400" height="400" fill="#D5EEF7"/>` + cloud(100, 70, 0.8, r);
      o += paper(band(-10, 410, 150, 14, r, 420, 5), '#A9D68E', 4);
      const top = ridge(-10, 410, 250, 30, r, 4), bot = top.map(([x, y]) => [x, y + 80]);
      o += `<path d="${curve(top)}${curve(bot.reverse(), false, false)}Z" fill="#5DC0E8"/>`;
      o += paper(band(-10, 410, 340, 12, r, 420, 5), '#8CCB72', 4);
      o += reeds(40, 300, 1.4, r) + lily(300, 270, 1.4, r) + lily(150, 290, 1.1, r, false) + rock(360, 360, 1.2, r);
      o += `<g transform="translate(350 160)"><path d="M-26 8 C-26 -18 26 -18 26 8Z" fill="#7A5A42"/><path d="M-17 8 C-17 -8 17 -8 17 8Z" fill="#3A2A22"/></g>`;
    } else { // garden
      o += `<rect width="400" height="400" fill="#CDEBFA"/><circle cx="320" cy="64" r="30" fill="#FFD86B"/>`;
      o += cloud(100, 80, 0.9, r) + cloud(240, 120, 0.55, r);
      o += paper(band(-10, 410, 170, 18, r, 420, 4), '#B7E0A0', 4) + paper(band(-10, 410, 220, 14, r, 420, 5), '#9AD27A', 4) + paper(band(-10, 410, 320, 12, r, 420, 5), '#8CC86C', 4);
      o += gumTree(50, 230, 1.5, r) + bush(360, 250, 1.3, r, undefined, '#F7A8C4');
      o += flower(300, 360, 1.3, r) + flower(120, 380, 1.1, r, '#FFFFFF') + flower(220, 350, 1, r, '#F9C823');
    }
    return o;
  }
  const SCENES = ['garden', 'beach', 'night', 'snow', 'creek'];

  /* ---------- free play: the world ---------- */
  function world(pip, awake) {
    const r = rng(42);
    let o = `<defs><linearGradient id="w-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A9DDF5"/><stop offset="1" stop-color="#E6F6FC"/></linearGradient></defs>`;
    o += `<rect x="-800" y="-800" width="2000" height="1600" fill="url(#w-sky)"/>`;
    o += `<circle cx="330" cy="150" r="50" fill="#FFF8DD" opacity=".7"/><circle cx="330" cy="150" r="30" fill="#FFD35A"/>`;
    o += `<g class="drift">${cloud(90, 150, 0.9, r)}</g><g class="drift slow">${cloud(230, 110, 0.6, r)}</g>`;
    o += paper(band(-800, 1200, 250, 26, r, 900, 9), '#BCE3A4', 4);
    o += paper(band(-800, 1200, 330, 20, r, 1600, 9), '#9DD47E', 5);
    o += paper(band(-800, 1200, 520, 16, r, 1600, 9), '#8CC86C', 5);
    // the creek
    o += `<path d="M440 372 C 340 372 330 415 300 428 C 240 455 250 560 160 590 C 100 610 60 660 -40 695" fill="none" stroke="#3E9ED0" stroke-width="52" stroke-linecap="round" transform="translate(0 4)"/>`;
    o += `<path d="M440 372 C 340 372 330 415 300 428 C 240 455 250 560 160 590 C 100 610 60 660 -40 695" fill="none" stroke="#6CC8EC" stroke-width="46" stroke-linecap="round"/>`;
    o += `<path d="M300 430 q10 -6 20 0 M210 520 q10 -6 20 0 M110 612 q10 -6 20 0" stroke="#E6F8FF" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    o += lily(318, 420, 1.4, r) + lily(262, 470, 1.1, r, false) + reeds(368, 392, 1.2, r);
    // the letter tree
    let tree = `<rect x="8" y="190" width="170" height="220" fill="transparent"/>` + gumTree(94, 380, 2.05, rng(3), { trunk: '#A67C5B', bark: '#7E5A40', leaves: ['#3F8A4E', '#55A05C', '#6FB86A'] });
    [['A', 62, 228], ['b', 118, 214], ['c', 92, 262], ['d', 140, 258]].forEach(([t, x, y], k) => {
      tree += `<g class="fruit" style="animation-delay:-${k * 0.7}s"><path d="M${x} ${y - 18} q4 -8 10 -8" stroke="#6E4E3A" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="17" fill="#C9403A" transform="translate(0 3)"/><circle cx="${x}" cy="${y}" r="17" fill="#F2604E"/><circle cx="${x - 6}" cy="${y - 6}" r="4" fill="#fff" opacity=".35"/><text x="${x}" y="${y + 7}" class="ft">${t}</text></g>`;
    });
    o += `<g class="spot" data-sec="letters">${tree}<text x="94" y="406" class="lbl">Letters</text></g>`;
    // the sound bell, hanging in a little wooden frame
    let bell = `<rect x="16" y="410" width="150" height="150" fill="transparent"/>`;
    bell += `<path d="M42 528 L50 430 M142 528 L134 430" stroke="#8A5E3E" stroke-width="9" stroke-linecap="round"/><path d="M40 432 Q92 414 144 432" stroke="#8A5E3E" stroke-width="10" fill="none" stroke-linecap="round"/>`;
    bell += `<g class="bell"><path d="M92 436 l0 10" stroke="#6E4E3A" stroke-width="3"/><path d="M64 500 C64 470 72 448 92 446 C112 448 120 470 120 500 C124 506 128 508 130 512 L54 512 C56 508 60 506 64 500Z" fill="#0E8F81" transform="translate(0 4)"/><path d="M64 500 C64 470 72 448 92 446 C112 448 120 470 120 500 C124 506 128 508 130 512 L54 512 C56 508 60 506 64 500Z" fill="#19B3A6"/><path d="M76 474 C78 462 84 456 90 454" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" opacity=".45"/><ellipse cx="92" cy="516" rx="9" ry="7" fill="#0E8F81"/></g>`;
    bell += `<g class="ring" fill="none" stroke="#19B3A6" stroke-width="4.5" stroke-linecap="round"><path d="M146 470 q10 14 0 28"/><path d="M158 460 q16 24 0 48"/><path d="M38 470 q-10 14 0 28"/><path d="M26 460 q-16 24 0 48"/></g>`;
    o += `<g class="spot" data-sec="sounds">${bell}<text x="92" y="556" class="lbl">Sounds</text></g>`;
    // the word house
    let house = `<rect x="246" y="520" width="140" height="170" fill="transparent"/>`;
    house += `<ellipse cx="316" cy="660" rx="66" ry="9" fill="${SHADE}"/>`;
    house += `<path d="M266 656 L266 596 Q266 588 274 588 L358 588 Q366 588 366 596 L366 656Z" fill="#5B7CFA"/>`;
    house += `<path d="M252 600 Q258 590 266 584 L306 546 Q316 538 326 546 L366 584 Q374 590 380 600 Q372 606 364 600 L316 560 L268 600 Q260 606 252 600Z" fill="#3D5BD8"/>`;
    house += `<path d="M342 566 L342 544 L356 544 L356 580Z" fill="#3D5BD8"/><path d="M348 536 q6 -10 0 -18 q-6 -8 2 -16" stroke="#DDE5F5" stroke-width="5" fill="none" stroke-linecap="round" opacity=".8"/>`;
    house += `<path d="M300 656 L300 626 Q300 610 316 610 Q332 610 332 626 L332 656Z" fill="#FFF3DC"/><circle cx="325" cy="636" r="2.4" fill="#C9A57A"/>`;
    house += `<rect x="276" y="604" width="16" height="16" rx="4" fill="#FFE9A6"/><rect x="342" y="604" width="16" height="16" rx="4" fill="#FFE9A6"/>`;
    house += `<text x="316" y="584" class="ft" style="font-size:16px;fill:#fff">abc</text>`;
    house += flower(258, 664, 0.9, rng(9), '#F7A8C4') + flower(376, 662, 0.9, rng(11), '#FFD54A');
    o += `<g class="spot" data-sec="words">${house}<text x="316" y="688" class="lbl">Words</text></g>`;
    // the big pencil, writing a curly line
    let pencil = `<rect x="132" y="616" width="140" height="154" fill="transparent"/>`;
    pencil += `<path d="M146 738 C156 722 166 744 176 728 C186 712 196 738 208 724" fill="none" stroke="#2A2742" stroke-width="4.5" stroke-linecap="round"/>`;
    pencil += `<g transform="rotate(-30 212 690)"><path d="M200 640 L224 640 L224 712 L200 712Z" fill="#A65CF2"/><path d="M200 640 L208 640 L208 712 L200 712Z" fill="#8C44D8"/><path d="M200 628 Q200 620 208 620 L216 620 Q224 620 224 628 L224 640 L200 640Z" fill="#F7A8C4"/><path d="M200 640 L224 640 L224 646 L200 646Z" fill="#C9C9D6"/><path d="M200 712 L224 712 L212 738Z" fill="#F5D6A8"/><path d="M207 728 L217 728 L212 738Z" fill="#2A2742"/></g>`;
    o += `<g class="spot" data-sec="writing">${pencil}<text x="205" y="764" class="lbl">Writing</text></g>`;
    // Pip, by the creek
    o += `<g class="palspot" id="palspot"><rect x="170" y="250" width="124" height="134" fill="transparent"/><ellipse cx="231" cy="380" rx="50" ry="9" fill="#7FBF5E"/><svg x="166" y="248" width="130" height="132" viewBox="${PAL.BOX}" overflow="visible">${pip}</svg></g>`;
    return `<svg class="world" viewBox="0 0 400 880" preserveAspectRatio="xMidYMax meet">${o}</svg>`;
  }

  /* ---------- the celebration burst behind a prize ---------- */
  function burst(col = '#FFD45C') {
    let o = '';
    for (let k = 0; k < 14; k++) {
      const a0 = k / 14 * 6.283, a1 = a0 + 0.22;
      o += `<path d="M0 0 L${f(Math.cos(a0) * 200)} ${f(Math.sin(a0) * 200)} L${f(Math.cos(a1) * 200)} ${f(Math.sin(a1) * 200)}Z" fill="${col}" opacity="${k % 2 ? 0.35 : 0.55}"/>`;
    }
    return `<svg class="burst" viewBox="-200 -200 400 400" aria-hidden="true">${o}</svg>`;
  }

  /* ---------- interface icons (24 x 24, two-tone) ---------- */
  const I = {
    back: '<path d="M14.5 5.5 L8 12 L14.5 18.5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>',
    close: '<path d="M6.5 6.5 L17.5 17.5 M17.5 6.5 L6.5 17.5" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>',
    speaker: '<path d="M4 9.5 h3.5 L12 5.5 v13 L7.5 14.5 H4Z" fill="currentColor"/><path d="M15.5 9 q2 3 0 6 M18.2 6.6 q4 5.4 0 10.8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    map: '<path d="M3.5 6.5 L8.5 4.5 L15.5 7 L20.5 5 V17.5 L15.5 19.5 L8.5 17 L3.5 19Z" fill="currentColor" opacity=".25"/><path d="M3.5 6.5 L8.5 4.5 L15.5 7 L20.5 5 V17.5 L15.5 19.5 L8.5 17 L3.5 19Z M8.5 4.5 V17 M15.5 7 V19.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
    trophy: '<path d="M7 4 H17 V9 C17 12.5 14.8 14.5 12 14.5 C9.2 14.5 7 12.5 7 9Z" fill="currentColor"/><path d="M7 6 H4 C4 9.5 5.6 11 7.6 11.3 M17 6 H20 C20 9.5 18.4 11 16.4 11.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M12 14.5 V17.5 M8 20 H16" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
    home: '<path d="M4 11 L12 4.5 L20 11 V19 Q20 20 19 20 H5 Q4 20 4 19Z" fill="currentColor" opacity=".25"/><path d="M3 11.5 L12 4 L21 11.5 M5.5 10 V19.5 H18.5 V10" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 19.5 V14.5 H14 V19.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round"/>',
    tree: '<path d="M12 21 V13" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M12 3 C16 3 19 6 18.5 9.5 C20 11 19.5 14.5 16 15 C14.5 16 9.5 16 8 15 C4.5 14.5 4 11 5.5 9.5 C5 6 8 3 12 3Z" fill="currentColor"/>',
    play: '<path d="M8 5.5 Q8 4 9.3 4.8 L19 11 Q20.2 12 19 13 L9.3 19.2 Q8 20 8 18.5Z" fill="currentColor"/>',
    next: '<path d="M5 12 H18 M12.5 6 L18.5 12 L12.5 18" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>',
    again: '<path d="M18.5 12 A6.5 6.5 0 1 1 15.7 6.6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M14 3.5 L18.2 6.2 L15 10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
    sponge: '<path d="M4.5 9.5 Q4.5 7 7 7 H17 Q19.5 7 19.5 9.5 V16 Q19.5 18.5 17 18.5 H7 Q4.5 18.5 4.5 16Z" fill="#FFD45C"/><path d="M4.5 9.5 Q4.5 7 7 7 H17 Q19.5 7 19.5 9.5 V11 H4.5Z" fill="#4FB3A0"/><circle cx="9" cy="14.5" r="1.2" fill="#E0A82A"/><circle cx="14" cy="15.5" r="1" fill="#E0A82A"/><circle cx="16" cy="13.3" r=".8" fill="#E0A82A"/>',
    peek: '<path d="M2.5 12 Q12 3 21.5 12 Q12 21 2.5 12Z" fill="#fff" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="12" cy="12" r="4.2" fill="currentColor"/><circle cx="13.4" cy="10.6" r="1.3" fill="#fff"/>',
    skip: '<path d="M5 6 L12 12 L5 18Z M12 6 L19 12 L12 18Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    mic: '<rect x="8.5" y="3" width="7" height="11.5" rx="3.5" fill="currentColor"/><path d="M5.5 11 Q5.5 17.5 12 17.5 Q18.5 17.5 18.5 11 M12 17.5 V21 M8.5 21 H15.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"/>',
    basket: '<path d="M3.5 10 H20.5 L18.5 19 Q18.2 20 17 20 H7 Q5.8 20 5.5 19Z" fill="currentColor" opacity=".3"/><path d="M3.5 10 H20.5 L18.5 19 Q18.2 20 17 20 H7 Q5.8 20 5.5 19Z M8 10 L11 4.5 M16 10 L13 4.5 M9 13 L9.6 17 M12 13 V17 M15 13 L14.4 17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
    gear: '<path d="M12 2.8 L13.6 2.8 L14.2 5.3 L16.3 6.3 L18.6 5 L19.8 6.2 L18.6 8.5 L19.5 10.6 L22 11.2 L22 12.8 L19.5 13.4 L18.6 15.5 L19.8 17.8 L18.6 19 L16.3 17.7 L14.2 18.7 L13.6 21.2 L10.4 21.2 L9.8 18.7 L7.7 17.7 L5.4 19 L4.2 17.8 L5.4 15.5 L4.5 13.4 L2 12.8 L2 11.2 L4.5 10.6 L5.4 8.5 L4.2 6.2 L5.4 5 L7.7 6.3 L9.8 5.3 L10.4 2.8Z" fill="currentColor"/><circle cx="12" cy="12" r="3.6" fill="#fff"/>',
    book: '<path d="M3 5.5 Q7.5 4 12 6.5 Q16.5 4 21 5.5 V19 Q16.5 17.5 12 20 Q7.5 17.5 3 19Z" fill="currentColor" opacity=".25"/><path d="M3 5.5 Q7.5 4 12 6.5 Q16.5 4 21 5.5 V19 Q16.5 17.5 12 20 Q7.5 17.5 3 19Z M12 6.5 V20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>',
    hat: '<path d="M7 16 V7 Q7 5 9 5 H15 Q17 5 17 7 V16Z" fill="currentColor"/><path d="M3.5 17.5 Q12 14.5 20.5 17.5 Q12 20.5 3.5 17.5Z" fill="currentColor"/><path d="M7 12.5 H17" stroke="#F2715A" stroke-width="2.2"/>',
    palette: '<path d="M12 3.5 C17 3.5 21 7 21 11.5 C21 14.5 18.5 15 16.8 14.6 C15 14.2 14 15.5 14.8 17.2 C15.6 19 14.5 20.5 12 20.5 C7 20.5 3 16.5 3 12 C3 7.3 7 3.5 12 3.5Z" fill="currentColor" opacity=".9"/><circle cx="8" cy="11" r="1.7" fill="#F2715A"/><circle cx="11" cy="7.5" r="1.7" fill="#FFD45C"/><circle cx="15.5" cy="8.2" r="1.7" fill="#4FB3E8"/><circle cx="8.4" cy="15.4" r="1.7" fill="#6CC46A"/>',
    picture: '<rect x="3" y="4.5" width="18" height="15" rx="3" fill="currentColor" opacity=".25"/><rect x="3" y="4.5" width="18" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M3.5 17 L9 11.5 L13 15 L16 12.5 L20.5 17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/><circle cx="16" cy="8.5" r="1.8" fill="currentColor"/>',
    sparkle: '<path d="M12 2.5 Q13 10.5 21.5 12 Q13 13.5 12 21.5 Q11 13.5 2.5 12 Q11 10.5 12 2.5Z" fill="currentColor"/>',
    star: '<path d="M12 3 L14.6 8.6 L20.6 9.3 L16.1 13.4 L17.3 19.4 L12 16.4 L6.7 19.4 L7.9 13.4 L3.4 9.3 L9.4 8.6Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    check: '<path d="M5 12.5 L10 17.5 L19.5 7" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>',
    sun: '<circle cx="12" cy="12" r="4.8" fill="currentColor"/><path d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.3 5.3 L7 7 M17 17 L18.7 18.7 M5.3 18.7 L7 17 M17 7 L18.7 5.3" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    puzzle: '<path d="M4 8.5 Q4 7 5.5 7 H9 Q8.2 5.8 8.6 4.8 Q9.2 3.5 10.8 3.5 Q12.4 3.5 13 4.8 Q13.4 5.8 12.6 7 H16 Q17.5 7 17.5 8.5 V12 Q18.7 11.2 19.7 11.6 Q21 12.2 21 13.8 Q21 15.4 19.7 16 Q18.7 16.4 17.5 15.6 V19 Q17.5 20.5 16 20.5 H5.5 Q4 20.5 4 19Z" fill="currentColor"/>',
    pencil: '<path d="M5 19 L6 14.5 L15.5 5 Q16.5 4 17.5 5 L19 6.5 Q20 7.5 19 8.5 L9.5 18 Z" fill="currentColor"/><path d="M5 19 L6 14.5 L9.5 18Z" fill="#F5D6A8"/><path d="M14 6.5 L17.5 10" stroke="#fff" stroke-width="1.6" opacity=".6"/>',
    hand: '<path d="M8 12 V5.5 Q8 4 9.4 4 Q10.8 4 10.8 5.5 V11 V3.8 Q10.8 2.4 12.2 2.4 Q13.6 2.4 13.6 3.8 V11 V5 Q13.6 3.6 15 3.6 Q16.4 3.6 16.4 5 V12 V8 Q16.4 6.6 17.8 6.6 Q19.2 6.6 19.2 8 V14 Q19.2 21 12.6 21 Q8.6 21 6.4 17.5 L3.8 13 Q3.2 11.8 4.3 11.2 Q5.4 10.6 6.3 11.6Z" fill="currentColor"/>'
  };
  const icon = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[name] || ''}</svg>`;

  return { rng, curve, blob, mix, LANDS, mapLayout, mapScene, signpost, stopSvg, backdrop, scene, SCENES, world, burst, icon, cloud, twinkle, star5 };
})();
