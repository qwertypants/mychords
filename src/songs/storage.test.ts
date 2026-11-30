import { expect, test, beforeEach, vi } from "vitest";
import { readLibrary, resetLibrary, updateLibrary, STORAGE_KEY } from "./storage";
import { newSong, addSection, addChord } from "./commands";
import { catalog } from "../chords/catalog";
beforeEach(() => localStorage.clear());
test("empty storage and valid save roundtrip", async () => {
  expect(await readLibrary()).toEqual({
    kind: "ok",
    library: { version: 1, songs: [] },
  });
  let song = addSection(newSong("Idea"), "Verse");
  song = addChord(song, song.sections[0].id, catalog[0].id);
  const library = { version: 1 as const, songs: [song] };
  expect(await updateLibrary(() => library)).toEqual({ ok: true, library });
  expect(await readLibrary()).toEqual({ kind: "ok", library });
});
test.each([
  "{bad",
  '{"version":2,"songs":[]}',
  JSON.stringify({ version: 1, songs: [{ id: "bad" }] }),
])("preserves unreadable raw data %s", async (raw) => {
  localStorage.setItem(STORAGE_KEY, raw);
  expect((await readLibrary()).kind).toBe("error");
  expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
});
test("rejects missing references and duplicated IDs", async () => {
  let song = addSection(newSong("Idea"), "Verse");
  song = addChord(song, song.sections[0].id, "missing");
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: 1, songs: [song] }),
  );
  expect((await readLibrary()).kind).toBe("error");
  song = addSection(newSong("Idea"), "Verse");
  song = addChord(song, song.sections[0].id, catalog[0].id);
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: 1, songs: [song, song] }),
  );
  expect((await readLibrary()).kind).toBe("error");
});
test("preserves an unreadable playlist record for recovery", async () => {
  const raw = JSON.stringify({ version: 1, songs: [], playlists: [{ id: "list", name: "Practice", songIds: ["missing"] }] });
  localStorage.setItem(STORAGE_KEY, raw);
  expect(await readLibrary()).toMatchObject({ kind: "error", raw });
  expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
});
test("failed migration and reset preserve the source until a successful commit", async () => {
  const raw = JSON.stringify({ version: 1, songs: [] });
  localStorage.setItem(STORAGE_KEY, raw);
  const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
    throw new DOMException("Full", "QuotaExceededError");
  });
  try {
    expect(await readLibrary()).toMatchObject({ kind: "error", raw });
    expect(await resetLibrary(raw)).toMatchObject({ ok: false });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
  } finally {
    put.mockRestore();
  }
  expect(await readLibrary()).toEqual({ kind: "ok", library: { version: 1, songs: [] } });
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});

test("a committed migration can retry cleanup without overwriting newer songs", async () => {
  const legacy = addSection(newSong("Before"), "Verse");
  const song = addChord(legacy, legacy.sections[0].id, catalog[0].id);
  const raw = JSON.stringify({ version: 1, songs: [song] });
  localStorage.setItem(STORAGE_KEY, raw);
  const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new Error("Denied"); });
  try {
    expect(await readLibrary()).toEqual({ kind: "ok", library: { version: 1, songs: [song] } });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
    expect(await updateLibrary(() => ({ version: 1, songs: [] }))).toMatchObject({ ok: true });
  } finally {
    remove.mockRestore();
  }
  expect(await readLibrary()).toEqual({ kind: "ok", library: { version: 1, songs: [] } });
  expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
});

test("a changed legacy copy is kept and cannot overwrite IndexedDB", async () => {
  const raw = JSON.stringify({ version: 1, songs: [] });
  localStorage.setItem(STORAGE_KEY, raw);
  const remove = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new Error("Denied"); });
  try {
    expect((await readLibrary()).kind).toBe("ok");
  } finally {
    remove.mockRestore();
  }
  localStorage.setItem(STORAGE_KEY, "changed");
  expect((await readLibrary()).kind).toBe("ok");
  expect(localStorage.getItem(STORAGE_KEY)).toBe("changed");
});

test("an unavailable database leaves localStorage intact", async () => {
  const raw = JSON.stringify({ version: 1, songs: [] });
  localStorage.setItem(STORAGE_KEY, raw);
  const open = vi.spyOn(indexedDB, "open").mockImplementation(() => { throw new Error("Denied"); });
  try {
    expect(await readLibrary()).toMatchObject({ kind: "error", raw });
    expect(await updateLibrary((library) => library)).toMatchObject({ ok: false });
    expect(localStorage.getItem(STORAGE_KEY)).toBe(raw);
  } finally {
    open.mockRestore();
  }
});

test("a stale recovery dialog cannot replace a library recovered by another tab", async () => {
  localStorage.setItem(STORAGE_KEY, "broken");
  expect(await readLibrary()).toMatchObject({ kind: "error", raw: "broken" });
  const verse = addSection(newSong("Recovered"), "Verse");
  const song = addChord(verse, verse.sections[0].id, catalog[0].id);
  const library = { version: 1, songs: [song] };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
  expect(await readLibrary()).toEqual({ kind: "ok", library });

  expect(await resetLibrary("broken")).toMatchObject({ ok: false });
  expect(await readLibrary()).toEqual({ kind: "ok", library });
});
