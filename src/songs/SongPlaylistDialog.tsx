import { useState } from "react";
import { ConfirmDialog } from "../ConfirmDialog";
import type { Playlist, Song } from "./types";

export function SongPlaylistDialog({ song, playlists, onAdd, onRemove, error, onClose }: {
  song: Song;
  playlists: Playlist[];
  onAdd: (playlistId: string, songId: string) => Promise<boolean>;
  onRemove: (playlistId: string, songId: string) => Promise<boolean>;
  error: string | null;
  onClose: () => void;
}) {
  const [membership, setMembership] = useState<string[]>(() =>
    playlists.filter(playlist => playlist.songIds.includes(song.id)).map(playlist => playlist.id),
  );
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    let saved = true;
    for (const playlist of playlists) {
      const chosen = membership.includes(playlist.id);
      const has = playlist.songIds.includes(song.id);
      if (chosen !== has) saved = await (chosen ? onAdd(playlist.id, song.id) : onRemove(playlist.id, song.id));
      if (!saved) break;
    }
    setBusy(false);
    if (saved) onClose();
  }

  return <ConfirmDialog title={"Playlists for " + (song.name || "Untitled song")} busy={busy} onCancel={onClose}
    actions={<button className="button primary" disabled={busy} onClick={() => void save()}>Save playlists</button>}>
    {playlists.length ? <div className="playlist-choices">{playlists.map(playlist => <label key={playlist.id}>
      <input type="checkbox" checked={membership.includes(playlist.id)}
        onChange={event => setMembership(previous => event.target.checked ? [...previous, playlist.id] : previous.filter(id => id !== playlist.id))} />
      <span>{playlist.name}</span>
    </label>)}</div> : <p>Create a playlist first, then add this song.</p>}
    {error && <p role="alert">{error}</p>}
  </ConfirmDialog>;
}
