import { readFileSync } from "node:fs";
import { semitones } from "@tonaljs/interval";
export const EXTENDED = JSON.parse(readFileSync(new URL("../src/chords/extended-definitions.json", import.meta.url)));
export function extendedPitches(definition) {
  return definition.intervals.map(interval => semitones(interval) % 12);
}
const TONE_NAMES = { 0: "root", 2: "ninth", 3: "minor third", 4: "major third", 5: "eleventh", 7: "fifth", 9: "thirteenth", 10: "minor seventh", 11: "major seventh" };
export function omissionsFor(v) {
  const definition = EXTENDED.find(d => d.suffix === v.suffix);
  const pcs = new Set(v.frets.flatMap((f, i) => f < 0 ? [] : [([40, 45, 50, 55, 59, 64][i] + f - ROOTS[v.root] + 120) % 12]));
  return extendedPitches(definition).filter(n => !pcs.has(n)).map(n => TONE_NAMES[n]);
}
export const ROOTS = {
  C: 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
};
export const FORMULAS = JSON.parse(readFileSync(new URL("../src/chords/chord-formulas.json", import.meta.url)));
export function pitchIssue(v) {
  const [quality, bass] = v.suffix.split("/");
  const extended = EXTENDED.find(d => d.suffix === quality);
  const formula = extended ? extendedPitches(extended) : FORMULAS[quality === "m" ? "minor" : quality || "major"];
  if (!formula) throw new Error(`Unknown quality ${quality}`);
  const midi = v.frets.flatMap((f, i) =>
    f < 0 ? [] : [[40, 45, 50, 55, 59, 64][i] + f],
  );
  const pcs = new Set(midi.map((n) => (n - ROOTS[v.root] + 120) % 12));
  const allowed = new Set(formula);
  if (bass) allowed.add((ROOTS[bass] - ROOTS[v.root] + 12) % 12);
  if ([...pcs].some((n) => !allowed.has(n)))
    return "Contains a pitch outside the named chord";
  if (bass && Math.min(...midi) % 12 !== ROOTS[bass])
    return "Lowest note disagrees with slash bass";
  // Extended guitar grips can omit roots and fifths, but must keep their defining colors.
  const required = formula.filter((n) => ![0, 7].includes(n));
  const essentials = extended ? extended.required :
    formula.length <= 3
      ? formula
      : required.filter(
          (n) =>
            ![2, 5].includes(n) ||
            ((quality.includes("11") || quality === "add11") && n === 5) ||
            ((quality.includes("9") || quality === "69" || quality === "m69") &&
              n === 2),
        );
  if (essentials.some((n) => !pcs.has(n)))
    return "Missing a defining chord tone";
  return null;
}
