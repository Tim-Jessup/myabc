# My ABC: guidelines for development

My ABC is a reading and writing app for a young child (about 4), played on an Android phone, with Pip the platypus as a friend. These guidelines decide what gets built and how. Follow them for every change.

## Guidelines

1. **Learning first, fun always.** Every activity teaches something. Rewards follow learning; they are never the point.
2. **Never punish.** No "wrong", no lost progress, no timers. A mistake is interesting, and just brings that card back sooner.
3. **Fair, forgiving checking.** Close enough counts (a letter drawn a little off the line passes). Leaving a part out (the dot on an i, the tail of a Q) does not. When in doubt, be fair to the child.
4. **No giveaway questions.** Every question has to make her think. If only one new letter is being taught, don't ask "what does this start with?" when the answer can only be that letter.
5. **One proven curriculum, in order.** Systematic synthetic phonics, as taught in Australian schools: letter sounds in teaching order (s a t p, i n m d, g o c k, ...), blending and spelling with only the letters already taught, then tricky (sight) words a few at a time. The app is about literacy only: no numbers or counting. A game type only appears once its prerequisites are learned.
6. **The same lesson routine every time.** Every lesson has the four parts of a school phonics lesson, in order, each opened by its own card: warm up (revisit), meet (teach), play (practise), use it (apply). A predictable routine helps a young child settle in and know how much is left.
7. **Pip is a curious, kind friend, not a teacher.** Pip speaks as "I" and never needs a pronoun (Pip's gender is deliberately left open). Instructions are short and always worded the same way; praise is varied. Wrong answers get kind, curious lines ("Ooh, tricky one! Try another.").
8. **Short sessions.** An event takes 3 to 5 minutes and always ends on a win.
9. **Grown-ups can see and steer.** The hold-to-open grown-ups page shows progress and dusty items, and can move her along.
10. **Private and offline.** No accounts, no tracking, no network calls beyond loading the app. Everything is stored on the phone (localStorage, IndexedDB). Voice recordings of the family never leave the phone.
11. **A storybook look.** Pictures are cut-paper illustrations: flowing, layered shapes with a soft shadow just below each layer, never bare circles and rectangles. Learning content (letters, words) is set in Andika on clean white paper cards, high contrast, with nothing decorative competing with it. Titles and buttons use Grandstander. Cards and buttons have a solid lip underneath rather than a blurry shadow. Motion answers what she does (a pop when right, a wobble when not, Pip hopping along the path); only a few slow things move by themselves.
12. **Test like a parent would.** Check every change for fairness and feel, not just "it runs": simulate sloppy tracing, wrong answers, scribbles and slow fingers, and look at screenshots on a phone-sized screen.

## How the app is built

- **Plain HTML, CSS and JavaScript**, no build step, hosted on GitHub Pages as an installable PWA. `sw.js` caches everything for offline use and the app updates itself (see `checkUpdate` in `js/app.js`; add any new file to `APP_FILES` there and to `CORE` in `sw.js`, and bump the cache name).
- `js/data.js`: word lists, pictures, sticker names, teaching order.
- `js/curriculum.js`: the lands of the journey, what each introduces, the prize for each item, and the generated list of events. Keep the event list stable: progress is stored by event number.
- `js/cards.js`: spaced repetition. Each skill is a card (`letter:s:see`, `letter:s:write`, `sight:the:see`, `word:cat:spell` ...). Cards sit in boxes 0 to 5 that come back after about 10 minutes, then 1, 3, 7, 14 and 30 days. Right first go moves a card up a box; right in the end (after a wrong try or a peek) drops it one box but still counts as done; a skip drops it two and leaves it dusty. "Dust" is how overdue a card is, or a miss not yet put right, and is what the prize room shows. Getting a prize's exercises right always polishes it: effort is rewarded, while the spacing quietly brings tricky things back sooner.
- `js/lines.js`: everything Pip says. Every line has a recording in `audio/` made by `tools/make_voice.py`; re-run it after adding or changing lines. The playtest checks that no spoken line lacks a recording.
- `js/trace.js`: marking for tracing and for writing from memory (see the notes at the top of that file).
- `js/strokes.js`: how each small letter is written (stroke order and direction), made by `tools/make_strokes.py` from the Andika letter shapes. Used for the "watch me write it" demo and the green start dots.
- `js/pal.js`: Pip, drawn as SVG, with states (idle, happy, think, sleep, eat) and a jaw that moves when Pip talks.
- `js/art.js`: all the other pictures: the six lands of the journey map, the game backdrops, Pip's home backgrounds, the free-play world, and the interface icons. Built from a few helpers (smooth curves through points, blobs, wavy bands, tapering shapes) with seeded randomness, so each picture is the same every time.
- `js/app.js`: screens and games.
- `fonts/`: Andika (learning content) and Grandstander (titles and buttons), both SIL Open Font License.

## The journey

- **The map** climbs from Sandy Beach at the bottom, through Fern Forest, Rocky Hills, Rainbow River and up Snowy Mountain to the Starry Sky. Pip stands at the stop she's up to and hops along the trail to the next one after each stop. The big play button in the dock always starts the next stop; done stops can be replayed by tapping them.
- **Lessons** teach one new letter or tricky word each, in four parts:
  - *Warm up*: two quick questions on whatever she has learned that most needs practice (letters, sounds, words she can read).
  - *Meet*: see the letter (big and little), say it (recorded and played back, not checked), see it in a word, watch Pip write it, then trace it from the green start dot. Tricky words: see it, say it, see it in a sentence.
  - *Play*: pick it out from letters she already knows, find the picture that starts with it. Tricky words: find it, build it.
  - *Use it*: write the letter from memory (with a peek and a faint guide if she's stuck), then read or build a word with it once her letters make one. Tricky words: write the word.
  Finishing adds a matching prize to her collection and starts its cards.
- **Game stops** practise one kind of thing in two flavours (letter hunt: find it and big-and-little; sounds: find the picture and what-does-it-start-with; spelling: build words and write one; reading; tricky words: find and build; writing: trace a letter, then write it from memory), built only from what she has learned, dustiest first. With only a few things learned, the game is shorter rather than repetitive.
- **Challenge gates** end each land: eight mixed questions on everything since the last gate, then a celebration and a big prize (a hat, a colour or a new place for Pip's home). Mistakes don't block her; they just make those prizes dusty.
- **The prize room** shows everything collected on shelves. "Polish" runs a short review of the dustiest cards, and each one cleaned sparkles.
- **Pip's home** holds stickers, hats, colours and backgrounds won along the way. After two minutes there, Pip suggests playing.
- **All games** (free play) has every game at any level, from the letter tree, sound bell, word house and big pencil.

## Testing

`tools/playtest.py` drives the real app in phone-sized headless Chrome: `journey` plays stops from the start (or from a saved state), answering, writing letters with their real formation, and getting some wrong on purpose; `free` plays every free-play game at every level; `tour` visits every main screen. It reports page errors, stuck screens and unrecorded lines, and can save screenshots. Look at the screenshots, not just the log. Tracing and writing changes also get a simulation over every letter (wobbly, off-line, wrong letter, scribble) before and after.
