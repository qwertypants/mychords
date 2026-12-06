import { Guitar, Piano } from "lucide-react";
import { useInstrument } from "./instrument";
import type { Instrument } from "./instrument";

const instruments = [
  { value: "guitar", label: "Guitar", Icon: Guitar },
  { value: "piano", label: "Piano", Icon: Piano },
] as const;

export function InstrumentToggle({ onChange }: { onChange?: () => void }) {
  const { instrument, changeInstrument } = useInstrument();
  const select = (next: Instrument) => {
    if (instrument === next) return;
    changeInstrument(next);
    onChange?.();
  };

  return (
    <div className="instrument-toggle" role="group" aria-label="Instrument">
      {instruments.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          className="icon-button"
          aria-label={label}
          aria-pressed={instrument === value}
          title={label}
          onClick={() => select(value)}
        >
          <Icon size={21} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
