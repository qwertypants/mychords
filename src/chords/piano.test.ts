import { expect, test } from "vitest";
import { catalog, roots } from "./catalog";
import type { Voicing } from "./types";
import formulas from "./chord-formulas.json";
import extended from "./extended-definitions.json";
import { semitones } from "@tonaljs/interval";
import { chordGroupId, getPianoVoicing, pianoVoicings } from "./piano";
import { planStrums } from "../audio/guitar";

test("every chord group has a piano voicing with all chord tones and the prescribed bass", () => {
  const groups = new Map(catalog.map(chord => [chordGroupId(chord), chord]));
  const ids = new Set<string>();
  const standard: Record<string, number[]> = formulas;
  for (const chord of groups.values()) {
    const [quality, slash] = chord.suffix.split("/");
    const pitch = roots.indexOf(chord.root);
    const definition = extended.find(item => item.suffix === quality);
    const formula = definition
      ? definition.intervals.map(interval => semitones(interval) % 12)
      : standard[quality === "m" ? "minor" : quality || "major"];
    const expected = new Set(formula.map(interval => (pitch + interval) % 12));
    if (slash) expected.add(roots.indexOf(slash));
    const choices = pianoVoicings(chord);
    expect(choices.length, chord.label).toBeGreaterThan(0);
    expect(choices.length, chord.label).toBeLessThanOrEqual(4);
    expect(choices[0].midi[0] % 12, chord.label).toBe(slash ? roots.indexOf(slash) : pitch);
    if (slash) expect(choices).toHaveLength(1);
    for (const choice of choices) {
      expect(ids.has(choice.id), choice.id).toBe(false);
      ids.add(choice.id);
      expect(getPianoVoicing(choice.id)?.midi, choice.id).toEqual(choice.midi);
      expect(choice.midi.every(Number.isInteger), choice.id).toBe(true);
      expect(choice.midi, choice.id).toHaveLength(expected.size);
      expect(new Set(choice.midi.map(note => note % 12)), choice.id).toEqual(expected);
      const naturals = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
      expect(choice.notes.map(name => {
        const [letter, ...rest] = name;
        const octave = Number(rest.pop());
        return (octave + 1) * 12 + naturals[letter as keyof typeof naturals]
          + rest.reduce((sum, accidental) => sum + (accidental === "♯" ? 1 : -1), 0);
      }), choice.id).toEqual(choice.midi);
    }
  }
});

const choices = (suffix: Voicing["suffix"], root = "C") => pianoVoicings({ root, suffix });

test("triads, altered tones, extensions and slash chords retain their exact keyboard pitches", () => {
  expect(choices("major").map(({ midi }) => midi)).toEqual([[60, 64, 67], [64, 67, 72], [67, 72, 76]]);
  expect(choices("7#9")[0]).toMatchObject({ midi: [60, 64, 67, 70, 75], notes: ["C4", "E4", "G4", "B♭4", "D♯5"] });
  expect(choices("m13")[0].midi).toEqual([60, 63, 67, 70, 74, 77, 81]);
  expect(choices("major", "F#")[0].notes).toEqual(["F♯4", "A♯4", "C♯5"]);
  expect(choices("/B")[0].midi).toEqual([71, 72, 76, 79]);
});

test.each([
  ["slow", 0.1], ["normal", 0.025], ["together", 0],
] as const)("piano chords follow %s timing and individual keys play immediately", (speed, interval) => {
  const [root, first] = choices("major");
  expect(planStrums([{ entryId: "root", voicing: root }, { entryId: "first", voicing: first }], speed))
    .toEqual([60, 64, 67, 64, 67, 72].map((midi, index) => ({
      midi, entryId: index < 3 ? "root" : "first", at: (index < 3 ? 0 : 1.8) + (index % 3) * interval,
    })));
  expect(planStrums([{ entryId: "note", voicing: first, stringIndex: 2 }], speed))
    .toEqual([{ entryId: "note", midi: 72, at: 0 }]);
});
