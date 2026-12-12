import type { PianoVoicing } from "./piano";

const blackKeys = new Set([1, 3, 6, 8, 10]);
const isBlack = (midi: number) => blackKeys.has(midi % 12);

export function PianoDiagram({ voicing, playing, onNote }: {
  voicing: PianoVoicing;
  playing: boolean;
  onNote?: (keyIndex: number) => void;
}) {
  const bass = voicing.midi[0];
  const first = isBlack(bass) ? bass - 1 : bass;
  const last = voicing.midi[voicing.midi.length - 1];
  const end = Math.max(first + 11, last);
  const notes = Array.from({ length: end - first + 1 }, (_, index) => first + index);
  if (isBlack(end)) notes.push(end + 1);
  const whiteKeys = notes.filter(midi => !isBlack(midi)).length;
  const whiteWidth = 100 / whiteKeys;
  let whiteIndex = 0;
  return <div className={`piano-diagram${playing ? " is-playing" : ""}`}>
    {voicing.position !== "Root position" && <span className="piano-position">{voicing.position}</span>}
    <div className="piano-keys" role={onNote ? "group" : undefined}
      aria-label={onNote ? `${voicing.label} keyboard, ${voicing.position}` : undefined}
      aria-hidden={onNote ? undefined : true}>
      {notes.map(midi => {
        const dark = isBlack(midi);
        const index = voicing.midi.indexOf(midi);
        const active = index !== -1;
        const name = voicing.notes[index];
        const width = dark ? whiteWidth * 0.62 : whiteWidth;
        const left = dark ? whiteIndex * whiteWidth - width / 2 : whiteIndex++ * whiteWidth;
        const className = `piano-key ${dark ? "black-key" : "white-key"}${active ? " is-selected" : ""}`;
        const style = { left: `${left}%`, width: `${width}%` };
        return active && onNote
          ? <button key={midi} type="button" className={className} style={style}
              aria-label={`Play ${name}`} onClick={() => onNote(index)} />
          : <span key={midi} className={className} style={style} aria-hidden="true" />;
      })}
    </div>
    <span className="piano-notes">{voicing.notes.join(" · ")}</span>
  </div>;
}
