import { beforeEach, expect, it, vi } from "vitest";
import { catalog } from "../chords/catalog";
import { addChord, addSection, newSong } from "./commands";
import { importSharedContent } from "./sharedImport";
import type { Library } from "./types";
import { readLibrary, updateLibrary } from "./storage";

function song(name = "Idea") {
  const draft = addSection(newSong(name), "Verse");
  return addChord(addChord(draft, draft.sections[0].id, catalog[0].id), draft.sections[0].id, catalog[0].id);
}
const empty: Library = { version: 1, songs: [] };
beforeEach(() => localStorage.clear());

it("reuses exact songs despite different IDs and timestamps and avoids duplicate membership", () => {
  const original = song();
  const existing: Library = { ...empty, songs: [original], playlists: [{ id: "list", name: "Practice", songIds: [original.id] }] };
  const result = importSharedContent(existing, { kind: "song", song: song() }, { kind: "playlist", id: "list" });
  expect(result.library.songs).toEqual([original]);
  expect(result.library.playlists).toEqual(existing.playlists);
  expect(result.result).toEqual({ kind: "song", song: original });
});

it("keeps changed versions and fresh occurrence IDs and saves membership together", () => {
  const original = song();
  const changed = song(); changed.sections[0].name = "Chorus";
  const imported = importSharedContent({ ...empty, songs: [original] }, { kind: "song", song: changed }, { kind: "new-playlist", id: "list", name: " Set " });
  expect(imported.library.songs).toHaveLength(2);
  const saved = imported.library.songs[1];
  const ids = [saved.id, saved.sections[0].id, ...saved.sections[0].chords.map(item => item.id)];
  expect(new Set(ids).size).toBe(4);
  expect(ids).not.toContain(changed.id);
  expect(ids).not.toContain(changed.sections[0].chords[0].id);
  expect(imported.library.playlists).toEqual([{ id: "list", name: "Set", songIds: [saved.id] }]);
});

it("preserves playlist order, empty playlists, and repeated identical song slots", () => {
  const a = song("A"), b = song("B");
  const imported = importSharedContent({ ...empty, songs: [a] }, { kind: "playlist", name: "Set", songs: [b, a, a] }, { kind: "songs" });
  expect(imported.result.kind).toBe("playlist");
  const playlist = imported.library.playlists![0];
  expect(playlist.songIds.map(id => imported.library.songs.find(item => item.id === id)?.name)).toEqual(["B", "A", "A"]);
  expect(new Set(playlist.songIds).size).toBe(3);
  expect(playlist.songIds[1]).toBe(a.id);
  const again = importSharedContent(imported.library, { kind: "playlist", name: "Set", songs: [b, a, a] }, { kind: "songs" });
  expect(again.library.songs).toHaveLength(3);
  expect(again.library.playlists).toHaveLength(2);
  expect(importSharedContent(empty, { kind: "playlist", name: "Empty", songs: [] }, { kind: "songs" }).library.playlists![0].songIds).toEqual([]);
});

it("does not save a song when the selected playlist has disappeared", () => {
  expect(() => importSharedContent(empty, { kind: "song", song: song() }, { kind: "playlist", id: "missing" })).toThrow(/no longer exists/);
  expect(empty.songs).toEqual([]);
});

it("rolls back the entire import after a failed write and can retry", async () => {
  await readLibrary();
  const content = { kind: "playlist", name: "Set", songs: [song("A"), song("B")] } as const;
  const apply = (library: Library) => importSharedContent(library, { ...content, songs: [...content.songs] }, { kind: "songs" }).library;
  const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new DOMException("Full", "QuotaExceededError"); });
  expect(await updateLibrary(apply)).toMatchObject({ ok: false });
  put.mockRestore();
  expect(await readLibrary()).toEqual({ kind: "ok", library: empty });
  expect(await updateLibrary(apply)).toMatchObject({ ok: true });
  const stored = await readLibrary();
  expect(stored).toMatchObject({ kind: "ok", library: { songs: [{ name: "A" }, { name: "B" }], playlists: [{ name: "Set" }] } });
});

it("keeps an explicitly saved empty shared song across reload", async () => {
  await readLibrary();
  await updateLibrary(library => importSharedContent(library, { kind: "song", song: newSong("Empty idea") }, { kind: "songs" }).library);
  expect(await readLibrary()).toMatchObject({ kind: "ok", library: { songs: [{ name: "Empty idea", sections: [] }] } });
});
