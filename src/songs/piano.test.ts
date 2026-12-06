import { expect, test } from "vitest";
import { addChord, addSection, moveChord, newSong, replaceChordVoicing } from "./commands";
import { createBackup, mergeLibrary, parseBackup } from "./backup";
import { createPlaylistShareUrl, createShareUrl, readSharedContent } from "./share";
import { importSharedContent } from "./sharedImport";
import { songPreview } from "./preview";
import type { Library } from "./types";

const openC = "C:major:-1,3,2,0,1,0";
const highC = "C:major:8,10,10,9,8,8";
const firstInversion = "piano:C:major:4";
const origin = "https://example.test/mychords/";
const verse = (song: ReturnType<typeof newSong>) => song.sections[0].chords[0];

test("guitar shapes and piano inversions remain independent when editing a chord", () => {
  let song = addSection(addSection(newSong("Idea"), "Verse"), "Chorus");
  const [verseId, chorusId] = song.sections.map(section => section.id);
  song = addChord(song, verseId, openC);
  const { id } = verse(song);
  song = replaceChordVoicing(song, verseId, id, firstInversion);
  expect(verse(song)).toEqual({ id, voicingId: openC, pianoVoicingId: firstInversion });
  song = replaceChordVoicing(song, verseId, id, highC);
  expect(verse(song)).toEqual({ id, voicingId: highC, pianoVoicingId: firstInversion });
  const moved = moveChord(song, verseId, id, chorusId, 0);
  expect(moved.sections[1].chords[0]).toEqual(verse(song));
  expect(songPreview(moved, chorusId, "piano")[0].voicing).toMatchObject({ id: firstInversion, midi: [64, 67, 72] });
  expect(songPreview(moved, chorusId)[0].voicing.id).toBe(highC);
  const changed = replaceChordVoicing(song, verseId, id, "A:minor:-1,0,2,2,1,0");
  expect(verse(changed)).toEqual({ id, voicingId: "A:minor:-1,0,2,2,1,0" });
});

test("backups and both share formats preserve piano voicings and compare exact contents", () => {
  const empty = addSection(newSong("Idea"), "Verse");
  const section = empty.sections[0].id;
  const original = addChord(empty, section, openC);
  const song = replaceChordVoicing(original, section, verse(original).id, firstInversion);
  const playlist = { id: "set", name: "Set", songIds: [song.id] };
  const saved: Library = { version: 1, songs: [song], playlists: [playlist] };
  expect(parseBackup(createBackup(saved))).toEqual(saved);
  const old: Library = { version: 1, songs: [{ ...original, updatedAt: song.updatedAt }] };
  expect(mergeLibrary(old, saved).songs).toHaveLength(2);
  for (const link of [createShareUrl(song, origin), createPlaylistShareUrl(playlist, [song], origin)]) {
    const shared = readSharedContent(link);
    if (!shared) throw new Error("Missing preview");
    const restored = shared.kind === "song" ? shared.song : shared.songs[0];
    expect(verse(restored)).toMatchObject({ voicingId: openC, pianoVoicingId: firstInversion });
    const imported = importSharedContent(old, shared, { kind: "songs" }).library;
    expect(imported.songs).toHaveLength(2);
    expect(importSharedContent(imported, shared, { kind: "songs" }).library.songs).toHaveLength(2);
  }
  verse(song).pianoVoicingId = "piano:D:major:4";
  expect(() => parseBackup(createBackup(saved))).toThrow(/invalid/);
  expect(() => createShareUrl(song, origin)).toThrow();
});
