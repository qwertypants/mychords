import { useRef } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, rectSortingStrategy } from "@dnd-kit/sortable";
import type { ChordDropTarget } from "./SongChordDnd";
import { CSS } from "@dnd-kit/utilities";
import {
  Square,
  GripVertical,
  BookOpen,
  ArrowLeft,
  ArrowRight,
  Play,
  Trash2,
  X,
} from "lucide-react";
import type { Section, ChordEntry } from "./types";
import { pianoVoicings } from "../chords/piano";
import type { PlayableVoicing } from "../chords/piano";
import { useInstrument } from "../chords/instrument";
import { entryVoicing } from "./preview";
import { catalog, getVoicing } from "../chords/catalog";
import { groupChords } from "../chords/browse";
import { InstrumentDiagram } from "../chords/InstrumentDiagram";
import { ChordFactButton } from "../chords/ChordFactButton";
import { previewEntryId } from "../audio/guitar";
import { useMotion, useViewEntrance } from "../motion";
import gsap from "gsap";
import { AddChordActions } from "./AddChordActions";
import type { QuickAction } from "./AddChordActions";
import { useFitText } from "../chords/useFitText";
type Props = {
  section: Section;
  index: number;
  activeEntryId: string | null;
  strumInterval?: number;
  onRename: (name: string) => void;
  onRemove: () => void;
  onAdd: () => void;
  hasSongChords: boolean;
  addedEntryId?: string;
  onQuickAdd: (action: QuickAction) => void;
  onBrowseChord: (entryId: string, root: string) => void;
  onHear: (v: PlayableVoicing, entryId: string, stringIndex?: number) => void;
  onPlay: () => void;
  playing: boolean;
  onStop: () => void;
  dropTarget: ChordDropTarget | null;
  onChangeVoicing: (id: string, voicingId: string) => void;
  onRemoveChord: (id: string) => void;
};
const shapesByChord = new Map(
  groupChords(catalog).map((group) => [group.id, group.voicings]),
);
function ChordCard({
  entry,
  added,
  index,
  active,
  strumInterval,
  onSelectShape,
  onBrowseChord,
  insertBefore,
  onRemove,
  onHear,
}: {
  entry: ChordEntry;
  added: boolean;
  index: number;
  active: boolean;
  strumInterval?: number;
  onSelectShape: (voicingId: string) => void;
  onBrowseChord: () => void;
  insertBefore: boolean;
  onRemove: () => void;
  onHear: Props["onHear"];
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.id });
  const diagram = useRef<HTMLDivElement>(null);
  useMotion(diagram, added ? entry.id : null, element => {
    gsap.fromTo(element, { y: 7, scale: 0.96, opacity: 0.65 }, {
      y: 0, scale: 1, opacity: 1, duration: 0.28, ease: "power2.out", clearProps: "transform,opacity",
    });
  });
  const { instrument } = useInstrument();
  const voicing = entryVoicing(entry, instrument);
  const name = useFitText<HTMLHeadingElement>(voicing?.label ?? "");
  if (!voicing) return null;
  const piano = "midi" in voicing;
  const shapes = piano ? pianoVoicings(voicing) : shapesByChord.get(`${voicing.root}:${voicing.suffix}`) ?? [voicing];
  const shapeIndex = shapes.findIndex((shape) => shape.id === voicing.id);
  const previous = shapes[shapeIndex - 1];
  const next = shapes[shapeIndex + 1];
  return (
    <article
      ref={setNodeRef}
      style={{ transform: isDragging ? undefined : CSS.Transform.toString(transform), transition }}
      className={`song-chord ${active ? "is-playing" : ""} ${isDragging ? "is-dragging" : ""} ${insertBefore ? "drop-before" : ""}`}
      data-entry-id={entry.id}
      data-voicing={voicing.id}
    >
      <span className="motion-card-edge" aria-hidden="true" />
      <div className="song-chord-name">
        <h3 ref={name}><ChordFactButton voicing={voicing} /></h3>
        <div className="song-chord-tools">
          <button
            type="button"
            className="icon-button"
            title={`Browse chords for ${voicing.label}`}
            aria-label={`Browse chords for ${voicing.label}, position ${index + 1}`}
            onClick={(event) => { event.currentTarget.focus(); onBrowseChord(); }}
          >
            <BookOpen size={16} aria-hidden="true" />
          </button>
          <button
            ref={setActivatorNodeRef}
            className="drag-handle icon-button"
            {...attributes}
            {...listeners}
            aria-label={`Drag ${voicing.label}, position ${index + 1}`}
          >
            <GripVertical size={18} />
          </button>
        </div>
      </div>
      <div ref={diagram} className="song-chord-diagram">
        <InstrumentDiagram
          voicing={voicing}
          playing={active}
          strumInterval={strumInterval}
          onNote={(stringIndex) => onHear(voicing, `song-note:${entry.id}:${stringIndex}`, stringIndex)}
        />
      </div>
      <button
        className="hear-chord"
        onClick={() => onHear(voicing, previewEntryId("song", entry.id))}
        aria-label={`Hear ${voicing.label}, position ${index + 1}`}
      >
        <Play size={18} fill="currentColor" aria-hidden="true" />
      </button>
      <div className="card-bottom">
        <button
          className="icon-button"
          onClick={() => previous && onSelectShape(previous.id)}
          disabled={!previous}
          aria-label={`Previous ${piano ? "voicing" : "shape"} for ${voicing.label}, position ${index + 1}`}
        >
          <ArrowLeft size={16} />
        </button>
        <button
          className="icon-button"
          onClick={() => next && onSelectShape(next.id)}
          disabled={!next}
          aria-label={`Next ${piano ? "voicing" : "shape"} for ${voicing.label}, position ${index + 1}`}
        >
          <ArrowRight size={16} />
        </button>
        <button
          className="icon-button remove-chord"
          onClick={(event) => { event.currentTarget.focus(); onRemove(); }}
          aria-label={`Remove ${voicing.label}, position ${index + 1}`}
        >
          <X size={15} />
        </button>
      </div>
    </article>
  );
}
export function SectionEditor({
  section,
  index,
  activeEntryId,
  strumInterval,
  onRename,
  onRemove,
  onAdd,
  hasSongChords,
  addedEntryId,
  onQuickAdd,
  onBrowseChord,
  onHear,
  onPlay,
  playing,
  onStop,
  dropTarget,
  onChangeVoicing,
  onRemoveChord,
}: Props) {
  const sectionElement = useRef<HTMLElement>(null);
  useViewEntrance(sectionElement);
  const { setNodeRef: setDropRef } = useDroppable({ id: `section:${section.id}` });
  const isDestination = dropTarget?.sectionId === section.id;
  return (
    <section
      ref={(node) => { sectionElement.current = node; setDropRef(node); }}
      className="song-section"
      aria-label={`Section ${section.name || index + 1}`}
    >
      <header className="section-header" data-motion-entrance>
        <label className="section-title">
          <span className="sr-only">Section name</span>
          <input
            value={section.name}
            maxLength={200}
            placeholder="Section name"
            onChange={(e) => onRename(e.target.value)}
          />
        </label>
        <span className="section-count">{section.chords.length} chords</span>
        <div className="section-controls">
          <button
            className="icon-button"
            onClick={playing ? onStop : onPlay}
            disabled={!section.chords.length}
            aria-label={`${playing ? "Stop" : "Play"} section ${section.name}`}
          >
            {playing ? <Square size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
          </button>
          <button
            className="icon-button muted"
            onClick={(event) => { event.currentTarget.focus(); onRemove(); }}
            aria-label={`Remove section ${section.name}`}
          >
            <Trash2 size={16} />
          </button>
        </div>
      </header>
      <SortableContext
        items={section.chords.map((c) => c.id)}
        strategy={rectSortingStrategy}
      >
        <div className={`section-chords ${isDestination ? "is-drop-target" : ""}`} data-motion-entrance>
          {section.chords.map((entry, i) => (
            <ChordCard
              key={entry.id}
              entry={entry}
              added={addedEntryId === entry.id}
              index={i}
              insertBefore={isDestination && dropTarget.index === i}
              active={activeEntryId === previewEntryId("song", entry.id)}
              strumInterval={strumInterval}
              onBrowseChord={() => { const voicing = getVoicing(entry.voicingId); if (voicing) onBrowseChord(entry.id, voicing.root); }}
              onSelectShape={(voicingId) => onChangeVoicing(entry.id, voicingId)}
              onRemove={() => onRemoveChord(entry.id)}
              onHear={onHear}
            />
          ))}
          <AddChordActions
            previous={getVoicing(section.chords.at(-1)?.voicingId ?? "")}
            hasSongChords={hasSongChords}
            onQuickAdd={onQuickAdd}
            onLibrary={onAdd}
            insertBefore={isDestination && dropTarget.index === section.chords.length}
          />
        </div>
      </SortableContext>
    </section>
  );
}
