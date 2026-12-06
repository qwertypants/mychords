import { useRef, useState } from "react";
import type { Playlist, Song } from "./types";
import type { SharedContent } from "./share";
import type { SongDestination } from "./sharedImport";
import type { PlaybackState, PreviewItem } from "../audio/guitar";
import { previewEntryId } from "../audio/guitar";
import { InstrumentDiagram } from "../chords/InstrumentDiagram";
import { useInstrument } from "../chords/instrument";
import { PlaybackControls } from "../audio/PlaybackControls";
import { ConfirmDialog } from "../ConfirmDialog";
import { entryVoicing, songPreview } from "./preview";
import { createId } from "./createId";
import { ShareHandoff } from "./ShareHandoff";

export function SharedPreview({ content, link, playlists, onSave, onClose, onPlay, onStop, playback, strumSpeedControl }: {
  content: SharedContent; link: string; playlists: Playlist[];
  onSave: (content: SharedContent, destination: SongDestination) => Promise<string | null>;
  onClose: () => void; onPlay: (items: PreviewItem[]) => void; onStop: () => void;
  playback: PlaybackState; strumSpeedControl: React.ReactNode;
}) {
  const { instrument } = useInstrument();
  const [selected, setSelected] = useState<Song | null>(null);
  const [choosePlaylist, setChoosePlaylist] = useState(false);
  const [destination, setDestination] = useState(playlists[0]?.id ?? "new");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const song = content.kind === "song" ? content.song : selected;
  const playing = playback.status === "loading" || playback.status === "playing";
  async function save(target: SharedContent, where: SongDestination) {
    if (saving.current) return;
    saving.current = true; setBusy(true); setError(null); onStop();
    try { setError(await onSave(target, where)); }
    finally { saving.current = false; setBusy(false); }
  }
  return <main className="editor-main shared-preview" id="main-content" tabIndex={-1} aria-busy={busy}>
    <div className="editor-breadcrumb">
      <button disabled={busy} onClick={() => { onStop(); if (selected) { setSelected(null); setError(null); } else onClose(); }}>
        {selected ? "Back to shared playlist" : "Close preview"}
      </button>
    </div>
    <p className="eyebrow">SHARED {song ? "SONG" : "PLAYLIST"}</p>
    <h1>{song ? song.name || "Untitled song" : content.kind === "playlist" ? content.name : "Shared song"}</h1>
    <p>Preview only. Save to keep a copy in this browser.</p>
    <div className="shared-actions">
      {song ? <>
        <button className="button primary" disabled={busy} onClick={() => void save({ kind: "song", song }, { kind: "songs" })}>Save to My Songs</button>
        <button className="button secondary" disabled={busy} onClick={() => { setError(null); setChoosePlaylist(true); }}>Save to playlist</button>
      </> : <button className="button primary" disabled={busy} onClick={() => void save(content, { kind: "songs" })}>Add playlist</button>}
    </div>
    {busy && <p role="status">Saving…</p>}
    {error && !choosePlaylist && <p role="alert">{error} Try saving again.</p>}
    {song ? <>
      <div className="shared-actions">{strumSpeedControl}
        <button className="button secondary" disabled={!playing && !songPreview(song, undefined, instrument).length}
          onClick={() => playing ? onStop() : onPlay(songPreview(song, undefined, instrument))}>{playing ? "Stop playback" : "Play all chords"}</button>
      </div>
      {playback.status === "error" && <PlaybackControls state={playback} onStop={onStop} />}
      {song.sections.map(section => <section className="shared-section" key={section.id}>
        <h2>{section.name || "Section"}</h2>
        <div className="shared-chords">{section.chords.map((entry, index) => {
          const voicing = entryVoicing(entry, instrument);
          if (!voicing) return null;
          const entryId = previewEntryId("song", entry.id);
          return <article className="song-chord" key={entry.id} data-voicing={voicing.id}>
            <h3>{voicing.label}</h3>
            <InstrumentDiagram voicing={voicing} playing={playback.activeEntryId === entryId} strumInterval={playback.strumInterval}
              onNote={stringIndex => onPlay([{ entryId: `song-note:${entry.id}:${stringIndex}`, voicing, stringIndex }])} />
            <button className="hear-chord" aria-label={`Hear ${voicing.label}, position ${index + 1}`}
              onClick={() => onPlay([{ entryId, voicing }])}>Hear</button>
          </article>;
        })}</div>
      </section>)}
    </> : content.kind === "playlist" && (content.songs.length ? <ol className="shared-song-list">
      {content.songs.map(item => <li key={item.id}><button className="button secondary" disabled={busy}
        onClick={() => { onStop(); setSelected(item); setError(null); }}>{item.name || "Untitled song"}</button></li>)}
    </ol> : <p>This playlist is empty.</p>)}
    <ShareHandoff link={link} />
    {choosePlaylist && song && <ConfirmDialog title="Save to playlist" busy={busy}
      onCancel={() => { setChoosePlaylist(false); setError(null); }} actions={
        <button className="button primary" disabled={busy || (destination === "new" && !name.trim())}
          onClick={() => void save({ kind: "song", song }, destination === "new"
            ? { kind: "new-playlist", name, id: createId() } : { kind: "playlist", id: destination })}>Save song</button>
      }>
      <label htmlFor="shared-playlist">Playlist</label><select id="shared-playlist" value={destination} onChange={event => setDestination(event.target.value)}>
        {playlists.map(playlist => <option key={playlist.id} value={playlist.id}>{playlist.name}</option>)}
        <option value="new">New playlist</option>
      </select>
      {destination === "new" && <label>Playlist name<input className="shared-link-input" maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>}
      <p>The song will also be saved in My Songs.</p>
      {error && <p role="alert">{error} Try saving again.</p>}
    </ConfirmDialog>}
  </main>;
}
