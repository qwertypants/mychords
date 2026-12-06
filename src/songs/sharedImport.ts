import { hasChords } from "./commands";
import { createId } from "./createId";
import type { Library, Playlist, Song } from "./types";
import type { SharedContent } from "./share";

export type SongDestination = { kind: "songs" } | { kind: "playlist"; id: string } | { kind: "new-playlist"; name: string; id: string };
export type ImportResult = { kind: "song"; song: Song } | { kind: "playlist"; playlist: Playlist };

function signature(song: Song): string {
  return JSON.stringify([song.name, song.sections.map(section => [section.name, section.chords.map(chord => [chord.voicingId, chord.pianoVoicingId])])]);
}

function freshSong(song: Song): Song {
  return {
    ...song, id: createId(), updatedAt: new Date().toISOString(),
    ...(!hasChords(song) && { keepEmpty: true as const }),
    sections: song.sections.map(section => ({
      ...section, id: createId(), chords: section.chords.map(chord => ({ ...chord, id: createId() })),
    })),
  };
}

export function importSharedContent(library: Library, content: SharedContent, destination: SongDestination): { library: Library; result: ImportResult } {
  const songs = [...library.songs];
  const used = new Set<string>();
  function resolve(song: Song): Song {
    const key = signature(song);
    const match = songs.find(item => !used.has(item.id) && signature(item) === key);
    const saved = match ?? freshSong(song);
    if (!match) songs.push(saved);
    if (content.kind === "playlist") used.add(saved.id);
    return saved;
  }
  if (content.kind === "playlist") {
    const playlist: Playlist = { id: createId(), name: content.name, songIds: content.songs.map(song => resolve(song).id) };
    return { library: { ...library, songs, playlists: [...(library.playlists ?? []), playlist] }, result: { kind: "playlist", playlist } };
  }
  const song = resolve(content.song);
  let playlists = library.playlists ?? [];
  if (destination.kind === "new-playlist") {
    const name = destination.name.trim();
    if (!name || name.length > 200) throw new Error("Enter a playlist name of up to 200 characters.");
    playlists = [...playlists, { id: destination.id, name, songIds: [song.id] }];
  } else if (destination.kind === "playlist") {
    if (!playlists.some(playlist => playlist.id === destination.id)) throw new Error("This playlist no longer exists. Choose another playlist.");
    playlists = playlists.map(playlist => playlist.id === destination.id && !playlist.songIds.includes(song.id)
      ? { ...playlist, songIds: [...playlist.songIds, song.id] } : playlist);
  }
  return { library: { ...library, songs, playlists }, result: { kind: "song", song } };
}
