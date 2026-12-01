import { useState, useEffect, useRef, useCallback } from "react";
import type { Library, Song } from "./types";
import { readLibrary, resetLibrary, updateLibrary } from "./storage";
import type { ReadResult } from "./storage";
import { newSong, addSection, hasChords } from "./commands";
import { readSharedContent } from "./share";
import type { SharedContent } from "./share";
import { importSharedContent } from "./sharedImport";
import type { ImportResult, SongDestination } from "./sharedImport";
import { createId } from "./createId";
import { addToPlaylist, createPlaylist, deletePlaylist, moveInPlaylist, removeFromPlaylist, renamePlaylist } from "./playlists";
import { createBackup, mergeLibrary } from "./backup";
import type { BackupImportResult } from "./backup";

type LoadState = { kind: "loading" } | ReadResult;
type DraftSave =
  | { kind: "idle" }
  | { kind: "saving"; done: Promise<void> }
  | { kind: "failed"; message: string };

export function useSongLibrary() {
  const [initial, setInitial] = useState<LoadState>({ kind: "loading" });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [library, setLibrary] = useState<Library>({ version: 1, songs: [] });
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const retryPlaylist = useRef<((library: Library) => Library) | null>(null);
  const [draft, setDraft] = useState<Song | null>(null);
  const [draftSave, setDraftSave] = useState<DraftSave>({ kind: "idle" });
  const currentSave = useRef<DraftSave>(draftSave);
  const [shareError, setShareError] = useState<string | null>(null);
  const [sharedPreview, setSharedPreview] = useState<{ content: SharedContent; link: string } | null>(null);
  const importing = useRef(false);
  const [savingShared, setSavingShared] = useState(false);
  const isImporting = useCallback(() => importing.current, []);
  const handledShare = useRef(false);

  const trackSave = useCallback((state: DraftSave) => {
    currentSave.current = state;
    setDraftSave(state);
  }, []);

  useEffect(() => {
    let active = true;
    void readLibrary().then((result) => {
      if (!active) return;
      setInitial(result);
      if (result.kind === "ok") setLibrary(result.library);
    });
    return () => { active = false; };
  }, [loadAttempt]);

  const saveSong = useCallback((song: Song): Promise<void> => {
    const previous = currentSave.current;
    const chordful = hasChords(song) || song.keepEmpty === true;
    const persist = async () => {
      const result = await updateLibrary((stored) => {
        const kept = stored.songs.filter((item) =>
          chordful || item.id !== song.id,
        );
        if (!chordful && kept.length === stored.songs.length) return stored;
        const songs = !chordful
            ? kept
            : kept.some((item) => item.id === song.id)
              ? kept.map((item) => item.id === song.id ? song : item)
              : [song, ...kept];
        const ids = new Set(songs.map(item => item.id));
        return {
          ...stored,
          songs,
          playlists: stored.playlists?.map(playlist => ({ ...playlist, songIds: playlist.songIds.filter(id => ids.has(id)) })),
        };
      });
      if (result.ok) setLibrary(result.library);
      if (currentSave.current === saving) {
        trackSave(result.ok ? { kind: "idle" } : { kind: "failed", message: result.message });
      }
    };
    const saving: DraftSave = {
      kind: "saving",
      done: (previous.kind === "saving" ? previous.done : Promise.resolve()).then(persist),
    };
    trackSave(saving);
    return saving.done;
  }, [trackSave]);

  const syncSharedLocation = useCallback(() => {
    try {
      const link = window.location.href;
      const content = readSharedContent(link);
      setSharedPreview(content ? { content, link } : null);
      setShareError(null);
    } catch (error) {
      setSharedPreview(null);
      setShareError(error instanceof Error ? error.message : "Could not open shared link.");
    }
  }, []);

  useEffect(() => {
    if (initial.kind !== "ok" || handledShare.current) return;
    handledShare.current = true;
    // eslint-disable-next-line react/set-state-in-effect
    syncSharedLocation();
  }, [initial.kind, syncSharedLocation]);

  const waitForSave = useCallback((): boolean | Promise<boolean> => {
    const pending = currentSave.current;
    if (pending.kind !== "saving") return pending.kind === "idle";
    return pending.done.then(waitForSave);
  }, []);

  async function saveDraft(): Promise<boolean> {
    if (draft && currentSave.current.kind === "failed") void saveSong(draft);
    return waitForSave();
  }

  async function importSharedLink(link: string): Promise<string | null> {
    let content: SharedContent | null;
    try {
      content = readSharedContent(link.trim());
      if (!content) throw new Error("Paste a MyChords song or playlist link.");
    } catch (error) {
      return error instanceof Error ? error.message : "Could not open shared link.";
    }
    if (!(await waitForSave())) return "Save your current changes before opening a shared link.";
    setShareError(null);
    setSharedPreview({ content, link: link.trim() });
    return null;
  }

  async function saveShared(content: SharedContent, destination: SongDestination): Promise<
    { ok: true; result: ImportResult } | { ok: false; message: string }
  > {
    if (importing.current) return { ok: false, message: "A shared item is already being saved." };
    importing.current = true;
    setSavingShared(true);
    try {
      if (!(await waitForSave())) return { ok: false, message: "Save your current changes before importing." };
      const saved: { result: ImportResult | null; error: string | null } = { result: null, error: null };
      const write = await updateLibrary(stored => {
        try {
          const imported = importSharedContent(stored, content, destination);
          saved.result = imported.result;
          return imported.library;
        } catch (error) {
          saved.error = error instanceof Error ? error.message : null;
          throw error;
        }
      });
      if (!write.ok) return { ok: false, message: saved.error ?? write.message };
      if (!saved.result) return { ok: false, message: "Could not save shared content. Try again." };
      setLibrary(write.library);
      return { ok: true, result: saved.result };
    } finally {
      importing.current = false;
      setSavingShared(false);
    }
  }

  async function exportBackup(): Promise<{ ok: true; data: string } | { ok: false; message: string }> {
    if (!(await waitForSave())) return { ok: false, message: "Save your current changes before exporting." };
    const result = await readLibrary();
    if (result.kind === "error") return { ok: false, message: result.message };
    return { ok: true, data: createBackup(result.library) };
  }

  async function importBackup(library: Library, mode: "merge" | "replace"): Promise<BackupImportResult> {
    if (importing.current) return { ok: false, message: "An import is already in progress." };
    importing.current = true;
    try {
      if (!(await waitForSave())) return { ok: false, message: "Save your current changes before importing." };
      let addedSongs = 0;
      let addedPlaylists = 0;
      const result = await updateLibrary(stored => {
        const next = mode === "merge" ? mergeLibrary(stored, library) : library;
        addedSongs = mode === "merge" ? next.songs.length - stored.songs.length : next.songs.length;
        addedPlaylists = mode === "merge" ? (next.playlists?.length ?? 0) - (stored.playlists?.length ?? 0) : next.playlists?.length ?? 0;
        return next;
      });
      if (!result.ok) return result;
      setLibrary(result.library);
      return { ...result, addedSongs, addedPlaylists };
    } finally {
      importing.current = false;
    }
  }

  function dismissShared() {
    setSharedPreview(null);
    setShareError(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("song");
    url.searchParams.delete("playlist");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (currentSave.current.kind !== "idle" || importing.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function retry() {
    setInitial({ kind: "loading" });
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function reset(): Promise<string | null> {
    if (initial.kind !== "error") return null;
    const result = await resetLibrary(initial.legacyRaw);
    if (!result.ok) return result.message;
    setInitial({ kind: "ok", library: result.library });
    setLibrary(result.library);
    return null;
  }

  async function deleteSong(id: string): Promise<string | null> {
    await waitForSave();
    const result = await updateLibrary((stored) => ({
      ...stored,
      songs: stored.songs.filter((song) => song.id !== id),
      playlists: stored.playlists?.map(playlist => ({
        ...playlist, songIds: playlist.songIds.filter(songId => songId !== id),
      })),
    }));
    if (!result.ok) return result.message;
    setLibrary(result.library);
    if (draft?.id === id) showDraft(null);
    return null;
  }

  function showDraft(song: Song | null) {
    setDraft(song);
    trackSave({ kind: "idle" });
  }

  async function changePlaylist(update: (library: Library) => Library): Promise<boolean> {
    if (!(await waitForSave())) {
      setPlaylistError("Save your current song changes before editing playlists.");
      return false;
    }
    const result = await updateLibrary(update);
    if (!result.ok) {
      retryPlaylist.current = update;
      setPlaylistError(result.message);
      return false;
    }
    retryPlaylist.current = null;
    setPlaylistError(null);
    setLibrary(result.library);
    return true;
  }

  return {
    library,
    playlistError,
    canRetryPlaylistSave: retryPlaylist.current !== null,
    retryPlaylistSave: () => retryPlaylist.current ? changePlaylist(retryPlaylist.current) : Promise.resolve(false),
    createPlaylist: (name: string) => {
      const id = createId();
      return { id, saved: changePlaylist(library => createPlaylist(library, { id, name, songIds: [] })) };
    },
    renamePlaylist: (id: string, name: string) => changePlaylist(library => renamePlaylist(library, id, name)),
    deletePlaylist: (id: string) => changePlaylist(library => deletePlaylist(library, id)),
    addToPlaylist: (playlistId: string, songId: string) => changePlaylist(library => addToPlaylist(library, playlistId, songId)),
    removeFromPlaylist: (playlistId: string, songId: string) => changePlaylist(library => removeFromPlaylist(library, playlistId, songId)),
    moveInPlaylist: (playlistId: string, songId: string, toIndex: number) => changePlaylist(library => moveInPlaylist(library, playlistId, songId, toIndex)),
    shareError,
    sharedPreview,
    saveShared,
    dismissShared,
    syncSharedLocation,
    importSharedLink,
    exportBackup,
    importBackup,
    draft,
    dirty: draftSave.kind !== "idle" || savingShared,
    savingShared,
    isImporting,
    saving: draftSave.kind === "saving",
    storageError: draftSave.kind === "failed" ? draftSave.message : null,
    initial,
    waitForSave,
    saveDraft,
    retry,
    reset,
    deleteSong,
    openSong: (song: Song) => showDraft(structuredClone(song)),
    newDraft: () => {
      const song = addSection(newSong(), "Verse");
      showDraft(song);
      return song;
    },
    closeDraft: () => showDraft(null),
    updateDraft: (song: Song) => {
      setDraft(song);
      if (hasChords(song) || song.keepEmpty || (draft && hasChords(draft)) || currentSave.current.kind !== "idle") {
        void saveSong(song);
      }
    },
  };
}
