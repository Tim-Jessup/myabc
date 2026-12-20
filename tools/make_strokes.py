#!/usr/bin/env python3
"""Make js/strokes.js: how each small letter is written, stroke by stroke.

Each letter's formation is given below as waypoints along the way the pencil moves
(Australian print style: a is "around, up and down", b is "down, up and around", ...).
The script draws the letter in Andika exactly as the tracing pad does, finds its centre line
(with the same thinning as js/trace.js), snaps each waypoint onto the centre line and follows
the centre line from one waypoint to the next. The result is in font units, so the app can
place it over the letter at any size.

  python3 -m http.server 8765 --bind 127.0.0.1      # from the repo folder
  python3 tools/make_strokes.py [--sheet /tmp/strokes.png]

The sheet shows every letter with its strokes drawn over it (green start, numbered strokes),
for checking by eye.

Waypoints: [u, y] with u across the letter's ink from 0 (left) to 1 (right), and y in
x-heights above the baseline (0 baseline, 1 top of an x, about 1.45 top of a b, about -0.45
bottom of a g). A stroke with one waypoint is a dot.
"""
import argparse, asyncio, json, os
from playwright.async_api import async_playwright

FORM = {
    'a': [[[0.85, 0.85], [0.5, 1], [0.05, 0.5], [0.5, 0], [0.85, 0.2], [0.93, 1], [0.93, 0]]],
    'b': [[[0.08, 1.45], [0.08, 0], [0.08, 0.6], [0.5, 1], [0.95, 0.5], [0.5, 0], [0.1, 0.12]]],
    'c': [[[0.92, 0.85], [0.5, 1], [0.05, 0.5], [0.5, 0], [0.92, 0.15]]],
    'd': [[[0.8, 0.85], [0.45, 1], [0.05, 0.5], [0.45, 0], [0.8, 0.2], [0.92, 1.45], [0.92, 0]]],
    'e': [[[0.06, 0.5], [0.94, 0.5], [0.8, 0.9], [0.45, 1], [0.05, 0.5], [0.45, 0], [0.9, 0.12]]],
    'f': [[[0.95, 1.4], [0.55, 1.5], [0.35, 1.2], [0.35, 0]], [[0.02, 1], [0.85, 1]]],
    'g': [[[0.85, 0.85], [0.5, 1], [0.05, 0.5], [0.5, 0], [0.85, 0.2], [0.92, 1], [0.92, -0.1], [0.6, -0.45], [0.12, -0.3]]],
    'h': [[[0.08, 1.45], [0.08, 0], [0.08, 0.6], [0.5, 1], [0.92, 0.6], [0.92, 0]]],
    'i': [[[0.5, 1], [0.5, 0]], [[0.5, 1.4]]],
    'j': [[[0.75, 1], [0.75, -0.2], [0.45, -0.45], [0.05, -0.3]], [[0.75, 1.4]]],
    'k': [[[0.1, 1.45], [0.1, 0]], [[0.9, 1], [0.15, 0.4], [0.9, 0]]],
    'l': [[[0.35, 1.45], [0.35, 0.15], [0.6, 0], [0.9, 0.05]]],
    'm': [[[0.07, 1], [0.07, 0], [0.07, 0.6], [0.29, 1], [0.5, 0.6], [0.5, 0], [0.5, 0.6], [0.72, 1], [0.93, 0.6], [0.93, 0]]],
    'n': [[[0.08, 1], [0.08, 0], [0.08, 0.6], [0.5, 1], [0.92, 0.6], [0.92, 0]]],
    'o': [[[0.55, 1], [0.1, 0.7], [0.2, 0.1], [0.8, 0.1], [0.9, 0.7], [0.5, 1]]],
    'p': [[[0.08, 1], [0.08, -0.45], [0.08, 0.6], [0.5, 1], [0.95, 0.5], [0.5, 0], [0.1, 0.12]]],
    'q': [[[0.85, 0.85], [0.5, 1], [0.05, 0.5], [0.5, 0], [0.85, 0.2], [0.92, 1], [0.92, -0.45]]],
    'r': [[[0.1, 1], [0.1, 0], [0.1, 0.6], [0.5, 1], [0.92, 0.9]]],
    's': [[[0.9, 0.85], [0.5, 1], [0.1, 0.75], [0.5, 0.5], [0.9, 0.25], [0.5, 0], [0.08, 0.15]]],
    't': [[[0.38, 1.35], [0.38, 0.15], [0.6, 0], [0.92, 0.08]], [[0.03, 1], [0.85, 1]]],
    'u': [[[0.08, 1], [0.08, 0.35], [0.5, 0], [0.88, 0.4], [0.92, 1], [0.92, 0]]],
    'v': [[[0.04, 1], [0.5, 0], [0.96, 1]]],
    'w': [[[0.03, 1], [0.25, 0], [0.5, 0.9], [0.75, 0], [0.97, 1]]],
    'x': [[[0.08, 1], [0.92, 0]], [[0.92, 1], [0.08, 0]]],
    'y': [[[0.05, 1], [0.48, 0.05]], [[0.95, 1], [0.48, 0.05], [0.2, -0.45]]],
    'z': [[[0.08, 1], [0.92, 1], [0.08, 0], [0.92, 0]]],
}

