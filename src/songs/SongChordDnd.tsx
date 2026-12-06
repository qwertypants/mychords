import { useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  DndContext, DragOverlay, MouseSensor, TouchSensor, KeyboardSensor,
  pointerWithin, useSensor, useSensors,
} from "@dnd-kit/core";
import type { CollisionDetection, DragMoveEvent, KeyboardCoordinateGetter } from "@dnd-kit/core";
import type { Song } from "./types";
import { entryVoicing } from "./preview";
import { useInstrument } from "../chords/instrument";
import { InstrumentDiagram } from "../chords/InstrumentDiagram";
import { moveChord } from "./commands";

export type ChordDropTarget = { sectionId: string; index: number };

export function SongChordDnd({ song, onChange, children }: {
  song: Song;
  onChange: (song: Song) => void;
  children: (target: ChordDropTarget | null) => ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [target, setTarget] = useState<ChordDropTarget | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const keyboardTarget = useRef<string | null>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const source = song.sections.find(s => s.chords.some(c => c.id === activeId));
  const entry = source?.chords.find(c => c.id === activeId);
  const { instrument } = useInstrument();
  const voicing = entry && entryVoicing(entry, instrument);

  const keyboardCoordinates: KeyboardCoordinateGetter = (event, { active, currentCoordinates, context }) => {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) return;
    event.preventDefault();
    const currentId = keyboardTarget.current;
    const sectionIndex = song.sections.findIndex(s => `section:${s.id}` === currentId || s.chords.some(c => c.id === currentId));
    const section = song.sections[sectionIndex];
    if (!section || !context.collisionRect) return;
    let nextId: string | undefined;
    if (event.code === "ArrowUp" || event.code === "ArrowDown") {
      const next = song.sections[sectionIndex + (event.code === "ArrowDown" ? 1 : -1)];
      if (next) nextId = next.chords[0]?.id ?? `section:${next.id}`;
    } else {
      const index = section.chords.findIndex(c => c.id === currentId);
      const nextIndex = (index < 0 ? section.chords.length : index) + (event.code === "ArrowRight" ? 1 : -1);
      if (nextIndex >= 0 && nextIndex <= section.chords.length) {
        nextId = section.chords[nextIndex]?.id ?? `section:${section.id}`;
      }
    }
    const rect = nextId && context.droppableRects.get(nextId);
    if (!nextId || !rect) return;
    keyboardTarget.current = nextId;
    setTarget(resolveDestination(String(active), nextId, false));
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
  const collisions: CollisionDetection = args => {
    pointer.current = args.pointerCoordinates;
    if (keyboardTarget.current) return [{ id: keyboardTarget.current }];
    const hits = pointerWithin(args);
    const chord = hits.find(hit => !String(hit.id).startsWith("section:"));
    return chord ? [chord] : hits;
  };

  function resolveDestination(id: string, overId: string, after: boolean): ChordDropTarget | null {
    if (id === overId) return null;
    const section = song.sections.find(s => `section:${s.id}` === overId || s.chords.some(c => c.id === overId));
    const from = song.sections.find(s => s.chords.some(c => c.id === id));
    if (!section || !from) return null;
    let index = section.chords.findIndex(c => c.id === overId);
    if (index < 0) index = section.chords.length;
    else if (section.id !== from.id && after) index++;
    if (section.id === from.id) index = Math.min(index, section.chords.length - 1);
    return { sectionId: section.id, index };
  }
  function destination({ active, over }: Pick<DragMoveEvent, "active" | "over">): ChordDropTarget | null {
    const overId = keyboardTarget.current ?? (over && String(over.id));
    if (!overId) return null;
    const after = !keyboardTarget.current && !!pointer.current && !!over && pointer.current.x > over.rect.left + over.rect.width / 2;
    return resolveDestination(String(active.id), overId, after);
  }
  function describe(drop: ChordDropTarget) {
    const section = song.sections.find(s => s.id === drop.sectionId);
    const count = (section?.chords.length ?? 0) + (source?.id === drop.sectionId ? 0 : 1);
    return `${section?.name || "section"}, position ${drop.index + 1} of ${count}`;
  }
  function updateTarget(event: DragMoveEvent) {
    const next = destination(event);
    setTarget(previous => previous?.sectionId === next?.sectionId && previous?.index === next?.index ? previous : next);
  }
  function reset() {
    setActiveId(null);
    setTarget(null);
    keyboardTarget.current = null;
    pointer.current = null;
  }
  function focusHandle(id: string) {
    requestAnimationFrame(() => {
      const card = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-entry-id]") ?? [])
        .find(node => node.dataset.entryId === id);
      card?.querySelector<HTMLButtonElement>(".drag-handle")?.focus({ preventScroll: true });
    });
  }
  const marker = target && source?.id === target.sectionId && source.chords.findIndex(c => c.id === activeId) <= target.index
    ? { ...target, index: target.index + 1 }
    : target;
  return (
    <DndContext sensors={sensors} collisionDetection={collisions}
      accessibility={{
        screenReaderInstructions: { draggable: "Press Space to pick up a chord. Use Left and Right to choose a position, Up and Down to change sections. Press Space to drop, or Escape to cancel." },
        announcements: {
          onDragStart: () => "Picked up chord. Use Left and Right for position, Up and Down for sections.",
          onDragOver: event => { const drop = destination(event); return drop ? `Move to ${describe(drop)}.` : ""; },
          onDragEnd: () => undefined,
          onDragCancel: () => undefined,
        },
      }}
      onDragStart={({ active, activatorEvent }) => {
        setActiveId(String(active.id));
        keyboardTarget.current = activatorEvent instanceof KeyboardEvent ? String(active.id) : null;
        setAnnouncement("");
      }}
      onDragMove={updateTarget} onDragOver={updateTarget}
      onDragCancel={() => {
        if (activeId) focusHandle(activeId);
        setAnnouncement("Move cancelled.");
        reset();
      }}
      onDragEnd={event => {
        const drop = destination(event);
        const id = String(event.active.id);
        if (drop && source) {
          onChange(moveChord(song, source.id, id, drop.sectionId, drop.index));
          setAnnouncement(`Moved ${voicing?.label ?? "chord"} to ${describe(drop)}.`);
        } else setAnnouncement("Chord unchanged.");
        reset();
        focusHandle(id);
      }}>
      <div ref={root} className="sections">{children(marker)}</div>
      <DragOverlay dropAnimation={null}>
        {voicing && <article className="song-chord chord-drag-overlay" aria-hidden="true">
          <h3>{voicing.label}</h3>
          <InstrumentDiagram voicing={voicing} playing={false} />
        </article>}
      </DragOverlay>
      <span className="sr-only" role="status">{announcement}</span>
    </DndContext>
  );
}
