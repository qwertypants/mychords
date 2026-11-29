import { expect, test } from "vitest";
import { catalog } from "../chords/catalog";
import { complementaryChord, existingVoicings, randomSongChord } from "./chordSuggestions";

function entries(...labels: string[]) {
  return labels.map((label, i) => {
    const voicing = catalog.find(v => v.label === label);
    if (!voicing) throw new Error(`Missing fixture ${label}`);
    return { id: `entry-${i}`, voicingId: voicing.id };
  });
}

test("empty or unavailable chords produce no quick selection", () => {
  for (const context of [[], [{ id: "missing", voicingId: "missing" }]]) {
    expect(complementaryChord(context)).toBeUndefined();
    expect(randomSongChord(context)).toBeUndefined();
  }
});

test("random selection is uniform over distinct exact voicings, including the previous one", () => {
  const context = entries("C", "C", "G", "Am");
  expect(existingVoicings(context).map(v => v.label)).toEqual(["C", "G", "Am"]);
  expect(randomSongChord(context, () => 0)?.id).toBe(context[0].voicingId);
  expect(randomSongChord(context, () => 0.4)?.id).toBe(context[2].voicingId);
  expect(randomSongChord(context, () => 0.99)?.id).toBe(context[3].voicingId);
});

test("major-key context suggests a new diatonic chord", () => {
  const context = entries("C", "F", "G");
  for (const value of [0, 0.3, 0.6, 0.99]) {
    const suggestion = complementaryChord(context, () => value);
    expect(suggestion).toBeDefined();
    expect(["Dm", "Em", "Am", "Bdim"]).toContain(suggestion?.label);
  }
});

test("minor-key context recognizes a raised leading tone", () => {
  for (const value of [0, 0.5, 0.99]) {
    expect(["Bdim", "F", "Abdim"]).toContain(
      complementaryChord(entries("Am", "Dm", "E"), () => value)?.label,
    );
  }
});

test("repeating a contextual chord does not skew harmonic scoring", () => {
  expect(complementaryChord(entries("C", "F", "G"), () => 0.6)?.id).toBe(
    complementaryChord(entries("C", "C", "F", "G"), () => 0.6)?.id,
  );
});

test("ambiguous, chromatic, slash and extended contexts still return a catalog voicing", () => {
  for (const labels of [["C"], ["C", "F#", "Ab"], ["C/A", "Dm7", "G7"], ["Bb", "Eb", "F"]]) {
    const suggestion = complementaryChord(entries(...labels), () => 0.5);
    expect(suggestion).toBeDefined();
    expect(catalog.find(v => v.id === suggestion?.id)).toEqual(suggestion);
    expect(labels).not.toContain(suggestion?.label);
  }
});

test("when all triads are present, reuse avoids the last chord", () => {
  const context = catalog.filter(v => ["major", "minor", "dim"].includes(v.suffix))
    .map((v, i) => ({ id: String(i), voicingId: v.id }));
  const last = catalog.find(v => v.id === context.at(-1)?.voicingId);
  const suggestion = complementaryChord(context, () => 0.99);
  expect(suggestion).toBeDefined();
  expect(suggestion && `${suggestion.root}:${suggestion.suffix}`).not.toBe(last && `${last.root}:${last.suffix}`);
});

test("suggested fingerings stay near the preceding chord's fret position", () => {
  const high = catalog.find(v => v.label === "G" && Math.min(...v.frets.filter(f => f > 0)) >= 10);
  if (!high) throw new Error("Missing high G fixture");
  const context = [...entries("C", "F"), { id: "high", voicingId: high.id }];
  const suggestion = complementaryChord(context, () => 0);
  expect(suggestion?.label).toBe("Dm");
  expect(suggestion?.frets).toEqual([10, 12, 12, 10, 10, 10]);
});
