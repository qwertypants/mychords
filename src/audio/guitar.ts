import { z } from "zod";
import { midiForFrets, midiForString } from "../chords/pitch";
import type { PlayableVoicing } from "../chords/piano";
import type { Instrument } from "../chords/instrument";
import { appRoot } from "../songs/routes";
export type PreviewItem = { entryId: string; voicing: PlayableVoicing; stringIndex?: number };
export type PlaybackState = {
  status: "idle" | "loading" | "playing" | "error";
  activeEntryId: string | null;
  message: string | null;
  strumInterval?: number;
};
export interface SamplePlayer {
  play(
    items: readonly PreviewItem[],
    onState: (s: PlaybackState) => void,
    speed?: StrumSpeed,
  ): Promise<void>;
  stop(): void;
  dispose(): void;
}
export const STRUM_INTERVALS = { slow: 0.1, normal: 0.025, together: 0 } as const;
export type StrumSpeed = keyof typeof STRUM_INTERVALS;
const CHORD_INTERVAL = 1.8;
const NOTE_DURATION = 1.65;
const START_DELAY = 0.05;

export function previewEntryId(source: "library" | "picker" | "song", id: string) {
  return `${source}:${id}`;
}

export function planStrums(
  items: readonly PreviewItem[],
  speed: StrumSpeed = "normal",
) {
  const interval = STRUM_INTERVALS[speed];
  return items.flatMap((item, index) => {
    const chordStart = index * CHORD_INTERVAL;
    if ("midi" in item.voicing) {
      const notes = item.stringIndex === undefined ? item.voicing.midi : [item.voicing.midi[item.stringIndex]];
      return notes.flatMap(midi => midi === undefined ? [] : [{ entryId: item.entryId, midi, at: chordStart }]);
    }
    if (item.stringIndex !== undefined) {
      const midi = midiForString(item.voicing.frets, item.stringIndex);
      return midi === null ? [] : [{ entryId: item.entryId, midi, at: chordStart }];
    }
    return midiForFrets(item.voicing.frets).map((midi, stringIndex) => ({
      entryId: item.entryId,
      midi,
      at: chordStart + stringIndex * interval,
    }));
  });
}
export function nearestSample(
  midi: number,
  available: readonly number[],
): number {
  if (!available.length) throw new Error("No audio samples");
  return [...available].sort(
    (a, b) => Math.abs(midi - a) - Math.abs(midi - b) || a - b,
  )[0];
}
const manifestSchema = (instrument: Instrument) => z.object({
  samples: z
    .array(
      z.object({
        midi: z.number().int(),
        file: z.string().regex(instrument === "guitar" ? /^guitar\/[A-G][0-9]\.mp3$/ : /^piano\/[A-G]s?[0-9]\.mp3$/),
      }),
    )
    .min(1),
});
const idle: PlaybackState = {
  status: "idle",
  activeEntryId: null,
  message: null,
};
export function createSamplePlayer(): SamplePlayer {
  let context: AudioContext | null = null;
  const buffers = new Map<Instrument, Promise<Map<number, AudioBuffer>>>();
  let run = 0;
  let disposed = false;
  let notify: (s: PlaybackState) => void = () => {};
  const sources = new Set<AudioBufferSourceNode>();
  const gains = new Set<GainNode>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  function stop() {
    run++;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const source of sources) {
      try {
        source.stop();
      } catch {
        /* A source may have ended before Stop. */
      }
      source.disconnect();
    }
    sources.clear();
    for (const gain of gains) gain.disconnect();
    gains.clear();
    notify(idle);
  }
  function load(ctx: AudioContext, instrument: Instrument): Promise<Map<number, AudioBuffer>> {
    const cached = buffers.get(instrument);
    if (cached) return cached;
    const pending = (async () => {
      const response = await fetch(
        `${appRoot()}audio/${instrument === "piano" ? "piano-" : ""}manifest.json`,
      );
      if (!response.ok) throw new Error("Sample manifest unavailable");
      const manifest = manifestSchema(instrument).parse(await response.json());
      const loaded = await Promise.all(
        manifest.samples.map(async (sample) => {
          const response = await fetch(
            `${appRoot()}audio/${sample.file}`,
          );
          if (!response.ok) throw new Error("Audio sample unavailable");
          const buffer = await ctx.decodeAudioData(
            await response.arrayBuffer(),
          );
          return { midi: sample.midi, buffer };
        }),
      );
      return new Map(loaded.map((s) => [s.midi, s.buffer]));
    })().catch((error) => {
      buffers.delete(instrument);
      throw error;
    });
    buffers.set(instrument, pending);
    return pending;
  }
  const later = (fn: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      fn();
    }, ms);
    timers.add(timer);
  };
  return {
    async play(items, onState, speed = "normal") {
      stop();
      notify = onState;
      const token = run;
      if (disposed || !items.length) {
        notify(idle);
        return;
      }
      const instrument = "midi" in items[0].voicing ? "piano" : "guitar";
      try {
        context ??= new AudioContext();
        // Resume is invoked before the first await to preserve the tap's activation.
        const resumed = context.resume();
        notify({
          status: "loading",
          activeEntryId: null,
          message: `Loading acoustic ${instrument}…`,
        });
        await resumed;
        if (token !== run || disposed) return;
        const loaded = await load(context, instrument);
        if (token !== run || disposed) return;
        const start = context.currentTime + START_DELAY;
        const keys = [...loaded.keys()];
        const events = planStrums(items, speed);
        for (const event of events) {
          const sample = nearestSample(event.midi, keys),
            buffer = loaded.get(sample);
          if (!buffer) throw new Error("Missing decoded sample");
          const source = context.createBufferSource(),
            gain = context.createGain();
          source.buffer = buffer;
          source.playbackRate.value = 2 ** ((event.midi - sample) / 12);
          const at = start + event.at;
          gain.gain.setValueAtTime(0, at);
          gain.gain.linearRampToValueAtTime(instrument === "piano" ? 0.1 : 0.12, at + 0.005);
          gain.gain.exponentialRampToValueAtTime(0.015, at + 1.5);
          gain.gain.linearRampToValueAtTime(0, at + 1.6);
          source.connect(gain);
          gain.connect(context.destination);
          sources.add(source);
          gains.add(gain);
          source.onended = () => {
            source.disconnect();
            gain.disconnect();
            sources.delete(source);
            gains.delete(gain);
          };
          source.start(at);
          source.stop(at + NOTE_DURATION);
        }
        items.forEach((item, index) =>
          later(
            () => {
              if (token === run)
                notify({
                  status: "playing",
                  activeEntryId: item.entryId,
                  message: null,
                  strumInterval: instrument === "piano" ? 0 : STRUM_INTERVALS[speed],
                });
            },
            (START_DELAY + index * CHORD_INTERVAL) * 1000,
          ),
        );
        const lastNoteEnd = (events.at(-1)?.at ?? 0) + NOTE_DURATION;
        const previewEnd = Math.max(items.length * CHORD_INTERVAL, lastNoteEnd);
        later(
          () => {
            if (token === run) stop();
          },
          Math.ceil((START_DELAY + previewEnd) * 1000),
        );
      } catch {
        if (token !== run || disposed) return;
        stop();
        notify({
          status: "error",
          activeEntryId: null,
          message: `Could not load ${instrument} sound. Try again.`,
        });
      }
    },
    stop,
    dispose() {
      stop();
      disposed = true;
      if (context) void context.close().catch(() => {});
    },
  };
}
