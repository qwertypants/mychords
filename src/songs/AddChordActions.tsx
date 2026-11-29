import { useRef, useState } from "react";
import { BookOpen, CircleQuestionMark, Repeat2, Sparkles } from "lucide-react";
import gsap from "gsap";
import { useMotion } from "../motion";
import type { Voicing } from "../chords/types";
import { useFitText } from "../chords/useFitText";

export type QuickAction = "repeat" | "random" | "complement";

export function AddChordActions({ previous, hasSongChords, onQuickAdd, onLibrary, insertBefore }: {
  previous: Voicing | undefined;
  hasSongChords: boolean;
  onQuickAdd: (action: QuickAction) => void;
  onLibrary: () => void;
  insertBefore: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const name = useFitText<HTMLSpanElement>(previous?.label ?? "");
  const [feedback, setFeedback] = useState<{ action: QuickAction; sequence: number } | null>(null);
  useMotion(root, feedback, element => {
    if (!feedback) return;
    const icon = element.querySelector(`[data-action="${feedback.action}"] svg`);
    gsap.fromTo(icon, {
      rotation: feedback.action === "random" ? -35 : 0,
      y: feedback.action === "repeat" ? 3 : 0,
      scale: 0.8,
    }, { rotation: 0, y: 0, scale: 1, duration: 0.3, ease: "back.out(1.8)", clearProps: "transform" });
  });
  function add(action: QuickAction, button: HTMLButtonElement) {
    button.focus({ preventScroll: true });
    onQuickAdd(action);
    setFeedback(current => ({ action, sequence: (current?.sequence ?? 0) + 1 }));
  }
  return (
    <div ref={root} className={`add-chord-actions${insertBefore ? " drop-before" : ""}`} role="group" aria-label="Add chord actions">
      <div className="add-chord-options">
        {previous && <button type="button" data-action="repeat" aria-label={`Repeat last chord, ${previous.label}`}
          title={`Repeat ${previous.label}`} onClick={event => add("repeat", event.currentTarget)}>
          <Repeat2 size={20} aria-hidden="true" /><span ref={name}>{previous.label}</span>
        </button>}
        {hasSongChords && <button type="button" data-action="random" aria-label="Add random chord from song"
          title="Add random chord from song" onClick={event => add("random", event.currentTarget)}>
          <CircleQuestionMark size={20} aria-hidden="true" />
        </button>}
        {hasSongChords && <button type="button" data-action="complement" aria-label="Add complementary chord"
          title="Try a related chord" onClick={event => add("complement", event.currentTarget)}>
          <Sparkles size={20} aria-hidden="true" />
        </button>}
        <button type="button" aria-label="Add chord" title="Open chord library" onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          onLibrary();
        }}><BookOpen size={20} aria-hidden="true" /></button>
      </div>
    </div>
  );
}
