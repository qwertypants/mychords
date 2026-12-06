import { useCallback, useEffect, useRef, useState } from "react";
import { createSamplePlayer, STRUM_INTERVALS } from "./guitar";
import type { PreviewItem, SamplePlayer, PlaybackState, StrumSpeed } from "./guitar";

const STRUM_SPEED_KEY = "mychords.strumSpeed";

function readStrumSpeed(): StrumSpeed {
  try {
    const saved = localStorage.getItem(STRUM_SPEED_KEY);
    if (saved && Object.hasOwn(STRUM_INTERVALS, saved)) return saved as StrumSpeed;
  } catch {
    // Browser storage may be unavailable.
  }
  return "normal";
}
export function usePlayback() {
  const player = useRef<SamplePlayer | null>(null);
  const [strumSpeed, setStrumSpeed] = useState(readStrumSpeed);
  const [state, setState] = useState<PlaybackState>({
    status: "idle",
    activeEntryId: null,
    message: null,
  });
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) player.current?.stop();
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      player.current?.dispose();
      player.current = null;
    };
  }, []);
  const stop = useCallback(() => player.current?.stop(), []);
  return {
    state,
    strumSpeed,
    changeStrumSpeed: (speed: StrumSpeed) => {
      setStrumSpeed(speed);
      try {
        localStorage.setItem(STRUM_SPEED_KEY, speed);
      } catch {
        // Keep the selection for the current session.
      }
    },
    play: (items: readonly PreviewItem[]) => {
      player.current ??= createSamplePlayer();
      void player.current.play(items, setState, strumSpeed);
    },
    stop,
  };
}
