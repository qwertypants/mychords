import { catalog, getVoicing, roots } from "../chords/catalog";
import { midiForFrets, positionOf } from "../chords/pitch";
import type { Voicing } from "../chords/types";
import type { ChordEntry } from "./types";

const identity = (v: Voicing) => `${v.root}:${v.suffix}`;
const pitches = (v: Voicing) => [...new Set(midiForFrets(v.frets).map(n => n % 12))];
const scalePatterns = [
  [0, 2, 4, 5, 7, 9, 11],
  [0, 2, 3, 5, 7, 8, 10],
  [0, 2, 3, 5, 7, 8, 11],
];
const scales = roots.flatMap((_, tonic) =>
  scalePatterns.map(pattern => {
    const notes = pattern.map(n => (n + tonic) % 12);
    const chords = notes.flatMap((root, degree) => {
      const third = (notes[(degree + 2) % 7] - root + 12) % 12;
      const fifth = (notes[(degree + 4) % 7] - root + 12) % 12;
      const quality = third === 4 && fifth === 7 ? "major"
        : third === 3 && fifth === 7 ? "minor"
        : third === 3 && fifth === 6 ? "dim" : null;
      return quality ? [`${roots[root]}:${quality}`] : [];
    });
    return { notes: new Set(notes), chords: new Set(chords) };
  }),
);
const triads = new Map<string, Voicing[]>();
for (const voicing of catalog) {
  if (!["major", "minor", "dim"].includes(voicing.suffix)) continue;
  const key = identity(voicing);
  triads.set(key, [...(triads.get(key) ?? []), voicing]);
}

function choose<T>(items: readonly T[], random: () => number): T | undefined {
  return items[Math.floor(random() * items.length)];
}

export function existingVoicings(entries: readonly ChordEntry[]): Voicing[] {
  return [...new Set(entries.map(entry => entry.voicingId))]
    .flatMap(id => getVoicing(id) ?? []);
}

export function randomSongChord(entries: readonly ChordEntry[], random = Math.random): Voicing | undefined {
  return choose(existingVoicings(entries), random);
}

function fretSpan(v: Voicing): number {
  const fretted = v.frets.filter(fret => fret > 0);
  return fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0;
}

export function complementaryChord(entries: readonly ChordEntry[], random = Math.random): Voicing | undefined {
  const voicings = existingVoicings(entries);
  const last = entries.at(-1);
  const previous = last && getVoicing(last.voicingId);
  if (!voicings.length || !previous) return;
  const context = [...new Map(voicings.map(v => [identity(v), pitches(v)])).values()];
  const scored = scales.map(scale => ({
    scale,
    score: context.reduce((sum, notes) => sum + notes.filter(n => scale.notes.has(n)).length / notes.length, 0),
  }));
  const best = Math.max(...scored.map(item => item.score));
  const matchingScales = scored.filter(item => Math.abs(item.score - best) < 1e-9);
  const candidates = [...triads].flatMap(([key, shapes]) => {
    const support = matchingScales.filter(({ scale }) => scale.chords.has(key)).length;
    return support ? [{ key, shapes, support }] : [];
  });
  const used = new Set(voicings.map(identity));
  const novel = candidates.filter(candidate => !used.has(candidate.key));
  const alternatives = candidates.filter(candidate => candidate.key !== identity(previous));
  const pool = novel.length ? novel : alternatives.length ? alternatives : candidates;
  const strongest = Math.max(...pool.map(candidate => candidate.support));
  const selected = choose(pool.filter(candidate => candidate.support === strongest), random);
  const position = positionOf(previous.frets);
  return selected?.shapes.toSorted((a, b) =>
    Math.abs(positionOf(a.frets) - position) - Math.abs(positionOf(b.frets) - position)
    || fretSpan(a) - fretSpan(b) || a.id.localeCompare(b.id),
  )[0];
}
