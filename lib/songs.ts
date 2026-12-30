import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Song, SongMeta } from "./types";

/* A piece is a folder in public/songs/<slug>/. Adding one needs no code:
   meta.json, then any of song.json, audio.m4a, video.mp4, poster.jpg. */
const root = () => path.join(process.cwd(), "public", "songs");

export function listSongs(): SongMeta[] {
  if (!existsSync(root())) return [];
  return readdirSync(root(), { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^[a-z0-9-]+$/.test(d.name) && existsSync(path.join(root(), d.name, "meta.json")))
    .map((d) => readSong(d.name)!)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.title.localeCompare(b.title));
}

export function readSong(slug: string): SongMeta | null {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  const dir = path.join(root(), slug);
  if (!existsSync(path.join(dir, "meta.json"))) return null;
  const meta = JSON.parse(readFileSync(path.join(dir, "meta.json"), "utf8"));
  const file = (...names: string[]) => {
    const hit = names.find((n) => existsSync(path.join(dir, n)));
    return hit ? `/songs/${slug}/${hit}` : undefined;
  };
  return {
    ...meta,
    slug,
    audio: file("audio.m4a", "audio.mp3", "audio.wav"),
    video: file("video.mp4"),
    poster: file("poster.jpg"),
    hasLesson: !!file("song.json"),
  };
}

/** The notes of a piece, for drawing it on the front page. */
export function songData(slug: string): Song | null {
  if (!readSong(slug)?.hasLesson) return null;
  return JSON.parse(readFileSync(path.join(root(), slug, "song.json"), "utf8"));
}
