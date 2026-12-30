import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";
import Lesson from "@/components/Lesson";
import { listSongs, readSong } from "@/lib/songs";

type Props = { params: Promise<{ song: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => {
  const ready = listSongs().filter((s) => s.hasLesson).map((s) => ({ song: s.slug }));
  return ready.length ? ready : [{ song: "none" }];
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const song = readSong((await params).song);
  return { title: song ? `Learn: ${song.title} · Timon Kuru` : "Timon Kuru" };
}

export default async function Learn({ params }: Props) {
  const song = readSong((await params).song);
  if (!song?.hasLesson) notFound();
  return (
    <main className="learn-page">
      <header className="learn-head">
        <Link href="/" className="back">← Timon Kuru</Link>
        {song.poster && (
          <ViewTransition name={`film-${song.slug}`} share="morph" default="none">
            <img className="learn-still" src={song.poster} alt="" />
          </ViewTransition>
        )}
        <div>
          <ViewTransition name={`title-${song.slug}`} share="morph" default="none">
            <h1>{song.title}</h1>
          </ViewTransition>
          <p className="byline">Composed by {song.composer}</p>
          {song.line && <p className="concept">{song.line}</p>}
        </div>
      </header>
      <section className="intro">
        <h2>Learn this piece</h2>
        <p>Listen first. Then one hand at a time while the notes wait for you, then both, then from memory. It comes in short parts that you join as you go.</p>
        <a href="#lesson" className="down">Start</a>
      </section>
      <section id="lesson" className="lesson-shell" aria-label="Lesson">
        <Lesson meta={song} />
      </section>
    </main>
  );
}
