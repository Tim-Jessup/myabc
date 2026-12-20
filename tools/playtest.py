#!/usr/bin/env python3
"""Play My ABC in a phone-sized headless Chrome, the way a child would.

  pip install playwright   (and a Chrome or Chromium)
  python3 -m http.server 8765 --bind 127.0.0.1      # from the repo folder
  python3 tools/playtest.py journey --stops 12 --shots /tmp/shots
  python3 tools/playtest.py free --shots /tmp/shots
  python3 tools/playtest.py tour --shots /tmp/shots

journey  plays the journey from the start (or from --state, a saved localStorage JSON),
         answering every question, with a wrong answer now and then (--wrong 0.2), and
         tracing or writing every letter along its centre line.
free     plays one round of every free-play game at every level.
tour     visits the map, Pip's home, the prize room, free play and the grown-ups page.

Prints page errors, lines Pip said that have no recording, and anything that got stuck.
"""
import argparse, asyncio, json, os, random, sys
from playwright.async_api import async_playwright

CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')


async def new_page(p, url, state=None, w=412, h=900):
    b = await p.chromium.launch(executable_path=CHROME if os.path.exists(CHROME) else None, args=[
        '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
        '--disable-background-networking', '--disable-sync', '--no-first-run', '--disable-component-update'])
    ctx = await b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, has_touch=True)
    pg = await ctx.new_page()
    pg.errors = []
    pg.on('pageerror', lambda e: pg.errors.append(str(e)))
    await pg.goto(url)
    if state is not None:
        await pg.evaluate("s => { localStorage.clear(); localStorage.setItem('myabc.v1', JSON.stringify(s)); }", state)
        await pg.goto(url)
    await pg.wait_for_selector('.map-screen, .world-screen', timeout=15000)
    await pg.wait_for_timeout(600)
    return b, pg


async def draw(pg, strokes_px):
    """Draw strokes given in page pixels with the mouse."""
    for st in strokes_px:
        if not st:
            continue
        await pg.mouse.move(*st[0])
        await pg.mouse.down()
        for x, y in st[1:]:
            await pg.mouse.move(x, y, steps=2)
        await pg.mouse.up()
        await pg.wait_for_timeout(60)


