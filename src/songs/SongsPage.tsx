import { useEffect, useRef, useState } from "react";
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import type { KeyboardCoordinateGetter } from "@dnd-kit/core";
import { ArrowUpRight, ChevronDown, GripVertical, ListPlus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { ConfirmDialog } from "../ConfirmDialog";
import { SongPlaylistDialog } from "./SongPlaylistDialog";
import { ShareButton } from "./ShareButton";
import { createPlaylistShareUrl } from "./share";
import { appRoot } from "./routes";
import { BackupControls } from "./BackupControls";
import type { BackupImportResult } from "./backup";
import type { Library } from "./types";
import type { Playlist, Song } from "./types";

const PAGE_SIZE = 12;
const title = (song: Song) => song.name || "Untitled song";

function PlaylistTab({ playlist, selected, target, onSelect }: {
  playlist: Playlist; selected: boolean; target: boolean; onSelect: () => void;
}) {
  const { setNodeRef } = useDroppable({ id: "playlist:" + playlist.id });
  return <button ref={setNodeRef} type="button" className={"playlist-tab" + (selected ? " selected" : "") + (target ? " drop-target" : "")}
    onClick={onSelect} aria-pressed={selected}>{playlist.name} <span>{playlist.songIds.length}</span></button>;
}

function SongRow({ song, index, inPlaylist, target, onOpen, onManage, onRemove, onDelete }: {
  song: Song; index: number; inPlaylist: boolean; target: boolean;
  onOpen: () => void; onManage: () => void; onRemove: () => void; onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef: setDragRef } = useDraggable({ id: "drag:" + song.id });
  const { setNodeRef: setDropRef } = useDroppable({ id: "song:" + song.id, disabled: !inPlaylist });
  return <li ref={setDropRef} className={"song-list-item" + (target ? " drop-target" : "")}>
    <button ref={setDragRef} data-drag-handle={song.id} type="button" className="icon-button song-drag-handle"
      {...attributes} {...listeners} aria-label={"Drag " + title(song) + ", position " + (index + 1)}>
      <GripVertical size={18} aria-hidden="true" />
    </button>
    <button className="song-list-row" onClick={onOpen} aria-label={"Open " + title(song)}>
      <span className="song-list-number">{String(index + 1).padStart(2, "0")}</span>
      <span className="song-list-name">{title(song)}</span>
      <span className="song-list-details">{song.sections.length} sections · {song.sections.reduce((n, section) => n + section.chords.length, 0)} chords</span>
      <span className="song-list-date">{new Date(song.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
      <ArrowUpRight size={18} aria-hidden="true" />
    </button>
    <button className="icon-button song-list-action" onClick={onManage} aria-label={"Add " + title(song) + " to playlists"} title="Add to playlists">
      <ListPlus size={19} aria-hidden="true" />
    </button>
    {inPlaylist
      ? <button className="icon-button song-list-action" onClick={onRemove} aria-label={"Remove " + title(song) + " from playlist"} title="Remove from playlist"><X size={18} aria-hidden="true" /></button>
      : <button className="icon-button song-list-delete" onClick={onDelete} aria-label={"Delete " + title(song)}><Trash2 size={18} aria-hidden="true" /></button>}
  </li>;
}

export function SongsPage({ songs, playlists, selectedId, page, onPage, onSelect, onNew, onOpen, onDelete,
  onCreatePlaylist, onRenamePlaylist, onDeletePlaylist, onAdd, onRemove, onMove, playlistError, onExportBackup, onImportBackup }: {
  songs: Song[]; playlists: Playlist[]; selectedId: string | null; page: number;
  onPage: (page: number) => void; onSelect: (id: string | null) => void;
  onNew: () => void; onOpen: (song: Song) => void; onDelete: (song: Song) => void;
  onCreatePlaylist: (name: string) => { id: string; saved: Promise<boolean> };
  onRenamePlaylist: (id: string, name: string) => Promise<boolean>;
  onDeletePlaylist: (id: string) => Promise<boolean>;
  onAdd: (playlistId: string, songId: string) => Promise<boolean>;
  onRemove: (playlistId: string, songId: string) => Promise<boolean>;
  onMove: (playlistId: string, songId: string, toIndex: number) => Promise<boolean>;
  playlistError: string | null;
  onExportBackup: () => Promise<{ ok: true; data: string } | { ok: false; message: string }>;
  onImportBackup: (library: Library, mode: "merge" | "replace") => Promise<BackupImportResult>;
}) {
  const selected = playlists.find(playlist => playlist.id === selectedId) ?? null;
  const orderedSongs = selected ? selected.songIds.flatMap(id => {
    const song = songs.find(item => item.id === id);
    return song ? [song] : [];
  }) : songs;
  const [query, setQuery] = useState("");
  const [searchPage, setSearchPage] = useState(1);
  const searchQuery = query.trim().toLocaleLowerCase();
  const matchingSongs = searchQuery
    ? orderedSongs.filter(song => title(song).toLocaleLowerCase().includes(searchQuery))
    : orderedSongs;
  const totalPages = selected ? 1 : Math.max(1, Math.ceil(matchingSongs.length / PAGE_SIZE));
  const currentPage = Math.min(searchQuery ? searchPage : page, totalPages);
  const start = selected ? 0 : (currentPage - 1) * PAGE_SIZE;
  const shown = selected ? matchingSongs : matchingSongs.slice(start, start + PAGE_SIZE);
  const [edit, setEdit] = useState<{ kind: "create" | "rename" | "delete"; playlist?: Playlist } | null>(null);
  const [name, setName] = useState("");
  const [manage, setManage] = useState<Song | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [navOpen, setNavOpen] = useState(false);
  const keyboardTarget = useRef<string | null>(null);
  const main = useRef<HTMLElement>(null);
  const playlistLibrary = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!navOpen || activeId) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!playlistLibrary.current?.contains(event.target as Node)) setNavOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [navOpen, activeId]);

  const keyboardCoordinates: KeyboardCoordinateGetter = (event, { active, currentCoordinates, context }) => {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) return;
    event.preventDefault();
    const chips = playlists.map(playlist => "playlist:" + playlist.id);
    const rows = selected ? shown.map(song => "song:" + song.id) : [];
    const choices = [...chips, ...rows];
    if (!choices.length || !context.collisionRect) return;
    const current = keyboardTarget.current ?? "song:" + String(active).slice(5);
    let index = choices.indexOf(current);
    if (current.startsWith("playlist:") || index < 0) {
      if (event.code === "ArrowRight" && rows.length) index = chips.length;
      else if (event.code === "ArrowUp" || event.code === "ArrowDown")
        index = Math.max(0, Math.min(chips.length - 1, index + (event.code === "ArrowDown" ? 1 : -1)));
      else index = Math.max(0, index);
    } else {
      if (event.code === "ArrowLeft") index = Math.max(0, chips.indexOf("playlist:" + selected?.id));
      else if (event.code === "ArrowUp" || event.code === "ArrowDown")
        index = Math.max(chips.length, Math.min(choices.length - 1, index + (event.code === "ArrowDown" ? 1 : -1)));
    }
    const id = choices[index];
    const rect = context.droppableRects.get(id);
    if (!rect) return;
    keyboardTarget.current = id;
    setHovered(id);
    return {
      x: currentCoordinates.x + rect.left + rect.width / 2 - context.collisionRect.left - context.collisionRect.width / 2,
      y: currentCoordinates.y + rect.top + rect.height / 2 - context.collisionRect.top - context.collisionRect.height / 2,
    };
  };
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 7 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates, scrollBehavior: "auto" }),
  );
  function clearDrag() { setActiveId(null); setHovered(null); setNavOpen(false); keyboardTarget.current = null; }
  function focusHandle(id: string) {
    requestAnimationFrame(() => main.current?.querySelector<HTMLElement>('[data-drag-handle="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true }));
  }
  function openManage(song: Song) {
    setManage(song);
  }
  function selectPlaylist(id: string | null) {
    setSearchPage(1);
    setNavOpen(false);
    onSelect(id);
  }
  async function saveEdit() {
    if (!edit) return;
    const trimmed = name.trim();
    if (edit.kind !== "delete" && !trimmed) return;
    setBusy(true);
    let saved = false;
    if (edit.kind === "create") {
      const created = onCreatePlaylist(trimmed);
      saved = await created.saved;
      if (saved) selectPlaylist(created.id);
    } else if (edit.playlist) {
      saved = await (edit.kind === "rename" ? onRenamePlaylist(edit.playlist.id, trimmed) : onDeletePlaylist(edit.playlist.id));
      if (saved && edit.kind === "delete") selectPlaylist(null);
    }
    setBusy(false);
    if (saved) setEdit(null);
  }
  return <DndContext sensors={sensors} collisionDetection={pointerWithin}
    accessibility={{ screenReaderInstructions: { draggable: "Press Space to pick up a song. Use arrow keys to choose a playlist or position. Press Space to drop, or Escape to cancel." } }}
    onDragStart={({ active }) => { setActiveId(String(active.id).slice(5)); setNavOpen(true); setAnnouncement(""); }}
    onDragOver={({ over }) => setHovered(keyboardTarget.current ?? (over ? String(over.id) : null))}
    onDragCancel={() => { if (activeId) focusHandle(activeId); setAnnouncement("Move cancelled."); clearDrag(); }}
    onDragEnd={({ active, over }) => {
      const songId = String(active.id).slice(5);
      const target = keyboardTarget.current ?? (over ? String(over.id) : null);
      if (target?.startsWith("playlist:")) {
        const playlist = playlists.find(item => item.id === target.slice(9));
        if (playlist) {
          if (playlist.songIds.includes(songId)) setAnnouncement("Song is already in " + playlist.name + ".");
          else void onAdd(playlist.id, songId).then(saved => setAnnouncement(saved
            ? (songs.find(song => song.id === songId)?.name ?? "Song") + " added to " + playlist.name + "."
            : "Could not save playlist change."));
        }
      } else if (selected && target?.startsWith("song:") && target !== "song:" + songId) {
        const targetIndex = selected.songIds.indexOf(target.slice(5));
        if (targetIndex >= 0) {
          void onMove(selected.id, songId, targetIndex).then(saved => setAnnouncement(saved
            ? "Moved song to position " + (targetIndex + 1) + " in " + selected.name + "."
            : "Could not save playlist order."));
        }
      } else setAnnouncement("Song unchanged.");
      clearDrag(); focusHandle(songId);
    }}>
    <main ref={main} className="library-main songs-page" id="main-content" tabIndex={-1}>
      <section className="saved-songs">
        <header className="library-section-header">
          <h1>Your songs <span>{songs.length.toString().padStart(2, "0")}</span></h1>
        </header>
        <div className="songs-workspace">
          <aside ref={playlistLibrary} className="playlist-library">
            <div className="playlist-mobile-header">
              <button type="button" className="playlist-mobile-toggle" aria-label={"Choose collection: " + (selected?.name ?? "All songs")}
                aria-expanded={navOpen}
                aria-controls="playlist-navigation" onClick={() => setNavOpen(open => !open)}>
                <span className="playlist-mobile-caption">Collection</span>
                <span className="playlist-mobile-current"><span className="playlist-mobile-name">{selected?.name ?? "All songs"}</span><span className="playlist-mobile-count">{selected?.songIds.length ?? songs.length}</span></span>
                <ChevronDown size={18} aria-hidden="true" />
              </button>
              <button type="button" className="icon-button playlist-mobile-create" aria-label="New playlist"
                onClick={() => { setNavOpen(false); setName(""); setEdit({ kind: "create" }); }}><Plus size={20} aria-hidden="true" /></button>
            </div>
            <nav id="playlist-navigation" className={"playlist-navigation" + (navOpen ? " open" : "")} aria-label="Playlists">
              <div className="playlist-navigation-heading">
                <h2>Playlists</h2>
                <button type="button" className="icon-button playlist-create" aria-label="New playlist"
                  onClick={() => { setName(""); setEdit({ kind: "create" }); }}><Plus size={19} aria-hidden="true" /></button>
              </div>
              <div className="playlist-tabs">
                <button className={"playlist-tab" + (!selected ? " selected" : "")} aria-pressed={!selected} onClick={() => selectPlaylist(null)}>All songs <span>{songs.length}</span></button>
                {playlists.map(playlist => <PlaylistTab key={playlist.id} playlist={playlist} selected={selected?.id === playlist.id}
                  target={hovered === "playlist:" + playlist.id} onSelect={() => selectPlaylist(playlist.id)} />)}
              </div>
            </nav>
          </aside>
          <div className="songs-content">
        {selected && <div className="playlist-heading">
          <h2>{selected.name} <span>{selected.songIds.length}</span></h2>
          <div>
            <ShareButton label={"Share playlist " + selected.name} createLink={() => createPlaylistShareUrl(selected, songs, new URL(appRoot(), window.location.href).href)} />
            <button className="icon-button" aria-label={"Rename " + selected.name} onClick={() => { setName(selected.name); setEdit({ kind: "rename", playlist: selected }); }}><Pencil size={17} /></button>
            <button className="icon-button" aria-label={"Delete playlist " + selected.name} onClick={() => setEdit({ kind: "delete", playlist: selected })}><Trash2 size={17} /></button>
          </div>
        </div>}
        <div className="songs-search">
          <div className="search-field">
            <Search size={18} aria-hidden="true" />
            <input type="search" aria-label="Search songs" placeholder="Search songs…" value={query}
              onChange={event => { setQuery(event.target.value); setSearchPage(1); }} />
            {query && <button className="search-clear" type="button" aria-label="Clear song search"
              onClick={() => { setQuery(""); setSearchPage(1); }}><X size={17} aria-hidden="true" /></button>}
          </div>
          <button type="button" className="icon-button" aria-label="New song" onClick={onNew}><Plus size={20} aria-hidden="true" /></button>
          {searchQuery && <span role="status">{matchingSongs.length} {matchingSongs.length === 1 ? "song" : "songs"} found</span>}
        </div>
        {shown.length ? <ul className="song-list">
          {shown.map((song, index) => <SongRow key={song.id} song={song} index={searchQuery ? orderedSongs.findIndex(item => item.id === song.id) : start + index} inPlaylist={!!selected}
            target={hovered === "song:" + song.id} onOpen={() => onOpen(song)} onManage={() => openManage(song)}
            onRemove={() => selected && void onRemove(selected.id, song.id)} onDelete={() => onDelete(song)} />)}
        </ul> : <div className="library-empty">
          <h2>{searchQuery ? "No songs found." : selected ? "This playlist is empty." : "Every idea deserves a page."}</h2>
          <p>{searchQuery ? "Try another song title or clear your search." : selected ? "Open All songs, then drag a song onto this playlist or use Add to playlists." : "Your songs will live here, ready for the next time you pick up your guitar."}</p>
          {!searchQuery && !selected && <button className="text-button" onClick={onNew}>Start your first song</button>}
        </div>}
        {totalPages > 1 && <nav className="songs-pagination" aria-label="Song pages">
          <button className="button secondary" disabled={currentPage === 1} onClick={() => searchQuery ? setSearchPage(currentPage - 1) : onPage(currentPage - 1)}>Previous</button>
          <span aria-live="polite">Page {currentPage} of {totalPages}</span>
          <button className="button secondary" disabled={currentPage === totalPages} onClick={() => searchQuery ? setSearchPage(currentPage + 1) : onPage(currentPage + 1)}>Next</button>
        </nav>}
          <BackupControls onExport={onExportBackup} onImport={onImportBackup} />
          </div>
        </div>
      </section>
      <DragOverlay dropAnimation={null}>{activeId && <div className="song-drag-overlay" aria-hidden="true">{songs.find(song => song.id === activeId)?.name}</div>}</DragOverlay>
      <span className="sr-only" role="status">{announcement}</span>
    </main>
    {edit && <ConfirmDialog title={edit.kind === "create" ? "New playlist" : edit.kind === "rename" ? "Rename playlist" : "Delete playlist?"}
      busy={busy} onCancel={() => setEdit(null)} actions={<button className={"button " + (edit.kind === "delete" ? "danger" : "primary")}
        disabled={busy || (edit.kind !== "delete" && !name.trim())} onClick={() => void saveEdit()}>
        {edit.kind === "create" ? "Create playlist" : edit.kind === "rename" ? "Save name" : "Delete playlist"}
      </button>}>
      {edit.kind === "delete" ? <p>Only “{edit.playlist?.name}” will be deleted. Its songs will stay in your library and other playlists.</p>
        : <label>Playlist name<input className="shared-link-input" value={name} maxLength={200} autoFocus onChange={event => setName(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void saveEdit(); } }} /></label>}
      {playlistError && <p role="alert">{playlistError}</p>}
    </ConfirmDialog>}
    {manage && <SongPlaylistDialog song={manage} playlists={playlists} onAdd={onAdd} onRemove={onRemove}
      error={playlistError} onClose={() => setManage(null)} />}
  </DndContext>;
}
