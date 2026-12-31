import Link from "next/link";
import Hero from "@/components/Hero";
import PieceFilm from "@/components/PieceFilm";
import Ribbon from "@/components/Ribbon";
import SettingsMenu from "@/components/SettingsMenu";
import { listSongs, readSong, songData } from "@/lib/songs";

const PATH = [
  ["Listen", "Hear the part once and watch where the notes land."],
  ["One hand", "Right, then left. The notes wait until you play them."],
  ["Both hands", "First at your pace, then in time with the music."],
  ["From memory", "The notes disappear. The part is yours."],
];

export default function Home() {
  const songs = listSongs();
  const first = songs.find((s) => s.hasLesson);
  return (
    <main className="home">
      <SettingsMenu page=".home" />
      <Hero image={songs.find((s) => s.poster)?.poster} learn={first && `/learn/${first.slug}`} />
      <section className="pieces" id="pieces" aria-labelledby="pieces-title">
        <h2 id="pieces-title" className="sr-only">Pieces</h2>
        {songs.map((song) => {
          const data = song.hasLesson ? songData(song.slug) : null;
          return (
            <article key={song.slug}>
              <div className="piece">
                {(song.video || song.poster) && <PieceFilm video={song.video} poster={song.poster} title={song.title} />}
                <div className="piece-words">
                  <h3>{song.title}</h3>
                  <p className="byline">Composed by {song.composer}</p>
                  {song.line && <p className="concept">{song.line}</p>}
                  {song.hasLesson ? (
                    <Link className="learn" href={`/learn/${song.slug}`}>Learn this piece</Link>
                  ) : (
                    <p className="soon">The lesson for this piece is not ready yet.</p>
                  )}
                </div>
              </div>
              {data && <Ribbon song={data} />}
            </article>
          );
        })}
      </section>
      {first && (
        <section className="path" aria-labelledby="path-title">
          <h2 id="path-title">Learn it a few bars at a time</h2>
          <ol>
            {PATH.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}
          </ol>
          <p className="path-note">Use your own piano with the microphone or a MIDI cable, or just the keys on screen.</p>
          <Link className="learn" href={`/learn/${first.slug}`}>Start the first part</Link>
        </section>
      )}
      <p className="more">More pieces coming.</p>
      <footer className="foot">
        <p>All music © Timon Kuru.</p>
        <p>Site by Vilas Studio. Piano samples: Salamander Grand by Alexander Holm, CC BY 3.0.</p>
      </footer>
    </main>
  );
}
