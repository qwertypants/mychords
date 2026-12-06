import { createId } from "./createId";
import { z } from "zod";
import { getVoicing } from "../chords/catalog";
import { Unzlib, zlibSync } from "fflate";
import { matchingPianoVoicing } from "../chords/piano";
import { chordVoicingSchema } from "./types";
import type { Playlist, Song } from "./types";

export const MAX_SHARE_URL = 8000;
const MAX_PAYLOAD_BYTES = 32 * 1024;
const guitarSnapshotSchema = z.object({
  version: z.literal(1),
  name: z.string().max(200),
  sections: z.array(z.object({
    name: z.string().max(200),
    chords: z.array(z.string().min(1).refine((id) => Boolean(getVoicing(id)))),
  })),
});

const pianoSnapshotSchema = z.object({
  version: z.literal(2),
  name: z.string().max(200),
  sections: z.array(z.object({
    name: z.string().max(200),
    chords: z.array(chordVoicingSchema.refine(({ voicingId, pianoVoicingId }) => {
      const guitar = getVoicing(voicingId);
      return Boolean(guitar && (!pianoVoicingId || matchingPianoVoicing(guitar, pianoVoicingId)));
    })),
  })),
}).refine(snapshot => snapshot.sections.some(section => section.chords.some(chord => chord.pianoVoicingId)));
const snapshotSchema = z.discriminatedUnion("version", [guitarSnapshotSchema, pianoSnapshotSchema]);

export function createShareUrl(song: Song, location: string): string {
  const snapshot = snapshotSong(song);
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  if (bytes.length > MAX_PAYLOAD_BYTES) throw new Error("This song is too large to share as a link.");
  const encoded = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const url = new URL(location);
  url.search = "";
  url.hash = "";
  url.searchParams.set("song", encoded);
  if (url.href.length > MAX_SHARE_URL) throw new Error("This song is too large to share as a link.");
  return url.href;
}

export function readSharedSong(location: string): Song | null {
  try {
    if (location.length > MAX_SHARE_URL) throw new Error();
    const url = new URL(location);
    const values = url.searchParams.getAll("song");
    if (!values.length) return null;
    const encoded = values[0];
    if (url.searchParams.has("playlist") || values.length !== 1 || url.href.length > MAX_SHARE_URL || !/^[A-Za-z0-9_-]+$/.test(encoded)) throw new Error();
    const bytes = Uint8Array.from(atob(encoded.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
    if (bytes.length > MAX_PAYLOAD_BYTES) throw new Error();
    const snapshot = snapshotSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    return materialize(snapshot);
  } catch {
    throw new Error("This shared song link is invalid, unsupported, or too large. Your saved songs have not changed.");
  }
}

export type SharedContent = { kind: "song"; song: Song } | { kind: "playlist"; name: string; songs: Song[] };
export const MAX_PLAYLIST_BYTES = 256 * 1024;
const playlistName = z.string().trim().min(1).max(200);
const playlistSnapshotSchema = z.discriminatedUnion("version", [
  z.object({ version: z.literal(1), name: playlistName, songs: z.array(guitarSnapshotSchema) }),
  z.object({ version: z.literal(2), name: playlistName, songs: z.array(snapshotSchema) }),
]);

function snapshotSong(song: Song) {
  if (song.sections.some(section => section.chords.some(chord => chord.pianoVoicingId))) {
    return pianoSnapshotSchema.parse({ version: 2, name: song.name, sections: song.sections.map(section => ({
      name: section.name, chords: section.chords.map(({ voicingId, pianoVoicingId }) => ({ voicingId, pianoVoicingId })),
    })) });
  }
  return guitarSnapshotSchema.parse({ version: 1, name: song.name, sections: song.sections.map(section => ({
    name: section.name, chords: section.chords.map(chord => chord.voicingId),
  })) });
}

function materialize(snapshot: z.infer<typeof snapshotSchema>): Song {
  return { id: createId(), name: snapshot.name, updatedAt: new Date().toISOString(),
    sections: snapshot.sections.map(section => ({ id: createId(), name: section.name,
      chords: section.chords.map(chord => ({
        id: createId(), ...(typeof chord === "string" ? { voicingId: chord } : chord),
      })),
    })),
  };
}

export function createPlaylistShareUrl(playlist: Playlist, songs: Song[], location: string): string {
  const ordered = playlist.songIds.map(id => {
    const song = songs.find(item => item.id === id);
    if (!song) throw new Error("This playlist has a missing song and cannot be shared.");
    return snapshotSong(song);
  });
  const version = ordered.some(song => song.version === 2) ? 2 : 1;
  const snapshot = playlistSnapshotSchema.parse({ version, name: playlist.name, songs: ordered });
  const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
  if (bytes.length > MAX_PLAYLIST_BYTES) throw new Error("This playlist is too large to share as a link.");
  const compressed = zlibSync(bytes);
  const encoded = btoa(Array.from(compressed, byte => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  const url = new URL(location);
  url.search = "";
  url.hash = "";
  url.searchParams.set("playlist", `${version}.${encoded}`);
  if (url.href.length > MAX_SHARE_URL) throw new Error("This playlist is too large to share as a link.");
  return url.href;
}

function decompress(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 6) throw new Error("Incomplete playlist");
  const chunks: Uint8Array[] = [];
  let size = 0;
  let finished = false;
  const stream = new Unzlib((chunk, final) => {
    size += chunk.length;
    if (size > MAX_PLAYLIST_BYTES) throw new Error("Too large");
    chunks.push(chunk);
    finished = final;
  });
  // Feed bounded chunks so a small compressed input cannot allocate an unbounded output.
  for (let offset = 0; offset < bytes.length; offset += 128) {
    stream.push(bytes.subarray(offset, offset + 128), offset + 128 >= bytes.length);
  }
  if (!finished) throw new Error("Incomplete playlist");
  const output = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length; }
  let a = 1, b = 0;
  for (const byte of output) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  const checksum = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(bytes.length - 4);
  if ((b * 65536 + a) >>> 0 !== checksum) throw new Error("Invalid playlist checksum");
  return output;
}

export function readSharedContent(location: string): SharedContent | null {
  let kind = "song";
  try {
    if (location.length > MAX_SHARE_URL) throw new Error();
    const url = new URL(location);
    const songs = url.searchParams.getAll("song");
    const playlists = url.searchParams.getAll("playlist");
    kind = playlists.length ? "playlist" : "song";
    if (!songs.length && !playlists.length) return null;
    if (songs.length + playlists.length !== 1) throw new Error();
    if (songs.length) {
      const song = readSharedSong(location);
      return song ? { kind: "song", song } : null;
    }
    const match = /^([12])\.([A-Za-z0-9_-]+)$/.exec(playlists[0]);
    if (!match) throw new Error();
    const bytes = Uint8Array.from(atob(match[2].replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
    const snapshot = playlistSnapshotSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(decompress(bytes))));
    if (snapshot.version !== Number(match[1])) throw new Error();
    return { kind: "playlist", name: snapshot.name, songs: snapshot.songs.map(materialize) };
  } catch {
    throw new Error(`This shared ${kind} link is invalid, unsupported, or too large. Your saved songs have not changed.`);
  }
}
