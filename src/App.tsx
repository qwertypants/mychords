import { useCallback, useEffect, useRef, useState } from "react";
import {
  Guitar,
  Piano,
  Plus,
  BookOpen,
  LibraryBig,
  LockKeyhole,
} from "lucide-react";
import { useSongLibrary } from "./songs/useSongLibrary";
import { SongLibrary } from "./songs/SongLibrary";
import { SongsPage } from "./songs/SongsPage";
import { SongEditor } from "./songs/SongEditor";
import { addChord, addSection, newSong, removeChord, removeSection, replaceChordVoicing } from "./songs/commands";
import { getVoicing } from "./chords/catalog";
import { ChordToneLegend } from "./chords/ChordToneLegend";
import { ChordPicker } from "./chords/ChordPicker";
import { InstrumentToggle } from "./chords/InstrumentToggle";
import type { PlayableVoicing } from "./chords/piano";
import { InstrumentContext, readInstrument, writeInstrument } from "./chords/instrument";
import type { Instrument } from "./chords/instrument";
import type { Song } from "./songs/types";
import { usePlayback } from "./audio/usePlayback";
import { previewEntryId } from "./audio/guitar";
import { PlaybackControls } from "./audio/PlaybackControls";
import { StrumSpeedSelect } from "./audio/StrumSpeedSelect";
import { ConfirmDialog } from "./ConfirmDialog";
import { PwaControls } from "./pwa/PwaControls";
import { SharedPreview } from "./songs/SharedPreview";
import { appRoot, readSongRoute, songPath, songsPath } from "./songs/routes";
import type { SongRoute } from "./songs/routes";
import "./styles.css";
export default function App() {
  const [route, setRoute] = useState<SongRoute>(readSongRoute);
  const [newSongStart, setNewSongStart] = useState<Song | null>(null);
  const store = useSongLibrary();
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const audio = usePlayback();
  const [instrument, setInstrument] = useState(readInstrument);
  const changeInstrument = (next: Instrument) => {
    if (next === instrument) return;
    audio.stop();
    setInstrument(next);
    writeInstrument(next);
  };
  const strumSpeedControl = instrument === "guitar" && (
    <StrumSpeedSelect speed={audio.strumSpeed} onChange={audio.changeStrumSpeed} />
  );
  const [pickerFor, setPickerFor] = useState<
    | { kind: "add"; sectionId: string }
    | { kind: "replace"; songId: string; sectionId: string; entryId: string; root: string }
    | null
  >(null);
  const openPicker = (sectionId: string) => setPickerFor({ kind: "add", sectionId });
  const [pending, setPending] = useState<{ action: () => void; cancel?: () => void } | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [removeChordTarget, setRemoveChordTarget] = useState<{
    songId: string;
    sectionId: string;
    entryId: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Song | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [openLink, setOpenLink] = useState(false);
  const [pastedLink, setPastedLink] = useState("");
  const [pasteError, setPasteError] = useState<string | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const routeIntent = useRef(0);
  const { waitForSave, syncSharedLocation, isImporting } = store;
  const { stop } = audio;
  const transition = useCallback((action: () => void, cancel?: () => void) => {
    if (isImporting()) { cancel?.(); return; }
    stop();
    const intent = ++routeIntent.current;
    const continueNavigation = (saved: boolean) => {
      if (intent !== routeIntent.current) return;
      if (saved) action();
      else setPending({ action, cancel });
    };
    const saved = waitForSave();
    if (typeof saved === "boolean") continueNavigation(saved);
    else void saved.then(continueNavigation);
  }, [stop, waitForSave, isImporting]);
  const navigate = (next: SongRoute) => {
    store.dismissShared();
    if (next.kind !== "song" || next.id !== newSongStart?.id) setNewSongStart(null);
    const path = next.kind === "song" ? songPath(next.id) : next.kind === "songs" ? songsPath(next.page) : appRoot();
    if (`${window.location.pathname}${window.location.search}` !== path)
      window.history.pushState(window.history.state, "", path);
    setRoute(next);
  };
  const goHome = () => transition(() => navigate({ kind: "library" }));
  const goSongs = () => transition(() => navigate({ kind: "songs", page: 1 }));
  const createSong = () => transition(() => {
    const song = store.newDraft();
    navigate({ kind: "song", id: song.id });
    setNewSongStart(structuredClone(song));
  });
  useEffect(() => {
    const onPopState = () => {
      const target = readSongRoute();
      const openTarget = () => {
        if (target.kind !== "song" || target.id !== newSongStart?.id) setNewSongStart(null);
        syncSharedLocation();
        setRoute(target);
      };
      const currentPath = route.kind === "song" ? songPath(route.id) : route.kind === "songs" ? songsPath(route.page) : appRoot();
      void transition(openTarget, () => window.history.pushState(window.history.state, "", currentPath));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [transition, route, newSongStart, syncSharedLocation]);
  const routeSong = route.kind === "song" ? store.library.songs.find((item) => item.id === route.id) : undefined;
  useEffect(() => {
    if (store.initial.kind !== "ok") return;
    if (route.kind === "song") {
      if (store.draft?.id === route.id) return;
      if (routeSong) store.openSong(routeSong);
      else if (store.draft) store.closeDraft();
    } else if (store.draft) store.closeDraft();
  }, [route, routeSong, store]);
  const change = (song: Song) => {
    audio.stop();
    store.updateDraft(song);
  };
  const hear = (voicing: PlayableVoicing, entryId: string, stringIndex?: number) =>
    audio.play([{ entryId, voicing, stringIndex }]);
  function add(v: PlayableVoicing) {
    const song = store.draft;
    if (!pickerFor) return false;
    if (pickerFor.kind === "replace") {
      if (!song || song.id !== pickerFor.songId ||
          !song.sections.find(section => section.id === pickerFor.sectionId)?.chords.some(entry => entry.id === pickerFor.entryId)) return false;
      change(replaceChordVoicing(song, pickerFor.sectionId, pickerFor.entryId, v.id));
      setPickerFor(null);
      return true;
    }
    if (pickerFor.sectionId === "new" || !song) {
      const next = addSection(song ?? newSong(), "Verse");
      const sectionId = next.sections[0].id;
      change(addChord(next, sectionId, v.id));
      if (!song) navigate({ kind: "song", id: next.id });
      openPicker(sectionId);
      return true;
    }
    const next = addChord(song, pickerFor.sectionId, v.id);
    if (next === song) return false;
    change(next);
    return true;
  }
  function downloadRaw(raw: string) {
    const url = URL.createObjectURL(
      new Blob([raw], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "mychords-saved-data.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const loading = store.initial.kind === "loading" ||
    (routeSong !== undefined && routeSong.id !== store.draft?.id);
  const blocked = store.initial.kind !== "ok";
  const chordSection = store.draft?.id === removeChordTarget?.songId
    ? store.draft?.sections.find((section) => section.id === removeChordTarget?.sectionId)
    : undefined;
  const chordIndex = chordSection?.chords.findIndex((entry) => entry.id === removeChordTarget?.entryId) ?? -1;
  const chordToRemove = chordSection?.chords[chordIndex];
  const sectionToRemove = store.draft?.sections.find((section) => section.id === removeId);
  const screen = loading ? "loading" : blocked ? "recovery" : store.sharedPreview ? "shared-preview" : route.kind === "song" ? route.id : route.kind === "songs" ? `songs-${route.page}` : route.kind;
  const previousScreen = useRef(screen);
  useEffect(() => {
    if (previousScreen.current !== screen) {
      document.getElementById("main-content")?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
      previousScreen.current = screen;
    }
  }, [screen]);
  return (
    <InstrumentContext.Provider value={{ instrument, changeInstrument }}>
    <div className="app-shell" data-instrument={instrument}>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="app-header">
        <div className="brand-heading">
          <button
            className="brand"
            aria-label="MyChords home"
            disabled={loading || store.savingShared}
            onClick={goHome}
          >
            <span className="brand-icon">
              {instrument === "piano" ? <Piano size={21} strokeWidth={1.6} /> : <Guitar size={21} strokeWidth={1.6} />}
            </span>
            <span>
              mychords<span className="brand-period">.</span>
            </span>
          </button>
          {instrument === "guitar" && <ChordToneLegend />}
        </div>
        <nav aria-label="Main navigation">
          <button
            className="icon-button"
            aria-label="My songs"
            aria-current={route.kind === "songs" ? "page" : undefined}
            title="My songs"
            disabled={loading || store.savingShared}
            onClick={goSongs}
          >
            <BookOpen size={21} aria-hidden="true" />
          </button>
          <button
            className="icon-button explore-nav"
            aria-label="Chord library"
            title="Chord library"
            disabled={blocked || store.savingShared}
            onClick={(e) => {
              e.currentTarget.focus();
              if (store.sharedPreview) {
                transition(() => { navigate({ kind: "library" }); openPicker("new"); });
              } else openPicker(store.draft?.sections[0]?.id ?? "new");
            }}
          >
            <LibraryBig size={21} aria-hidden="true" />
          </button>
          <InstrumentToggle />
          <button
            className="header-new icon-button"
            onClick={createSong}
            disabled={blocked || store.savingShared}
            aria-label="New song"
            title="New song"
          >
            <Plus size={21} aria-hidden="true" />
          </button>
        </nav>
      </header>
      {loading ? (
        <main className="recovery" id="main-content" tabIndex={-1}>
          <p role="status">Opening your song library…</p>
        </main>
      ) : blocked ? (
        <main className="recovery" id="main-content" tabIndex={-1}>
          <p className="eyebrow">SAVED DATA NEEDS ATTENTION</p>
          <h1>Let’s keep your ideas safe.</h1>
          <p>{store.initial.kind === "error" && store.initial.message}</p>
          <div className="recovery-actions">
            {store.initial.kind === "error" && store.initial.raw !== null && (
              <button
                className="button primary"
                onClick={() => {
                  if (
                    store.initial.kind === "error" &&
                    store.initial.raw !== null
                  )
                    downloadRaw(store.initial.raw);
                }}
              >
                Download raw data
              </button>
            )}
            <button className="button secondary" onClick={store.retry}>
              Retry
            </button>
            <button
              className="text-button"
              onClick={() => setResetConfirm(true)}
            >
              Start fresh
            </button>
          </div>
        </main>
      ) : store.sharedPreview ? (
        <SharedPreview key={store.sharedPreview.link} content={store.sharedPreview.content} link={store.sharedPreview.link}
          playlists={store.library.playlists ?? []} playback={audio.state} strumSpeedControl={strumSpeedControl}
          onPlay={audio.play} onStop={audio.stop} onClose={() => transition(() => store.dismissShared())}
          onSave={async (content, destination) => {
            const saved = await store.saveShared(content, destination);
            if (!saved.ok) return saved.message;
            audio.stop();
            const params = new URLSearchParams(window.location.search);
            params.delete("song"); params.delete("playlist");
            if (saved.result.kind === "song") navigate({ kind: "song", id: saved.result.song.id });
            else { setSelectedPlaylistId(saved.result.playlist.id); navigate({ kind: "songs", page: 1 }); }
            if (params.size) window.history.replaceState(window.history.state, "", window.location.pathname + "?" + params.toString());
            return null;
          }} />
      ) : route.kind === "song" && store.draft?.id === route.id ? (
        <SongEditor
          key={store.draft.id}
          song={store.draft}
          onChange={change}
          onBack={goSongs}
          onDelete={() => setDeleteTarget(store.draft)}
          playlists={store.library.playlists ?? []}
          canManagePlaylists={store.library.songs.some(song => song.id === store.draft?.id)}
          onAddToPlaylist={store.addToPlaylist}
          onRemoveFromPlaylist={store.removeFromPlaylist}
          playlistError={store.playlistError}
          onAdd={openPicker}
          onBrowseChord={(sectionId, entryId, root) => {
            if (!store.draft) return;
            audio.stop();
            setPickerFor({ kind: "replace", songId: store.draft.id, sectionId, entryId, root });
          }}
          saving={store.saving}
          onHear={hear}
          onPlay={audio.play}
          onStop={audio.stop}
          playback={audio.state}
          strumSpeedControl={strumSpeedControl}
          onRemoveSection={setRemoveId}
          onRemoveChord={(sectionId, entryId) => {
            if (store.draft) setRemoveChordTarget({ songId: store.draft.id, sectionId, entryId });
          }}
          onOpenShared={newSongStart && newSongStart.id === store.draft.id ? async link => {
            audio.stop();
            return store.importSharedLink(link);
          } : undefined}
        />
      ) : route.kind === "library" ? (
        <SongLibrary
          songs={store.library.songs}
          onNew={createSong}
          onOpen={(s) => transition(() => navigate({ kind: "song", id: s.id }))}
          onExplore={() => openPicker("new")}
          onHear={(v, noteIndex) => hear(v, noteIndex === undefined ? previewEntryId("library", v.id) : `library-note:${v.id}:${noteIndex}`, noteIndex)}
          playback={audio.state}
          strumSpeedControl={strumSpeedControl}
          onStop={audio.stop}
          onViewAll={goSongs}
          onOpenShared={() => setOpenLink(true)}
        />
      ) : route.kind === "songs" ? (
        <SongsPage
          songs={store.library.songs}
          playlists={store.library.playlists ?? []}
          selectedId={selectedPlaylistId}
          onSelect={setSelectedPlaylistId}
          page={route.page}
          onPage={(page) => navigate({ kind: "songs", page })}
          onNew={createSong}
          onOpen={(s) => transition(() => navigate({ kind: "song", id: s.id }))}
          onDelete={setDeleteTarget}
          onCreatePlaylist={store.createPlaylist}
          onRenamePlaylist={store.renamePlaylist}
          onDeletePlaylist={store.deletePlaylist}
          onAdd={store.addToPlaylist}
          onRemove={store.removeFromPlaylist}
          onMove={store.moveInPlaylist}
          playlistError={store.playlistError}
          onExportBackup={store.exportBackup}
          onImportBackup={store.importBackup}
        />
      ) : (
        <main className="recovery" id="main-content" tabIndex={-1}>
          <h1>Song not found</h1>
          <p>This song isn’t saved in this browser.</p>
          <button className="button primary" onClick={goSongs}>All songs</button>
        </main>
      )}
      {store.shareError && <div className="storage-error" role="alert">{store.shareError}</div>}
      {store.storageError && (
        <div className="storage-error" role="alert">
          {store.storageError}
          <button className="button secondary" onClick={() => void store.saveDraft()}>Retry saving</button>
        </div>
      )}
      {store.playlistError && <div className="storage-error" role="alert">
        {store.playlistError}
        {store.canRetryPlaylistSave && <button className="button secondary" onClick={() => void store.retryPlaylistSave()}>Retry playlist save</button>}
      </div>}
      <PwaControls dirty={store.dirty || dialogBusy} />
      <footer className="app-footer">
        <span>
          <LockKeyhole size={13} />
          Saved in your browser. Just for you.
        </span>
        <span>Made for the moments between chords.</span>
        <a href={`${appRoot()}credits.html`}>Credits</a>
      </footer>
      {pickerFor && !blocked && (
        <ChordPicker
          initialRoot={pickerFor.kind === "replace" ? pickerFor.root : undefined}
          selectionAction={pickerFor.kind === "replace" ? "Replace" : "Add"}
          sectionName={
            store.draft?.sections.find((s) => s.id === pickerFor.sectionId)?.name ??
            "a new song"
          }
          onHear={(v, stringIndex) => audio.play([{ entryId: stringIndex === undefined ? previewEntryId("picker", v.id) : `picker-note:${v.id}:${stringIndex}`, voicing: v, stringIndex }])}
          activeEntryId={audio.state.activeEntryId}
          strumInterval={audio.state.strumInterval}
          strumSpeedControl={strumSpeedControl}
          onAdd={add}
          onClose={() => {
            audio.stop();
            setPickerFor(null);
          }}
          playback={audio.state.status !== "error" ? null : (
            <PlaybackControls state={audio.state} onStop={audio.stop} />
          )}
        />
      )}
      {openLink && (
        <ConfirmDialog title="Open shared link" onCancel={() => { setOpenLink(false); setPasteError(null); }} busy={dialogBusy} actions={
          <button className="button primary" disabled={dialogBusy} onClick={async () => {
            setDialogBusy(true);
            audio.stop();
            const error = await store.importSharedLink(pastedLink);
            setDialogBusy(false);
            if (error) setPasteError(error);
            else { setOpenLink(false); setPastedLink(""); setPasteError(null); }
          }}>Open link</button>
        }>
          <label htmlFor="shared-song-link">Paste a MyChords song or playlist link</label>
          <input id="shared-song-link" className="shared-link-input" type="url" value={pastedLink} onChange={(event) => { setPastedLink(event.target.value); setPasteError(null); }} autoFocus />
          {pasteError && <p role="alert">{pasteError}</p>}
        </ConfirmDialog>
      )}
      {pending && (
        <ConfirmDialog
          title="Keep your changes?"
          busy={dialogBusy}
          onCancel={() => { pending.cancel?.(); setPending(null); }}
          actions={
            <>
              <button
                className="button primary"
                disabled={dialogBusy}
                onClick={async () => {
                  setDialogBusy(true);
                  const saved = await store.saveDraft();
                  setDialogBusy(false);
                  if (saved) {
                    pending.action();
                    setPending(null);
                  }
                }}
              >
                Save changes
              </button>
              <button
                className="button secondary"
                disabled={dialogBusy}
                onClick={() => {
                  pending.action();
                  setPending(null);
                }}
              >
                Discard changes
              </button>
            </>
          }
        >
          <p>This song has changes that haven’t been saved.</p>
          {store.storageError && <p role="alert">{store.storageError}</p>}
        </ConfirmDialog>
      )}
      {removeChordTarget && chordSection && chordToRemove && (
        <ConfirmDialog
          title="Remove this chord?"
          onCancel={() => setRemoveChordTarget(null)}
          actions={
            <button className="button danger" onClick={() => {
              if (store.draft?.id === removeChordTarget.songId) {
                change(removeChord(store.draft, removeChordTarget.sectionId, removeChordTarget.entryId));
              }
              setRemoveChordTarget(null);
            }}>
              Remove chord
            </button>
          }
        >
          <p>
            {getVoicing(chordToRemove.voicingId)?.label ?? "This chord"} at position {chordIndex + 1} in {chordSection.name || "Untitled section"} will be removed from this song.
          </p>
        </ConfirmDialog>
      )}
      {removeId && (
        <ConfirmDialog
          title="Remove this section?"
          onCancel={() => setRemoveId(null)}
          actions={
            <button
              className="button danger"
              onClick={() => {
                if (store.draft) change(removeSection(store.draft, removeId));
                setRemoveId(null);
              }}
            >
              Remove section
            </button>
          }
        >
          <p>
            {sectionToRemove?.chords.length
              ? "This section and its chords will be removed from this song."
              : "This empty section will be removed from this song."}
          </p>
        </ConfirmDialog>
      )}
      {deleteTarget && (
        <ConfirmDialog
          title="Delete this song?"
          busy={dialogBusy}
          onCancel={() => { setDeleteTarget(null); setDialogError(null); }}
          actions={
            <button
              className="button danger"
              disabled={dialogBusy}
              onClick={async () => {
                audio.stop();
                setDialogBusy(true);
                setDialogError(null);
                const error = await store.deleteSong(deleteTarget.id);
                setDialogBusy(false);
                if (error) setDialogError(error);
                else {
                  navigate({ kind: "songs", page: route.kind === "songs" ? route.page : 1 });
                  setDeleteTarget(null);
                }
              }}
            >
              Delete song
            </button>
          }
        >
          <p>“{deleteTarget.name || "Untitled song"}” will be permanently removed from this browser.</p>
          {dialogError && <p role="alert">{dialogError}</p>}
        </ConfirmDialog>
      )}
      {resetConfirm && (
        <ConfirmDialog
          title="Replace the stored library?"
          busy={dialogBusy}
          onCancel={() => { setResetConfirm(false); setDialogError(null); }}
          actions={
            <button
              className="button danger"
              disabled={dialogBusy}
              onClick={async () => {
                setDialogBusy(true);
                setDialogError(null);
                const error = await store.reset();
                setDialogBusy(false);
                if (error) setDialogError(error);
                else setResetConfirm(false);
              }}
            >
              Replace with empty library
            </button>
          }
        >
          <p>
            Download your raw data first if you want to keep a copy. This
            replaces the saved library in this browser.
          </p>
          {dialogError && <p role="alert">{dialogError}</p>}
        </ConfirmDialog>
      )}
    </div>
    </InstrumentContext.Provider>
  );
}
