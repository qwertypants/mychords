import { useInstrument } from "./instrument";
import type { Instrument } from "./instrument";

export function InstrumentSelect({ onChange }: { onChange?: () => void }) {
  const { instrument, changeInstrument } = useInstrument();
  return <label className="instrument-select">
    <span className="sr-only">Instrument</span>
    <select value={instrument} onChange={event => {
      const next: Instrument = event.currentTarget.value === "piano" ? "piano" : "guitar";
      changeInstrument(next);
      onChange?.();
    }}>
      <option value="guitar">Guitar</option>
      <option value="piano">Piano</option>
    </select>
  </label>;
}
