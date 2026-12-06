import { ChordDiagram } from "./ChordDiagram";
import { PianoDiagram } from "./PianoDiagram";
import type { PlayableVoicing } from "./piano";

export function InstrumentDiagram({ voicing, playing, strumInterval, onNote }: {
  voicing: PlayableVoicing;
  playing: boolean;
  strumInterval?: number;
  onNote?: (noteIndex: number) => void;
}) {
  return "midi" in voicing
    ? <PianoDiagram voicing={voicing} playing={playing} onNote={onNote} />
    : <ChordDiagram voicing={voicing} playing={playing} strumInterval={strumInterval} onNote={onNote} />;
}
