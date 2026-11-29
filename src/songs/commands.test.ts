import { expect, test, vi } from "vitest";
import {
  newSong,
  addSection,
  addChord,
  moveChord,
  replaceChordVoicing,
  removeSection,
  renameSection,
  removeChord,
} from "./commands";
test.each([0, 0.9])("new songs get a random one or two word name (%s)", (randomValue) => {
  vi.spyOn(Math, "random").mockReturnValue(randomValue);
  try {
    const song = newSong();
    expect(song.name.trim().split(/\s+/)).toHaveLength(randomValue < 0.5 ? 1 : 2);
  } finally {
    vi.restoreAllMocks();
  }
});
test("newSong preserves an explicitly supplied name", () => {
  expect(newSong("Idea").name).toBe("Idea");
});
test("duplicate voicings remain independent and reorder immutably", () => {
  let s = addSection(newSong("Idea"), "Verse");
  const id = s.sections[0].id;
  s = addChord(s, id, "C");
  s = addChord(s, id, "G");
  s = addChord(s, id, "C");
  const before = structuredClone(s),
    entry = s.sections[0].chords[2].id;
  const moved = moveChord(s, id, entry, id, 0);
  expect(moved.sections[0].chords.map((c) => c.voicingId)).toEqual([
    "C",
    "C",
    "G",
  ]);
  expect(moved.sections[0].chords[0].id).toBe(entry);
  expect(s).toEqual(before);
  expect(moveChord(s, id, "missing", id, 1)).toEqual(s);
});
test("changing a shape preserves the chord occurrence and its neighbors", () => {
  let song = addSection(newSong("Idea"), "Verse");
  const sectionId = song.sections[0].id;
  song = addChord(song, sectionId, "C:first");
  song = addChord(song, sectionId, "C:first");
  const [first, second] = song.sections[0].chords;
  const changed = replaceChordVoicing(song, sectionId, first.id, "C:second");
  expect(changed.sections[0].chords).toEqual([
    { id: first.id, voicingId: "C:second" },
    second,
  ]);
  expect(song.sections[0].chords[0].voicingId).toBe("C:first");
  expect(replaceChordVoicing(song, sectionId, "missing", "C:second")).toBe(song);
  expect(replaceChordVoicing(song, sectionId, first.id, "C:first")).toBe(song);
});
test("rename and removal preserve other sections", () => {
  let s = addSection(addSection(newSong("Song"), "Verse"), "Chorus");
  s = renameSection(s, s.sections[0].id, "Intro");
  expect(s.sections.map((x) => x.name)).toEqual(["Intro", "Chorus"]);
  s = addChord(s, s.sections[0].id, "C");
  s = removeChord(s, s.sections[0].id, s.sections[0].chords[0].id);
  expect(s.sections[0].chords).toEqual([]);
  s = removeSection(s, s.sections[0].id);
  expect(s.sections.map((x) => x.name)).toEqual(["Chorus"]);
});

test("moving across sections preserves exact occurrences and updates both lists immutably", () => {
  const song = {
    id: "song", name: "Idea", updatedAt: "2026-11-28T00:00:00.000Z",
    sections: [
      { id: "verse", name: "Verse", chords: [{ id: "a", voicingId: "C:first" }, { id: "b", voicingId: "C:second" }] },
      { id: "chorus", name: "Chorus", chords: [{ id: "c", voicingId: "C:second" }] },
      { id: "empty", name: "Bridge", chords: [] },
    ],
  };
  const before = structuredClone(song);
  const moved = moveChord(song, "verse", "b", "chorus", 0);
  expect(moved.sections[0].chords).toEqual([{ id: "a", voicingId: "C:first" }]);
  expect(moved.sections[1].chords).toEqual([{ id: "b", voicingId: "C:second" }, { id: "c", voicingId: "C:second" }]);
  expect(moved.sections[2]).toBe(song.sections[2]);
  expect(song).toEqual(before);
  expect(moveChord(song, "verse", "b", "chorus", 99).sections[1].chords.map(c => c.id)).toEqual(["c", "b"]);
  const emptied = moveChord(moved, "verse", "a", "empty", -1);
  expect(emptied.sections[0].chords).toEqual([]);
  expect(emptied.sections[2].chords).toEqual([{ id: "a", voicingId: "C:first" }]);
  expect(moveChord(song, "verse", "b", "missing", 0)).toBe(song);
  expect(moveChord(song, "missing", "b", "chorus", 0)).toBe(song);
  expect(moveChord(song, "verse", "missing", "chorus", 0)).toBe(song);
  expect(moveChord(song, "verse", "a", "verse", 0)).toBe(song);
});