PAGE = r"""<!doctype html><html><head><meta charset="utf-8">
<style>@font-face { font-family: Andika; src: url(/fonts/andika-700.woff2); font-weight: 700; } body { margin: 0; background: #fff; }</style>
<script src="/js/trace.js"></script></head><body><canvas id="c" width="1300" height="1580"></canvas>
<script>
const M = 400, FONT = px => `700 ${px}px Andika, "Comic Sans MS", sans-serif`;
function drawGlyph(ctx, size, ch) {
  const fs = size * 0.62;
  ctx.font = FONT(fs); ctx.textBaseline = 'alphabetic';
  const w = ctx.measureText(ch).width;
  ctx.fillText(ch, (size - w) / 2, size * 0.67);
  return { x0: (size - w) / 2, y0: size * 0.67, fs };
}
function route(sk, a, b) { // shortest path along the centre line from pixel a to pixel b
  const prev = new Int32Array(M * M).fill(-2), q = [a]; prev[a] = -1;
  for (let h = 0; h < q.length; h++) {
    const i = q[h]; if (i === b) break;
    const x = i % M, y = (i / M) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, j = ny * M + nx;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < M && ny < M && sk[j] && prev[j] === -2) { prev[j] = i; q.push(j); }
    }
  }
  if (prev[b] === -2) return null;
  const out = []; for (let i = b; i !== -1; i = prev[i]) out.push(i);
  return out.reverse();
}
function simplify(pts, tol) { // Douglas-Peucker
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let best = -1, far = 0;
  for (let k = 1; k < pts.length - 1; k++) {
    const p = pts[k], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const d = Math.abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / L;
    if (d > far) { far = d; best = k; }
  }
  if (far <= tol) return [a, b];
  return simplify(pts.slice(0, best + 1), tol).slice(0, -1).concat(simplify(pts.slice(best), tol));
}
window.make = FORM => {
  const out = {}, problems = [];
  for (const ch of Object.keys(FORM)) {
    const c = document.createElement('canvas'); c.width = c.height = M;
    const x = c.getContext('2d', { willReadFrequently: true });
    const m = drawGlyph(x, M, ch);
    x.font = FONT(m.fs);
    const xh = x.measureText('x').actualBoundingBoxAscent;
    const px = x.getImageData(0, 0, M, M).data;
    const sk = TRACE.skeleton(px, M);
    let x0 = M, x1 = 0;
    for (let i = 0; i < M * M; i++) if (px[i * 4 + 3] > 100) { const xx = i % M; if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; }
    const skel = []; for (let i = 0; i < M * M; i++) if (sk[i]) skel.push(i);
    const snap = ([u, y]) => { const tx = x0 + u * (x1 - x0), ty = m.y0 - y * xh; let best = skel[0], bd = 1e9; for (const i of skel) { const d = (i % M - tx) ** 2 + (((i / M) | 0) - ty) ** 2; if (d < bd) { bd = d; best = i; } } return best; };
    out[ch] = FORM[ch].map((stroke, si) => {
      // a dot (i, j): the middle of the topmost blob of ink (thinning can rub a big dot out)
      if (stroke.length === 1) {
        let y = 0, sx = 0, sy = 0, n = 0;
        while (y < M && ![...Array(M).keys()].some(xx => px[(y * M + xx) * 4 + 3] > 100)) y++;
        for (; y < M; y++) {
          let row = 0;
          for (let xx = 0; xx < M; xx++) if (px[(y * M + xx) * 4 + 3] > 100) { sx += xx; sy += y; n++; row++; }
          if (!row) break;
        }
        return [[+((sx / n + 0.5 - m.x0) / m.fs).toFixed(3), +((sy / n + 0.5 - m.y0) / m.fs).toFixed(3)]];
      }
      const ids = stroke.map(snap);
      let path = [ids[0]];
      for (let k = 1; k < ids.length; k++) { const r = route(sk, ids[k - 1], ids[k]); if (!r) { problems.push(ch + ' stroke ' + (si + 1) + ' waypoint ' + k); continue; } path = path.concat(r.slice(1)); }
      const pts = path.map(i => [i % M + 0.5, ((i / M) | 0) + 0.5]);
      return simplify(pts, 1.2).map(([X, Y]) => [+((X - m.x0) / m.fs).toFixed(3), +((Y - m.y0) / m.fs).toFixed(3)]);
    });
  }
  return { out, problems };
};
// the check sheet: every letter with its strokes over it
window.sheet = S => {
  const cv = document.getElementById('c'), g = cv.getContext('2d'), size = 240, cols = 5;
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  Object.keys(S).forEach((ch, n) => {
    const ox = (n % cols) * (size + 20) + 10, oy = Math.floor(n / cols) * (size + 20) + 10;
    g.save(); g.translate(ox, oy);
    g.strokeStyle = '#ddd'; g.strokeRect(0, 0, size, size);
    g.fillStyle = '#E3E8F4';
    const m = drawGlyph(g, size, ch);
    S[ch].forEach((st, k) => {
      const P = st.map(([u, v]) => [m.x0 + u * m.fs, m.y0 + v * m.fs]);
      g.strokeStyle = ['#5B7CFA', '#F2715A', '#A35CF0'][k % 3]; g.lineWidth = 5; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); g.moveTo(...P[0]); P.forEach(p => g.lineTo(...p)); g.stroke();
      if (P.length === 1) { g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(...P[0], 6, 0, 7); g.fill(); }
      // direction: an arrowhead at the end of each stroke
      if (P.length > 1) { const [a, b] = [P[P.length - 2], P[P.length - 1]], ang = Math.atan2(b[1] - a[1], b[0] - a[0]); g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] - 14 * Math.cos(ang - 0.5), b[1] - 14 * Math.sin(ang - 0.5)); g.lineTo(b[0] - 14 * Math.cos(ang + 0.5), b[1] - 14 * Math.sin(ang + 0.5)); g.closePath(); g.fill(); }
      g.fillStyle = '#26B072'; g.beginPath(); g.arc(...P[0], 9, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = '700 12px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(k + 1), P[0][0], P[0][1] + 1);
      g.textAlign = 'start'; g.textBaseline = 'alphabetic';
    });
    g.restore();
  });
};
</script></body></html>"""


