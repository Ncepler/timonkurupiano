/* Dev server only (see pageExtensions in next.config.ts). Reads and writes song files. */
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { listSongs, readSong } from "@/lib/songs";
import type { Song } from "@/lib/types";

const fileFor = (slug: string) => path.join(process.cwd(), "public", "songs", slug, "song.json");

export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug");
  if (!slug) return Response.json(listSongs().filter((s) => s.hasLesson));
  if (!readSong(slug)?.hasLesson) return new Response("no such song", { status: 404 });
  return new Response(readFileSync(fileFor(slug), "utf8"), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
}

function problem(song: Song) {
  if (!Array.isArray(song.notes) || !Array.isArray(song.chunks) || !Array.isArray(song.pedal) || !song.tempo?.bpm) return "missing fields";
  if (typeof song.hands !== "string" || song.hands.length !== song.notes.length || /[^LR]/.test(song.hands)) return "hands do not match notes";
  if (song.notes.some((n) => n.length !== 4 || n.some((x) => !Number.isFinite(x)) || n[0] < 21 || n[0] > 108 || n[1] < 0 || n[2] <= 0)) return "a note is out of range";
  if (song.chunks.some((c) => !(c.end > c.start))) return "a chunk is empty";
  return null;
}

export async function PUT(req: Request) {
  // Same machine, same origin: no other site may write files through this.
  if (req.headers.get("sec-fetch-site") && req.headers.get("sec-fetch-site") !== "same-origin") return new Response("no", { status: 403 });
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  if (!readSong(slug)?.hasLesson) return new Response("no such song", { status: 404 });
  const song = (await req.json()) as Song;
  const bad = problem(song);
  if (bad) return new Response(bad, { status: 400 });
  const tmp = `${fileFor(slug)}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...song, edited: true }));
  renameSync(tmp, fileFor(slug));
  return new Response("saved");
}
