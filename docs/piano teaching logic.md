# Piano teaching logic

## The one idea
Every app does the same thing: cut the song into small pieces, make each piece easy, then add the difficulty back one layer at a time.

Listen → right hand (app waits) → left hand (app waits) → both hands (app waits) → both in time, slow → speed up → join pieces → full song

## How the big apps do it
| App | What it does | Grading | Weak spot |
|---|---|---|---|
| Simply Piano | Lessons plus songs, "wait for me" practice, colored hints | Mostly which note | Reviewers say timing is loose and people follow the cursor |
| Flowkey | Real hands on video plus sheet music, wait mode, 50/75% speed, loop, pick a hand | Waits for correct notes | Doesn't check evenness or expression |
| Yousician | Practice mode vs perform mode, stars per part | Early / late / perfect | Gamified; finishing unlocks, mastery not required |
| Skoove | Listen → learn in slow segments → play with backing | Pitch and timing | No duration or dynamics |
| Playground Sessions | Starts with a stripped-down version and adds notes | About 80% to pass | Built for MIDI keyboards |
| Piano Marvel | Sheet music, practice vs assess | 80 / 90 / 96 / 100% medals | Plain, notation-first |
| Synthesia | Falling notes, wait mode, rhythm mode, hands separate | Points with timing grades | Easy to copy without learning |
| Melodics | Loop, wait mode, auto speed-up as you improve | Timing per note | Rhythm-first product |

App internals (adaptive rules, timing windows) are mostly not public.

## The logic underneath
1. **Small chunks.** About 2 to 4 bars, cut at phrase ends. Teach a repeated phrase once.
2. **Take away one difficulty at a time.** One hand removes coordination. Wait mode removes time pressure. Slow removes speed.
3. **Correct reps matter more than minutes.** In a study of 17 pianists, time and number of tries did not predict next-day results. The share of correct tries did.
4. **Fix the error where it happens.** Loop the two or three notes around it, slowed down, instead of restarting.
5. **Join hands early.** Hands separate is a short warm-up, not a second song to master.
6. **Speed up only after clean passes.** Common practice; no exact step size is proven.
7. **Fade the help.** Following lights is not the same as knowing the song. Remove key highlights, then the preview, then the notes. (The research on how much guidance hurts is disputed.)
8. **Mix old and new.** Revisiting earlier chunks between new ones helped memory in one piano study, though it feels harder.
9. **Test again later.** "Learned" means playing it on another day.

## What apps can't do
They hear notes. They don't judge posture, fingering, tone or phrasing. Microphone detection is weakest with chords.

## Our version (suggested numbers, not proven ones)
**Stages per chunk:** Listen · Right · Left · Together · From memory. Anyone can skip ahead.

| Rule | Value |
|---|---|
| Clean pass | 90% right notes; in timed play, 80% on time |
| Advance | 2 clean passes in a row |
| Timing | perfect ±60 ms, ok ±150 ms |
| Tempo | start 65%, +10% per clean pass, back one step after 2 fails |
| Same mistake twice | offer a mini loop around it; after two clean goes, carry on from there |
| After chunks 1 and 2 | play 1+2 before chunk 3 |
| Coming back | first run has no hints; a failed chunk reopens |

**Each visit opens** with the whole piece, then the part about to be played. Notes show their letter names; hands are told apart by colour and shape.

**Input:** MIDI keyboard gets graded (not supported in Safari or on iPhone). No keyboard: watch, play along, press "I got it". Microphone: later.

**Where this differs from Synthesia:** it's the composer's own page with his recording, it teaches in chunks, it fades the help, and there's nothing to install.

## Sources
- Duke, Simmons & Cash (2009): https://journals.sagepub.com/doi/10.1177/0022429408328851
- Fixed vs random practice order: https://www.researchgate.net/publication/236060759
- Simply Piano help: https://piano-help.hellosimply.com/en/articles/7943490-learning-with-simply-piano-the-basics
- Simply Piano teacher review: https://italianpiano.com/piano/review-of-simply-piano-app-for-learning-to-play-the-piano/
- Piano Marvel assessment: http://pianomarvel.com/feature/assess-mode
- Yousician scoring: https://support.yousician.com/hc/en-us/articles/208014795-Song-scoring-and-leaderboards
- Melodics: https://melodics.com/how-it-works
- Synthesia: https://synthesiagame.com/
