import { beforeEach, expect, test } from "vitest";
import { catalog } from "../chords/catalog";
import { createBackup, mergeLibrary, parseBackup } from "./backup";
import { readLibrary, updateLibrary } from "./storage";
import type { Library, Song } from "./types";

const chordId = catalog[0].id;
const song = (id: string, name: string): Song => ({
  id, name, updatedAt: "2026-12-01T12:00:00.000Z",
  sections: [{ id: `${id}-section`, name: "Verse", chords: [{ id: `${id}-chord`, voicingId: chordId }] }],
});
const library = (songs: Song[], playlists: Library["playlists"] = []): Library => ({ version: 1, songs, playlists });

beforeEach(() => localStorage.clear());

test("a backup round trips the complete saved library", () => {
  const original = library([song("a", "One")], [{ id: "list", name: "Practice", songIds: ["a"] }]);
  const raw = createBackup(original, new Date("2026-12-01T12:00:00.000Z"));
  expect(JSON.parse(raw)).toMatchObject({ format: "mychords-backup", version: 1, exportedAt: "2026-12-01T12:00:00.000Z" });
  expect(parseBackup(raw)).toEqual(original);
});

test("invalid or incompatible backups cannot be imported", () => {
  const original = library([song("a", "One")]);
  expect(() => parseBackup("{")).toThrow("valid JSON");
  expect(() => parseBackup(JSON.stringify({ ...JSON.parse(createBackup(original)), version: 2 }))).toThrow("supported");
  expect(() => parseBackup(createBackup(library([{ ...song("a", "One"), sections: [{ id: "section", name: "Verse", chords: [{ id: "chord", voicingId: "missing" }] }] }])))).toThrow("invalid");
  expect(() => parseBackup(createBackup(library([song("a", "One")], [{ id: "list", name: "Bad", songIds: ["missing"] }])))).toThrow("invalid");
});

test("merge preserves identical songs and remaps changed copies in imported playlists", () => {
  const current = library([song("same", "Local"), song("unchanged", "Same")], [
    { id: "list", name: "Practice", songIds: ["same"] },
  ]);
  const incoming = library([song("same", "Backup"), song("unchanged", "Same"), song("new", "New")], [
    { id: "list", name: "Practice", songIds: ["same", "unchanged", "new"] },
  ]);
  const merged = mergeLibrary(current, incoming);
  expect(merged.songs).toHaveLength(4);
  expect(merged.songs[0]).toEqual(current.songs[0]);
  expect(merged.songs[1]).toEqual(current.songs[1]);
  const imported = merged.songs.find(item => item.name === "Backup")!;
  expect(imported.id).not.toBe("same");
  expect(imported.sections[0].id).not.toBe("same-section");
  expect(merged.playlists).toEqual([
    current.playlists![0],
    { id: expect.not.stringMatching(/^list$/), name: "Practice", songIds: [imported.id, "unchanged", "new"] },
  ]);
  expect(parseBackup(createBackup(merged))).toEqual(merged);
});

test("merge skips an identical playlist and keeps distinct IDs distinct", () => {
  const original = library([song("a", "One")], [{ id: "list", name: "Practice", songIds: ["a"] }]);
  expect(mergeLibrary(original, original)).toEqual(original);
  const reordered = { sections: original.songs[0].sections, updatedAt: original.songs[0].updatedAt, name: "One", id: "a" };
  expect(mergeLibrary(original, library([reordered], original.playlists)).songs).toHaveLength(1);
  expect(mergeLibrary(original, library([song("b", "One")])).songs).toHaveLength(2);
});

test("a failed IndexedDB write leaves the entire library unchanged", async () => {
  const original = library([song("a", "One")]);
  await readLibrary();
  expect(await updateLibrary(() => original)).toMatchObject({ ok: true });
  const incoming = library([song("b", "Two")]);
  const failed = await updateLibrary(stored => {
    mergeLibrary(stored, incoming);
    throw new Error("write failed");
  });
  expect(failed).toMatchObject({ ok: false });
  expect(await readLibrary()).toEqual({ kind: "ok", library: original });
});
