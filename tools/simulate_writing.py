#!/usr/bin/env python3
"""How fair is the marking of writing from memory? Simulates a child writing letters.

  python3 -m http.server 8765 --bind 127.0.0.1      # from the repo folder
  python3 tools/simulate_writing.py [--trials 30]

For every small letter it writes, with the real stroke order from js/strokes.js, at a random
size and place with a wobbly finger:
  right     the letter asked for: should pass (aim for 90% or more for every letter)
  wrong     a look-alike instead (b for d, n for u, ...): should almost never pass
  scribble  a zigzag over the pad: should never pass
and prints the pass rates, so a change to js/trace.js can be checked before and after.
"""
import argparse, asyncio, json, os
from playwright.async_api import async_playwright

PAGE = r"""<!doctype html><html><head><meta charset="utf-8">
<style>@font-face { font-family: Andika; src: url(/fonts/andika-700.woff2); font-weight: 700; }</style>
<script src="/js/data.js"></script><script src="/js/trace.js"></script><script src="/js/strokes.js"></script></head><body><script>
const FONT = px => `700 ${px}px Andika, "Comic Sans MS", sans-serif`;
function drawGlyph(ctx, size, ch, stroke) { const fs = size * 0.62; ctx.font = FONT(fs); ctx.textBaseline = 'alphabetic'; const w = ctx.measureText(ch).width; const x = (size - w) / 2, y = size * 0.67; if (stroke) { ctx.lineWidth = stroke; ctx.lineJoin = 'round'; ctx.strokeText(ch, x, y); } ctx.fillText(ch, x, y); }
const M = 96;
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function writeAs(ch, wob) { // a child's letter: proper strokes, any size and place, a wobbly finger
  const c = document.createElement('canvas').getContext('2d'), fs = M * 0.62; c.font = FONT(fs);
  const x0 = (M - c.measureText(ch).width) / 2, y0 = M * 0.67;
  const scale = 0.7 + rnd() * 0.6, sx = 1 + (rnd() - 0.5) * 0.2, dx = (rnd() - 0.5) * 20, dy = (rnd() - 0.5) * 20;
  const P = ([u, v]) => ({ x: M / 2 + (x0 + u * fs - M / 2) * scale * sx + dx, y: M / 2 + (y0 + v * fs - M / 2) * scale + dy });
  return STROKES[ch].map(st => {
    const pts = [P(st[0])];
    for (let k = 1; k < st.length; k++) {
      const a = P(st[k - 1]), b = P(st[k]), n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 1.5));
      for (let j = 1; j <= n; j++) pts.push({ x: a.x + (b.x - a.x) * j / n + (rnd() - 0.5) * wob, y: a.y + (b.y - a.y) * j / n + (rnd() - 0.5) * wob });
    }
    if (pts.length === 1) pts.push({ x: pts[0].x + 0.5, y: pts[0].y + 0.5 });
    return pts;
  });
}
function scribble() {
  const pts = [], n = 8 + Math.floor(rnd() * 10), cx = 30 + rnd() * 36, cy = 30 + rnd() * 36, w = 12 + rnd() * 20;
  for (let k = 0; k <= n * 6; k++) { const t = k / 6; pts.push({ x: cx + Math.sin(t * 3.1) * w + (rnd() - 0.5) * 4, y: cy + (k / (n * 6) - 0.5) * w * 1.4 }); }
  return [pts];
}
const mark = (strokes, ch) => TRACE.written(strokes, ch, M, drawGlyph, DATA.LOWER);
window.run = (trials, wob) => {
  const right = {}, wrong = {}, scrib = {};
  const t0 = performance.now();
  for (const ch of Object.keys(STROKES)) {
    let ok = 0; for (let t = 0; t < trials; t++) if (mark(writeAs(ch, wob), ch).pass) ok++;
    right[ch] = ok / trials;
    let s = 0; for (let t = 0; t < 4; t++) if (mark(scribble(), ch).pass) s++;
    scrib[ch] = s;
  }
  for (const group of DATA.CONFUSABLE) for (const want of group) for (const wrote of group) {
    if (want === wrote || !STROKES[want] || !STROKES[wrote]) continue;
    let ok = 0; for (let t = 0; t < 5; t++) if (mark(writeAs(wrote, wob), want).pass) ok++;
    if (ok) wrong[`${wrote} for ${want}`] = ok / 5;
  }
  return { right, wrong, scrib, ms: Math.round((performance.now() - t0) / (Object.keys(STROKES).length * (trials + 4))) };
};
</script></body></html>"""


async def main(a):
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    path = os.path.join(root, '_simulate.html')
    open(path, 'w').write(PAGE)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
            pg = await b.new_page()
            await pg.goto(a.url + '_simulate.html')
            await pg.evaluate("document.fonts.load('700 40px Andika')")
            await pg.wait_for_timeout(400)
            if a.config:
                await pg.evaluate(f'TRACE.config({a.config})')
            r = await pg.evaluate(f'run({a.trials}, {a.wobble})')
            right = r['right']
            print(f"right letter passes: average {sum(right.values()) / len(right):.0%}, lowest " + ', '.join(f'{k} {v:.0%}' for k, v in sorted(right.items(), key=lambda kv: kv[1])[:6]))
            print('wrong letter passed:', json.dumps(r['wrong']) if r['wrong'] else 'never')
            print('scribbles passed:', sum(r['scrib'].values()), 'of', 4 * len(r['scrib']))
            print('about', r['ms'], 'ms per letter checked')
            await b.close()
    finally:
        os.remove(path)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--url', default='http://127.0.0.1:8765/')
    ap.add_argument('--trials', type=int, default=30)
    ap.add_argument('--wobble', type=float, default=2.0)
    ap.add_argument('--config', help='marking settings to try, as JSON, e.g. {"nudgeShift": 2}')
    asyncio.run(main(ap.parse_args()))
