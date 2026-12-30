# Timon Kuru private site

Every page and file on the site is behind a password. All music © Timon Kuru.

## Run

```bash
npm install
echo "SITE_PASSWORD=choose-a-long-one" > .env.local
npm run dev
```

## Add a piece

1. Make `public/songs/<slug>/` with `meta.json` (`title`, `composer`, `line`, `order`).
2. Add `video.mp4`, `audio.m4a` (the same recording) and `poster.jpg`.
3. Transcribe the audio to MIDI (Transkun), then `npm run build-song -- <slug> notes.mid`.
4. `npm run dev`, open `/edit`, check the notes, hands and chunk boundaries, save.

A piece with no `song.json` still shows on the front page, without a lesson.

`meta.json` may carry a `lesson` block with what was checked against the video:
`tempo` (bpm, beatsPerBar, bar lines), `add` (notes the transcription missed)
and `splitAt` (the lowest right-hand pitch).

## Check

```bash
npm test
npm run typecheck
npm run build
```

Piano samples: Salamander Grand by Alexander Holm, CC BY 3.0.
