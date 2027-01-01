# Handoff

State as of 1 January 2027. Read `CLAUDE.md` first (the rules), then this, then `NOTES.md`.

## Where things stand
- Live at https://timonkuru.vercel.app, behind a password. Vercel project `timonkuru`.
- The live code is commit `e78952c`. Nothing is half built.
- `main` deploys to production. Any other branch gets a Vercel preview.
- Work has been on `claude/great-lamport-ir3v6g`. Noah approves each move to `main`.
- `SITE_PASSWORD` is set in Vercel. It is not in the repo, and should never be.

## Run and check
```bash
npm install
```
```bash
echo "SITE_PASSWORD=pick-a-local-one" > .env.local
```
```bash
npm run dev
```
```bash
npm test && npm run typecheck && npm run build
```

Then try it in a real browser. The tests cover note detection and lesson logic, not the screens.

After going live, confirm that a logged-out request gets 401 on `/`, `/learn/hp-theme`,
`song.json`, `video.mp4`, `audio.m4a` and a file in `/piano/`.

## Map
| File | What it does |
|---|---|
| `proxy.ts` | Password gate on every request |
| `app/page.tsx`, `components/Hero.tsx`, `PieceFilm.tsx`, `Ribbon.tsx` | Front page |
| `components/Lesson.tsx` | The guided lesson: cards, flow, controls |
| `lib/conductor.ts` | Practice clock and rules of play, outside React |
| `lib/progress.ts` | Steps, passing, percent done, saved progress |
| `components/Board.tsx`, `draw.ts` | Falling notes, keyboard, zoom, on one canvas |
| `lib/detect.ts`, `mic.ts`, `midi.ts`, `piano.ts` | Input and sound |
| `components/SettingsMenu.tsx`, `lib/settings.ts` | Settings, light and dark, builder code |
| `components/Buddy.tsx`, `ProgressPiano.tsx` | Mascot and the progress break |
| `lib/find.ts` | "Where am I?" directions |
| `public/songs/<slug>/` | One piece: data only |
| `vendor/kopp`, `vendor/menu` | Copied from design skills. Reuse, don't rebuild |

Adding a piece: see `README.md`.

## Not yet verified
- The microphone on a real piano. It has only been tested with played-back piano samples.
- A real iPhone, and Safari in general. Phone layouts were checked in Chrome's emulation.
- The light and dark circle in Safari, which is what the last fix was for.
- MIDI with a real keyboard.

## Open ideas, not asked for
- The builder code can't be entered on a phone, because there is no keyboard to type on.
  A hidden gesture (five taps on the title) was suggested and not yet decided.
- Only one piece exists. The front page says more are coming.
