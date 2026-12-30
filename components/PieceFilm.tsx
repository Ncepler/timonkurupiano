"use client";

import { useEffect, useRef, useState } from "react";

/* Timon's video plays silently while it is on screen; one tap gives it sound. */
export default function PieceFilm({ video, poster, title }: { video?: string; poster?: string; title: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) void el.play().catch(() => {});
      else el.pause();
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  if (!video) return <div className="film"><img src={poster} alt={`Still from Timon Kuru playing the ${title}`} /></div>;

  return (
    <div className="film">
      <video
        ref={ref} src={video} poster={poster} muted={muted} loop playsInline preload="metadata"
        controlsList="nodownload noremoteplayback" disablePictureInPicture disableRemotePlayback
        onContextMenu={(e) => e.preventDefault()} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        aria-label={`Timon Kuru playing the ${title}`}
      />
      <div className="film-controls">
        <button onClick={() => { const el = ref.current!; if (el.paused) void el.play(); else el.pause(); }}>{playing ? "Pause" : "Play"}</button>
        <button onClick={() => { const el = ref.current!; const next = !muted; el.muted = next; setMuted(next); if (!next) { el.currentTime = 0; void el.play(); } }}>
          {muted ? "Sound on" : "Sound off"}
        </button>
      </div>
    </div>
  );
}
