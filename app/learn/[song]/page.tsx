import type { Metadata } from "next";
import { notFound } from "next/navigation";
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
    <main className="lesson-shell">
      <Lesson meta={song} />
    </main>
  );
}
