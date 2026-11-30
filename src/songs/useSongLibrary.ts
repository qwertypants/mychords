import { useState, useEffect, useRef, useCallback } from "react";
import type { Library, Song } from "./types";
import { readLibrary, resetLibrary, updateLibrary } from "./storage";
import type { ReadResult } from "./storage";
import { newSong, addSection, hasChords } from "./commands";
import { readSharedSong } from "./share";
import { createId } from "./createId";
import { addToPlaylist, createPlaylist, deletePlaylist, moveInPlaylist, removeFromPlaylist, renamePlaylist } from "./playlists";

type LoadState = { kind: "loading" } | ReadResult;
type DraftSave =
  | { kind: "idle" }
  | { kind: "saving"; done: Promise<void> }
  | { kind: "failed"; message: string };

export function useSongLibrary(onImport: (song: Song) => void) {
  const [initial, setInitial] = useState<LoadState>({ kind: "loading" });
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [library, setLibrary] = useState<Library>({ version: 1, songs: [] });
  const [playlistError, setPlaylistError] = useState<string | null>(null);
  const retryPlaylist = useRef<((library: Library) => Library) | null>(null);
  const [draft, setDraft] = useState<Song | null>(null);
  const [draftSave, setDraftSave] = useState<DraftSave>({ kind: "idle" });
  const currentSave = useRef<DraftSave>(draftSave);
  const [shareError, setShareError] = useState<string | null>(null);
  const [sharedLink, setSharedLink] = useState<{ url: string; name: string } | null>(null);
  const handledShare = useRef(false);
  const pendingReplacement = useRef<string | null>(null);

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
    const replaceId = pendingReplacement.current;
    const chordful = hasChords(song);
    const persist = async () => {
      const result = await updateLibrary((stored) => {
        const kept = stored.songs.filter((item) =>
          item.id !== replaceId && (chordful || item.id !== song.id),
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
        if (result.ok) pendingReplacement.current = null;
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

  const acceptImport = useCallback((song: Song, replaceId: string | null = null) => {
    setSharedLink(null);
    setShareError(null);
    pendingReplacement.current = replaceId;
    setDraft(song);
    void saveSong(song);
    onImport(song);
  }, [onImport, saveSong]);

  useEffect(() => {
    if (initial.kind !== "ok" || handledShare.current) return;
    handledShare.current = true;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("song")) return;
    try {
      const song = readSharedSong(url.href);
      if (!song) return;
      if (!window.matchMedia("(display-mode: standalone)").matches && !(navigator as Navigator & { standalone?: boolean }).standalone) {
        // eslint-disable-next-line react/set-state-in-effect
        setSharedLink({ url: url.href, name: song.name });
        return;
      }
      acceptImport(song);
    } catch (error) {
      setShareError((error as Error).message);
    }
  }, [initial.kind, acceptImport]);

  const waitForSave = useCallback((): boolean | Promise<boolean> => {
    const pending = currentSave.current;
    if (pending.kind !== "saving") return pending.kind === "idle";
    return pending.done.then(waitForSave);
  }, []);

  async function saveDraft(): Promise<boolean> {
    if (draft && currentSave.current.kind === "failed") void saveSong(draft);
    return waitForSave();
  }

  async function importSharedLink(link: string, replaceId: string | null = null): Promise<string | null> {
    let song: Song | null;
    try {
      song = readSharedSong(link.trim());
      if (!song) throw new Error();
    } catch {
      return "This shared song link is invalid, unsupported, or too large. Your saved songs have not changed.";
    }
    if (!(await waitForSave())) return "Save your current changes before opening a shared song.";
    acceptImport(song, replaceId);
    return null;
  }

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (currentSave.current.kind !== "idle") {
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
    pendingReplacement.current = null;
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
    sharedLink,
    importSharedLink,
    draft,
    dirty: draftSave.kind !== "idle",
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
      if (hasChords(song) || (draft && hasChords(draft)) || currentSave.current.kind !== "idle") {
        void saveSong(song);
      }
    },
  };
}
