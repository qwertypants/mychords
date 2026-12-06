import { z } from "zod";
import { createId } from "./createId";
import { parseLibrary } from "./storage";
import type { Library, Song } from "./types";

export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
export type BackupImportResult =
  | { ok: true; library: Library; addedSongs: number; addedPlaylists: number }
  | { ok: false; message: string };
const backupSchema = z.object({
  format: z.literal("mychords-backup"),
  version: z.literal(1),
  exportedAt: z.iso.datetime(),
  library: z.unknown(),
});

export function createBackup(library: Library, exportedAt = new Date()): string {
  return JSON.stringify({
    format: "mychords-backup",
    version: 1,
    exportedAt: exportedAt.toISOString(),
    library,
  }, null, 2);
}

export function parseBackup(raw: string): Library {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("This file is not valid JSON.");
  }
  const backup = backupSchema.safeParse(value);
  if (!backup.success) throw new Error("This is not a supported MyChords backup.");
  try {
    return parseLibrary(backup.data.library);
  } catch {
    throw new Error("This backup has invalid songs, playlists, or chord shapes.");
  }
}

function unusedId(used: Set<string>): string {
  let id = createId();
  while (used.has(id)) id = createId();
  used.add(id);
  return id;
}

function claimId(id: string, used: Set<string>): string {
  if (used.has(id)) return unusedId(used);
  used.add(id);
  return id;
}

function songIds(song: Song): string[] {
  return [song.id, ...song.sections.flatMap(section => [section.id, ...section.chords.map(chord => chord.id)])];
}

function sameSong(a: Song, b: Song): boolean {
  return a.id === b.id && a.name === b.name && a.updatedAt === b.updatedAt &&
    a.keepEmpty === b.keepEmpty && a.sections.length === b.sections.length &&
    a.sections.every((section, index) => {
      const other = b.sections[index];
      return section.id === other.id && section.name === other.name &&
        section.chords.length === other.chords.length &&
        section.chords.every((chord, chordIndex) => chord.id === other.chords[chordIndex].id &&
          chord.voicingId === other.chords[chordIndex].voicingId &&
          chord.pianoVoicingId === other.chords[chordIndex].pianoVoicingId);
    });
}

export function mergeLibrary(current: Library, incoming: Library): Library {
  const used = new Set(current.songs.flatMap(songIds));
  for (const playlist of current.playlists ?? []) used.add(playlist.id);
  const songs = [...current.songs];
  const mappedSongs = new Map<string, string>();
  for (const song of incoming.songs) {
    const local = current.songs.find(item => item.id === song.id);
    if (local && sameSong(local, song)) {
      mappedSongs.set(song.id, local.id);
      continue;
    }
    const id = claimId(song.id, used);
    mappedSongs.set(song.id, id);
    songs.push({
      ...song,
      id,
      sections: song.sections.map(section => ({
        ...section,
        id: claimId(section.id, used),
        chords: section.chords.map(chord => ({ ...chord, id: claimId(chord.id, used) })),
      })),
    });
  }
  const playlists = [...(current.playlists ?? [])];
  for (const playlist of incoming.playlists ?? []) {
    const songIds = playlist.songIds.map(id => mappedSongs.get(id)!);
    const local = playlists.find(item => item.id === playlist.id);
    if (local && local.name === playlist.name && JSON.stringify(local.songIds) === JSON.stringify(songIds)) continue;
    playlists.push({ ...playlist, id: claimId(playlist.id, used), songIds });
  }
  return { version: 1, songs, ...(playlists.length || current.playlists || incoming.playlists ? { playlists } : {}) };
}
