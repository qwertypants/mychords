import type { Instrument } from "../chords/instrument";
import { selectedPianoVoicing } from "../chords/piano";
import type { ChordEntry, Song } from "./types";
import type { PreviewItem } from "../audio/guitar";
import { previewEntryId } from "../audio/guitar";
import { getVoicing } from "../chords/catalog";
export function entryVoicing(entry: ChordEntry, instrument: Instrument) {
  const guitar = getVoicing(entry.voicingId);
  return guitar && instrument === "piano" ? selectedPianoVoicing(guitar, entry.pianoVoicingId) : guitar;
}

export function songPreview(song: Song, sectionId?: string, instrument: Instrument = "guitar"): PreviewItem[] {
  return song.sections
    .filter((s) => !sectionId || s.id === sectionId)
    .flatMap((s) =>
      s.chords.flatMap((c) => {
        const voicing = entryVoicing(c, instrument);
        return voicing ? [{ entryId: previewEntryId("song", c.id), voicing }] : [];
      }),
    );
}
