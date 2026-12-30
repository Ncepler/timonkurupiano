import type { Song } from "@/lib/types";

/* The whole piece as one picture, drawn from its own notes: time runs left to
   right, pitch bottom to top, gold for the right hand and blue for the left. */
export default function Ribbon({ song }: { song: Song }) {
  const end = Math.max(...song.notes.map((n) => n[1] + n[2]));
  const lo = Math.min(...song.notes.map((n) => n[0])), hi = Math.max(...song.notes.map((n) => n[0]));
  const W = 1000, H = 220;
  const x = (t: number) => (t / end) * W;
  const y = (p: number) => H - 12 - ((p - lo) / Math.max(1, hi - lo)) * (H - 24);
  return (
    <figure className="ribbon">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Every note of the piece, drawn in order">
        {song.notes.map(([p, t, d], i) => (
          <rect key={i} className={song.hands[i] === "R" ? "r" : "l"} x={x(t)} y={y(p) - 3.5} width={Math.max(3, x(d) - 1.5)} height={7} rx={song.hands[i] === "R" ? 3.5 : 1} />
        ))}
      </svg>
      <figcaption>Every note of the theme. Gold is the right hand, blue the left.</figcaption>
    </figure>
  );
}
