import { createContext, useContext } from "react";

export type Instrument = "guitar" | "piano";
const key = "mychords.instrument";

export function readInstrument(): Instrument {
  try {
    return localStorage.getItem(key) === "piano" ? "piano" : "guitar";
  } catch {
    return "guitar";
  }
}

export function writeInstrument(instrument: Instrument) {
  try {
    localStorage.setItem(key, instrument);
  } catch {
    // The selection stays active for this session.
  }
}

export const InstrumentContext = createContext<{
  instrument: Instrument;
  changeInstrument: (instrument: Instrument) => void;
}>({ instrument: "guitar", changeInstrument: () => {} });

export function useInstrument() {
  return useContext(InstrumentContext);
}
