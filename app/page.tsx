import Link from "next/link";
import { ViewTransition } from "react";
import Hero from "@/components/Hero";
import PieceFilm from "@/components/PieceFilm";
import { listSongs } from "@/lib/songs";

export default function Home() {
  const songs = listSongs();
  return (
    <main className="home">
      <Hero />
      <section className="pieces" id="pieces" aria-labelledby="pieces-title">
        <h2 id="pieces-title" className="sr-only">Pieces</h2>
        {songs.map((song) => (
          <article key={song.slug} className="piece">
            {(song.video || song.poster) && (
              <ViewTransition name={`film-${song.slug}`} share="morph" default="none">
                <PieceFilm video={song.video} poster={song.poster} title={song.title} />
              </ViewTransition>
            )}
            <div className="piece-words">
              <ViewTransition name={`title-${song.slug}`} share="morph" default="none">
                <h3>{song.title}</h3>
              </ViewTransition>
              <p className="byline">Composed by {song.composer}</p>
              {song.line && <p className="concept">{song.line}</p>}
              {song.hasLesson ? (
                <Link className="learn" href={`/learn/${song.slug}`}>Learn this piece</Link>
              ) : (
                <p className="soon">The lesson for this piece is not ready yet.</p>
              )}
            </div>
          </article>
        ))}
        <p className="more">More pieces coming.</p>
      </section>
      <footer className="foot">
        <p>All music © Timon Kuru.</p>
        <p>Site by Noah. Piano samples: Salamander Grand by Alexander Holm, CC BY 3.0.</p>
      </footer>
    </main>
  );
}
