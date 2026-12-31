# Timon Kuru private site

A private website so composer Timon Kuru can see his work presented and how fans could learn his music. Built by Noah.

## Two pages
- `/` is a portfolio for Timon's work: a big hero with his name, then his pieces, each with his video and a "Learn this piece" button.
- `/learn/[song]` holds everything about learning, with a simple way back to `/`. It is one guided path: each visit opens on the full piano, plays the whole theme, then the part about to be learned; a card says what to do next and praises a good run. Nobody has to pick a mode; "All steps" lets them jump.
- Input: MIDI, the microphone (`lib/detect.ts`, checks for the expected notes), or the on-screen keys.
- A settings corner (`components/SettingsMenu.tsx`) holds input, keyboard view, note names, candlelight or daylight, and the note mascot (`components/Buddy.tsx`, original character).
- Progress is saved to the exact note. A returning visitor gets "Welcome back" and continues, with a restart option. A break card shows percent done between steps.
- Builder code (in `lib/settings.ts`) unlocks skip buttons. Noah types it on any page; there is no box for it. It is a convenience, not security.
- Never show the mascot twice on one screen.
- The lesson never moves the learner by itself. A tricky spot offers practice, and every step card has "Listen to this part".
- The footer credit is "Site by Vilas Studio".
- A piece is a folder in `public/songs/<slug>/` (`meta.json`, `song.json`, `audio.m4a`, `video.mp4`, `poster.jpg`). Adding one is data only.
- Show only what is in the files. Where more pieces would go, keep a small "More pieces coming" line.

## Rules that never bend
- PRIVATE. Password gate (`proxy.ts`, `SITE_PASSWORD`) on every page AND every asset (video, audio, note data). noindex, no sitemap, no social preview, no analytics.
- The GitHub repo is public by Noah's choice (Dec 2026). Never commit passwords or other secrets to it.
- No downloads: no MIDI, sheet music or audio download links.
- The song is Timon's. All rights stay with him. Show "Composed by Timon Kuru".
- The piece is his unofficial Harry Potter-inspired theme. Show on the page: "Unofficial musical concept inspired by the upcoming Harry Potter series. Not part of the official soundtrack." No Warner or Harry Potter logos, fonts, crests, characters, art or quotes.
- Timon is the headline. Noah appears at most as a small footer line.
- Don't invent facts, bio, quotes, stats or songs for Timon.
- If this goes further it uses only his original compositions, so the song is data: adding one must not need code changes.

## Stack
Next.js (App Router), TypeScript, Tailwind, Vercel. No database, no accounts. Progress in localStorage (wrapped in try/catch).

## Teaching logic
Read "docs/piano teaching logic.md" before touching practice features. Its "Our version" section is the spec, except that the microphone is now built.

## Source material
- Video, audio and transcribed notes: ~/Documents/piano-overlays/timon/ (also look in input/ and output/approved/). Treat that folder as read-only; copy what you need.
- `npm run build-song -- <slug> <notes.mid|json>` splits hands and cuts chunks. `/edit` (dev server only) fixes them by hand.
- Older practice code to reuse if it helps: Noah's Piano Coach app (public/highway.js, public/learnself.js, public/video2midi.js). Search ~/Documents.
- Song format: {title, tempo, notes:[[note,start,dur,vel]], pedal:[{start,dur}], hands, chunks}

## Design
- Warm, dark, candlelit, like the video Timon liked. Calm and editorial. No generic SaaS cards, purple gradients, glassmorphism everywhere or emoji.
- Skills: mengto (no-ai-design-slop, audit-ai-design-slop, ambient-section-particles), kopp-design, emil-kowalski-master (animate, mobile-native, review-animations). If a skill isn't available, say so once and carry on.
- Kopp: copy code from the skill's assets, don't rebuild it. One preloader (curtain lift), at most one section effect.
- Motion: decoration only on first load and big transitions. Practice controls (play, loop, hand, speed) respond instantly. Respect reduced motion.
- Phone first. Keyboard must be usable in landscape on an iPhone.

## Working style
Run straight through. No progress reports, no check-ins between steps. Come back only when done or truly blocked. Test in a real browser before saying something works.
