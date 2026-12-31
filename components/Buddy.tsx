/* A little eighth note who keeps you company. Everything he does is CSS on one
   SVG, chosen by `mood`. */
export type Mood = "idle" | "wave" | "cheer" | "oops" | "listen" | "sleep" | "point";

export default function Buddy({ mood, say }: { mood: Mood; say?: string }) {
  return (
    <div className="buddy" data-mood={mood} aria-hidden="true">
      {say && <p className="bubble" key={say}>{say}</p>}
      <svg viewBox="0 0 80 92" width="100%" height="100%">
        <ellipse className="b-shadow" cx="38" cy="87" rx="21" ry="3.5" />
        <g className="b-all">
          <g className="b-feet"><ellipse cx="28" cy="82" rx="8" ry="4.5" /><ellipse cx="49" cy="82" rx="8" ry="4.5" /></g>
          <g className="b-body">
            {/* stem and flag */}
            <g className="b-stem">
              <path d="M58 55V11" fill="none" strokeWidth="6" strokeLinecap="round" />
              <path className="b-flag" d="M59 10c2 10 17 11 15 27-1-9-8-12-15-13z" />
            </g>
            <path className="b-arm b-arm-l" d="M15 62q-9 2-10 11" fill="none" strokeWidth="5" strokeLinecap="round" />
            <path className="b-arm b-arm-r" d="M61 62q9 2 10 11" fill="none" strokeWidth="5" strokeLinecap="round" />
            <ellipse className="b-head" cx="38" cy="60" rx="25" ry="22" />
            <ellipse className="b-shine" cx="28" cy="47" rx="8" ry="4.5" transform="rotate(-28 28 47)" />
            <g className="b-eyes">
              <ellipse cx="29" cy="58" rx="4.6" ry="6" /><ellipse cx="47" cy="58" rx="4.6" ry="6" />
              <circle className="b-glint" cx="30.6" cy="55.6" r="1.6" /><circle className="b-glint" cx="48.6" cy="55.6" r="1.6" />
            </g>
            <g className="b-happy-eyes" fill="none" strokeWidth="2.8" strokeLinecap="round"><path d="M24 59q5-7 10 0" /><path d="M42 59q5-7 10 0" /></g>
            <g className="b-shut-eyes" fill="none" strokeWidth="2.6" strokeLinecap="round"><path d="M24 58q5 4 10 0" /><path d="M42 58q5 4 10 0" /></g>
            <circle className="b-cheek" cx="21" cy="68" r="4" /><circle className="b-cheek" cx="55" cy="68" r="4" />
            <path className="b-mouth b-smile" d="M33 68q5 5 10 0" fill="none" strokeWidth="2.6" strokeLinecap="round" />
            <path className="b-mouth b-grin" d="M31 67q7 12 14 0z" />
            <ellipse className="b-mouth b-o" cx="38" cy="70" rx="3.4" ry="4" />
            {/* headphones, for listening */}
            <g className="b-phones"><path d="M14 57C14 28 62 28 62 57" fill="none" strokeWidth="4" /><rect x="9" y="52" width="10" height="16" rx="5" /><rect x="57" y="52" width="10" height="16" rx="5" /></g>
          </g>
        </g>
        <g className="b-spark"><path d="M10 30l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" /><path d="M70 46l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" /><path d="M38 8l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" /></g>
        <g className="b-zzz"><text x="62" y="30">z</text><text x="69" y="20">z</text></g>
      </svg>
    </div>
  );
}
