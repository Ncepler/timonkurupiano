/* "Where is that key?" Everything is counted from middle C, the one landmark a
   beginner can find on any piano. */
const LETTERS = ["C", "D", "E", "F", "G", "A", "B"];
const WHITE = [0, 2, 4, 5, 7, 9, 11];
export const octaveOf = (p: number) => Math.floor(p / 12) - 1;
export const MIDDLE_C = 60;

export function howToFind(pitch: number) {
  const octave = octaveOf(pitch), pc = pitch % 12;
  const anchor = (octave + 1) * 12; // the C that starts this note's octave
  const black = !WHITE.includes(pc);
  const below = black ? pc - 1 : pc;
  const white = LETTERS[WHITE.indexOf(below)];
  const away = octave - 4, times = Math.abs(away) === 1 ? "one C" : `${Math.abs(away)} Cs`;
  const steps = ["Find middle C (C4). It is the C nearest the middle of your piano, just left of a pair of black keys."];
  if (away) steps.push(`Jump ${times} to the ${away > 0 ? "right" : "left"}. That is C${octave}.`);
  const path = LETTERS.slice(0, LETTERS.indexOf(white) + 1).join(", ");
  if (black) steps.push(`${white === "C" ? "Stay on that C" : `Count up the white keys: ${path}`}. Your note is the black key just right of that ${white}.`);
  else if (white !== "C") steps.push(`Count up the white keys: ${path}.`);
  return { anchor, steps };
}
