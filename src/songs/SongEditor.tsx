import { useEffect, useRef, useState } from "react";
import { Plus, ArrowLeft, Check, Share2, Trash2, ListMusic, ListPlus, Square } from "lucide-react";
import type { Playlist, Song } from "./types";
import type { Voicing } from "../chords/types";
import type { PlaybackState, PreviewItem } from "../audio/guitar";
import { songPreview } from "./preview";
import { SectionEditor } from "./SectionEditor";
import { SongPlaylistDialog } from "./SongPlaylistDialog";
import { SongChordDnd } from "./SongChordDnd";
import { StickyStrumSpeed } from "./StickyStrumSpeed";
import {
  addSection,
  addChord,
  replaceChordVoicing,
  renameSong,
  renameSection,
} from "./commands";
import { useViewEntrance } from "../motion";
import { createShareUrl } from "./share";
import { appRoot } from "./routes";
import { getVoicing } from "../chords/catalog";
import { randomSongChord, complementaryChord } from "./chordSuggestions";

const SHARE_FEEDBACK_DURATION = 1500;

function copyLinkWithLegacyClipboard(link: string): boolean {
  const field = document.createElement("textarea");
  field.value = link;
  field.readOnly = true;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
  }
}

export function SongEditor({
  song,
  onChange,
  onBack,
  onDelete,
  playlists,
  canManagePlaylists,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  playlistError,
  onAdd,
  onBrowseChord,
  onHear,
  onPlay,
  onStop,
  onRemoveSection,
  onRemoveChord,
  playback,
  strumSpeedControl,
  onOpenShared,
  saving,
}: {
  song: Song;
  onChange: (s: Song) => void;
  onBack: () => void;
  onDelete: () => void;
  playlists: Playlist[];
  canManagePlaylists: boolean;
  onAddToPlaylist: (playlistId: string, songId: string) => Promise<boolean>;
  onRemoveFromPlaylist: (playlistId: string, songId: string) => Promise<boolean>;
  playlistError: string | null;
  onAdd: (sectionId: string) => void;
  onBrowseChord: (sectionId: string, entryId: string, root: string) => void;
  onHear: (v: Voicing, entryId: string, stringIndex?: number) => void;
  onPlay: (items: PreviewItem[]) => void;
  onStop: () => void;
  onRemoveSection: (id: string) => void;
  onRemoveChord: (sectionId: string, entryId: string) => void;
  playback: PlaybackState;
  strumSpeedControl?: React.ReactNode;
  onOpenShared?: (link: string) => Promise<string | null>;
  saving: boolean;
}) {
  const [addition, setAddition] = useState<{ entryId: string; message: string } | null>(null);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const songChords = song.sections.flatMap(section => section.chords);
  const [sharedLink, setSharedLink] = useState("");
  const [linkError, setLinkError] = useState<string | null>(null);
  const [openingLink, setOpeningLink] = useState(false);
  const [playbackTarget, setPlaybackTarget] = useState<
    { kind: "song" } | { kind: "section"; id: string } | null
  >(null);
  const songItems = songPreview(song);
  const playing = playback.status === "loading" || playback.status === "playing";
  const playingSong = playbackTarget?.kind === "song" && playing;
  function stop() {
    setPlaybackTarget(null);
    onStop();
  }
  const [shareMessage, setShareMessage] = useState("");
  const [shareCopied, setShareCopied] = useState(false);
  const shareFeedbackTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (shareFeedbackTimer.current !== null) window.clearTimeout(shareFeedbackTimer.current);
  }, []);

  async function share() {
    setShareMessage("");
    setShareCopied(false);
    if (shareFeedbackTimer.current !== null) {
      window.clearTimeout(shareFeedbackTimer.current);
      shareFeedbackTimer.current = null;
    }
    let link: string;
    try {
      link = createShareUrl(song, new URL(appRoot(), window.location.href).href);
    } catch (error) {
      setShareMessage((error as Error).message);
      return;
    }
    let copied = false;
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      try {
        copied = copyLinkWithLegacyClipboard(link);
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      setShareMessage("Could not copy link. Allow clipboard access and try again.");
      return;
    }
    if (shareFeedbackTimer.current !== null) {
      window.clearTimeout(shareFeedbackTimer.current);
    }
    setShareCopied(true);
    shareFeedbackTimer.current = window.setTimeout(() => {
      setShareCopied(false);
      shareFeedbackTimer.current = null;
    }, SHARE_FEEDBACK_DURATION);
  }
  const heading = useRef<HTMLDivElement>(null);
  useViewEntrance(heading);
  return (
    <main className="editor-main" id="main-content" tabIndex={-1}>
      <div className="editor-breadcrumb">
        <button
          onClick={(e) => {
            e.currentTarget.focus();
            onBack();
          }}
        >
          <ArrowLeft size={15} />
          All songs
        </button>
        <span>/</span>
        <span>Song notebook</span>
      </div>
      <div ref={heading} className="editor-heading">
        <div>
          <h1>
            <label>
              <span className="sr-only">Song name</span>
              <input
                className="song-title"
                aria-label="Song name"
                maxLength={200}
                value={song.name}
                onChange={(e) => onChange(renameSong(song, e.target.value))}
                placeholder="Untitled song"
              />
            </label>
          </h1>
        </div>
        <div className="song-actions">
          <button className="icon-button" onClick={() => setPlaylistOpen(true)}
            disabled={!canManagePlaylists} aria-label="Add to playlists"
            title={canManagePlaylists ? "Add to playlists" : "Add a chord to save this song first"}>
            <ListPlus size={20} aria-hidden="true" />
          </button>
          <button
            className="icon-button share-button"
            onClick={share}
            aria-label="Share"
            aria-describedby={shareCopied ? "share-copied-tooltip" : undefined}
          >
            {shareCopied ? <Check size={20} aria-hidden="true" /> : <Share2 size={20} aria-hidden="true" />}
            {shareCopied && (
              <span className="share-tooltip" id="share-copied-tooltip" role="tooltip">
                Copied
              </span>
            )}
          </button>
          <button className="icon-button song-delete-button" onClick={onDelete} aria-label="Delete song">
            <Trash2 size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      {saving && <span className="sr-only" role="status">Saving song…</span>}
      <p className="share-status" role="status">{shareMessage}</p>
      {playback.status === "error" && <p role="alert">{playback.message}</p>}
      {strumSpeedControl && <StickyStrumSpeed>
        {strumSpeedControl}
        <button className="song-play-all" disabled={!playingSong && !songItems.length}
          aria-label={playingSong ? "Stop song" : "Play all chords"}
          title={playingSong ? "Stop song" : "Play all chords"}
          onClick={playingSong ? stop : () => {
            setPlaybackTarget({ kind: "song" });
            onPlay(songItems);
          }}>
          {playingSong ? <Square size={20} aria-hidden="true" /> : <ListMusic size={20} aria-hidden="true" />}
          <span>{playingSong ? "Stop" : "Play all"}</span>
        </button>
      </StickyStrumSpeed>}
      <p className="sr-only" role="status" aria-atomic="true"><span key={addition?.entryId}>{addition?.message}</span></p>
      <SongChordDnd song={song} onChange={onChange}>
        {dropTarget => song.sections.map((section, i) => (
          <SectionEditor
            key={section.id}
            section={section}
            index={i}
            activeEntryId={playback.activeEntryId}
            strumInterval={playback.strumInterval}
            addedEntryId={addition?.entryId}
            hasSongChords={songChords.length > 0}
            onQuickAdd={(action) => {
              const last = section.chords.at(-1);
              const voicing = action === "repeat" ? last && getVoicing(last.voicingId)
                : action === "random" ? randomSongChord(songChords)
                : complementaryChord(section.chords.length ? section.chords : songChords);
              if (!voicing) return;
              const next = addChord(song, section.id, voicing.id);
              const entry = next.sections.find(item => item.id === section.id)?.chords.at(-1);
              if (!entry) return;
              setPlaybackTarget(null);
              onChange(next);
              setAddition({ entryId: entry.id, message: `Added ${voicing.label} to ${section.name || "section"}, position ${section.chords.length + 1}.` });
            }}
            onRename={(name) => onChange(renameSection(song, section.id, name))}
            onRemove={() => onRemoveSection(section.id)}
            onAdd={() => { setPlaybackTarget(null); onAdd(section.id); }}
            onBrowseChord={(entryId, root) => { setPlaybackTarget(null); onBrowseChord(section.id, entryId, root); }}
            onHear={(...args) => { setPlaybackTarget(null); onHear(...args); }}
            playing={playbackTarget?.kind === "section" && playbackTarget.id === section.id && playing}
            onStop={stop}
            onPlay={() => { setPlaybackTarget({ kind: "section", id: section.id }); onPlay(songPreview(song, section.id)); }}
            dropTarget={dropTarget}
            onChangeVoicing={(id, voicingId) =>
              onChange(replaceChordVoicing(song, section.id, id, voicingId))
            }
            onRemoveChord={(id) => onRemoveChord(section.id, id)}
          />
        ))}
      </SongChordDnd>
      <button
        className="add-section-button"
        onClick={() =>
          onChange(addSection(song, `Section ${song.sections.length + 1}`))
        }
      >
        <Plus size={18} />
        Add section
      </button>
      {onOpenShared && (
        <form className="editor-shared-link" onSubmit={async (event) => {
          event.preventDefault();
          if (openingLink) return;
          setOpeningLink(true);
          setLinkError(await onOpenShared(sharedLink));
          setOpeningLink(false);
        }}>
          <label htmlFor="editor-shared-link">Open a shared song link</label>
          <div className="editor-shared-link-row">
            <input id="editor-shared-link" type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={sharedLink} onChange={(event) => { setSharedLink(event.target.value); setLinkError(null); }} placeholder="Paste song link" />
            <button className="button secondary" type="submit" disabled={openingLink}>Open song</button>
          </div>
          {linkError && <p role="alert">{linkError}</p>}
        </form>
      )}
      <p className="editor-note">
        A place for your chord ideas. Drag the handles to rearrange chords or move them between sections; use
        the arrows to try other shapes.
      </p>
      {playlistOpen && <SongPlaylistDialog song={song} playlists={playlists} onAdd={onAddToPlaylist}
        onRemove={onRemoveFromPlaylist} error={playlistError} onClose={() => setPlaylistOpen(false)} />}
    </main>
  );
}
