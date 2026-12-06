import { useRef } from "react";
import {
  ArrowUpRight,
  Plus,
  Music2,
  FolderOpen,
  Play,
  ArrowRight,
} from "lucide-react";
import type { Song } from "./types";
import { selectedPianoVoicing } from "../chords/piano";
import type { PlayableVoicing } from "../chords/piano";
import { useInstrument } from "../chords/instrument";
import { getVoicing, catalog } from "../chords/catalog";
import { InstrumentDiagram } from "../chords/InstrumentDiagram";
import { ChordFactButton } from "../chords/ChordFactButton";
import { PlaybackControls } from "../audio/PlaybackControls";
import type { PlaybackState } from "../audio/guitar";
import { previewEntryId } from "../audio/guitar";
import { useViewEntrance } from "../motion";
const examples = [
  "C:major:-1,3,2,0,1,0",
  "A:minor:-1,0,2,2,1,0",
  "G:major:3,2,0,0,0,3",
].flatMap((id) => {
  const v = getVoicing(id);
  return v ? [v] : [];
});
export function SongLibrary({
  songs,
  onNew,
  onOpen,
  onExplore,
  onHear,
  playback,
  strumSpeedControl,
  onStop,
  onViewAll,
  onOpenShared,
}: {
  songs: Song[];
  onNew: () => void;
  onOpen: (s: Song) => void;
  onExplore: () => void;
  onHear: (v: PlayableVoicing, noteIndex?: number) => void;
  playback: PlaybackState;
  strumSpeedControl?: React.ReactNode;
  onStop: () => void;
  onViewAll: () => void;
  onOpenShared: () => void;
}) {
  const { instrument } = useInstrument();
  const piano = instrument === "piano";
  const main = useRef<HTMLElement>(null);
  useViewEntrance(main);
  return (
    <main ref={main} className="library-main" id="main-content" tabIndex={-1}>
      <section className="welcome">
        <div className="welcome-copy" data-motion-entrance>
          <p className="eyebrow">YOUR {instrument.toUpperCase()}. YOUR IDEAS.</p>
          <h1 data-motion-heading>
            Good songs start
            <br />
            with a <em>chord.</em>
          </h1>
          <p className="welcome-description">
            Find a new shape. Hear how it feels.
            <br />
            Keep the chords that belong together.
          </p>
          <div className="welcome-actions">
            <button className="button primary" onClick={onNew}>
              <Plus size={17} />
              New song
            </button>
            <button
              className="text-button"
              onClick={(e) => {
                e.currentTarget.focus();
                onExplore();
              }}
            >
              Explore chords
              <ArrowUpRight size={17} />
            </button>
          </div>
        </div>
        <div
          className="hero-chords"
          aria-label={`Try a few acoustic ${instrument} chords`}
        >
          <div className="hero-chord-row" data-motion-entrance>
            {examples.map((guitar) => {
              const v = piano ? selectedPianoVoicing(guitar) : guitar;
              const playing = playback.activeEntryId === previewEntryId("library", v.id);
              return (
                <div className={`hero-chord${playing ? " is-playing" : ""}`} key={v.id}>
                  <span className="motion-card-edge" aria-hidden="true" />
                  <div className="hero-chord-label"><ChordFactButton voicing={v} /></div>
                  {piano && <InstrumentDiagram voicing={v} playing={playing} onNote={index => onHear(v, index)} />}
                  <button
                    type="button"
                    className={`hero-chord-play${playing ? " is-playing" : ""}`}
                    onClick={() => onHear(v)}
                    aria-label={`Hear ${v.label}`}
                  >
                    {!piano && <InstrumentDiagram voicing={v} playing={playing} strumInterval={playback.strumInterval} />}
                    <span className="hero-hear">
                      <Play size={18} fill="currentColor" aria-hidden="true" />
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
          <div className="hero-footnote">
            {strumSpeedControl}
          </div>
        </div>
      </section>
      <section className="saved-songs">
        <header className="library-section-header" data-motion-entrance>
          <div>
            <p className="eyebrow">THE NOTEBOOK</p>
            <h2 data-motion-heading>
              Your songs <span>{songs.length.toString().padStart(2, "0")}</span>
            </h2>
          </div>
          <div className="library-header-actions">
            <button className="button secondary" onClick={onOpenShared}>Open shared link</button>
            <button className="button secondary" onClick={onNew}>
              <Plus size={16} /> New song
            </button>
          </div>
        </header>
        {songs.length ? (
          <>
            <SongCards songs={songs.slice(0, 3)} onOpen={onOpen} />
            <button className="text-button view-all-songs" onClick={onViewAll}>
              View all songs <ArrowRight size={17} />
            </button>
          </>
        ) : (
          <div className="library-empty" data-motion-entrance>
            <span className="motion-card-edge" aria-hidden="true" />
            <div className="notebook-mark">
              <FolderOpen size={29} strokeWidth={1} />
            </div>
            <h3>Every idea deserves a page.</h3>
            <p>
              Your songs will live here, ready for the next time
              <br className="desktop-break" /> {piano ? "you sit down at the piano." : "you pick up your guitar."}
            </p>
            <button className="text-button" onClick={onNew}>
              Start your first song
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </section>
      <button
        className="catalog-banner"
        onClick={(e) => {
          e.currentTarget.focus();
          onExplore();
        }}
      >
        <span className="catalog-icon">
          <Music2 size={23} />
        </span>
        <span>
          <strong>{piano ? "Explore piano chords and inversions." : "The whole neck, at your fingertips."}</strong>
          <span>{piano ? "12 roots · Keyboard voicings"
            : `${catalog.length.toLocaleString()} voicings · 12 roots · Open shapes to fret 22`}</span>
        </span>
        <ArrowUpRight size={22} />
      </button>
      {playback.status !== "idle" && <PlaybackControls state={playback} onStop={onStop} />}
    </main>
  );
}

export function SongCards({ songs, onOpen, start = 0 }: {
  songs: Song[];
  onOpen: (song: Song) => void;
  start?: number;
}) {
  return (
    <div className="saved-song-grid" data-motion-entrance>
      {songs.map((s, i) => (
        <button
          className="saved-song"
          key={s.id}
          onClick={() => onOpen(s)}
          aria-label={`Open ${s.name || "Untitled song"}`}
        >
          <span className="motion-card-edge" aria-hidden="true" />
          <span className="saved-song-number">
            {String(start + i + 1).padStart(2, "0")}
            <Music2 size={18} />
          </span>
          <h3>{s.name || "Untitled song"}</h3>
          <p>
            {s.sections.length} sections ·{" "}
            {s.sections.reduce((n, sec) => n + sec.chords.length, 0)}{" "}
            chords
          </p>
          <span className="saved-song-bottom">
            {new Date(s.updatedAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            })}
            <ArrowUpRight size={18} />
          </span>
        </button>
      ))}
    </div>
  );
}