async def write_letter(pg, wobble=1.5):
    """Trace or write the current letter the way a child would: stroke by stroke, in the
    letter's proper formation (js/strokes.js) where there is one, otherwise along each part
    of its centre line."""
    formed = await pg.evaluate("""() => {
      const t = window.MYABC_TRACE, r = document.querySelector('#ink').getBoundingClientRect();
      if (typeof STROKES === 'undefined' || !STROKES[t.ch]) return null;
      const c = document.createElement('canvas').getContext('2d'), fs = t.S * 0.62;
      c.font = `700 ${fs}px Andika, "Comic Sans MS", sans-serif`;
      const x0 = (t.S - c.measureText(t.ch).width) / 2, y0 = t.S * 0.67;
      return STROKES[t.ch].map(st => st.map(([u, v]) => [r.left + x0 + u * fs, r.top + y0 + v * fs]));
    }""")
    if formed:
        strokes = []
        for st in formed:
            pts = []
            for k in range(len(st)):  # fill in points every few pixels, like a finger moving
                if k == 0:
                    pts.append(st[0]); continue
                (ax, ay), (bx, by) = st[k - 1], st[k]
                n = max(1, int(((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5 / 6))
                pts += [(ax + (bx - ax) * j / n + random.uniform(-wobble, wobble), ay + (by - ay) * j / n + random.uniform(-wobble, wobble)) for j in range(1, n + 1)]
            if len(pts) == 1:
                pts.append((pts[0][0] + 1, pts[0][1] + 1))
            strokes.append(pts)
        await draw(pg, strokes)
        return
    info = await pg.evaluate("""() => {
      const t = window.MYABC_TRACE, r = document.querySelector('#ink').getBoundingClientRect();
      return { M: t.M, S: t.S, left: r.left, top: r.top, segs: t.shape.paths || t.shape.segments };
    }""")
    k = info['S'] / info['M']
    strokes = []
    for seg in info['segs']:
        seg = seg[::3] + seg[-1:] if len(seg) > 6 else seg
        pts = [(info['left'] + (p['x'] + .5) * k + random.uniform(-wobble, wobble), info['top'] + (p['y'] + .5) * k + random.uniform(-wobble, wobble)) for p in seg]
        if len(pts) == 1:
            pts = [pts[0], (pts[0][0] + 1, pts[0][1] + 1)]
        strokes.append(pts)
    await draw(pg, strokes)


async def moved_on(pg, qn, timeout=9000):
    """Wait until the next question, step, card or end of round is showing."""
    try:
        await pg.wait_for_function("n => (window.MYABC_QN || 0) !== n || !!document.querySelector('.partcard, .end')", arg=qn, timeout=timeout)
        return True
    except Exception:
        return False


async def step(pg, wrong=0.0, log=None):
    """Do whatever the screen is asking for. Returns a short description, or None at the end of a round."""
    kind = await pg.evaluate("""() => {
      if (document.querySelector('.partcard')) return 'card';
      if (document.querySelector('.end')) return 'end';
      if (document.querySelector('#go')) return 'step';
      if (document.querySelector('.choice:not([disabled])')) return 'pick';
      if (document.querySelector('.tile:not([disabled])')) return 'build';
      if (document.querySelector('#ink')) return 'trace';
      return 'other';
    }""")
    if kind == 'card':
        qn = await pg.evaluate("() => window.MYABC_QN || 0")
        await pg.wait_for_timeout(500)
        if await pg.query_selector('.partcard'):
            await pg.click('.partcard', force=True)
        await pg.wait_for_function("n => (window.MYABC_QN || 0) !== n || !!document.querySelector('.end')", arg=qn, timeout=6000)
        await pg.wait_for_timeout(250)
        return 'card'
    if kind == 'end':
        return None
    if kind == 'step':
        qn = await pg.evaluate("() => window.MYABC_QN || 0")
        await pg.wait_for_function("() => !document.querySelector('#go') || !document.querySelector('#go').disabled", timeout=9000)
        if await pg.query_selector('#mic'):
            await pg.click('#mic', force=True)
            await pg.wait_for_timeout(3200)
        await pg.click('#go', force=True)
        await moved_on(pg, qn)
        return 'step'
    qn = await pg.evaluate("() => window.MYABC_QN || 0")
    q = await pg.evaluate("() => ({ game: window.MYABC_GAME, key: window.MYABC_Q && window.MYABC_Q.key, ok: window.MYABC_Q && window.MYABC_Q.choices ? window.MYABC_Q.choices.findIndex(c => c.ok) : -1, n: window.MYABC_Q && window.MYABC_Q.choices ? window.MYABC_Q.choices.length : 0, answer: window.MYABC_Q && window.MYABC_Q.answer, tiles: window.MYABC_Q && window.MYABC_Q.tiles, mode: window.MYABC_Q && window.MYABC_Q.mode, demo: !!(window.MYABC_Q && window.MYABC_Q.demo) })")
    if kind == 'pick':
        if random.random() < wrong and q['n'] > 1:
            bad = random.choice([i for i in range(q['n']) if i != q['ok']])
            await pg.click(f'.choice[data-i="{bad}"]', force=True)
            await pg.wait_for_timeout(500)
        await pg.click(f'.choice[data-i="{q["ok"]}"]', force=True)
        if not await moved_on(pg, qn) and log is not None:
            log.append(f"stuck after picking {q['game']} {q['key']}")
        return f"pick {q['game']} {q['key']}"
    if kind == 'build':
        used = set()
        for want in q['answer']:
            i = next(i for i, t in enumerate(q['tiles']) if t == want and i not in used)
            used.add(i)
            await pg.click(f'.tile[data-i="{i}"]', force=True)
            await pg.wait_for_timeout(250)
        if not await moved_on(pg, qn) and log is not None:
            log.append(f"stuck after building {q['game']} {q['key']}")
        return f"build {q['game']} {q['key']}"
    if kind == 'trace':
        if q['demo']:  # let Pip show how it's written first
            await pg.wait_for_timeout(600)
            await pg.wait_for_function("() => !document.querySelector('.pad') || !window.MYABC_DEMOING", timeout=15000)
        await pg.wait_for_timeout(300)
        n = len(q['key']) if q['key'] else 1
        for k in range(n):
            await write_letter(pg)
            await pg.wait_for_timeout(900 if k < n - 1 else 200)
        if not await moved_on(pg, qn, 6000):
            if log is not None:
                why = await pg.evaluate("() => { const r = window.MYABC_LAST || {}; return JSON.stringify({ pass: r.pass, missing: r.missing, closest: r.closest, like: r.like, tidy: r.tidy && +r.tidy.toFixed(2), amount: r.amount && +r.amount.toFixed(2), parts: r.parts, ink: r.ink, line: r.line }) }")
                log.append(f"writing not accepted: {q['game']} {q['key']} ({q['mode']}) {why}")
            await pg.click('#skip', force=True)
            await moved_on(pg, qn)
        return f"trace {q['game']} {q['key']} {q['mode'] or ''}"
    await pg.wait_for_timeout(400)
    return 'other'


async def play_round(pg, shots=None, tag='', wrong=0.0, log=None, limit=80):
    seen = []
    for k in range(limit):
        if shots:
            await pg.screenshot(path=os.path.join(shots, f'{tag}-{k:02d}.png'))
        r = await step(pg, wrong, log)
        if r is None:
            if shots:
                await pg.wait_for_timeout(900)
                await pg.screenshot(path=os.path.join(shots, f'{tag}-end.png'))
            return seen
        seen.append(r)
    if log is not None:
        log.append(f'stuck in {tag}: ' + ', '.join(seen[-6:]))
    return seen


async def journey(args):
    log = []
    state = json.load(open(args.state)) if args.state else {}
    async with async_playwright() as p:
        b, pg = await new_page(p, args.url, state)
        for n in range(args.stops):
            at = await pg.evaluate("() => JSON.parse(localStorage.getItem('myabc.v1') || '{}').journey?.at ?? 0")
            await pg.click('.d-play', force=True)
            await pg.wait_for_timeout(500)
            seen = await play_round(pg, args.shots, f'j{n:02d}', args.wrong, log)
            print(f'stop {at}: ' + ', '.join(seen), flush=True)
            await pg.click('#next', force=True)
            await pg.wait_for_selector('.map-screen', timeout=8000)
            await pg.wait_for_timeout(2600 if n < args.stops - 1 else 3200)
            if args.shots and n == args.stops - 1:
                await pg.screenshot(path=os.path.join(args.shots, 'map-after.png'))
        if args.save:
            json.dump(await pg.evaluate("() => JSON.parse(localStorage.getItem('myabc.v1'))"), open(args.save, 'w'))
        un = await pg.evaluate('() => window.MYABC_UNRECORDED || []')
        print('errors:', pg.errors)
        print('unrecorded:', sorted(set(un)))
        print('problems:', log)
        await b.close()


async def free(args):
    log = []
    async with async_playwright() as p:
        b, pg = await new_page(p, args.url, {})
        sections = ['letters', 'sounds', 'words', 'writing']
        for sec in sections:
            await pg.goto(args.url)
            await pg.wait_for_selector('.map-screen, .world-screen')
            if await pg.query_selector('.map-screen'):
                await pg.click('.d-btn[data-go="world"]', force=True)
                await pg.wait_for_selector('.world-screen')
            await pg.click(f'.spot[data-sec="{sec}"]', force=True)
            await pg.wait_for_selector('.sheet .card')
            ids = await pg.evaluate("() => [...document.querySelectorAll('.sheet .card')].map(c => c.dataset.game)")
            await pg.click('.sheet', position={'x': 5, 'y': 5}, force=True)
            for gid in ids:
                for lv in range(4):
                    await pg.evaluate(f"""() => {{ const s = JSON.parse(localStorage.getItem('myabc.v1') || '{{}}'); s.games = s.games || {{}}; s.games['{gid}'] = {{ level: {lv}, rounds: [] }}; localStorage.setItem('myabc.v1', JSON.stringify(s)); }}""")
                    await pg.goto(args.url)
                    await pg.wait_for_selector('.map-screen, .world-screen')
                    if await pg.query_selector('.map-screen'):
                        await pg.click('.d-btn[data-go="world"]', force=True)
                        await pg.wait_for_selector('.world-screen')
                    await pg.click(f'.spot[data-sec="{sec}"]', force=True)
                    await pg.wait_for_selector(f'.sheet .card[data-game="{gid}"]')
                    await pg.wait_for_timeout(500)  # the sheet slides up
                    await pg.click(f'.sheet .card[data-game="{gid}"]', force=True)
                    await pg.wait_for_timeout(500)
                    real = await pg.evaluate("() => (document.querySelector('#lvl') || {}).textContent || ''")
                    if real.strip() != f'Level {lv + 1}':
                        break
                    seen = await play_round(pg, args.shots if lv == 0 else None, f'f-{gid}-{lv}', args.wrong, log)
                    print(f'{gid} level {lv + 1}: {len(seen)} steps', flush=True)
        un = await pg.evaluate('() => window.MYABC_UNRECORDED || []')
        print('errors:', pg.errors)
        print('unrecorded:', sorted(set(un)))
        print('problems:', log)
        await b.close()


async def tour(args):
    state = json.load(open(args.state)) if args.state else {}
    async with async_playwright() as p:
        b, pg = await new_page(p, args.url, state)
        shot = lambda name: pg.screenshot(path=os.path.join(args.shots, name)) if args.shots else asyncio.sleep(0)
        await pg.wait_for_timeout(900)
        await shot('t-map.png')
        for go, name in [('place', 't-home.png'), ('room', 't-room.png'), ('world', 't-world.png'), ('path', 't-map2.png')]:
            await pg.click(f'.d-btn[data-go="{go}"]', force=True)
            await pg.wait_for_timeout(1100)
            await shot(name)
        await pg.click('.d-btn[data-go="world"]', force=True)
        await pg.wait_for_timeout(800)
        await pg.click('.spot[data-sec="letters"]', force=True)
        await pg.wait_for_timeout(700)
        await shot('t-sheet.png')
        await pg.click('.sheet', position={'x': 5, 'y': 5}, force=True)
        await pg.click('.d-btn[data-go="path"]', force=True)
        await pg.wait_for_timeout(800)
        box = await pg.query_selector('#grown')
        bb = await box.bounding_box()
        await pg.mouse.move(bb['x'] + 10, bb['y'] + 10)
        await pg.mouse.down(); await pg.wait_for_timeout(900); await pg.mouse.up()
        await pg.wait_for_timeout(700)
        await shot('t-grown.png')
        print('errors:', pg.errors)
        await b.close()


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('what', choices=['journey', 'free', 'tour'])
    ap.add_argument('--url', default='http://127.0.0.1:8765/')
    ap.add_argument('--stops', type=int, default=8)
    ap.add_argument('--wrong', type=float, default=0.15)
    ap.add_argument('--state')
    ap.add_argument('--save')
    ap.add_argument('--shots')
    a = ap.parse_args()
    if a.shots:
        os.makedirs(a.shots, exist_ok=True)
    asyncio.run({'journey': journey, 'free': free, 'tour': tour}[a.what](a))
