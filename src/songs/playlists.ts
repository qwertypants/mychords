import type { Library, Playlist } from "./types";

export function createPlaylist(library: Library, playlist: Playlist): Library {
  return { ...library, playlists: [...(library.playlists ?? []), playlist] };
}

export function renamePlaylist(library: Library, id: string, name: string): Library {
  return { ...library, playlists: (library.playlists ?? []).map(playlist =>
    playlist.id === id ? { ...playlist, name } : playlist,
  ) };
}

export function deletePlaylist(library: Library, id: string): Library {
  return { ...library, playlists: (library.playlists ?? []).filter(playlist => playlist.id !== id) };
}

export function addToPlaylist(library: Library, playlistId: string, songId: string): Library {
  if (!library.songs.some(song => song.id === songId)) return library;
  return { ...library, playlists: (library.playlists ?? []).map(playlist =>
    playlist.id === playlistId && !playlist.songIds.includes(songId)
      ? { ...playlist, songIds: [...playlist.songIds, songId] }
      : playlist,
  ) };
}

export function removeFromPlaylist(library: Library, playlistId: string, songId: string): Library {
  return { ...library, playlists: (library.playlists ?? []).map(playlist =>
    playlist.id === playlistId
      ? { ...playlist, songIds: playlist.songIds.filter(id => id !== songId) }
      : playlist,
  ) };
}

export function moveInPlaylist(library: Library, playlistId: string, songId: string, toIndex: number): Library {
  return { ...library, playlists: (library.playlists ?? []).map(playlist => {
    if (playlist.id !== playlistId || !playlist.songIds.includes(songId)) return playlist;
    const next = playlist.songIds.filter(id => id !== songId);
    next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, songId);
    return { ...playlist, songIds: next };
  }) };
}
