import { librarySchema } from "./types";
import type { Library } from "./types";
import { getVoicing } from "../chords/catalog";
import { matchingPianoVoicing } from "../chords/piano";
import { hasChords } from "./commands";
export const STORAGE_KEY = "mychords.library.v1";
const DATABASE = "mychords";
const STORE = "library";
const KEY = "current";
const empty: Library = { version: 1, songs: [] };
type StoredLibrary = { library: Library; legacyRaw?: string };
export type ReadResult =
  | { kind: "ok"; library: Library }
  | { kind: "error"; message: string; raw: string | null; legacyRaw: string | null };
export type WriteResult = { ok: true; library: Library } | { ok: false; message: string };
export function parseLibrary(value: unknown): Library {
  const library = librarySchema.parse(value);
  const ids = new Set<string>();
  for (const song of library.songs) {
    const allIds = [
      song.id,
      ...song.sections.flatMap((s) => [s.id, ...s.chords.map((c) => c.id)]),
    ];
    for (const id of allIds) {
      if (ids.has(id)) throw new Error("Duplicate IDs");
      ids.add(id);
    }
    for (const section of song.sections)
      for (const chord of section.chords) {
        const guitar = getVoicing(chord.voicingId);
        if (!guitar || (chord.pianoVoicingId && !matchingPianoVoicing(guitar, chord.pianoVoicingId)))
          throw new Error("Missing voicing");
      }
  }
  for (const playlist of library.playlists ?? []) {
    if (ids.has(playlist.id)) throw new Error("Duplicate IDs");
    ids.add(playlist.id);
    const members = new Set<string>();
    for (const songId of playlist.songIds) {
      if (members.has(songId) || !library.songs.some(song => song.id === songId))
        throw new Error("Invalid playlist member");
      members.add(songId);
    }
  }
  return library;
}

function readRecord(value: unknown): StoredLibrary {
  if (!value || typeof value !== "object" || !("library" in value)) {
    throw new Error("Missing library record");
  }
  const library = parseLibrary(value.library);
  return "legacyRaw" in value && typeof value.legacyRaw === "string"
    ? { library, legacyRaw: value.legacyRaw }
    : { library };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onblocked = () => {
      blocked = true;
      reject(new Error("Library database is blocked"));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

async function withRecord<T>(
  mode: IDBTransactionMode,
  apply: (value: unknown, store: IDBObjectStore) => T,
  durable = false,
): Promise<T> {
  const database = await openDatabase();
  database.onversionchange = () => database.close();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode, durable ? { durability: "strict" } : undefined);
      const store = transaction.objectStore(STORE);
      const request = store.get(KEY);
      let result: T;
      let failure: unknown;
      request.onsuccess = () => {
        try {
          result = apply(request.result, store);
        } catch (error) {
          failure = error;
          transaction.abort();
        }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure ?? transaction.error);
    });
  } finally {
    database.close();
  }
}

function getLegacy(): string | null {
  return window.localStorage.getItem(STORAGE_KEY);
}

function availableLegacy(): string | null {
  try {
    return getLegacy();
  } catch {
    return null;
  }
}

function rawText(value: unknown): string | null {
  try {
    return JSON.stringify(value) ?? null;
  } catch {
    return null;
  }
}

async function finishMigration(expected: string) {
  const removed = await withRecord("readonly", (value) => {
    if (readRecord(value).legacyRaw !== expected) return false;
    const legacy = getLegacy();
    if (legacy !== null && legacy !== expected) return false;
    if (legacy !== null) window.localStorage.removeItem(STORAGE_KEY);
    return true;
  });
  if (!removed) return;
  await withRecord("readwrite", (value, store) => {
    const record = readRecord(value);
    if (record.legacyRaw === expected) store.put({ library: record.library }, KEY);
  });
}

export async function readLibrary(): Promise<ReadResult> {
  let existingValue: unknown;
  let legacyRaw: string | null = null;
  try {
    const record = await withRecord("readwrite", (value, store) => {
      existingValue = value;
      let current: StoredLibrary;
      if (value !== undefined) {
        current = readRecord(value);
      } else {
        legacyRaw = getLegacy();
        current = legacyRaw === null
          ? { library: empty }
          : { library: parseLibrary(JSON.parse(legacyRaw)), legacyRaw };
      }

      const songs = current.library.songs.filter(song => hasChords(song) || song.keepEmpty);
      if (value !== undefined && songs.length === current.library.songs.length) return current;
      const ready = { ...current, library: {
        ...current.library,
        songs,
        ...(current.library.playlists && { playlists: current.library.playlists.map(playlist => ({
          ...playlist, songIds: playlist.songIds.filter(id => songs.some(song => song.id === id)),
        })) }),
      } };
      store.put(ready, KEY);
      return ready;
    }, true);
    if (record.legacyRaw !== undefined) {
      // The library is committed. A failed cleanup can be retried on the next launch.
      await finishMigration(record.legacyRaw).catch(() => {});
    }
    return { kind: "ok", library: record.library };
  } catch {
    if (existingValue === undefined) legacyRaw ??= availableLegacy();
    return {
      kind: "error",
      message: "Your saved library could not be opened. Its stored data has been preserved.",
      raw: existingValue === undefined ? legacyRaw : rawText(existingValue),
      legacyRaw,
    };
  }
}

function writeFailure(): WriteResult {
  return {
    ok: false,
    message: "Could not save on this browser. Your changes are still here. Free some storage and try again.",
  };
}

export async function updateLibrary(update: (library: Library) => Library): Promise<WriteResult> {
  try {
    const library = await withRecord("readwrite", (value, store) => {
      const record = readRecord(value);
      const next = update(record.library);
      if (next === record.library) return next;
      const library = parseLibrary(next);
      store.put({ ...record, library }, KEY);
      return library;
    });
    return { ok: true, library };
  } catch {
    return writeFailure();
  }
}

export async function resetLibrary(legacyRaw: string | null): Promise<WriteResult> {
  try {
    const replaced = await withRecord("readwrite", (value, store) => {
      if (value !== undefined) {
        try {
          readRecord(value);
          return false;
        } catch {
          // The recovery action may replace an unreadable library.
        }
      }
      if (legacyRaw !== null && getLegacy() !== legacyRaw) return false;
      store.put(legacyRaw === null ? { library: empty } : { library: empty, legacyRaw }, KEY);
      return true;
    }, true);
    if (!replaced) return { ok: false, message: "Your stored data has changed. Close this dialog and retry opening it." };
    if (legacyRaw !== null) await finishMigration(legacyRaw).catch(() => {});
    return { ok: true, library: empty };
  } catch {
    return writeFailure();
  }
}
