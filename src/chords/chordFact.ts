import { roots } from "./catalog";
import { midiForFrets } from "./pitch";
import type { PlayableVoicing } from "./piano";

const qualityFacts: Readonly<Record<string, string>> = {
  "5": "A power chord uses the root and a note seven semitones above it. The higher note vibrates about 1.5 times as fast as the root.",
  dim: "The diminished triad stacks two three-semitone steps. Its outer notes are six semitones apart, exactly half an octave.",
  dim7: "A diminished seventh divides the octave into four equal steps of three semitones. Move any note up an octave and that spacing repeats.",
  aug: "An augmented triad divides the octave into three equal steps of four semitones. Each note can serve as the root of the same three pitches.",
  sus2: "A suspended second puts a note two semitones above the root in place of the third. Raise that note by two semitones to get a major triad.",
  sus: "A suspended fourth puts a note five semitones above the root in place of the third. Lower that note by one semitone to get a major triad.",
  "7": "The third and seventh of a dominant seventh chord are six semitones apart. That span is called a tritone.",
  maj7: "The major seventh sits eleven semitones above the root, just one semitone short of an octave.",
  m7: "The minor third and minor seventh are seven semitones apart, the same spacing as a perfect fifth.",
  add9: "The added ninth has the same note name as the second. Both are two semitones above the root when you count within one octave.",
  "7b9": "The flat ninth has the same note name as the minor second. Within one octave, that pitch is one semitone above the root.",
  "7#9": "Within one octave, the sharp ninth lies three semitones above the root and the major third lies four. That puts them one semitone apart.",
};

const noteName = (note: string) => note.replace("#", "♯").replace("b", "♭");

export function chordFact(voicing: PlayableVoicing): string {
  const { root, suffix } = voicing;
  const [quality, bass] = suffix.split("/");
  const rootName = noteName(root);
  if (bass) {
    const bassName = noteName(bass);
    const distance = (roots.indexOf(bass) - roots.indexOf(root) + 12) % 12;
    const step = distance === 1 ? "semitone" : "semitones";
    return distance === 0
      ? `The slash puts ${bassName} in the bass. Here the lowest note and the chord root have the same name.`
      : `The slash puts ${bassName} in the bass. Count up from ${rootName} within one octave and ${bassName} is ${distance} ${step} away.`;
  }

  if (quality === "major") {
    return `The major third is four semitones above ${rootName}. Lower that note by one semitone to turn the chord minor.`;
  }
  if (quality === "minor" || quality === "m") {
    return `The minor third is three semitones above ${rootName}. Raise that note by one semitone to turn the chord major.`;
  }
  const fact = qualityFacts[quality === "sus4" ? "sus" : quality];
  if (fact) return fact;

  const notes = "midi" in voicing ? voicing.midi : midiForFrets(voicing.frets);
  const rootPitch = roots.indexOf(root);
  if (notes.some(note => note % 12 === rootPitch && notes.includes(note + 12))) {
    return `This shape plays ${rootName} an octave apart on two strings. The higher ${rootName} vibrates at twice the frequency of the lower one.`;
  }
  const distinct = new Set(notes.map(note => note % 12)).size;
  if (distinct < notes.length) {
    return `This shape sounds ${notes.length} strings but uses ${distinct} distinct notes when you count each note name once. Some strings double a note.`;
  }
  const span = Math.max(...notes) - Math.min(...notes);
  return `The lowest and highest notes in this shape are ${span} semitones apart. Every 12 semitones doubles the frequency.`;
}