async def main(a):
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    page_path = os.path.join(root, '_strokes.html')
    open(page_path, 'w').write(PAGE)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
            pg = await b.new_page(viewport={'width': 1300, 'height': 1600})
            await pg.goto(a.url + '_strokes.html')
            await pg.evaluate("document.fonts.load('700 40px Andika')")
            await pg.wait_for_timeout(500)
            res = await pg.evaluate('f => make(f)', FORM)
            if res['problems']:
                print('could not route:', res['problems'])
            S = res['out']
            body = ',\n'.join(f'  {ch}: {json.dumps(st, separators=(",", ":"))}' for ch, st in S.items())
            js = ("// How each small letter is written: its strokes in order, as points in font units\n"
                  "// (x from the left edge of the letter, y from the baseline, both as a share of the font size).\n"
                  "// Used for the \"watch me write it\" demo and the green starting dots on the tracing pad.\n"
                  "// Made by tools/make_strokes.py from the letter shapes in Andika; edit the formations there.\n"
                  "const STROKES = {\n" + body + "\n};\n")
            open(os.path.join(root, 'js', 'strokes.js'), 'w').write(js)
            print('wrote js/strokes.js,', sum(len(json.dumps(v)) for v in S.values()), 'bytes of points')
            if a.sheet:
                await pg.evaluate('s => sheet(s)', S)
                await pg.locator('#c').screenshot(path=a.sheet)
                print('sheet:', a.sheet)
            await b.close()
    finally:
        os.remove(page_path)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8765/')
    ap.add_argument('--sheet')
    asyncio.run(main(ap.parse_args()))
