import { catalog, roots } from "./catalog";
import formulas from "./chord-formulas.json";
import { extendedDefinition } from "./extended";
import type { Voicing } from "./types";

export type PianoVoicing = Pick<Voicing, "id" | "root" | "suffix" | "label"> & {
  midi: readonly number[];
  notes: readonly string[];
  position: string;
};
export type PlayableVoicing = Voicing | PianoVoicing;

export function chordGroupId({ root, suffix }: Pick<Voicing, "root" | "suffix">) {
  return `${root}:${suffix}`;
}

const positions = ["Root position", "First inversion", "Second inversion", "Third inversion"];
const formulasByQuality: Readonly<Record<string, readonly number[]>> = formulas;
const intervals: Readonly<Record<string, number>> = {
  "1P": 0, "2M": 2, "3m": 3, "3M": 4, "4P": 5, "5P": 7,
  "7m": 10, "7M": 11, "9M": 14, "11P": 17, "13M": 21,
};
const namedExtensions: Readonly<Record<string, readonly number[]>> = {
  "69": [14], m69: [14], "7b9": [13], "7#9": [15],
  "9": [14], m9: [14], maj9: [14], mmaj9: [14], aug9: [14], "9b5": [14], "9#11": [14, 18],
  add9: [14], madd9: [14], add11: [17],
  "11": [14, 17], m11: [14, 17], maj11: [14, 17], mmaj11: [14, 17],
  "13": [14, 17, 21], maj13: [14, 17, 21],
};
const letters = ["C", "D", "E", "F", "G", "A", "B"];
const naturalPitches = [0, 2, 4, 5, 7, 9, 11];
const degrees: Readonly<Record<number, number>> = {
  0: 1, 2: 2, 3: 3, 4: 3, 5: 4, 6: 5, 7: 5, 8: 5, 9: 6, 10: 7, 11: 7,
  13: 9, 14: 9, 15: 9, 17: 11, 18: 11, 21: 13,
};
const pitchClass = (midi: number) => (midi % 12 + 12) % 12;

function spellNote(midi: number, letter: string, natural: number): string {
  const accidental = pitchClass(midi - natural + 6) - 6;
  const octave = Math.floor((midi - accidental) / 12) - 1;
  return letter + (accidental < 0 ? "♭".repeat(-accidental) : "♯".repeat(accidental)) + octave;
}

function buildVoicings(chord: Voicing): PianoVoicing[] {
  const { root, suffix, label } = chord;
  const [quality, slash] = suffix.split("/");
  const extended = extendedDefinition(quality);
  const compound = namedExtensions[quality] ?? [];
  const formula = extended
    ? extended.intervals.map(interval => intervals[interval])
    : formulasByQuality[quality === "m" ? "minor" : quality || "major"]
        .map(tone => compound.find(interval => pitchClass(interval) === tone) ?? tone);
  const rootPitch = roots.indexOf(root);
  const basses = slash ? [pitchClass(roots.indexOf(slash) - rootPitch)] : formula.filter(tone => tone < 12);
  const rootLetter = letters.indexOf(root[0]);
  const slashLetter = slash ? letters.indexOf(slash[0]) : -1;
  function spellTone(note: number, step: number) {
    const degree = step === 9 && quality === "dim7" ? 7 : degrees[step];
    const letter = (rootLetter + degree - 1) % 7;
    return spellNote(note, letters[letter], naturalPitches[letter]);
  }
  return basses.map((bass, index) => {
    const low = 60 + pitchClass(rootPitch + bass);
    const pitches = formula.filter(tone => pitchClass(tone) !== bass).map(tone => {
      const midi = low + pitchClass(tone - bass) + (tone >= 12 ? 12 : 0);
      return { midi, name: spellTone(midi, tone) };
    }).sort((a, b) => a.midi - b.midi);
    const bassName = slash ? spellNote(low, letters[slashLetter], naturalPitches[slashLetter]) : spellTone(low, bass);
    return {
      id: `piano:${chordGroupId(chord)}:${bass}`, root, suffix, label,
      midi: [low, ...pitches.map(pitch => pitch.midi)],
      notes: [bassName, ...pitches.map(pitch => pitch.name)],
      position: slash ? `${slash.replace("#", "♯").replace("b", "♭")} in bass` : positions[index],
    };
  });
}

const guitarDefaults = new Map<string, Voicing>();
for (const voicing of catalog) {
  const group = chordGroupId(voicing);
  if (!guitarDefaults.has(group)) guitarDefaults.set(group, voicing);
}
const byGroup = new Map([...guitarDefaults].map(([group, voicing]) => [group, buildVoicings(voicing)]));
const byId = new Map([...byGroup.values()].flat().map(voicing => [voicing.id, voicing]));

export function pianoVoicings(chord: Pick<Voicing, "root" | "suffix">): readonly PianoVoicing[] {
  return byGroup.get(chordGroupId(chord)) ?? [];
}

export function pianoOverrideId(voicing: PianoVoicing): string | undefined {
  return pianoVoicings(voicing)[0]?.id === voicing.id ? undefined : voicing.id;
}

export function getPianoVoicing(id: string): PianoVoicing | undefined {
  return byId.get(id);
}

export function defaultGuitarVoicing(chord: PianoVoicing): Voicing | undefined {
  return guitarDefaults.get(chordGroupId(chord));
}

export function matchingPianoVoicing(guitar: Voicing, id?: string): PianoVoicing | undefined {
  return id ? pianoVoicings(guitar).find(voicing => voicing.id === id) : undefined;
}

export function selectedPianoVoicing(guitar: Voicing, id?: string): PianoVoicing {
  return matchingPianoVoicing(guitar, id) ?? pianoVoicings(guitar)[0];
}
