/* A hand runs up a short keyboard while the piano loads. */
const WHITE = 10;
const BLACK = [0, 1, 3, 4, 5, 7, 8]; // which white keys have a black one to their right

export default function PianoLoader({ label, leaving }: { label: string; leaving?: boolean }) {
  return (
    <div className="loader" data-leaving={leaving || undefined} role="status">
      <div className="loader-keys" aria-hidden="true">
        {Array.from({ length: WHITE }, (_, i) => <span key={i} className="lk" style={{ animationDelay: `${i * 90}ms` }} />)}
        {BLACK.map((i) => <span key={`b${i}`} className="lk-black" style={{ left: `${(i + 1) * (100 / WHITE)}%`, animationDelay: `${i * 90 + 45}ms` }} />)}
      </div>
      <p>{label}</p>
    </div>
  );
}
