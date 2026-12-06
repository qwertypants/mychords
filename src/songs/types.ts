import { z } from "zod";
const id = z.string().min(1);
export const chordVoicingSchema = z.object({
  voicingId: z.string().min(1),
  pianoVoicingId: z.string().min(1).optional(),
});
export const entrySchema = chordVoicingSchema.extend({ id });
export const sectionSchema = z.object({
  id,
  name: z.string().max(200),
  chords: z.array(entrySchema),
});
export const songSchema = z.object({
  id,
  name: z.string().max(200),
  sections: z.array(sectionSchema),
  updatedAt: z.iso.datetime(),
  keepEmpty: z.literal(true).optional(),
});
export const playlistSchema = z.object({
  id,
  name: z.string().trim().min(1).max(200),
  songIds: z.array(id),
});
export const librarySchema = z.object({
  version: z.literal(1),
  songs: z.array(songSchema),
  playlists: z.array(playlistSchema).optional(),
});
export type ChordEntry = z.infer<typeof entrySchema>;
export type Section = z.infer<typeof sectionSchema>;
export type Song = z.infer<typeof songSchema>;
export type Playlist = z.infer<typeof playlistSchema>;
export type Library = z.infer<typeof librarySchema>;
