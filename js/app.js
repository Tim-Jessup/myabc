'use strict';
(() => {
  const D = DATA;
  const $app = document.getElementById('app');
  const ic = (name, cls) => ART.icon(name, cls);

  /* ---------- storage ---------- */
  const KEY = 'myabc.v1';
  const store = { games: {}, items: {}, stickers: [], settings: { rate: 0.85, sfx: true }, pal: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved) Object.assign(store, saved);
  } catch (e) { /* start fresh */ }
  store.settings = Object.assign({ rate: 0.85, sfx: true }, store.settings || {});
  store.pal = Object.assign({ name: 'Pip', color: 'brown', hat: null, hats: [], colors: ['brown'] }, store.pal || {});
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* full or private mode */ } };

  /* ---------- helpers ---------- */
  const rnd = n => Math.floor(Math.random() * n);
  const one = a => a[rnd(a.length)];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const others = (pool, n, bad) => shuffle(pool.filter(x => !bad.includes(x))).slice(0, n);
  const N = () => store.pal.name || 'Pip';

  // Stickers used to be plain emoji; now each one has a spot in the yard.
  const freeSpot = () => {
    for (let k = 0; k < 30; k++) {
      const x = 0.08 + Math.random() * 0.84, y = 0.1 + Math.random() * 0.8;
      if (Math.abs(x - 0.5) > 0.24 || Math.abs(y - 0.56) > 0.27) return { x, y };
    }
    return { x: 0.1, y: 0.15 };
  };
  store.stickers = (store.stickers || []).map(s => (typeof s === 'string' ? Object.assign({ e: s }, freeSpot()) : s));

  /* ---------- recorded voice clips (kept on this phone only) ---------- */
  const Clips = (() => {
    let db = null;
    const urls = {};
    const open = () => new Promise((res, rej) => {
      const r = indexedDB.open('myabc', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('clips');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const ready = (async () => {
      try {
        db = await open();
        await new Promise(res => {
          const rq = db.transaction('clips').objectStore('clips').openCursor();
          rq.onsuccess = () => { const c = rq.result; if (c) { urls[c.key] = URL.createObjectURL(c.value); c.continue(); } else res(); };
          rq.onerror = () => res();
        });
      } catch (e) { /* no storage: recordings unavailable */ }
    })();
    const write = fn => new Promise(res => {
      if (!db) return res();
      try { const tx = db.transaction('clips', 'readwrite'); fn(tx.objectStore('clips')); tx.oncomplete = tx.onerror = () => res(); } catch (e) { res(); }
    });
    return {
      ready,
      has: id => !!urls[id],
      ids: () => Object.keys(urls),
      put(id, blob) { if (urls[id]) URL.revokeObjectURL(urls[id]); urls[id] = URL.createObjectURL(blob); return write(s => s.put(blob, id)); },
      del(id) { if (urls[id]) URL.revokeObjectURL(urls[id]); delete urls[id]; return write(s => s.delete(id)); },
      url: id => urls[id]
    };
  })();

  /* ---------- speech + sound ---------- */
  /* Pip's voice: every line has a recording in audio/ (made by tools/make_voice.py),
     so it sounds the same on every phone and works offline. The phone's own
     text-to-speech is only a fallback for anything without a recording. */
  const Voice = { clips: {}, ready: false };
  Voice.load = fetch('audio/index.json').then(r => (r.ok ? r.json() : null)).then(j => {
    if (j && j.clips) { Voice.clips = j.clips; Voice.ready = true; }
  }).catch(() => {});
  const voiceUrl = text => { const f = Voice.clips[LINES.key(text)]; return f ? 'audio/' + f + '.mp3' : null; };
  const RATE = () => (store.settings.rate < 0.8 ? 0.85 : store.settings.rate < 0.95 ? 1 : 1.15);

  let voice = null;
  const hasSpeech = 'speechSynthesis' in window;
  function pickVoice() {
    if (!hasSpeech) return;
    const vs = speechSynthesis.getVoices();
    for (const want of ['en-AU', 'en-NZ', 'en-GB', 'en']) {
      const v = vs.find(x => x.lang.replace('_', '-').startsWith(want));
      if (v) { voice = v; return; }
    }
  }
  if (hasSpeech) { pickVoice(); speechSynthesis.addEventListener('voiceschanged', pickVoice); }

  function tts(text) {
    return new Promise(res => {
      if (!hasSpeech || !text) return res();
      let done = false;
      const fin = () => { if (!done) { done = true; res(); } };
      try {
        const u = new SpeechSynthesisUtterance(text);
        if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-AU';
        u.rate = store.settings.rate;
        u.onend = fin; u.onerror = fin;
        speechSynthesis.resume(); // Chrome can get stuck paused
        speechSynthesis.speak(u);
      } catch (e) { fin(); }
      setTimeout(fin, 1500 + text.length * 120); // never hang if the phone stays silent
    });
  }

  // One audio element, reused: phones only let a page play sound after a tap,
  // and reusing the element that was first played from a tap keeps that permission.
  const player = new Audio();
  player.preload = 'auto';
  // A line that is cut short (by a newer line, or by leaving the screen) finishes straight away,
  // so whatever was waiting for it carries on instead of waiting for the 8-second fallback.
  let finNow = null;
  function playUrl(url, rate = 1) {
    return new Promise(res => {
      if (!url) return res();
      let done = false;
      // only clear the handlers if they are still ours: an older line must not switch off a newer one's
      const fin = () => { if (!done) { done = true; if (player.onended === fin) player.onended = null; if (player.onerror === fin) player.onerror = null; if (finNow === fin) finNow = null; res(); } };
      finNow = fin;
      try {
        player.onended = fin; player.onerror = fin;
        player.src = url;
        player.playbackRate = rate;
        player.defaultPlaybackRate = rate;
        player.play().catch(fin);
      } catch (e) { fin(); }
      setTimeout(fin, 8000);
    });
  }
  const playClip = id => playUrl(Clips.url(id));
  const talk = on => document.querySelectorAll('.pal').forEach(p => p.classList.toggle('talk', on));
  const stopAll = () => { try { player.pause(); if (hasSpeech) speechSynthesis.cancel(); } catch (e) { /* ok */ } if (finNow) finNow(); };

  // say('text'), say({clip:'snd-b'}) or a list of both, played in order.
  let sayTok = 0;
  async function say(parts) {
    const tok = ++sayTok;
    stopAll();
    parts = [].concat(parts).filter(Boolean);
    if (!parts.length) return;
    talk(true);
    let spoke = false;
    for (const p of parts) {
      if (tok !== sayTok) return;
      if (typeof p !== 'string') { await playClip(p.clip); continue; }
      const url = voiceUrl(p);
      if (url) { await playUrl(url, RATE()); continue; }
      (window.MYABC_UNRECORDED = window.MYABC_UNRECORDED || []).push(p); // lines with no recording, for testing
      // Chrome drops speech queued straight after cancel(), so give it a moment first
      if (!spoke) { spoke = true; await wait(60); if (tok !== sayTok) return; }
      await tts(p);
    }
    if (tok === sayTok) talk(false);
  }
  const hush = () => { sayTok++; stopAll(); talk(false); };

  // Keep every recording on the phone so the app speaks offline too.
  async function cacheVoice() {
    if (!Voice.ready || !('caches' in window) || !navigator.onLine) return;
    try {
      const cache = await caches.open('myabc-audio');
      const want = new Set(Object.values(Voice.clips).map(f => new URL('audio/' + f + '.mp3', location.href).href));
      for (const req of await cache.keys()) if (!want.has(req.url)) cache.delete(req);
      const have = new Set((await cache.keys()).map(r => r.url));
      const todo = [...want].filter(u => !have.has(u));
      let i = 0;
      const worker = async () => {
        while (i < todo.length) {
          const u = todo[i++];
          try { const r = await fetch(u); if (r.ok) await cache.put(u, r); } catch (e) { return; }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    } catch (e) { /* try again next launch */ }
  }
  const sound = l => (Clips.has('snd-' + l) ? { clip: 'snd-' + l } : null);

  let actx = null;
  function tone(freqs, dur = 0.13, type = 'sine', vol = 0.18) {
    if (!store.settings.sfx) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      freqs.forEach((f, i) => {
        if (!f) return;
        const o = actx.createOscillator(), g = actx.createGain();
        const t = actx.currentTime + i * dur * 0.9;
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.6);
        o.connect(g).connect(actx.destination);
        o.start(t); o.stop(t + dur * 1.7);
      });
    } catch (e) { /* no audio */ }
  }
  const chime = () => tone([660, 880]);
  const boop = () => tone([220], 0.12, 'triangle', 0.12);
  const tap = () => tone([520], 0.05, 'sine', 0.08);
  const chomp = () => tone([180, 0, 150], 0.07, 'square', 0.06);
  const fanfare = () => tone([523, 659, 784, 1047], 0.16);
  const pipTune = () => tone([392, 523, 494, 587, 784], 0.14, 'triangle', 0.16); // Pip's little hello
  const whoosh = () => tone([440, 587, 784], 0.06, 'sine', 0.08);
  const hopTone = k => tone([523 + k * 60], 0.06, 'triangle', 0.09);

  /* ---------- the friend ---------- */
  let palTimer = null;
  function palState(s, ms) {
    clearTimeout(palTimer);
    document.querySelectorAll('.pal').forEach(p => { p.dataset.s = s; });
    if (ms) palTimer = setTimeout(() => document.querySelectorAll('.pal').forEach(p => { if (p.dataset.s === s) p.dataset.s = 'idle'; }), ms);
  }
  const palBtn = (state = 'idle') => `<button class="palbtn" id="speak" aria-label="Hear it again">${PAL.svg(store.pal, state)}<span class="spk">${ic('speaker')}</span></button>`;
  const hello = () => say(N() === 'Pip' ? LINES.hello : [LINES.hello[0], `I'm ${N()}.`, LINES.hello[2]]);

  function flyTo(el, target) {
    if (!el || !target || !el.animate) return Promise.resolve();
    const a = el.getBoundingClientRect(), b = target.getBoundingClientRect();
    const c = el.cloneNode(true);
    Object.assign(c.style, { position: 'fixed', left: a.left + 'px', top: a.top + 'px', width: a.width + 'px', height: a.height + 'px', margin: 0, zIndex: 20, pointerEvents: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' });
    c.classList.add('flying');
    document.body.appendChild(c);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height * 0.55 - (a.top + a.height / 2);
    const an = c.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx * 0.5}px,${dy * 0.5 - 40}px) scale(.7)`, offset: 0.5 }, { transform: `translate(${dx}px,${dy}px) scale(.12)` }], { duration: 460, easing: 'ease-in' });
    return new Promise(res => { const end = () => { c.remove(); res(); }; an.onfinish = end; an.oncancel = end; setTimeout(end, 650); });
  }

  function confetti() {
    const box = document.createElement('div');
    box.className = 'confetti';
    const cols = ['#F2715A', '#F5B81F', '#14A99C', '#5B7CFA', '#A35CF0', '#FFD45C', '#26B072'];
    for (let i = 0; i < 50; i++) {
      const s = document.createElement('i');
      s.style.cssText = `left:${Math.random() * 100}%;background:${one(cols)};animation-delay:${Math.random() * 0.5}s;animation-duration:${1.6 + Math.random() * 1.2}s;width:${8 + rnd(8)}px;height:${10 + rnd(10)}px;border-radius:${rnd(2) ? '50%' : '3px'}`;
      box.appendChild(s);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 3400);
  }

  /* ---------- item picking (things she finds tricky come back more often) ---------- */
  const itemStat = (id, key) => store.items[id + '|' + key] || [0, 0];
  function choose(id, pool, keyOf = x => String(x)) {
    const used = run.used;
    if (run.force != null) { // the journey asks for a particular letter or word
      const f = pool.find(x => keyOf(x) === String(run.force));
      run.force = null;
      if (f !== undefined) { used.add(keyOf(f)); return f; }
    }
    let cands = pool.filter(x => !used.has(keyOf(x)));
    if (!cands.length) { used.clear(); cands = pool; }
    const w = cands.map(x => { const [seen, missed] = itemStat(id, keyOf(x)); return 1 + 3 * missed / (seen + 1) + (seen ? 0 : 0.5); });
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    let pick = cands[cands.length - 1];
    for (let i = 0; i < cands.length; i++) { r -= w[i]; if (r <= 0) { pick = cands[i]; break; } }
    used.add(keyOf(pick));
    return pick;
  }

  /* ---------- the games ---------- */
  const ltr = c => `<span class="ltr">${esc(c)}</span>`;
  const pic = e => `<span class="pic">${e}</span>`;
  const SOUND_ALIKE = { c: ['k', 'q', 's'], k: ['c', 'q'], q: ['c', 'k'], s: ['c', 'z'], z: ['s'], j: ['g'], g: ['j'], i: ['e', 'y'], e: ['i'], u: ['a', 'o', 'y'], y: ['u', 'i', 'w'], w: ['y'], a: ['u'], o: ['u'], f: ['v'], v: ['f'] };
  const startLetters = Object.keys(D.START);
  // The first question of a round sets the scene; after that the prompt is short.
  const intro = (id, again) => (run.i !== 0 ? again : run.items ? again : [LINES.intro[id]].concat(again));
  // On the journey, wrong choices come from letters she already knows where possible, so
  // she learns to tell her letters apart.
  const wrongLetters = (t, pool, n) => {
    const known = (run.distract || []).filter(x => x !== t && pool.includes(x));
    run.distract = null;
    const picked = shuffle(known).slice(0, n);
    return picked.concat(others(pool, n - picked.length, [t].concat(picked)));
  };

  const SECTIONS = [
    { id: 'letters', name: 'Letters' },
    { id: 'sounds', name: 'Sounds' },
    { id: 'words', name: 'Words' },
    { id: 'writing', name: 'Writing' }
  ];

  const GAMES = [
    {
      id: 'findLetter', sec: 'letters', icon: 'A', name: 'Find the letter',
      levels: ['Capitals', 'Small letters', 'Look-alikes'],
      make(lv) {
        const pool = lv === 0 ? D.UPPER : D.LOWER;
        const t = choose(this.id + lv, pool);
        let wrong;
        if (lv === 2) { wrong = one(D.CONFUSABLE.filter(g => g.includes(t))).filter(x => x !== t); run.distract = null; }
        else wrong = wrongLetters(t, pool, 3);
        const again = LINES.findLetter(t.toUpperCase());
        return {
          type: 'pick', key: t, cols: 2, feed: true, again,
          say: intro(this.id, again),
          choices: shuffle([{ html: ltr(t), ok: true }].concat(wrong.map(x => ({ html: ltr(x) }))))
        };
      }
    },
    {
      id: 'matchCase', sec: 'letters', icon: 'Aa', name: 'Big and little',
      levels: ['Find the little one', 'Find the big one'],
      make(lv) {
        const t = choose(this.id + lv, D.LOWER);
        const T = t.toUpperCase();
        const conv = x => (lv === 0 ? x : x.toUpperCase());
        const again = lv === 0 ? LINES.bigToLittle(T) : LINES.littleToBig(T);
        return {
          type: 'pick', key: t, cols: 2, again,
          say: intro(this.id, again),
          stim: `<div class="stim-letter">${esc(lv === 0 ? T : t)}</div>`,
          choices: shuffle([{ html: ltr(conv(t)), ok: true }].concat(wrongLetters(t, D.LOWER, 3).map(x => ({ html: ltr(conv(x)) }))))
        };
      }
    },
    {
      id: 'firstSound', sec: 'sounds', icon: '🍎', name: 'What does it start with?',
      levels: ['3 choices', '4 choices', 'Last letter'],
      make(lv) {
        let word, emoji, t;
        if (lv < 2) {
          t = choose(this.id + lv, startLetters);
          [word, emoji] = one(D.START[t]);
        } else {
          [word, emoji] = choose(this.id + lv, D.CVC, x => x[0]);
          t = word[word.length - 1];
        }
        const wrong = others(D.LOWER, lv === 0 ? 2 : 3, [t, 'x'].concat(SOUND_ALIKE[t] || []));
        run.distract = null;
        const again = lv < 2 ? LINES.startsWithQ(word) : LINES.endsWithQ(word);
        return {
          type: 'pick', key: lv < 2 ? t : word, cols: lv === 0 ? 3 : 2, small: true, again,
          say: intro(this.id, again),
          stim: `<div class="stim-pic">${emoji}</div>`, stimSay: LINES.word(word),
          after: [sound(t), lv < 2 ? LINES.forWord(t.toUpperCase(), word) : LINES.endsWith(word, t.toUpperCase())],
          choices: shuffle([{ html: ltr(t), ok: true }].concat(wrong.map(x => ({ html: ltr(x) }))))
        };
      }
    },
    {
      id: 'soundPic', sec: 'sounds', icon: '🐝', name: 'Find the picture',
      levels: ['3 pictures', '4 pictures'],
      make(lv) {
        const t = choose(this.id + lv, startLetters);
        const T = t.toUpperCase();
        const [word, emoji] = one(D.START[t]);
        const wrong = others(startLetters, lv === 0 ? 2 : 3, [t].concat(SOUND_ALIKE[t] || [])).map(l => one(D.START[l]));
        run.distract = null;
        const again = [LINES.whichStarts(T), sound(t)];
        return {
          type: 'pick', key: t, cols: lv === 0 ? 3 : 2, small: lv === 0, again,
          say: run.i === 0 && !run.items ? [LINES.wantStarts(T), sound(t), LINES.whichOne] : again,
          stim: `<div class="stim-letter">${T}<span>${t}</span></div>`,
          after: LINES.startsWith(word, T),
          choices: shuffle([{ html: pic(emoji), ok: true, say: LINES.word(word) }].concat(wrong.map(([w, e]) => ({ html: pic(e), say: LINES.word(w) }))))
        };
      }
    },
    {
      id: 'readWord', sec: 'words', icon: '📖', name: 'Read the word',
      levels: ['Short words', 'Tricky choices', 'Longer words'],
      make(lv) {
        const pool = lv === 2 ? D.LONGER : D.CVC;
        const [word, emoji] = choose(this.id + lv, pool, x => x[0]);
        let wrong = [];
        if (lv === 1) wrong = shuffle(pool.filter(x => x[0] !== word && (x[0][0] === word[0] || x[0].slice(1) === word.slice(1)))).slice(0, 3);
        const n = lv === 0 ? 2 : 3;
        wrong = wrong.concat(others(pool, n - wrong.length, [pool.find(x => x[0] === word), ...wrong])).filter(x => x[1] !== emoji);
        const again = LINES.readWord;
        return {
          type: 'pick', key: word, cols: lv === 0 ? 3 : 2, small: lv === 0, again,
          say: run.i === 0 && !run.items ? LINES.intro.readWord : again,
          stim: `<div class="stim-word">${esc(word)}</div>`, stimSay: LINES.word(word), stimHelps: true,
          after: LINES.word(word),
          choices: shuffle([{ html: pic(emoji), ok: true }].concat(wrong.map(([w, e]) => ({ html: pic(e), say: LINES.word(w) }))))
        };
      }
    },
    {
      id: 'sightWords', sec: 'words', icon: 'the', name: 'Words to know',
      levels: ['First words', 'More words', 'Harder words'],
      make(lv) {
        const t = choose(this.id + lv, D.SIGHT[lv]);
        const pool = D.SIGHT.slice(0, lv + 1).flat();
        const again = LINES.findWord(t);
        const wrong = wrongLetters(t, pool, 3);
        return {
          type: 'pick', key: t, cols: 2, feed: true, again,
          say: intro(this.id, again),
          choices: shuffle([{ html: `<span class="wrd">${esc(t)}</span>`, ok: true }].concat(wrong.map(x => ({ html: `<span class="wrd">${esc(x)}</span>` }))))
        };
      }
    },
    {
      id: 'buildWord', sec: 'words', icon: '🧩', name: 'Build the word',
      levels: ['Just the letters', 'Extra letters', 'Longer words'],
      make(lv) {
        const [word, emoji] = choose(this.id + lv, lv === 2 ? D.LONGER : D.CVC, x => x[0]);
        const letters = word.split('');
        const extra = lv === 0 ? [] : others(D.LOWER, 2, letters);
        const again = LINES.build(word);
        return {
          type: 'build', key: word, again,
          say: intro(this.id, again),
          stim: `<div class="stim-pic">${emoji}</div>`, stimSay: LINES.word(word),
          answer: letters, tiles: shuffle(letters.concat(extra)), after: LINES.word(word), letters: true
        };
      }
    },
    {
      id: 'sentence', sec: 'words', icon: '💬', name: 'Make a sentence',
      levels: ['Three words', 'Longer'],
      make(lv) {
        const s = choose(this.id + lv, D.SENTENCES[lv]);
        const words = s.split(' ');
        let tiles = shuffle(words);
        if (tiles.join(' ') === s) tiles = tiles.reverse();
        return {
          type: 'build', key: s, again: LINES.sentence(s),
          say: intro(this.id, LINES.sentence(s)),
          answer: words, tiles, after: LINES.sentence(s), letters: false
        };
      }
    },
    {
      id: 'traceLetters', sec: 'writing', icon: '✏️', name: 'Trace letters', n: 6,
      levels: ['Small letters', 'Capitals'],
      make(lv) {
        const t = choose(this.id + lv, lv === 0 ? D.LOWER : D.UPPER);
        return writeQ(t, 'trace', this.id);
      }
    },
    {
      id: 'traceWords', sec: 'writing', icon: '📝', name: 'Write words', n: 3,
      levels: ['Short words', 'Longer words'],
      make(lv) {
        const [word, emoji] = choose(this.id + lv, lv === 0 ? D.CVC : D.LONGER, x => x[0]);
        const again = LINES.writeWord(word);
        return { type: 'trace', key: word, glyphs: word.split(''), word, emoji, again, say: intro(this.id, again), after: LINES.word(word) };
      }
    }
  ];
  // writing a letter: trace it, copy it from a model, or write it from memory
  function writeQ(t, mode, gameId) {
    const T = String(t).toUpperCase();
    let again;
    if (mode === 'trace') again = LINES.traceLetter(T);
    else if (mode === 'copy') again = LINES.copyLetter(T);
    else again = t === T ? LINES.writeBig(T) : LINES.writeLittle(T);
    return { type: 'trace', mode, key: String(t), glyphs: [String(t)], again, say: intro(gameId, again) };
  }
  GAMES.push({
    id: 'buildSight', sec: 'words', icon: '💎', name: 'Build tricky words', hidden: true,
    levels: ['Just the letters', 'Extra letters'],
    make(lv) {
      const w = choose(this.id + lv, D.SIGHT.flat().filter(x => x.length > 1));
      const letters = w.split('');
      const again = LINES.buildSight(w);
      return { type: 'build', key: w, again, say: intro(this.id, again), answer: letters, tiles: shuffle(letters.concat(lv ? others(D.LOWER, 2, letters) : [])), after: LINES.word(w), letters: true };
    }
  });
  GAMES.splice(GAMES.findIndex(g => g.id === 'traceWords'), 0, {
    id: 'writeLetters', sec: 'writing', icon: '✍️', name: 'Write letters', n: 6,
    levels: ['Copy small letters', 'Small letters from memory', 'Copy capitals', 'Capitals from memory'],
    make(lv) {
      const t = choose(this.id + lv, lv >= 2 ? D.UPPER : D.LOWER);
      return writeQ(t, lv % 2 === 0 ? 'copy' : 'recall', this.id);
    }
  });
  const byId = Object.fromEntries(GAMES.map(g => [g.id, g]));
  const gstat = id => (store.games[id] = store.games[id] || { level: 0, rounds: [] });

  /* ---------- getting around ----------
     The journey map is home. The dock along the bottom of every main screen goes to the
     map, the prize room, Pip's home and free play, and its big button plays the next stop. */
  let run = { used: new Set(), i: 0 };
  let runId = 0;
  const alive = id => id === runId;
  let hub = 'path';
  function home() { if (hub === 'world') world(); else pathScreen(); }
  function pushNav() { try { history.pushState({ in: 1 }, ''); } catch (e) { /* ignore */ } }
  window.addEventListener('popstate', () => { closeSheets(); stopMic(); document.querySelectorAll('.partcard').forEach(p => p.remove()); home(); });
  const goHome = () => { if (history.state && history.state.in) history.back(); else home(); };
  // a screen one step away from home: back (or the back gesture) comes home again
  const away = fn => { if (history.state && history.state.in) history.replaceState({ in: 1 }, ''); else pushNav(); fn(); };
  const closeSheets = () => document.querySelectorAll('.sheet').forEach(s => s.remove());

  function dock(on) {
    const b = (id, icon, label) => `<button class="d-btn ${on === id ? 'on' : ''}" data-go="${id}" aria-label="${esc(label)}">${ic(icon)}<span>${esc(label)}</span></button>`;
    return `<nav class="dock">${b('path', 'map', 'Journey')}${b('room', 'trophy', 'Prizes')}<button class="d-play" data-go="play" aria-label="Play the next stop">${ic('play')}</button>${b('place', 'home', `${N()}'s home`)}${b('world', 'tree', 'All games')}</nav>`;
  }
  function wireDock(on) {
    $app.querySelectorAll('.dock [data-go]').forEach(b => b.onclick = () => {
      const go = b.dataset.go;
      if (go === on && go !== 'play') return;
      tap();
      if (go === 'play') { hub = 'path'; playNext(); }
      else if (go === 'path' || go === 'world') { hub = go; if (history.state && history.state.in) history.back(); else home(); }
      else if (go === 'room') away(() => prizeRoom());
      else if (go === 'place') away(() => place());
    });
  }

  /* ---------- free play: Pip's world ---------- */
  let awake = false;
  let sleepTimer = null;
  function world() {
    runId++;
    hush();
    hub = 'world';
    const id = runId;
    $app.innerHTML = `
      <div class="screen hub world-screen">
        ${ART.world(PAL.g(store.pal, awake ? 'idle' : 'sleep'), awake)}
        <header class="topbar"><h1 class="wordmark">My <b>A</b><b>B</b><b>C</b></h1><button class="gear" id="grown" aria-label="Grown-ups (hold)">${ic('gear')}</button></header>
        ${dock('world')}
      </div>`;
    const restSoon = () => {
      clearTimeout(sleepTimer);
      sleepTimer = setTimeout(() => { if (alive(id) && !document.querySelector('.sheet')) { awake = false; palState('sleep'); } }, 45000);
    };
    const wake = () => { awake = true; palState('idle'); restSoon(); };
    $app.querySelectorAll('.spot').forEach(s => s.onclick = () => { tap(); wake(); sectionSheet(SECTIONS.find(x => x.id === s.dataset.sec)); });
    $app.querySelector('#palspot').onclick = () => {
      if (!awake) { wake(); pipTune(); palState('happy', 1400); hello(); }
      else { tap(); away(() => place()); }
    };
    wireDock('world');
    holdForGrownups($app.querySelector('#grown'));
    if (awake) restSoon();
    if (updateReady) applyUpdate(); else autoUpdate();
  }

  function sectionSheet(sec) {
    const cards = GAMES.filter(g => g.sec === sec.id && !g.hidden).map(g => `<button class="card" data-game="${g.id}">
        <span class="card-icon ${/^[\w]+$/.test(g.icon) ? 'txt' : ''}">${g.icon}</span>
        <span class="card-name">${esc(g.name)}</span>
      </button>`).join('');
    const d = document.createElement('div');
    d.className = 'sheet';
    d.innerHTML = `<div class="sheet-box sec-${sec.id}"><h3>${esc(LINES.places[sec.id].replace('!', ''))}</h3><div class="cards">${cards}</div></div>`;
    d.onclick = e => {
      const b = e.target.closest('.card');
      if (b) { d.remove(); tap(); startGame(b.dataset.game); }
      else if (!e.target.closest('.sheet-box')) d.remove();
    };
    document.body.appendChild(d);
    say(LINES.places[sec.id]);
  }

  /* ---------- the journey ----------
     Events from js/curriculum.js: lessons that each teach one new letter or tricky word,
     game stops built from what she has learned (dustiest first), and a challenge gate at
     the end of each land. Everything learned becomes cards (js/cards.js) and a prize in
     her collection.
     Every lesson has the same four parts, the routine of a phonics lesson at school:
       warm up  a quick go at two things she learned before (whatever needs it most)
       meet     the new letter or word: see it, say it, see it in a word, watch it written, trace it
       play     pick it out from letters she knows, find the picture that starts with it
       use it   write it from memory, then read or build a word with it once she can */
  const CUR = CURRICULUM, EVENTS = CUR.EVENTS;
  const journey = () => (store.journey = Object.assign({ at: 0, done: {}, stars: {}, v: 2 }, store.journey || {}));
  const learned = () => (store.learned = store.learned || {});
  const isLearned = it => !!learned()[CUR.itemKey(it)];
  const eventLabel = ev => (ev.kind === 'intro' ? ev.item.v : ev.kind === 'gate' ? '★' : CUR.GAME_INFO[ev.game].icon);
  const knownItems = type => Object.keys(learned()).filter(k => k.startsWith(type + ':')).map(k => k.slice(type.length + 1));
  const sightLevel = w => Math.max(0, D.SIGHT.findIndex(set => set.includes(w)));
  const PARTS = {
    warm: { icon: 'sun', name: 'Warm up' },
    meet: { icon: 'sparkle', name: 'Meet' },
    play: { icon: 'star', name: 'Play' },
    use: { icon: 'pencil', name: 'Use it' }
  };
  const landOf = i => (EVENTS[i] ? EVENTS[i].section : 0);

  // which skills (cards) each kind of item has
  function skillsOf(it) {
    if (it.type === 'letter') return ['see', D.START[it.v] ? 'sound' : null, 'write'].filter(Boolean);
    if (it.type === 'sight') return ['see', it.v.length > 1 ? 'spell' : null].filter(Boolean);
    return ['read', 'spell'];
  }
  function learn(it, box = 0) {
    const k = CUR.itemKey(it);
    if (!learned()[k]) learned()[k] = Date.now();
    skillsOf(it).forEach(sk => CARDS.ensure(store, CARDS.key(it.type, it.v, sk), box));
  }

  // a question that practises one card
  function cardQuestion(k) {
    const [type, v, skill] = k.split(':');
    const lv = id => gstat(id).level;
    const Q = (id, l, force, extra) => Object.assign({ g: byId[id], lv: l, force, card: k }, extra);
    if (type === 'letter') {
      if (skill === 'see') return Q('findLetter', Math.max(1, Math.min(lv('findLetter'), 2)), v, { distract: knownItems('letter') });
      if (skill === 'sound') return Q('soundPic', Math.min(lv('soundPic'), 1), v);
      return Q('writeLetters', 1, v);
    }
    if (type === 'sight') {
      if (skill === 'see') return Q('sightWords', sightLevel(v), v, { distract: knownItems('sight') });
      return Q('buildSight', 0, v);
    }
    if (skill === 'read') return Q('readWord', Math.min(lv('readWord'), 1), v);
    return Q('buildWord', Math.min(lv('buildWord'), 1), v);
  }

  // the same word, ignoring a capital at the start of a sentence (but "I" is always I)
  const same = (w, v) => w === v || (v !== 'I' && w.toLowerCase() === v);

  // warm up: the cards that most need practice, quick kinds only, one per item
  function reviewItems(n, skip) {
    const quick = k => /^letter:.*:(see|sound)$|^sight:.*:see$|^word:.*:read$/.test(k) && CARDS.itemOf(k) !== skip;
    const keys = [];
    [k => !k.startsWith('word:'), k => k.startsWith('word:')].forEach(kind => keys.push(...CARDS.queue(store, 1, k => quick(k) && kind(k))));
    keys.push(...CARDS.queue(store, n - keys.length, k => quick(k) && !keys.includes(k)));
    return keys.slice(0, n).map(cardQuestion);
  }

  // a word she can now read with the new letter in it
  function wordWith(v) {
    const words = CUR.wordsFrom(knownItems('letter')).filter(w => w.includes(v));
    if (!words.length) return null;
    const fresh = words.filter(w => !isLearned({ type: 'word', v: w }));
    return one(fresh.length ? fresh : words);
  }

  // the steps of a lesson, each tagged with its part
  function lessonItems(it) {
    const v = it.v, k = sk => CARDS.key(it.type, v, sk), out = [];
    const add = (part, x) => out.push(Object.assign(x, { part }));
    const S = (step, extra) => Object.assign({ step, item: it, g: byId[{ letter: 'findLetter', sight: 'sightWords' }[it.type]] }, extra);
    reviewItems(2, CUR.itemKey(it)).forEach(q => add('warm', Object.assign(q, { distract: q.distract && q.distract.filter(x => x !== v) })));
    if (it.type === 'letter') {
      add('meet', S('show'));
      add('meet', S('sayit'));
      add('meet', S('word'));
      add('meet', { g: byId.traceLetters, lv: 0, force: v, demo: true });
      add('play', Object.assign(cardQuestion(k('see')), { lv: 1 }));
      if (D.START[v]) add('play', Object.assign(cardQuestion(k('sound')), { lv: 0 }));
      add('use', cardQuestion(k('write')));
      const w = wordWith(v);
      if (w) {
        learn({ type: 'word', v: w });
        add('use', cardQuestion(`word:${w}:${D.ORDER.indexOf(v) % 2 ? 'read' : 'spell'}`));
      }
    } else {
      add('meet', S('show'));
      add('meet', S('sayit'));
      if (D.SENTENCES.flat().some(x => x.split(' ').some(w => same(w, v)))) add('meet', S('sentence'));
      add('play', cardQuestion(k('see')));
      if (v.length > 1) add('play', cardQuestion(k('spell')));
      add('use', { g: byId.traceWords, lv: 0, make: () => ({ type: 'trace', mode: 'trace', key: v, glyphs: v.split(''), word: v, emoji: '💎', again: LINES.writeWord(v), say: LINES.writeWord(v), after: LINES.word(v) }) });
    }
    return out;
  }

  // a game stop: one kind of activity in two flavours, from what she has learned, dustiest first
  function gameItems(game) {
    const have = k => !!store.cards && !!store.cards[k];
    const pick = (filter, n) => {
      let keys = CARDS.queue(store, n, k => have(k) && filter(k));
      const unique = keys.length;
      if (!unique) return [];
      n = Math.min(n, unique * 2); // with only a few things learned, a shorter game rather than the same question over and over
      while (keys.length < n) keys = keys.concat(keys).slice(0, n);
      return keys.map(cardQuestion);
    };
    // the second flavour of a card's question, used for every other question
    const alt = (qs, fn) => qs.map((q, k) => (k % 2 ? Object.assign(q, fn(q)) : q));
    if (game === 'hunt') return alt(pick(k => /^letter:.*:see$/.test(k), 6), () => ({ g: byId.matchCase, lv: rnd(2) }));
    if (game === 'writing') return CARDS.queue(store, 3, k => have(k) && /^letter:.*:write$/.test(k)).flatMap(k => [{ g: byId.traceLetters, lv: 0, force: k.split(':')[1] }, cardQuestion(k)]);
    if (game === 'sounds') {
      const qs = pick(k => /^letter:.*:sound$/.test(k), 6);
      return knownItems('letter').filter(l => D.START[l]).length >= 3 ? alt(qs, () => ({ g: byId.firstSound, lv: 0 })) : qs;
    }
    if (game === 'sight') return alt(pick(k => /^sight:.*:see$/.test(k), 6), q => (q.card.split(':')[1].length > 1 ? { g: byId.buildSight, lv: 0, card: q.card.replace(/:see$/, ':spell') } : {}));
    // spelling and reading: words made only from her letters; new ones join the collection
    const words = CUR.wordsFrom(knownItems('letter')), skill = game === 'spelling' ? 'spell' : 'read';
    const fresh = shuffle(words.filter(w => !isLearned({ type: 'word', v: w }))).slice(0, 3);
    fresh.forEach(w => learn({ type: 'word', v: w }));
    const old = CARDS.queue(store, 6 - fresh.length, k => k.startsWith('word:') && k.endsWith(':' + skill) && !fresh.some(w => k === `word:${w}:${skill}`));
    const qs = shuffle(fresh.map(w => cardQuestion(`word:${w}:${skill}`)).concat(old.map(cardQuestion))).slice(0, 6);
    if (game === 'spelling' && qs.length) { // finish by writing one of the words
      const w = qs[qs.length - 1].card.split(':')[1], e = (D.CVC.find(x => x[0] === w) || [w, '✏️'])[1];
      qs.push({ g: byId.traceWords, lv: 0, make: () => ({ type: 'trace', mode: 'trace', key: w, glyphs: w.split(''), word: w, emoji: e, again: LINES.writeWord(w), say: LINES.writeWord(w), after: LINES.word(w) }) });
    }
    return qs;
  }

  // A challenge gate: everything from this land, mixed. Questions are dealt out by kind in
  // turn (find it, hear it, write it, big and little, what does it start with, spell it,
  // read it), so every kind comes up and the same game never comes twice running.
  // A gate is the one place "what does this start with?" fits: she knows several letters by
  // then, so the answer isn't given away.
  function gateItems(si) {
    const keys = EVENTS.filter(e => e.kind === 'intro' && e.section === si).map(e => CUR.itemKey(e.item));
    const words = new Set(CUR.wordsFrom(CUR.SECTIONS[si].letters.concat(...CUR.SECTIONS.slice(0, si).map(x => x.letters))));
    const mine = k => keys.includes(CARDS.itemOf(k)) || (k.startsWith('word:') && words.has(k.split(':')[1]));
    const cards = Object.keys(store.cards || {}).filter(mine);
    const kinds = {};
    const addKind = (name, filter, make) => { const ks = cards.filter(filter); if (ks.length) kinds[name] = { ks: shuffle(ks), make }; };
    addKind('findLetter', k => /^letter:.*:see$/.test(k), k => cardQuestion(k));
    addKind('bigLittle', k => /^letter:.*:see$/.test(k), k => Object.assign(cardQuestion(k), { g: byId.matchCase, lv: rnd(2) }));
    addKind('soundPic', k => /^letter:.*:sound$/.test(k), k => cardQuestion(k));
    addKind('firstSound', k => /^letter:.*:sound$/.test(k), k => Object.assign(cardQuestion(k), { g: byId.firstSound, lv: 0 }));
    addKind('writeLetter', k => /^letter:.*:write$/.test(k), k => cardQuestion(k));
    addKind('sight', k => /^sight:.*:see$/.test(k), k => cardQuestion(k));
    addKind('buildSight', k => /^sight:.*:spell$/.test(k), k => cardQuestion(k));
    addKind('spell', k => /^word:.*:spell$/.test(k), k => cardQuestion(k));
    addKind('read', k => /^word:.*:read$/.test(k), k => cardQuestion(k));
    // with letters met before but no word cards yet, still ask her to read a word she can sound out
    if (!kinds.read && words.size) kinds.readNew = { ks: shuffle([...words]), make: w => { learn({ type: 'word', v: w }); return cardQuestion(`word:${w}:read`); } };
    const order = shuffle(Object.keys(kinds)), out = [];
    while (out.length < 8 && order.some(n => kinds[n].ks.length)) {
      for (const n of order) {
        if (out.length >= 8 || !kinds[n].ks.length) continue;
        kinds[n].ks.sort((x, y) => (store.cards[y] ? CARDS.dust(store.cards[y]) : 0) - (store.cards[x] ? CARDS.dust(store.cards[x]) : 0));
        out.push(kinds[n].make(kinds[n].ks.shift()));
      }
    }
    // never the same game twice running
    for (let k = 1; k < out.length; k++) {
      if (out[k].g === out[k - 1].g) {
        const j = out.findIndex((x, m) => m > k && x.g !== out[k - 1].g && (!out[m + 1] || out[m + 1].g !== out[k].g));
        if (j > 0) [out[k], out[j]] = [out[j], out[k]];
      }
    }
    return out;
  }

  window.MYABC_DEBUG = { gate: si => gateItems(si).map(x => `${x.g.id}(${x.force})`), lesson: i => lessonItems(EVENTS[i].item).map(x => `${x.part}:${x.step || x.g.id}`), game: g => gameItems(g).map(x => x.g.id) }; // for the automated tests

  // the big play button: the next stop, or once the whole journey is done, polishing or a game
  function playNext() {
    const js = journey();
    if (!(js.at === EVENTS.length - 1 && js.done[js.at])) return startEvent(js.at);
    if (Object.keys(learned()).some(k => CARDS.itemDust(store, k) > 0)) return startPolish();
    startEvent(one(EVENTS.map((e, i) => i).filter(i => EVENTS[i].kind === 'game')));
  }

  function startEvent(i) {
    const ev = EVENTS[i];
    if (!ev) return;
    let items;
    if (ev.kind === 'intro') { learn(ev.item); items = lessonItems(ev.item); }
    else if (ev.kind === 'game') items = gameItems(ev.game);
    else items = gateItems(ev.section);
    if (!items.length) items = [cardQuestion(CARDS.key('letter', 's', 'see'))];
    save();
    clearTimeout(sleepTimer);
    awake = true;
    pushNav();
    run = { event: i, items, g: items[0].g, level: items[0].lv || 0, i: 0, n: items.length, first: 0, used: new Set(), id: ++runId, marks: [], cards: {}, land: ev.section };
    nextQ();
  }

  // polishing: the dustiest few prizes, with every dusty card of each, so they come out clean
  function startPolish() {
    const dusty = Object.keys(learned()).map(it => [it, CARDS.itemDust(store, it)]).filter(([, d]) => d > 0)
      .sort((a, b) => b[1] - a[1] || Math.random() - 0.5);
    if (!dusty.length) return say(LINES.allClean);
    const keys = [], before = {};
    for (const [it, d] of dusty) {
      const cs = CARDS.cardsOf(store, it).filter(([, c]) => CARDS.dust(c) > 0).map(([k]) => k);
      if (keys.length && keys.length + cs.length > 10) continue;
      keys.push(...cs); before[it] = d;
      if (keys.length >= 7) break;
    }
    pushNav();
    const items = shuffle(keys).map(cardQuestion);
    run = { polish: true, before, cleaned: new Set(), items, g: items[0].g, level: items[0].lv || 0, i: 0, n: items.length, first: 0, used: new Set(), id: ++runId, marks: [], cards: {}, land: landOf(journey().at) };
    nextQ();
  }

  /* ----- the card that opens each part of a lesson, a game or a challenge ----- */
  function partCard() {
    const it = run.items[run.i], ev = EVENTS[run.event];
    let icon, name, line, steps = '';
    if (it.part) {
      const parts = [...new Set(run.items.map(x => x.part))], at = parts.indexOf(it.part);
      ({ icon, name } = PARTS[it.part]);
      line = LINES.part[it.part];
      steps = `<div class="pc-steps">${parts.map((p, k) => `<i class="${k === at ? 'on' : k < at ? 'past' : ''}"></i>`).join('')}</div>`;
    } else if (ev.kind === 'gate') { icon = 'trophy'; name = 'Challenge'; line = LINES.gateStart; }
    else { icon = null; name = CUR.GAME_INFO[ev.game].name; line = LINES.gameStart[ev.game]; }
    const d = document.createElement('div');
    d.className = `partcard land-${run.land}`;
    d.innerHTML = `<div class="pc-box"><div class="pc-icon">${icon ? ic(icon) : `<span style="font-size:52px">${CUR.GAME_INFO[ev.game].icon}</span>`}</div><div class="pc-name">${esc(name)}</div>${steps}</div>`;
    document.body.appendChild(d);
    whoosh();
    const id = run.id;
    return new Promise(res => {
      let done = false;
      const close = () => { if (done) return; done = true; d.classList.add('out'); setTimeout(() => { d.remove(); res(alive(id)); }, 230); };
      d.onclick = () => { hush(); close(); };
      Promise.all([say(line), wait(1300)]).then(() => setTimeout(close, 250));
      setTimeout(close, 4200);
    });
  }

  /* ----- the steps of a lesson that aren't questions ----- */
  const T = v => v.toUpperCase();
  function renderStep(it) {
    const v = it.item.v, type = it.item.type;
    let body = '', line = [];
    if (it.step === 'show') {
      if (type === 'letter') { body = `<div class="intro-card"><div class="intro-big">${esc(T(v))}<span>${esc(v)}</span></div></div>`; line = [LINES.newLetter, LINES.thisIs(T(v)), sound(v)]; }
      else { body = `<div class="intro-card"><div class="intro-big word">${esc(v)}</div></div>`; line = [LINES.newWord, LINES.wordSays(v), LINES.tricky]; }
    } else if (it.step === 'word') {
      const [w, e] = CUR.LETTER_WORD[v];
      body = `<div class="intro-card"><div class="intro-pic">${e}</div><div class="intro-word">${[...w].map(c => `<b class="${c === v ? 'hl' : ''}">${esc(c)}</b>`).join('')}</div></div>`;
      line = [LINES.word(w), LINES.inWord(T(v), w)];
    } else if (it.step === 'sentence') {
      const sent = D.SENTENCES.flat().find(x => x.split(' ').some(w => same(w, v)));
      body = `<div class="intro-card"><div class="intro-sentence">${sent.split(' ').map(x => `<b class="${same(x, v) ? 'hl' : ''}">${esc(x)}</b>`).join(' ')}</div></div>`;
      line = [LINES.sentence(sent), LINES.inSentence(v)];
    } else if (it.step === 'sayit') {
      const shown = type === 'letter' ? `${esc(T(v))}<span>${esc(v)}</span>` : esc(v);
      body = `<div class="intro-card"><div class="intro-big ${type === 'letter' ? '' : 'word'}" style="font-size:min(24vw,120px)">${shown}</div>
        <button class="mic" id="mic" aria-label="Say it">${ic('mic')}</button><p class="mic-note" id="micnote"></p></div>`;
      line = [LINES.sayIt(type === 'letter' ? T(v) : v)];
    }
    shell('', `${body}<div class="step-foot"><button class="btn next-step" id="go" disabled aria-label="Next">${ic('next')}</button></div>`);
    const go = $app.querySelector('#go'), id = run.id, at = run.i;
    const here = () => alive(id) && run.i === at;
    let rec = null;
    const done = () => { if (!here()) return; if (rec && rec.state === 'recording') rec.stop(); run.marks[run.i] = true; run.first++; run.i++; save(); nextQ(); };
    go.onclick = () => { tap(); done(); };
    const sp = $app.querySelector('#speak');
    sp.onclick = () => say(line);
    const ready = () => { if (alive(id)) go.disabled = false; };
    if (it.step === 'sayit') {
      const mic = $app.querySelector('#mic'), note = $app.querySelector('#micnote');
      const canRec = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
      if (!canRec) { mic.innerHTML = ic('check'); mic.setAttribute('aria-label', 'I said it'); }
      mic.onclick = async () => {
        if (mic.classList.contains('live')) return;
        if (!canRec) { say(one(LINES.heard)); return ready(); }
        hush();
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
        catch (e) { mic.innerHTML = ic('check'); say(LINES.noMic); note.innerHTML = ''; return ready(); }
        if (!here()) { stream.getTracks().forEach(t => t.stop()); return; }
        const chunks = [];
        rec = new MediaRecorder(stream);
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = async () => {
          stream.getTracks().forEach(t => t.stop());
          mic.classList.remove('live');
          if (!here()) return;
          if (chunks.length) {
            const url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
            note.innerHTML = ic('speaker');
            await playUrl(url);
            URL.revokeObjectURL(url);
          }
          if (!here()) return;
          note.innerHTML = '';
          palState('happy', 1200);
          say(one(LINES.heard));
          ready();
        };
        mic.classList.add('live');
        rec.start();
        const r2 = rec;
        setTimeout(() => { if (r2.state === 'recording') r2.stop(); }, 2200);
      };
      say(line);
      setTimeout(ready, 6000); // she can always move on, even without saying it
    } else {
      say(line).then(ready);
      setTimeout(ready, 4000);
    }
  }

  /* ----- the journey map ----- */
  let hopFrom = null; // the stop she has just finished, so Pip can hop on to the next one
  let mapCache = null;
  function mapArt() {
    if (!mapCache) {
      const L = ART.mapLayout(EVENTS, CUR.SECTIONS.length);
      const scene = ART.mapScene({ W: L.W, H: L.H, lands: L.lands, pts: L.trail, names: CUR.SECTIONS.map(s => s.name) });
      const node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      node.innerHTML = scene.back + scene.trail + scene.front;
      mapCache = { L, node };
    }
    return mapCache;
  }
  const pipSpot = p => ({ x: p.x + (p.x > 200 ? -1 : 1) * (p.gate ? 98 : 58), y: p.y + (p.gate ? 14 : 30) });

  function pathScreen() {
    runId++;
    hush();
    hub = 'path';
    const id = runId, js = journey(), { L, node } = mapArt();
    const stops = EVENTS.map((ev, i) => {
      const p = L.pts[i], state = js.done[i] || i < js.at ? 'done' : i === js.at ? 'now' : 'later';
      const kind = ev.kind === 'gate' ? 'gate' : ev.kind === 'game' ? 'game' : ev.item.type === 'sight' ? 'sight' : 'letter';
      const label = ev.kind === 'intro' ? esc(ev.item.v) : ev.kind === 'game' ? CUR.GAME_INFO[ev.game].icon : '';
      const stars = js.stars[i] || 0;
      let extra = '';
      if (state === 'now') extra += kind === 'gate' ? '' : `<circle r="${kind === 'sight' ? 46 : 44}" class="halo"/>`;
      if (state === 'done' && ev.kind === 'game') extra += `<text y="54" class="stars">${'★'.repeat(stars)}<tspan class="off">${'★'.repeat(3 - stars)}</tspan></text>`;
      const badge = ev.kind === 'intro' && state !== 'later' ? `<text x="${kind === 'sight' ? Math.max(32, ev.item.v.length * 9.5 + 14) : 28}" y="-20" class="prize-badge">${CUR.prizeOf(ev.item).e}</text>` : '';
      return `<g class="stop ${state}" data-i="${i}" transform="translate(${p.x} ${p.y})">${extra}${ART.stopSvg(kind, state, label, ART.LANDS[p.si].accent)}${badge}</g>`;
    }).join('');
    const at = Math.min(js.at, EVENTS.length - 1), now = L.pts[at];
    const from = hopFrom != null && hopFrom < at && L.pts[hopFrom] ? hopFrom : null;
    hopFrom = null;
    const start = pipSpot(L.pts[from != null ? from : at]);
    const arrowY = now.y - (EVENTS[at].kind === 'gate' ? 120 : 64);
    $app.innerHTML = `
      <div class="screen hub map-screen">
        <div class="map-scroll" id="ps">
          <svg class="map" viewBox="0 0 ${L.W} ${L.H}">
            <g id="scenery"></g>${stops}
            <g class="stop-arrow" id="arrow" style="${from != null ? 'opacity:0' : ''}"><path d="M${now.x - 13} ${arrowY - 12} L${now.x + 13} ${arrowY - 12} L${now.x} ${arrowY + 4}Z" fill="#fff" stroke="#2A2742" stroke-width="3" stroke-linejoin="round"/></g>
            <g class="map-pip" id="ppal" transform="translate(${start.x} ${start.y})"><svg x="-42" y="-86" width="84" height="86" viewBox="${PAL.BOX}" overflow="visible">${PAL.g(store.pal, 'idle')}</svg></g>
          </svg>
        </div>
        <header class="topbar"><h1 class="wordmark">My <b>A</b><b>B</b><b>C</b></h1><button class="gear" id="grown" aria-label="Grown-ups (hold)">${ic('gear')}</button></header>
        ${dock('path')}
      </div>`;
    const sc = $app.querySelector('#ps'), svg = sc.querySelector('svg');
    svg.replaceChild(node, svg.querySelector('#scenery'));
    const scale = () => svg.getBoundingClientRect().width / L.W;
    const scrollTo = y => { sc.scrollTop = y * scale() - sc.clientHeight * 0.55; };
    scrollTo(start.y - 30);
    requestAnimationFrame(() => scrollTo(start.y - 30));
    sc.querySelectorAll('.stop').forEach(g => g.onclick = () => {
      const i = +g.dataset.i;
      if (i <= js.at || js.done[i]) { tap(); startEvent(i); }
      else { boop(); say(LINES.path.locked); }
    });
    $app.querySelector('#ppal').onclick = () => { pipTune(); palState('happy', 1300); hello(); };
    wireDock('path');
    holdForGrownups($app.querySelector('#grown'));
    if (from != null) hop(from, at, id).then(() => { if (alive(id) && updateReady) applyUpdate(); });
    else if (updateReady) applyUpdate(); else autoUpdate();
  }

  // Pip hops along the trail from the stop she just finished to the next one
  async function hop(from, to, id) {
    const { L } = mapArt(), pip = $app.querySelector('#ppal'), sc = $app.querySelector('#ps'), svg = sc.querySelector('svg');
    const P = i => L.trail[Math.max(0, Math.min(L.trail.length - 1, i))];
    const cr = (a, b, c, d, t) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
    // the trail has one extra point at the start, so stop i is trail point i + 1
    const along = (k, t) => { const p0 = P(k), p1 = P(k + 1), p2 = P(k + 2), p3 = P(k + 3); return { x: cr(p0.x, p1.x, p2.x, p3.x, t), y: cr(p0.y, p1.y, p2.y, p3.y, t) }; };
    const a = pipSpot(L.pts[from]), b = pipSpot(L.pts[to]);
    const steps = (to - from) * 3, dur = 380;
    await wait(500);
    for (let s = 0; s < steps; s++) {
      if (!alive(id)) return;
      hopTone(s % 4);
      const t0 = performance.now();
      await new Promise(res => {
        const frame = now => {
          if (!alive(id)) return res();
          const u = Math.min(1, (now - t0) / dur), g = (s + u) / steps;
          const seg = Math.min(to - 1, from + Math.floor(g * (to - from))), lt = g * (to - from) - (seg - from);
          const on = along(seg, Math.min(1, lt));
          // start and end beside the stops, walking on the trail in between
          const side = g < 0.15 ? 1 - g / 0.15 : g > 0.85 ? (g - 0.85) / 0.15 : 0;
          const end = g < 0.5 ? a : b, base = { x: on.x + (end.x - on.x) * side, y: on.y + 26 + (end.y - on.y - 26) * side };
          const lift = Math.sin(u * Math.PI) * 26;
          pip.setAttribute('transform', `translate(${base.x.toFixed(1)} ${(base.y - lift).toFixed(1)})`);
          sc.scrollTop += ((base.y * svg.getBoundingClientRect().width / L.W - sc.clientHeight * 0.55) - sc.scrollTop) * 0.12;
          if (u < 1) requestAnimationFrame(frame); else res();
        };
        requestAnimationFrame(frame);
      });
    }
    if (!alive(id)) return;
    pip.setAttribute('transform', `translate(${b.x} ${b.y})`);
    const p = L.pts[to];
    let burst = '';
    for (let k = 0; k < 8; k++) { const ang = k * 45 * Math.PI / 180; burst += `<path d="${ART.twinkle(p.x + Math.cos(ang) * 46, p.y + Math.sin(ang) * 46, 9)}" fill="${k % 2 ? '#FFD45C' : '#fff'}" style="animation-delay:${k * 30}ms"/>`; }
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'sparkle-burst');
    g.innerHTML = burst;
    svg.appendChild(g);
    setTimeout(() => g.remove(), 1100);
    const arrow = $app.querySelector('#arrow');
    if (arrow) arrow.style.opacity = 1;
    chime();
    palState('happy', 1400);
    say(LINES.path.next);
  }

  /* ----- the prize room ----- */
  const WEB = '<svg class="web" viewBox="0 0 34 34" aria-hidden="true"><path d="M34 0 L2 2 M34 0 L10 18 M34 0 L32 32 M8 2 Q14 8 22 8 Q26 12 33 10 M16 2 Q20 10 27 14 Q30 20 33 22" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/></svg>';
  function prizeRoom(cleaned) {
    runId++;
    hush();
    const id = runId;
    const tile = (it, have) => {
      const pz = CUR.prizeOf(it), k = CUR.itemKey(it);
      if (!have) return '<div class="ptile locked"><span class="pe">?</span></div>';
      const dst = cleaned && cleaned.has(k) ? (run.before[k] || 2) : CARDS.itemDust(store, k);
      return `<button class="ptile dust-${dst} ${cleaned && cleaned.has(k) ? 'to-clean' : ''}" data-k="${esc(k)}"><span class="pe">${pz.e}</span><b>${esc(pz.label)}</b>${WEB}</button>`;
    };
    const all = type => EVENTS.filter(e => e.kind === 'intro' && e.item.type === type).map(e => e.item);
    const group = (title, items) => {
      if (!items.length) return '';
      const rows = [];
      for (let k = 0; k < items.length; k += 4) rows.push(`<div class="room-grid">${items.slice(k, k + 4).map(it => tile(it, isLearned(it))).join('')}</div>`);
      return `<section class="shelves"><h3>${title}</h3>${rows.map(r => `<div class="shelf">${r}</div>`).join('')}</section>`;
    };
    const words = knownItems('word').map(v => ({ type: 'word', v }));
    const dusty = Object.keys(learned()).some(k => CARDS.itemDust(store, k) > 0), any = Object.keys(learned()).length > 0;
    $app.innerHTML = `
      <div class="screen hub room-screen">
        <div class="room-scroll" id="rs">
          <div class="room-head"><h2 class="hub-title">My prizes</h2>
            ${any ? `<button class="btn polish ${dusty ? '' : 'calm'}" id="polish">${ic(dusty ? 'sponge' : 'sparkle')}<span>${dusty ? 'Polish my prizes' : 'All shiny!'}</span></button>` : '<p class="room-note">Every stop on the journey puts a prize on these shelves.</p>'}</div>
          ${group('Letters', all('letter'))}
          ${group('Tricky words', all('sight'))}
          ${words.length ? group('Words I can spell', words) : ''}
        </div>
        ${dock('room')}
      </div>`;
    const pb = $app.querySelector('#polish');
    if (pb) pb.onclick = () => { tap(); startPolish(); };
    $app.querySelectorAll('.ptile[data-k]').forEach(b => b.onclick = () => {
      const [type, v] = b.dataset.k.split(':');
      b.classList.remove('wiggle-tile'); void b.offsetWidth; b.classList.add('wiggle-tile');
      const name = type === 'letter' ? LINES.letter(T(v)) : LINES.word(v);
      say(b.className.match(/dust-[123]/) ? [name, LINES.dusty] : name);
    });
    wireDock('room');
    if (cleaned && cleaned.size) {
      const tiles = [...$app.querySelectorAll('.ptile.to-clean')];
      if (tiles[0]) tiles[0].scrollIntoView({ block: 'center' });
      tiles.forEach((t, n) => setTimeout(() => {
        if (!alive(id)) return;
        t.className = t.className.replace(/dust-\d/, 'dust-0') + ' shine';
        tone([880 + n * 60, 1320 + n * 60], 0.07, 'sine', 0.1);
      }, 700 + n * 450));
      setTimeout(() => { if (alive(id)) { say(one(LINES.sparkly)); confetti(); } }, 800 + tiles.length * 450);
    } else if (!cleaned) say(dusty ? LINES.roomDusty : LINES.room);
  }

  function holdForGrownups(g) {
    let timer = null;
    g.onpointerdown = () => { timer = setTimeout(() => { timer = null; away(() => grownups()); }, 650); };
    g.onpointerup = g.onpointerleave = () => { if (timer) { clearTimeout(timer); timer = null; } };
    g.oncontextmenu = e => e.preventDefault();
  }

  /* ---------- Pip's home ----------
     Stickers live in a sticker book along the bottom: drag one up into the yard, drag it
     back down to put it away, or tidy everything up. Tap a sticker and it wiggles while
     Pip says its name; feed Pip the food ones. Pip can be moved around, and wears the hats,
     colours and backgrounds won along the journey. */
  const SCENE_LIST = ART.SCENES;
  function place() {
    runId++;
    hush();
    const p = store.pal;
    p.scenes = p.scenes || ['garden'];
    p.scene = p.scene || 'garden';
    p.pos = p.pos || { x: 0.5, y: 0.62 };
    store.stickers.forEach(st => { if (st.out === undefined) st.out = false; }); // older stickers start in the book
    let tab = 'book';
    $app.innerHTML = `
      <div class="screen hub place-screen">
        <div class="place-in">
          <div class="place-head"><span class="spacer" style="width:52px"></span><h2 class="hub-title">${esc(N())}'s home</h2><button class="round" id="tidy" aria-label="Tidy up">${ic('basket')}</button></div>
          <div class="yard" id="yard">
            <svg class="yard-bg" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">${ART.scene(p.scene)}</svg>
            <div class="yard-pal" id="yp" aria-label="${esc(N())}"></div>
          </div>
          <div class="tabs">
            <button data-t="book" class="on" aria-label="Stickers">${ic('book')}</button><button data-t="hats" aria-label="Hats">${ic('hat')}</button><button data-t="cols" aria-label="Colours">${ic('palette')}</button><button data-t="scenes" aria-label="Places">${ic('picture')}</button>
          </div>
          <div class="tray-row" id="tray"></div>
        </div>
        ${dock('place')}
      </div>`;
    const yard = $app.querySelector('#yard'), tray = $app.querySelector('#tray'), yp = $app.querySelector('#yp');
    const name = e => D.STICKER_NAMES[e] || 'sticker';
    const placeYP = () => { yp.style.left = p.pos.x * 100 + '%'; yp.style.top = p.pos.y * 100 + '%'; yp.innerHTML = PAL.svg(p, 'idle'); };
    const overPip = (cx, cy) => { const r = yp.getBoundingClientRect(); return cx > r.left && cx < r.right && cy > r.top && cy < r.bottom; };
    const overYard = (cx, cy) => { const r = yard.getBoundingClientRect(); return cx > r.left && cx < r.right && cy > r.top && cy < r.bottom; };
    const yardXY = (cx, cy) => { const r = yard.getBoundingClientRect(); return { x: clamp((cx - r.left) / r.width, 0.06, 0.94), y: clamp((cy - r.top) / r.height, 0.06, 0.94) }; };
    async function feed(st) {
      st.out = false; st.fresh = false; save();
      palState('eat', 900); chomp();
      await wait(450);
      palState('happy', 1200);
      say(one(D.YUM));
      drawYard(); drawTray();
    }

    function drawYard() {
      yard.querySelectorAll('.stk').forEach(el => el.remove());
      store.stickers.forEach(st => {
        if (!st.out) return;
        const el = document.createElement('span');
        el.className = 'stk'; el.textContent = st.e;
        el.style.left = st.x * 100 + '%'; el.style.top = st.y * 100 + '%';
        yard.appendChild(el);
        let down = null, moved = false;
        el.onpointerdown = e => { down = { x: e.clientX, y: e.clientY }; moved = false; try { el.setPointerCapture(e.pointerId); } catch (err) { /* ok */ } };
        el.onpointermove = e => {
          if (!down) return;
          if (!moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8) return;
          if (!moved) { moved = true; el.classList.add('drag'); tap(); }
          const r = yard.getBoundingClientRect();
          el.style.left = (e.clientX - r.left) / r.width * 100 + '%'; el.style.top = (e.clientY - r.top) / r.height * 100 + '%';
        };
        el.onpointerup = e => {
          if (!down) return;
          down = null; el.classList.remove('drag');
          if (!moved) { // a tap: wiggle and say its name
            el.classList.remove('wiggle'); void el.offsetWidth; el.classList.add('wiggle');
            tone([660, 880, 990], 0.08, 'triangle', 0.1);
            say(LINES.sticker(name(st.e)));
            return;
          }
          if (D.FOOD.includes(st.e) && overPip(e.clientX, e.clientY)) return feed(st);
          if (!overYard(e.clientX, e.clientY)) { st.out = false; save(); drawYard(); drawTray(); return; } // back in the book
          Object.assign(st, yardXY(e.clientX, e.clientY)); save();
        };
        el.onpointercancel = () => { down = null; el.classList.remove('drag'); drawYard(); };
      });
    }

    function drawTray() {
      $app.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
      if (tab === 'book') {
        const inBook = store.stickers.map((st, i) => [st, i]).filter(([st]) => !st.out);
        tray.innerHTML = inBook.length
          ? inBook.map(([st, i]) => `<div class="book-cell ${st.fresh ? 'fresh' : ''}" data-i="${i}"><span>${st.e}</span><small>${esc(name(st.e))}</small></div>`).join('')
          : `<p class="tray-note">${store.stickers.length ? 'All your stickers are out!' : 'Play on the journey to win stickers!'}</p>`;
        tray.querySelectorAll('.book-cell').forEach(cell => dragFromBook(cell, store.stickers[+cell.dataset.i]));
      } else if (tab === 'hats') {
        tray.innerHTML = `<button data-h="" class="${p.hat ? '' : 'on'}" aria-label="No hat">${ic('close')}</button>` +
          PAL.HATS.map(h => (p.hats.includes(h) ? `<button data-h="${h}" class="${p.hat === h ? 'on' : ''}">${h}</button>` : '<button class="locked" disabled>?</button>')).join('');
      } else if (tab === 'cols') {
        tray.innerHTML = Object.keys(PAL.COLORS).map(c => (p.colors.includes(c)
          ? `<button data-c="${c}" class="${p.color === c ? 'on' : ''}" aria-label="${c}"><i style="background:${PAL.COLORS[c].body}"></i></button>`
          : '<button class="locked" disabled>?</button>')).join('');
      } else {
        tray.innerHTML = SCENE_LIST.map(sc => (p.scenes.includes(sc)
          ? `<button data-s="${sc}" class="scene-btn ${p.scene === sc ? 'on' : ''}" aria-label="${sc}"><svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">${ART.scene(sc)}</svg></button>`
          : '<button class="locked" disabled>?</button>')).join('');
      }
    }

    // drag a sticker up out of the book (sideways still scrolls the book)
    function dragFromBook(cell, st) {
      let down = null, ghost = null;
      cell.onpointerdown = e => { down = { x: e.clientX, y: e.clientY, id: e.pointerId }; try { cell.setPointerCapture(e.pointerId); } catch (err) { /* ok */ } };
      cell.onpointermove = e => {
        if (!down) return;
        if (!ghost) {
          if (down.y - e.clientY < 12 || Math.abs(e.clientX - down.x) > down.y - e.clientY) return;
          ghost = document.createElement('span');
          ghost.className = 'stk drag ghost'; ghost.textContent = st.e;
          document.body.appendChild(ghost); tap();
        }
        ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      };
      const end = e => {
        if (!down) return;
        const wasDrag = !!ghost;
        down = null;
        if (ghost) { ghost.remove(); ghost = null; }
        if (!wasDrag) { say(LINES.sticker(name(st.e))); return; }
        if (D.FOOD.includes(st.e) && overPip(e.clientX, e.clientY)) return feed(st);
        if (overYard(e.clientX, e.clientY)) { Object.assign(st, yardXY(e.clientX, e.clientY), { out: true, fresh: false }); save(); drawYard(); drawTray(); }
      };
      cell.onpointerup = end;
      cell.onpointercancel = () => { down = null; if (ghost) { ghost.remove(); ghost = null; } };
    }

    // Pip: tap for a hello, drag to move
    let pdown = null, pmoved = false;
    yp.onpointerdown = e => { pdown = { x: e.clientX, y: e.clientY }; pmoved = false; try { yp.setPointerCapture(e.pointerId); } catch (err) { /* ok */ } };
    yp.onpointermove = e => {
      if (!pdown) return;
      if (!pmoved && Math.hypot(e.clientX - pdown.x, e.clientY - pdown.y) < 8) return;
      pmoved = true;
      Object.assign(p.pos, yardXY(e.clientX, e.clientY));
      yp.style.left = p.pos.x * 100 + '%'; yp.style.top = p.pos.y * 100 + '%';
    };
    yp.onpointerup = () => {
      if (!pdown) return;
      pdown = null;
      if (pmoved) save(); else { pipTune(); palState('happy', 1300); say(LINES.hello[0]); }
    };

    $app.querySelector('#tidy').onclick = () => { store.stickers.forEach(st => { st.out = false; }); save(); drawYard(); tab = 'book'; drawTray(); chime(); say(LINES.tidy); };
    $app.querySelector('.tabs').onclick = e => { const b = e.target.closest('button'); if (b) { tab = b.dataset.t; tap(); drawTray(); } };
    tray.onclick = e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.h !== undefined) p.hat = b.dataset.h || null;
      if (b.dataset.c) p.color = b.dataset.c;
      if (b.dataset.s) { p.scene = b.dataset.s; yard.querySelector('.yard-bg').innerHTML = ART.scene(p.scene); }
      save(); placeYP(); drawTray(); chime(); palState('happy', 1100);
    };
    wireDock('place');
    placeYP(); drawYard(); drawTray();
    // new stickers stop being "new" once she has seen the book
    setTimeout(() => { store.stickers.forEach(st => { st.fresh = false; }); save(); }, 4000);
    // after two minutes here, Pip suggests playing a game for a new prize
    const pid = runId;
    setTimeout(() => {
      if (!alive(pid) || !document.querySelector('.place-screen')) return;
      palState('happy', 1500);
      say(LINES.nudge);
      const b = document.createElement('button');
      b.className = 'btn nudge'; b.innerHTML = `${ic('play')}<span>Let's play!</span>`;
      b.onclick = () => { tap(); b.remove(); hub = 'path'; playNext(); };
      $app.querySelector('.place-screen').appendChild(b);
    }, 120000);
  }

  /* ---------- running a round ---------- */
  function startGame(id) {
    const g = byId[id];
    const st = gstat(id);
    st.level = Math.min(st.level, g.levels.length - 1);
    clearTimeout(sleepTimer);
    awake = true;
    pushNav();
    run = { g, level: st.level, i: 0, n: g.n || 8, first: 0, used: new Set(), id: ++runId, marks: [], cards: {} };
    nextQ();
  }

  // The frame around every question: close, progress, and which part of the lesson this is.
  // Within one round only the question changes, so Pip and the progress bar stay put.
  function shell(promptExtra, body) {
    const { g, level, i, n, marks } = run;
    const theme = run.items ? ART.LANDS[run.land || 0].name : g.sec;
    const cls = run.items ? `land-${run.land || 0}` : `sec-${g.sec}`;
    // the progress bar: one segment per part of a lesson
    const groups = [];
    for (let k = 0; k < n; k++) {
      const part = run.items && run.items[k] ? run.items[k].part || '' : '';
      if (!groups.length || groups[groups.length - 1].part !== part) groups.push({ part, ks: [] });
      groups[groups.length - 1].ks.push(k);
    }
    const track = groups.map(gr => `<div class="seg ${gr.ks.includes(i) ? 'cur' : ''}" style="--n:${gr.ks.length}">${gr.ks.map(k => `<i class="${k < i ? (marks[k] ? 'gold' : 'done') : k === i ? 'now' : ''}"></i>`).join('')}</div>`).join('');
    const it = run.items && run.items[i];
    let chip;
    if (run.polish) chip = `<span class="part-chip">${ic('sponge')}</span>`;
    else if (it && it.part) chip = `<span class="part-chip">${ic(PARTS[it.part].icon)}<span>${PARTS[it.part].name}</span></span>`;
    else if (run.items) { const ev = EVENTS[run.event]; chip = `<span class="part-chip">${ev.kind === 'gate' ? ic('trophy') : `<span style="font-size:22px">${CUR.GAME_INFO[ev.game].icon}</span>`}</span>`; }
    else chip = `<button class="lvl" id="lvl" aria-label="Change level">Level ${level + 1}</button>`;
    const cur = $app.querySelector(`.game[data-run="${run.id}"]`);
    if (cur) {
      cur.querySelector('.track').innerHTML = track;
      cur.querySelector('.chipslot').innerHTML = chip;
      cur.querySelector('.prompt-extra').innerHTML = promptExtra;
      const qa = cur.querySelector('.qa');
      const fresh = document.createElement('div');
      fresh.className = 'qa';
      fresh.innerHTML = body;
      qa.replaceWith(fresh);
    } else {
      $app.innerHTML = `
        <div class="screen game ${cls}" data-run="${run.id}">
          ${ART.backdrop(theme)}
          <div class="bar">
            <button class="round" id="x" aria-label="Stop">${ic('close')}</button>
            <div class="track">${track}</div>
            <span class="chipslot">${chip}</span>
          </div>
          <div class="prompt">${palBtn()}<span class="prompt-extra">${promptExtra}</span></div>
          <div class="qa">${body}</div>
        </div>`;
      $app.querySelector('#x').onclick = goHome;
    }
    const lvlBtn = $app.querySelector('#lvl');
    if (lvlBtn) lvlBtn.onclick = levelSheet;
  }

  function levelSheet() {
    const { g } = run;
    const d = document.createElement('div');
    d.className = 'sheet';
    d.innerHTML = `<div class="sheet-box sec-${g.sec}"><h3>${esc(g.name)}</h3>
      ${g.levels.map((l, i) => `<button data-l="${i}" class="opt ${i === run.level ? 'on' : ''}"><b>${i + 1}</b> ${esc(l)}</button>`).join('')}
      <button class="opt cancel">Close</button></div>`;
    d.onclick = e => {
      const b = e.target.closest('button');
      if (b && b.dataset.l !== undefined) {
        gstat(g.id).level = +b.dataset.l; save();
        d.remove();
        run = { g, level: +b.dataset.l, i: 0, n: g.n || 8, first: 0, used: new Set(), id: ++runId, marks: [], cards: {} };
        nextQ();
      } else if (!e.target.closest('.sheet-box') || b) d.remove();
    };
    document.body.appendChild(d);
  }

  function nextQ() {
    if (run.i >= run.n) return run.polish ? finishPolish() : run.items ? finishEvent() : finish();
    let it = null;
    if (run.items) {
      it = run.items[run.i];
      // a new part of a lesson (or the start of a game or challenge) opens with its card
      const prev = run.items[run.i - 1];
      if (!run.polish && !it.carded && (it.part ? !prev || prev.part !== it.part : run.i === 0)) {
        it.carded = true;
        if (!$app.querySelector(`.game[data-run="${run.id}"]`)) shell('', '');
        const id = run.id;
        return partCard().then(ok => { if (ok && alive(id)) nextQ(); });
      }
      run.g = it.g; run.level = it.lv || 0; run.force = it.force; run.distract = it.distract || null;
      window.MYABC_QN = (window.MYABC_QN || 0) + 1; // lets the automated tests see that the screen moved on
      if (it.step) { run.q = null; return renderStep(it); }
    }
    const q = it && it.make ? it.make() : run.g.make(run.level);
    if (it && it.card) q.card = it.card;
    if (it && it.demo) q.demo = true;
    window.MYABC_Q = q; window.MYABC_GAME = run.g.id; // lets the automated tests answer correctly
    if (!run.items) window.MYABC_QN = (window.MYABC_QN || 0) + 1;
    run.q = q;
    run.clean = true;
    ({ pick: renderPick, build: renderBuild, trace: renderTrace })[q.type](q);
    if (!q.demo) say(q.say);
  }

  // which card a free-play question practises, if she has learned that item
  function freeCard(q) {
    const g = run.g && run.g.id, v = q.key;
    const m = { findLetter: ['letter', 'see'], soundPic: ['letter', 'sound'], writeLetters: ['letter', 'write'], sightWords: ['sight', 'see'], buildSight: ['sight', 'spell'], readWord: ['word', 'read'], buildWord: ['word', 'spell'] }[g];
    if (!m || v == null) return null;
    if (g === 'writeLetters' && /[A-Z]/.test(v)) return null; // capitals aren't cards yet
    const k = CARDS.key(m[0], String(v).toLowerCase() === 'i' && m[0] === 'sight' ? 'I' : String(v).toLowerCase(), m[1]);
    return store.cards && store.cards[k] ? k : null;
  }
  // result: 'clean' (right first go), 'helped' (right after a wrong try or a peek), 'missed' (skipped)
  function gradeCard(q, result) {
    const k = q.card || freeCard(q);
    if (!k) return;
    CARDS.grade(store, k, result);
    if (run.polish && result !== 'missed' && CARDS.itemDust(store, CARDS.itemOf(k)) === 0) run.cleaned.add(CARDS.itemOf(k));
  }
  // polishing: each answer shows the prize being wiped clean
  function polishToast(k, ok) {
    const pz = CUR.prizeOf({ type: k.split(':')[0], v: k.split(':')[1] });
    const t = document.createElement('div');
    t.className = 'polish-toast ' + (ok ? 'clean' : '');
    t.innerHTML = `<span>${pz.e}</span><i>${ic(ok ? 'sparkle' : 'sponge')}</i>`;
    document.body.appendChild(t);
    if (ok) tone([1175, 1568], 0.06, 'sine', 0.08);
    setTimeout(() => t.remove(), 1300);
  }

  const praiseClips = () => Clips.ids().filter(k => k.startsWith('praise-'));
  function cheer(q) {
    if (q.after) return q.after;
    const mine = praiseClips();
    if (mine.length) return { clip: one(mine) };
    return one(q.feed ? D.YUM : D.PRAISE);
  }

  async function answered(q) {
    const id = run.id;
    const st = (store.items[run.g.id + run.level + '|' + q.key] = itemStat(run.g.id + run.level, q.key));
    st[0]++; if (!run.clean) st[1]++;
    if (q.type === 'trace' && q.glyphs.length === 1 && run.clean) {
      const w = (store.write = store.write || {});
      w[q.key] = Math.max(w[q.key] || 0, Math.min(2, ['trace', 'copy', 'recall'].indexOf(q.mode || 'trace') + 1));
    }
    gradeCard(q, run.clean ? 'clean' : 'helped');
    run.marks[run.i] = run.clean;
    if (run.clean) run.first++;
    save();
    chime();
    palState('happy', 1500);
    if (run.polish && q.card) polishToast(q.card, CARDS.itemDust(store, CARDS.itemOf(q.card)) === 0);
    await Promise.all([say(cheer(q)), wait(950)]);
    if (!alive(id)) return;
    run.i++;
    nextQ();
  }

  function wireCommon(q) {
    const sp = $app.querySelector('#speak');
    if (sp) sp.onclick = () => say(q.again || q.say);
    const stim = $app.querySelector('.stim');
    if (stim && q.stimSay) stim.onclick = () => { if (q.stimHelps) run.clean = false; say(q.stimSay); };
  }

  function renderPick(q) {
    shell('', `
      ${q.stim ? `<div class="stim ${q.stimSay ? 'tappable' : ''}">${q.stim}</div>` : '<div class="stim-gap"></div>'}
      <div class="choices cols-${q.cols} ${q.small ? 'small' : ''}">
        ${q.choices.map((c, i) => `<button class="choice" data-i="${i}">${c.html}</button>`).join('')}
      </div>`);
    wireCommon(q);
    let locked = false;
    $app.querySelectorAll('.choice').forEach(b => b.onclick = async () => {
      if (locked || b.disabled) return;
      const c = q.choices[+b.dataset.i];
      if (c.ok) {
        locked = true;
        const id = run.id;
        b.classList.add('yes');
        if (q.feed) {
          await wait(220);
          if (!alive(id)) return;
          palState('eat', 900);
          const food = b.firstElementChild;
          const flown = flyTo(food, $app.querySelector('#speak'));
          food.style.visibility = 'hidden';
          await flown;
          if (!alive(id)) return;
          chomp();
          await wait(380);
          if (!alive(id)) return;
        }
        answered(q);
      } else {
        run.clean = false;
        b.classList.add('nope'); b.disabled = true;
        boop();
        palState('think', 1200);
        if (c.say) say(c.say);
        else if (!q.oopsed) { q.oopsed = true; say(one(LINES.oops)); }
      }
    });
  }

  function renderBuild(q) {
    shell('', `
      ${q.stim ? `<div class="stim tappable">${q.stim}</div>` : '<div class="stim-gap"></div>'}
      <div class="slots ${q.letters ? 'letters' : 'wordsy'}">${q.answer.map(() => '<span class="slot"></span>').join('')}</div>
      <div class="tiles ${q.letters ? 'letters' : 'wordsy'}">${q.tiles.map((t, i) => `<button class="tile" data-i="${i}" style="animation-delay:${i * 0.05}s">${esc(t)}</button>`).join('')}</div>`);
    wireCommon(q);
    let pos = 0;
    const slots = $app.querySelectorAll('.slot');
    $app.querySelectorAll('.tile').forEach(b => b.onclick = () => {
      if (b.disabled || pos >= q.answer.length) return;
      const t = q.tiles[+b.dataset.i];
      if (t === q.answer[pos]) {
        slots[pos].textContent = t; slots[pos].classList.add('full');
        b.disabled = true; b.classList.add('used');
        pos++;
        if (pos === q.answer.length) answered(q);
        else { tap(); say(q.letters ? (sound(t) || LINES.letter(t.toUpperCase())) : LINES.word(t)); }
      } else {
        run.clean = false;
        boop();
        palState('think', 1000);
        if (!q.oopsed) { q.oopsed = true; say(one(LINES.oops)); }
        b.classList.remove('wob'); void b.offsetWidth; b.classList.add('wob');
      }
    });
  }

  /* ---------- tracing ---------- */
  const FONT = px => `700 ${px}px Andika, "Comic Sans MS", sans-serif`;
  function renderTrace(q) {
    const mode = q.mode || 'trace', free = mode !== 'trace';
    const S = Math.round(Math.min(window.innerWidth - 32, window.innerHeight * 0.5, 460));
    const extra = (q.word ? `<div class="trace-word"><span class="tw-pic">${q.emoji}</span>${q.glyphs.map(g => `<b>${esc(g)}</b>`).join('')}</div>` : '') + (mode === 'copy' ? `<div class="model">${esc(q.glyphs[0])}</div>` : '');
    shell(extra, `
      <div class="pad ${free ? 'blank' : ''}" style="width:${S}px;height:${S}px">
        <canvas id="guide"></canvas><canvas id="hint"></canvas><canvas id="ink"></canvas>
      </div>
      <div class="trace-btns">
        <button class="round big" id="clear" aria-label="Rub out">${ic('sponge')}</button>
        ${mode === 'recall' ? `<button class="round big" id="peek" aria-label="Peek">${ic('peek')}</button>` : ''}
        <button class="round big" id="skip" aria-label="Skip">${ic('skip')}</button>
      </div>`);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const guide = $app.querySelector('#guide'), hint = $app.querySelector('#hint'), ink = $app.querySelector('#ink');
    [guide, hint, ink].forEach(c => { c.width = c.height = S * dpr; c.style.width = c.style.height = S + 'px'; });
    const gc = guide.getContext('2d'), hc = hint.getContext('2d'), ic2 = ink.getContext('2d');
    gc.scale(dpr, dpr); hc.scale(dpr, dpr); ic2.scale(dpr, dpr);
    const M = 96; // small hidden canvases used to mark the tracing
    const mk = () => { const c = document.createElement('canvas'); c.width = c.height = M; return c.getContext('2d', { willReadFrequently: true }); };
    const maskC = mk(), tolC = mk(), inkC = mk();
    let gi = 0, glyphPx = null, tolPx = null, shape = null, nudged = false, busy = false, last = null, hintTimer = null, strokes = [], demoing = false;
    const id = run.id;
    const sp = $app.querySelector('#speak');
    if (sp) sp.onclick = () => (canDemo() && !busy ? demo() : say(q.again || q.say));

    function drawGlyph(ctx, size, ch, stroke) {
      const fs = size * 0.62;
      ctx.font = FONT(fs);
      ctx.textBaseline = 'alphabetic';
      const w = ctx.measureText(ch).width;
      const x = (size - w) / 2, y = size * 0.67;
      if (stroke) { ctx.lineWidth = stroke; ctx.lineJoin = 'round'; ctx.strokeText(ch, x, y); }
      ctx.fillText(ch, x, y);
    }
    // where a letter's strokes go on the pad (js/strokes.js has them in font units)
    function strokePath(ch) {
      const st = typeof STROKES !== 'undefined' && STROKES[ch];
      if (!st) return null;
      gc.font = FONT(S * 0.62);
      const fs = S * 0.62, x0 = (S - gc.measureText(ch).width) / 2, y0 = S * 0.67;
      return st.map(s => s.map(([u, v]) => ({ x: x0 + u * fs, y: y0 + v * fs })));
    }
    const canDemo = () => mode === 'trace' && q.glyphs.length === 1 && !!strokePath(q.glyphs[gi]);
    // the green dot where to start, and small numbered dots for any later strokes
    function startDots() {
      const sp2 = strokePath(q.glyphs[gi]);
      if (!sp2 || free) return;
      sp2.forEach((s, k) => {
        const p = s[0], r = k ? S * 0.028 : S * 0.04;
        gc.fillStyle = k ? 'rgba(38,176,114,.55)' : '#26B072';
        gc.beginPath(); gc.arc(p.x, p.y, r, 0, 7); gc.fill();
        if (sp2.length > 1) { gc.fillStyle = '#fff'; gc.font = `700 ${Math.round(r * 1.3)}px Andika, sans-serif`; gc.textAlign = 'center'; gc.textBaseline = 'middle'; gc.fillText(String(k + 1), p.x, p.y + 1); gc.textAlign = 'start'; gc.textBaseline = 'alphabetic'; }
      });
    }

    function setGlyph() {
      const ch = q.glyphs[gi];
      gc.clearRect(0, 0, S, S);
      ic2.clearRect(0, 0, S, S);
      inkC.clearRect(0, 0, M, M);
      hc.clearRect(0, 0, S, S);
      clearTimeout(hintTimer);
      nudged = false;
      const fs = S * 0.62;
      gc.font = FONT(fs);
      const xh = gc.measureText('x').actualBoundingBoxAscent || fs * 0.5;
      const base = S * 0.67;
      gc.lineWidth = 2;
      gc.strokeStyle = '#C9D2E6'; gc.setLineDash([]);
      gc.beginPath(); gc.moveTo(14, base); gc.lineTo(S - 14, base); gc.stroke();
      gc.strokeStyle = '#DCE2EE'; gc.setLineDash([8, 8]);
      gc.beginPath(); gc.moveTo(14, base - xh); gc.lineTo(S - 14, base - xh); gc.stroke();
      gc.setLineDash([]);
      gc.fillStyle = '#DCE3F2';
      if (!free) drawGlyph(gc, S, ch);
      startDots();
      strokes = [];
      maskC.clearRect(0, 0, M, M); tolC.clearRect(0, 0, M, M);
      maskC.fillStyle = tolC.fillStyle = tolC.strokeStyle = '#000';
      drawGlyph(maskC, M, ch);
      drawGlyph(tolC, M, ch, M * 0.2);
      glyphPx = maskC.getImageData(0, 0, M, M).data;
      tolPx = tolC.getImageData(0, 0, M, M).data;
      shape = TRACE.analyse(glyphPx, M);
      window.MYABC_TRACE = { M, S, glyphPx, shape, ch, mode };
      $app.querySelectorAll('.trace-word b').forEach((b, k) => { b.className = k < gi ? 'done' : k === gi ? 'now' : ''; });
    }

    // Watch me: Pip writes the letter stroke by stroke, then it's her turn
    async function demo() {
      const sp2 = strokePath(q.glyphs[gi]);
      if (!sp2 || demoing) return;
      demoing = busy = true;
      window.MYABC_DEMOING = true;
      $app.querySelector('.pad').classList.add('demo');
      const drawn = [];
      clearTimeout(hintTimer);
      ic2.clearRect(0, 0, S, S); inkC.clearRect(0, 0, M, M); strokes = [];
      say(LINES.watchMe);
      await wait(700);
      const col = getComputedStyle($app.querySelector('.game')).getPropertyValue('--c').trim() || '#5B7CFA';
      for (const s of sp2) {
        let len = 0;
        for (let k = 1; k < s.length; k++) len += Math.hypot(s[k].x - s[k - 1].x, s[k].y - s[k - 1].y);
        const dur = 350 + len * 2.6;
        const t0 = performance.now();
        await new Promise(res => {
          const frame = now => {
            if (!alive(id)) return res();
            const u = Math.min(1, (now - t0) / dur), want = u * len;
            hc.clearRect(0, 0, S, S);
            // everything written so far, plus a pencil dot
            hc.strokeStyle = col; hc.lineWidth = S * 0.075; hc.lineCap = hc.lineJoin = 'round';
            drawn.forEach(d => { hc.beginPath(); hc.moveTo(d[0].x, d[0].y); d.forEach(p => hc.lineTo(p.x, p.y)); hc.stroke(); });
            let acc = 0, tip = s[0];
            hc.beginPath(); hc.moveTo(s[0].x, s[0].y);
            for (let k = 1; k < s.length; k++) {
              const sl = Math.hypot(s[k].x - s[k - 1].x, s[k].y - s[k - 1].y);
              if (acc + sl >= want) { const f = sl ? (want - acc) / sl : 0; tip = { x: s[k - 1].x + (s[k].x - s[k - 1].x) * f, y: s[k - 1].y + (s[k].y - s[k - 1].y) * f }; hc.lineTo(tip.x, tip.y); break; }
              acc += sl; tip = s[k]; hc.lineTo(s[k].x, s[k].y);
            }
            hc.stroke();
            hc.fillStyle = '#2A2742'; hc.beginPath(); hc.arc(tip.x, tip.y, S * 0.03, 0, 7); hc.fill();
            if (u < 1) requestAnimationFrame(frame); else { drawn.push(s); res(); }
          };
          requestAnimationFrame(frame);
        });
        if (!alive(id)) return;
        await wait(220);
      }
      await wait(500);
      if (!alive(id)) return;
      hc.clearRect(0, 0, S, S);
      demoing = busy = false;
      window.MYABC_DEMOING = false;
      $app.querySelector('.pad').classList.remove('demo');
      say(LINES.yourTurn);
    }

    function seg(a, b) {
      ic2.strokeStyle = '#3B3A6B'; ic2.lineCap = ic2.lineJoin = 'round'; ic2.lineWidth = S * 0.085;
      ic2.beginPath(); ic2.moveTo(a.x, a.y); ic2.lineTo(b.x, b.y); ic2.stroke();
      const k = M / S;
      inkC.strokeStyle = '#000'; inkC.lineCap = inkC.lineJoin = 'round'; inkC.lineWidth = 2; // the path of her finger
      inkC.beginPath(); inkC.moveTo(a.x * k, a.y * k); inkC.lineTo(b.x * k, b.y * k); inkC.stroke();
    }
    function dot(p) { // a tap leaves a dot, so i and j can be finished
      const k = M / S;
      ic2.fillStyle = '#3B3A6B';
      ic2.beginPath(); ic2.arc(p.x, p.y, S * 0.0425, 0, 7); ic2.fill();
      inkC.fillStyle = '#000';
      inkC.beginPath(); inkC.arc(p.x * k, p.y * k, 1.2, 0, 7); inkC.fill();
    }

    // The parts still to trace glow, once she has made a good start.
    function showHint(r) {
      hc.clearRect(0, 0, S, S);
      const k = S / M;
      hc.fillStyle = 'rgba(163, 92, 240, .55)';
      r.unreached.forEach(p => { hc.beginPath(); hc.arc((p.x + 0.5) * k, (p.y + 0.5) * k, S * 0.055, 0, 7); hc.fill(); });
    }

    // writing without a guide: the letter shows faintly if she pauses without getting it
    function ghost(ms) {
      hc.clearRect(0, 0, S, S);
      hc.fillStyle = 'rgba(163, 92, 240, .3)';
      drawGlyph(hc, S, q.glyphs[gi]);
      run.clean = false;
      if (ms) setTimeout(() => { if (alive(id) && !busy) hc.clearRect(0, 0, S, S); }, ms);
    }
    const rivals = ch => (ch === ch.toUpperCase() ? D.UPPER : D.LOWER);
    function checkFree() {
      const ch = q.glyphs[gi];
      const r = TRACE.written(strokes, ch, M, drawGlyph, rivals(ch));
      window.MYABC_LAST = r;
      if (r.pass) return true;
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => {
        if (!alive(id) || busy || last || !strokes.length) return;
        ghost();
        if (!nudged) { nudged = true; say(LINES.lookAgain); }
      }, 3000);
      return false;
    }

    function check() {
      if (free) return checkFree();
      const r = TRACE.judge(shape, inkC.getImageData(0, 0, M, M).data, tolPx);
      // a scribble over the whole pad can touch every part of a wide letter: not more than 3x its length in ink
      let len = 0;
      for (const st of strokes) for (let k = 1; k < st.length; k++) len += Math.hypot(st[k].x - st[k - 1].x, st[k].y - st[k - 1].y);
      if (r.pass && (len > 3 * Math.max(shape.len, 20) || TRACE.scribbly(strokes))) r.pass = false;
      window.MYABC_LAST = Object.assign({ ink: len, line: shape.len, scribbly: TRACE.scribbly(strokes) }, r);
      if (r.pass) { hc.clearRect(0, 0, S, S); return true; }
      // Only hint once she has stopped drawing for a moment, not between strokes.
      clearTimeout(hintTimer);
      if (r.strayOk && r.progress >= 0.5) {
        hintTimer = setTimeout(() => {
          if (!alive(id) || busy || last) return;
          showHint(r);
          if (!nudged && r.missing.length) { nudged = true; say(LINES.nearly); }
        }, 2000);
      }
      return false;
    }

    async function passed() {
      busy = true;
      $app.querySelector('.pad').classList.add('yes');
      if (gi < q.glyphs.length - 1) {
        chime();
        palState('happy', 700);
        await wait(600);
        if (!alive(id)) return;
        gi++; busy = false;
        $app.querySelector('.pad').classList.remove('yes');
        setGlyph();
      } else {
        answered(q);
      }
    }

    const pt = e => { const r = ink.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    ink.onpointerdown = e => {
      if (busy) return;
      clearTimeout(hintTimer);
      e.preventDefault();
      try { ink.setPointerCapture(e.pointerId); } catch (err) { /* ok */ }
      last = pt(e); dot(last);
      strokes.push([{ x: last.x * M / S, y: last.y * M / S }]);
    };
    ink.onpointermove = e => {
      if (!last || busy) return;
      const p = pt(e); seg(last, p); last = p;
      strokes[strokes.length - 1].push({ x: p.x * M / S, y: p.y * M / S });
    };
    ink.onpointerup = ink.onpointercancel = () => {
      if (!last) return;
      last = null;
      if (!busy && check()) passed();
    };
    $app.querySelector('#clear').onclick = () => { if (!busy) { clearTimeout(hintTimer); strokes = []; ic2.clearRect(0, 0, S, S); inkC.clearRect(0, 0, M, M); hc.clearRect(0, 0, S, S); } };
    const peek = $app.querySelector('#peek');
    if (peek) peek.onclick = () => { if (!busy) { tap(); ghost(2000); } };
    $app.querySelector('#skip').onclick = () => {
      if (busy) return;
      run.clean = false;
      if (gi < q.glyphs.length - 1) { gi++; setGlyph(); }
      else {
        busy = true; run.marks[run.i] = false;
        const s = (store.items[run.g.id + run.level + '|' + q.key] = itemStat(run.g.id + run.level, q.key));
        s[0]++; s[1]++;
        const next = () => { save(); if (alive(id)) { run.i++; nextQ(); } };
        if (!strokes.length) { gradeCard(q, 'missed'); return next(); } // didn't try: stays dusty
        // she had a go: show her the letter, and count it as done with help (it comes back sooner)
        gradeCard(q, 'helped');
        hc.clearRect(0, 0, S, S);
        hc.fillStyle = 'rgba(38, 176, 114, .45)';
        drawGlyph(hc, S, q.glyphs[gi]);
        palState('happy', 1400);
        Promise.all([say(LINES.showMe), wait(1800)]).then(next);
      }
    };

    const ready = document.fonts && document.fonts.load ? document.fonts.load(FONT(40), 'abc') : Promise.resolve();
    ready.catch(() => {}).then(() => {
      if (!alive(id)) return;
      setGlyph();
      if (q.demo && canDemo()) demo();
      else if (q.demo) say(q.say);
    });
  }

  /* ---------- end of a round ---------- */
  function nextReward() {
    const p = store.pal;
    const n = store.stickers.length + p.hats.length + p.colors.length - 1; // rewards so far
    const hatsLeft = PAL.HATS.filter(h => !p.hats.includes(h));
    const colsLeft = Object.keys(PAL.COLORS).filter(c => !p.colors.includes(c));
    if (n % 5 === 1 && hatsLeft.length) { const h = hatsLeft[0]; p.hats.push(h); p.hat = h; return { type: 'hat', label: `A new hat for ${N()}!`, line: LINES.reward.hat }; }
    if (n % 5 === 3 && colsLeft.length) { const c = colsLeft[0]; p.colors.push(c); return { type: 'color', c, label: `A new colour for ${N()}!`, line: LINES.reward.color }; }
    return stickerReward();
  }
  const starsRow = stars => `<div class="stars">${[0, 1, 2].map(i => `<span class="${i < stars ? 'on' : ''}" style="animation-delay:${0.3 + i * 0.18}s">${ic('star')}</span>`).join('')}</div>`;
  const prizeArt = r => (r.type === 'sticker' ? `<div class="prize">${r.e}</div>` : r.type === 'scene' ? `<div class="scene-prize"><svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice">${ART.scene(r.sc)}</svg></div>` : '');

  function finish() {
    const { g, level, first, n } = run;
    const st = gstat(g.id);
    st.rounds.push({ l: level, s: first, n, d: new Date().toISOString().slice(0, 10) });
    if (st.rounds.length > 30) st.rounds.shift();
    const pct = first / n;
    let note = '';
    const prev = st.rounds[st.rounds.length - 2];
    if (pct >= 0.85 && prev && prev.l === level && prev.s / prev.n >= 0.85 && level < g.levels.length - 1) {
      st.level = level + 1; note = `Two great rounds: moving up to level ${st.level + 1}`;
    } else if (pct <= 0.35 && level > 0) {
      st.level = level - 1; note = `Dropping back to level ${st.level + 1} for a while`;
    }
    const r = nextReward();
    save();
    const stars = pct >= 0.85 ? 3 : pct >= 0.5 ? 2 : 1;
    runId++;
    const look = r.type === 'color' ? Object.assign({}, store.pal, { color: r.c }) : store.pal;
    $app.innerHTML = `
      <div class="screen end sec-${g.sec}">
        ${ART.backdrop(g.sec)}${ART.burst()}
        ${starsRow(stars)}
        <div class="prize-row"><div class="end-pal">${PAL.svg(look, 'happy')}</div>${prizeArt(r)}</div>
        <p class="prize-label">${esc(r.label)}</p>
        <div class="end-btns">
          <button class="btn" id="again">${ic('again')}<span>Again</span></button>
          <button class="btn alt" id="homeb" aria-label="All games">${ic('tree')}</button>
          <button class="btn alt" id="toplace" aria-label="${esc(N())}'s home">${ic('home')}</button>
        </div>
        <p class="note">${first} of ${n} first go${note ? '. ' + esc(note) : ''}</p>
      </div>`;
    fanfare();
    confetti();
    say([Clips.has('finish') ? { clip: 'finish' } : LINES.finished, r.line]);
    $app.querySelector('#again').onclick = () => { history.replaceState(null, ''); startGame(g.id); };
    $app.querySelector('#homeb').onclick = goHome;
    $app.querySelector('#toplace').onclick = () => { history.replaceState({ in: 1 }, ''); place(); };
  }

  function milestoneReward(k) {
    const p = store.pal;
    p.scenes = p.scenes || ['garden'];
    const kinds = ['hat', 'color', 'scene'];
    for (let t = 0; t < 3; t++) {
      const kind = kinds[(k + t) % 3];
      if (kind === 'hat') { const h = PAL.HATS.find(x => !p.hats.includes(x)); if (h) { p.hats.push(h); p.hat = h; return { type: 'hat', label: `A new hat for ${N()}!`, line: LINES.reward.hat }; } }
      if (kind === 'color') { const c = Object.keys(PAL.COLORS).find(x => !p.colors.includes(x)); if (c) { p.colors.push(c); return { type: 'color', c, label: `A new colour for ${N()}!`, line: LINES.reward.color }; } }
      if (kind === 'scene') { const sc = SCENE_LIST.find(x => !p.scenes.includes(x)); if (sc) { p.scenes.push(sc); p.scene = sc; return { type: 'scene', sc, label: 'A new place for my home!', line: LINES.reward.scene }; } }
    }
    return null;
  }
  function stickerReward() {
    const have = store.stickers.map(s => s.e);
    const fresh = D.STICKERS.filter(s => !have.includes(s));
    const e = one(fresh.length ? fresh : D.STICKERS);
    store.stickers.push(Object.assign({ e, out: false, fresh: true }, freeSpot()));
    return { type: 'sticker', e, label: 'A new sticker!', line: LINES.reward.sticker };
  }

  function finishEvent() {
    const i = run.event, ev = EVENTS[i], js = journey();
    const graded = run.items.filter(x => !x.step).length || 1;
    const firstGo = run.marks.filter((m, k) => m && !run.items[k].step).length;
    const pct = firstGo / graded, stars = pct >= 0.85 ? 3 : pct >= 0.5 ? 2 : 1;
    const firstTime = !js.done[i];
    const wasAt = js.at;
    js.done[i] = true;
    js.stars[i] = Math.max(js.stars[i] || 0, stars);
    if (i === js.at) while (js.done[js.at] && js.at < EVENTS.length - 1) js.at++; // past anything already done
    if (js.at !== wasAt) hopFrom = i;
    let r, title = '', extra = '';
    if (ev.kind === 'intro') {
      const pz = CUR.prizeOf(ev.item);
      r = { type: 'collect', e: pz.e, label: 'A new prize!', line: LINES.newPrize };
      extra = `<div class="prize collect">${pz.e}<b>${esc(pz.label)}</b></div>`;
    } else if (ev.kind === 'gate') {
      const sec = CUR.SECTIONS[ev.section];
      title = `<h2 class="end-title">${esc(sec.name)} done!</h2>`;
      r = (firstTime && milestoneReward(ev.section)) || stickerReward();
      r.line = [LINES.gatePass, r.line];
    } else r = stickerReward();
    save();
    runId++;
    const look = r.type === 'color' ? Object.assign({}, store.pal, { color: r.c }) : store.pal;
    $app.innerHTML = `
      <div class="screen end land-${ev.section}">
        ${ART.backdrop(ART.LANDS[ev.section].name)}${ART.burst(ev.kind === 'gate' ? '#FFD45C' : '#FFE9A6')}
        ${title}
        ${ev.kind === 'intro' ? '' : starsRow(stars)}
        <div class="prize-row"><div class="end-pal">${PAL.svg(look, 'happy')}</div>${extra || prizeArt(r)}</div>
        <p class="prize-label">${esc(r.label)}</p>
        <div class="end-btns">
          <button class="btn" id="next" aria-label="On to the map">${ic('map')}<span>Next</span></button>
          <button class="btn alt" id="toroom" aria-label="My prizes">${ic('trophy')}</button>
        </div>
      </div>`;
    fanfare();
    confetti();
    if (ev.kind === 'gate') setTimeout(confetti, 900);
    say([LINES.finished].concat(r.line));
    $app.querySelector('#next').onclick = () => { tap(); hub = 'path'; goHome(); };
    $app.querySelector('#toroom').onclick = () => { tap(); history.replaceState({ in: 1 }, ''); prizeRoom(); };
  }

  function finishPolish() {
    save();
    history.replaceState({ in: 1 }, '');
    prizeRoom(run.cleaned);
  }

  /* ---------- updates ----------
     The app is a page that can stay open for days, so it checks GitHub itself:
     on launch, whenever it comes back to the front, and from the grown-ups page.
     It fingerprints its own files; if they changed, it reloads at the next quiet moment. */
  const APP_FILES = ['index.html', 'css/style.css', 'js/data.js', 'js/pal.js', 'js/art.js', 'js/strokes.js', 'js/lines.js', 'js/trace.js', 'js/cards.js', 'js/curriculum.js', 'js/app.js', 'sw.js', 'audio/index.json'];
  let loadedPrint = null, updateReady = false, lastCheck = 0;
  async function fingerprint() {
    let h = 5381;
    for (const f of APP_FILES) {
      const r = await fetch(f + '?_=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('offline');
      const t = await r.text();
      for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(36);
  }
  // Returns 'same', 'new' or 'offline'.
  async function checkUpdate(force) {
    if (!force && Date.now() - lastCheck < 60 * 1000) return updateReady ? 'new' : 'same';
    lastCheck = Date.now();
    try {
      const now = await fingerprint();
      if (loadedPrint === null) { loadedPrint = now; return 'same'; }
      if (now === loadedPrint) return 'same';
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update().catch(() => {});
      }
      updateReady = true;
      return 'new';
    } catch (e) { lastCheck = 0; return 'offline'; }
  }
  function applyUpdate() {
    // one reload per new version, so a hiccup can never cause a reload loop
    try { if (sessionStorage.getItem('myabc.reloads') >= 3) return; sessionStorage.setItem('myabc.reloads', (+sessionStorage.getItem('myabc.reloads') || 0) + 1); } catch (e) { /* ok */ }
    location.reload();
  }
  const quiet = () => !!document.querySelector('.world-screen, .map-screen') && !document.querySelector('.sheet, .partcard');
  async function autoUpdate() {
    if (await checkUpdate(false) === 'new' && quiet()) applyUpdate();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoUpdate(); });

  /* ---------- grown-ups ---------- */
  function tricky(id) {
    return Object.entries(store.items)
      .filter(([k, v]) => k.split('|')[0].replace(/\d$/, '') === id && v[1] > 0)
      .sort((a, b) => b[1][1] / b[1][0] - a[1][1] / a[1][0] || b[1][1] - a[1][1])
      .slice(0, 6).map(([k]) => k.split('|')[1]);
  }
  const stopName = ev => (ev.kind === 'intro' ? `lesson: ${ev.item.v}` : ev.kind === 'gate' ? 'challenge' : `game: ${CUR.GAME_INFO[ev.game].name.toLowerCase()}`);
  function summaryText() {
    const js = journey(), ev = EVENTS[js.at];
    const lines = [`My ABC progress, ${new Date().toISOString().slice(0, 10)}`,
      `Journey: stop ${js.at + 1} of ${EVENTS.length} (${CUR.SECTIONS[ev.section].name}, ${stopName(ev)}).`,
      `Collection: ${Object.keys(learned()).map(k => k.split(':')[1]).join(' ') || 'nothing yet'}.`,
      `Dusty: ${dustyList().join(' ') || 'nothing'}.`];
    GAMES.forEach(g => {
      const st = gstat(g.id);
      if (!st.rounds.length) { lines.push(`${g.name}: not played yet`); return; }
      const recent = st.rounds.slice(-5).map(r => `L${r.l + 1} ${r.s}/${r.n}`).join(', ');
      const t = tricky(g.id);
      lines.push(`${g.name}: now level ${st.level + 1}/${g.levels.length}, ${st.rounds.length} rounds. Recent: ${recent}.${t.length ? ' Tricky: ' + t.join(', ') + '.' : ''}`);
    });
    return lines.join('\n');
  }

  const dustyList = () => Object.keys(learned()).filter(k => CARDS.itemDust(store, k) >= 2).map(k => k.split(':')[1]);

  function grownups() {
    runId++;
    hush();
    const rows = SECTIONS.map(sec => `<h3 class="g-sec sec-${sec.id}">${sec.name}</h3>` + GAMES.filter(g => g.sec === sec.id && !g.hidden).map(g => {
      const st = gstat(g.id);
      const recent = st.rounds.slice(-5).map(r => `${r.s}/${r.n}`).join(', ') || 'not played yet';
      const t = tricky(g.id);
      return `<div class="g-row">
        <div class="g-head"><b>${esc(g.name)}</b><span>${st.rounds.length} rounds</span></div>
        <div class="g-levels">${g.levels.map((l, i) => `<button data-g="${g.id}" data-l="${i}" class="${i === st.level ? 'on' : ''}">${i + 1}. ${esc(l)}</button>`).join('')}</div>
        <div class="g-meta">First-go scores: ${recent}${t.length ? `<br>Tricky: ${esc(t.join(', '))}` : ''}</div>
      </div>`;
    }).join('')).join('');
    const js = journey(), ev = EVENTS[js.at];
    $app.innerHTML = `
      <div class="screen grown">
        <div class="bar"><button class="round" id="x" aria-label="Back">${ic('back')}</button><h2>Grown-ups</h2><span class="spacer"></span></div>
        <p class="g-intro">Each lesson has four parts: a warm-up with two things she learned before, meeting the new letter or word (see it, say it, see it in a word, watch it written, trace it), playing with it, and using it (writing it from memory, then reading or building a word with it once she can). Game stops and challenges in between mix in everything she has learned, dustiest first.</p>
        <div class="g-set">
          <label class="g-name">Friend's name <input id="pname" maxlength="12" value="${esc(N())}" autocomplete="off"></label>
          <button id="voice">Record your voice (${Clips.ids().length} saved)</button>
          <button id="rate">Voice speed: <b>${store.settings.rate < 0.8 ? 'slow' : store.settings.rate < 0.95 ? 'gentle' : 'normal'}</b></button>
          <button id="sfx">Sounds: <b>${store.settings.sfx ? 'on' : 'off'}</b></button>
          <button id="copy">Copy progress summary</button>
        </div>
        <h3 class="g-sec">Journey</h3>
        <div class="g-row">
          <div class="g-head"><b>${esc(CUR.SECTIONS[ev.section].name)}, ${esc(stopName(ev))}</b><span>stop ${js.at + 1} of ${EVENTS.length}</span></div>
          <div class="g-jour"><button id="pback">Back one stop</button><button id="pfwd">Skip ahead one stop</button></div>
          <div class="g-meta">Collected: ${Object.keys(learned()).length} prizes<br>Dusty now: ${esc(dustyList().join(' ') || 'nothing')}</div>
          <button id="update">Check for updates${loadedPrint ? ` <span class="ver">(version ${loadedPrint})</span>` : ''}</button>
        </div>
        <p class="g-intro">Free play: each game picks its own level. Two strong rounds in a row moves up, a hard round moves back. Tap a level to set it yourself. Scores count answers that were right first go.</p>
        ${rows}
        <button id="reset" class="danger">Reset all progress</button>
        <p class="g-intro">${Voice.ready ? `Pip's voice: built-in recordings (${Object.keys(Voice.clips).length} lines), so no phone voice is needed.` : (hasSpeech ? "Pip's voice: recordings not loaded yet, using this phone's voice for now." : "Pip's voice: recordings not loaded yet, and this browser has no voice of its own.")}</p>
      </div>`;
    $app.querySelector('#x').onclick = goHome;
    $app.querySelectorAll('.g-levels button').forEach(b => b.onclick = () => {
      gstat(b.dataset.g).level = +b.dataset.l; save();
      b.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    });
    const rerender = () => grownups();
    $app.querySelector('#pname').onchange = e => { store.pal.name = e.target.value.trim().slice(0, 12) || 'Pip'; save(); };
    $app.querySelector('#pback').onclick = () => { const j = journey(); j.at = Math.max(0, j.at - 1); save(); rerender(); };
    $app.querySelector('#pfwd').onclick = () => {
      const j = journey(), e = EVENTS[j.at];
      if (e.kind === 'intro') learn(e.item, 1); // skipping a new item still collects it
      j.done[j.at] = true;
      while (j.done[j.at] && j.at < EVENTS.length - 1) j.at++;
      save(); rerender();
    };
    $app.querySelector('#voice').onclick = () => voiceScreen();
    $app.querySelector('#rate').onclick = () => { const r = store.settings.rate; store.settings.rate = r < 0.8 ? 0.85 : r < 0.95 ? 1 : 0.7; save(); rerender(); say(LINES.speedTest); };
    $app.querySelector('#sfx').onclick = () => { store.settings.sfx = !store.settings.sfx; save(); rerender(); };
    $app.querySelector('#update').onclick = async e => {
      const b = e.currentTarget;
      b.textContent = 'Checking…';
      const r = await checkUpdate(true);
      if (r === 'new') { b.textContent = 'Updating…'; await wait(400); applyUpdate(); }
      else b.textContent = r === 'offline' ? 'No connection. Try again later.' : `Up to date (version ${loadedPrint})`;
    };
    $app.querySelector('#copy').onclick = async e => {
      const text = summaryText();
      try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied!'; }
      catch (err) { window.prompt('Copy this:', text); }
    };
    $app.querySelector('#reset').onclick = () => {
      if (!window.confirm('Clear all progress, prizes, stickers, hats and colours? Voice recordings are kept.')) return;
      store.games = {}; store.items = {}; store.stickers = []; store.path = {}; store.write = {}; store.journey = { v: 2 }; store.learned = {}; store.cards = {};
      Object.assign(store.pal, { hat: null, hats: [], color: 'brown', colors: ['brown'], scenes: ['garden'], scene: 'garden' });
      save(); rerender();
    };
  }

  /* ---------- recording your own voice ---------- */
  let mic = null, recorder = null;
  function stopMic() {
    try { if (recorder && recorder.state === 'recording') recorder.stop(); } catch (e) { /* ok */ }
    recorder = null;
    if (mic) { mic.getTracks().forEach(t => t.stop()); mic = null; }
  }
  const PRAISE_SLOTS = [1, 2, 3, 4, 5, 6].map(i => 'praise-' + i);
  const clipLabel = id => (id.startsWith('snd-') ? `the sound of “${id.slice(4)}”` : id === 'finish' ? 'the “round finished” cheer' : `praise ${id.slice(7)}`);

  function voiceScreen() {
    runId++;
    hush();
    const canRec = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
    let sel = D.LOWER.map(l => 'snd-' + l).find(k => !Clips.has(k)) || 'snd-a';
    const tile = (id, text) => `<button class="v-tile" data-id="${id}">${text}</button>`;
    $app.innerHTML = `
      <div class="screen grown voice">
        <div class="bar"><button class="round" id="x" aria-label="Back">${ic('back')}</button><h2>Your voice</h2><span class="spacer"></span></div>
        <p class="g-intro">Tap a tile, then Record. Recordings stay on this phone and are never uploaded.</p>
        ${canRec ? '' : '<p class="g-intro warn">This browser cannot record. Open the app in Chrome and allow the microphone.</p>'}
        <h3 class="g-sec">Letter sounds</h3>
        <p class="g-intro">Say the pure sound, short and clean: “mmm”, not “em” or “muh”. Played when she builds words and matches sounds.</p>
        <div class="v-grid">${D.LOWER.map(l => tile('snd-' + l, l)).join('')}</div>
        <h3 class="g-sec">Praise</h3>
        <p class="g-intro">Anything you like, such as “Great job!” with her name. One plays at random after a right answer.</p>
        <div class="v-grid wide">${PRAISE_SLOTS.map((id, i) => tile(id, i + 1)).join('')}</div>
        <h3 class="g-sec">Round finished</h3>
        <div class="v-grid wide">${tile('finish', '🎉')}</div>
        <div class="v-ctl">
          <div id="v-what"></div>
          <div class="v-btns">
            <button id="v-rec" ${canRec ? '' : 'disabled'}>● Record</button>
            <button id="v-play">▶ Play</button>
            <button id="v-del">Delete</button>
          </div>
        </div>
      </div>`;
    const recBtn = $app.querySelector('#v-rec');
    const paint = () => {
      $app.querySelectorAll('.v-tile').forEach(t => { t.classList.toggle('has', Clips.has(t.dataset.id)); t.classList.toggle('on', t.dataset.id === sel); });
      $app.querySelector('#v-what').textContent = `${Clips.has(sel) ? 'Recorded' : 'Not recorded'}: ${clipLabel(sel)}`;
      $app.querySelector('#v-play').disabled = $app.querySelector('#v-del').disabled = !Clips.has(sel);
    };
    paint();
    $app.querySelector('#x').onclick = () => { stopMic(); grownups(); };
    $app.querySelectorAll('.v-tile').forEach(t => t.onclick = () => { if (recorder) return; sel = t.dataset.id; paint(); if (Clips.has(sel)) playClip(sel); });
    $app.querySelector('#v-play').onclick = () => playClip(sel);
    $app.querySelector('#v-del').onclick = async () => { await Clips.del(sel); paint(); };
    recBtn.onclick = async () => {
      if (recorder) { try { recorder.stop(); } catch (e) { /* ok */ } return; }
      try {
        mic = mic || await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (e) { $app.querySelector('#v-what').textContent = 'Microphone not allowed. Check the site permissions.'; return; }
      const id = sel, chunks = [];
      const r = recorder = new MediaRecorder(mic);
      r.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      r.onstop = async () => {
        if (recorder === r) recorder = null;
        recBtn.textContent = '● Record'; recBtn.classList.remove('live');
        if (!chunks.length || !document.querySelector('.voice')) return;
        await Clips.put(id, new Blob(chunks, { type: r.mimeType || 'audio/webm' }));
        if (document.querySelector('.voice')) paint();
        await playClip(id);
        // step on to the next empty letter so a run of 26 is quick
        if (id.startsWith('snd-') && sel === id) { const nxt = D.LOWER.map(l => 'snd-' + l).find(k => !Clips.has(k)); if (nxt) sel = nxt; }
        if (document.querySelector('.voice')) paint();
      };
      r.start();
      recBtn.textContent = '■ Stop'; recBtn.classList.add('live');
      setTimeout(() => { if (r.state === 'recording') r.stop(); }, id.startsWith('snd-') ? 2500 : 5000);
    };
  }

  // Progress from the earlier version of the path: letters she had passed are collected,
  // and the journey starts at the first thing she hasn't learned.
  // Numbers left the app in Nov 2026. Carry an older journey over to the new list of events:
  // what she has done stays done, she carries on from the same place, and number prizes and
  // cards are put away.
  (function dropNumbers() {
    const old = store.journey;
    if (old && !old.v) {
      const OLD = CUR.OLD_EVENTS();
      const id = e => (e.kind === 'intro' ? CUR.itemKey(e.item) : e.kind === 'gate' ? 'gate:' + e.section : null);
      const doneIds = new Set(), starsOf = {};
      OLD.forEach((e, i) => { if (id(e) && (old.done && old.done[i] || i < (old.at || 0))) { doneIds.add(id(e)); starsOf[id(e)] = (old.stars || {})[i]; } });
      // where she was: the first letter, tricky word or gate she hadn't done yet
      let at = old.at || 0;
      while (at < OLD.length && (!id(OLD[at]) || OLD[at].item && OLD[at].item.type === 'number')) at++;
      const nextId = at < OLD.length ? id(OLD[at]) : null;
      let newAt = nextId ? EVENTS.findIndex(e => id(e) === nextId) : EVENTS.length - 1;
      // if she was on a game or a number, a game just before that spot comes first
      const wasOn = (old.at || 0) < OLD.length ? id(OLD[old.at || 0]) : null;
      if (wasOn !== nextId && newAt > 0 && EVENTS[newAt - 1].kind === 'game') newAt--;
      const js = { at: Math.max(0, newAt), done: {}, stars: {}, v: 2 };
      EVENTS.forEach((e, i) => {
        if (i < js.at || doneIds.has(id(e))) js.done[i] = true;
        if (starsOf[id(e)]) js.stars[i] = starsOf[id(e)];
      });
      while (js.done[js.at] && js.at < EVENTS.length - 1) js.at++;
      store.journey = js;
    }
    if (old) store.journey.v = 2;
    Object.keys(store.cards || {}).forEach(k => { if (k.startsWith('number:')) delete store.cards[k]; });
    Object.keys(store.learned || {}).forEach(k => { if (k.startsWith('number:')) delete store.learned[k]; });
    ['findNumber', 'count', 'traceNumbers'].forEach(g => { if (store.games) delete store.games[g]; });
    save();
  })();

  (function migrate() {
    if (store.journey || !(store.path || store.write)) return;
    const old = store.path || { at: 0 }, done = new Set();
    let stopsSeen = 0;
    D.ORDER.forEach((l, i) => { // the old path: one stop per letter with others in between
      if (stopsSeen < (old.at || 0)) done.add(l);
      stopsSeen++;
      const n = i + 1;
      if (n >= 6 && n % 3 === 0) stopsSeen++;
      if (n % 5 === 2 && n <= 12) stopsSeen++;
      if (n >= 12 && n % 6 === 0 && n <= 24) stopsSeen++;
    });
    Object.keys(store.write || {}).forEach(l => { if (/^[a-z]$/.test(l)) done.add(l); });
    done.forEach(l => learn({ type: 'letter', v: l }, (store.write || {})[l] >= 2 ? 2 : 1));
    const js = journey();
    js.at = EVENTS.findIndex(e => e.kind === 'intro' && !isLearned(e.item));
    if (js.at < 0) js.at = EVENTS.length - 1;
    for (let i = 0; i < js.at; i++) js.done[i] = true;
    EVENTS.forEach((e, i) => { if (e.kind === 'intro' && isLearned(e.item)) js.done[i] = true; }); // letters she already has
    save();
  })();

  // Recordings load before the first screen so they are ready for the first game.
  Promise.race([Promise.all([Clips.ready, Voice.load]), wait(1500)]).then(home);
  Voice.load.then(() => setTimeout(cacheVoice, 4000));
})();
