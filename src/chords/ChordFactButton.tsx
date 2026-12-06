import { useEffect, useId, useRef, useState } from "react";
import { chordFact } from "./chordFact";
import type { PlayableVoicing } from "./piano";

export function ChordFactButton({ voicing }: { voicing: PlayableVoicing }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  function position() {
    const button = trigger.current;
    const panel = popover.current;
    if (!button || !panel) return;

    const { left, width, top, bottom } = button.getBoundingClientRect();
    const spaceBelow = document.documentElement.clientHeight - bottom;
    const above = spaceBelow < 144 && top > spaceBelow;
    panel.style.left = `clamp(min(50%, 9rem + 12px), ${left + width / 2}px, max(50%, 100% - 9rem - 12px))`;
    panel.style.top = above ? "auto" : `${bottom + 8}px`;
    panel.style.bottom = above ? `calc(100% - ${top - 8}px)` : "auto";
    panel.style.maxHeight = `${Math.max(0, (above ? top : spaceBelow) - 20)}px`;
  }

  function close() {
    if (popover.current?.matches(":popover-open")) popover.current.hidePopover();
  }

  function closeOnBlur(event: React.FocusEvent) {
    if (event.relatedTarget !== trigger.current && event.relatedTarget !== popover.current) close();
  }

  useEffect(() => {
    if (!open) return;
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("blur", close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="chord-fact-button"
        popoverTarget={id}
        aria-description="Chord fact"
        onPointerDown={event => {
          if (open) event.preventDefault();
        }}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          position();
        }}
        onBlur={closeOnBlur}
      >
        {voicing.label}
      </button>
      <span
        ref={popover}
        id={id}
        className="chord-fact"
        popover="auto"
        role="group"
        aria-labelledby={`${id}-text`}
        tabIndex={-1}
        onToggle={event => {
          const showing = event.currentTarget.matches(":popover-open");
          setOpen(showing);
          if (showing) event.currentTarget.focus({ preventScroll: true });
        }}
        onBlur={closeOnBlur}
      >
        <span id={`${id}-text`}>{chordFact(voicing)}</span>
      </span>
    </>
  );
}
