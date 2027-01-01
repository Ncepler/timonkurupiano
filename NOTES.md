# Notes

What Noah has asked for and why things are the way they are. `CLAUDE.md` wins if the two differ.

## How Noah likes it
- Play it yourself before saying it works, including playing it badly.
- Nothing should jump or change place without being noticed.
- Intuitive first. Nobody should have to choose a mode before starting.
- Bugs reported while other work is going on get added to it, not swapped for it.
- Footer says "Site by Vilas Studio".

## Lesson decisions
- A visit opens on the whole piano, plays the whole theme, then zooms to where the hands go.
  Returning visitors get "Welcome back" and continue from the exact note.
- Sections go right hand, left hand, both, from memory, a few bars at a time. Noah likes this.
- Notes show their letter names, not R or L.
- A wrong key glows red. A wrong octave shows a pop-up and plays both notes, once per note.
- A spot missed twice (three times on mic) offers practice. It never forces a jump.
  After two clean goes it carries on from the next note. It does not restart.
- Every step card has "Listen to this part".
- Progress shows as a break between steps, not a bar that is always on.
- The mascot is a small eighth note. Never two on screen.
- The builder code is typed on any page, with no box. The repo is public, so it protects nothing.

## Traps already hit
- **Mic:** one strike must not answer several steps, and a note still ringing is not a mistake.
  Read the tests in `test/ear.test.ts` before changing any threshold. Lowering the
  detection threshold made neighbouring keys count.
- **Mic limit:** a note much softer than a chord still ringing can be missed.
- **Chords:** all notes are needed. One key must not move the lesson on.
- **iPhone audio:** call `play()` inside the tap, with nothing awaited before it.
- **Leaving the tab:** waiting for a note just keeps waiting. Anything on a clock pauses.
- **Piano samples:** a key pressed before its sample loads is silent, so load first.
- **View transitions:** give the animation real pixel values. Safari is unreliable with
  CSS variables there.
- **Light theme:** the hero is a candlelit photo, so it keeps its dark colours.

## Testing tips
- In dev, `window.__lesson` is the conductor, so a script can call `press(midi)`.
- Playwright and Chromium: launch with `--autoplay-policy=no-user-gesture-required`.
- For the mic, override `getUserMedia` with a stream fed by the piano samples.
- `npm run dev` may rewrite `next-env.d.ts` or add `AGENTS.md`. Don't commit those.

## Content limits
- The theme is unofficial. Keep the disclaimer, and use nothing from Warner or Harry Potter.
- Don't invent anything about Timon. No downloads of his music.
