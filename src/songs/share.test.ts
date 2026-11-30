import { describe, expect, it } from "vitest";
import { catalog } from "../chords/catalog";
import { addChord, addSection, newSong } from "./commands";
import { createShareUrl, MAX_SHARE_URL, readSharedSong } from "./share";

const origin = "https://example.com/mychords/";
function song() {
  const draft = addSection(newSong("Café 🎸 & friends"), "Verse");
  return addSection(addChord(addChord(draft, draft.sections[0].id, catalog[0].id), draft.sections[0].id, catalog[0].id), "");
}
function payload(value: unknown) {
  return origin + "?song=" + btoa(JSON.stringify(value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
describe("song links", () => {
  it("preserves Unicode, ordered sections, duplicates and exact fingerings with fresh IDs", () => {
    const original = song();
    const link = createShareUrl(original, origin + "?other=1#main");
    expect(link.startsWith(origin + "?song=")).toBe(true);
    const copy = readSharedSong(link)!;
    expect(copy.name).toBe(original.name);
    expect(copy.sections.map(s => [s.name, s.chords.map(c => c.voicingId)]))
      .toEqual(original.sections.map(s => [s.name, s.chords.map(c => c.voicingId)]));
    const ids = (s: typeof original) => [s.id, ...s.sections.flatMap(section => [section.id, ...section.chords.map(c => c.id)])];
    expect(ids(copy).every(id => !ids(original).includes(id))).toBe(true);
    expect(new Set(ids(copy)).size).toBe(ids(copy).length);
    expect(readSharedSong(link)!.id).not.toBe(copy.id);
  });
  it("ignores URLs without a song", () => expect(readSharedSong(origin)).toBeNull());
  it.each(["", "!", "a", "e30", "a".repeat(8000)])("rejects malformed or oversized input", encoded => {
    expect(() => readSharedSong(origin + "?song=" + encoded)).toThrow(/invalid/);
  });
  it.each([
    { version: 2, name: "", sections: [] },
    { version: 1, name: "x".repeat(201), sections: [] },
    { version: 1, name: "", sections: [{ name: "", chords: ["missing"] }] },
  ])("rejects unsupported versions and invalid contents", value => {
    expect(() => readSharedSong(payload(value))).toThrow(/invalid/);
  });
  it("rejects duplicate song parameters", () => {
    expect(() => readSharedSong(createShareUrl(song(), origin) + "&song=a")).toThrow();
  });
  it("rejects oversized pasted text before parsing a URL", () => {
    expect(() => readSharedSong("x".repeat(MAX_SHARE_URL + 1))).toThrow(/invalid/);
  });
  it("rejects songs too large without truncation", () => {
    const large = song();
    large.sections = Array.from({ length: 200 }, () => large.sections[0]);
    expect(() => createShareUrl(large, origin)).toThrow(/too large/);
    large.sections = Array.from({ length: 2000 }, () => large.sections[0]);
    expect(() => createShareUrl(large, origin)).toThrow(/too large/);
  });
});

import { zlibSync } from "fflate";
import { createPlaylistShareUrl, readSharedContent, MAX_PLAYLIST_BYTES } from "./share";

function compressedLink(value: unknown) {
  const bytes = zlibSync(new TextEncoder().encode(JSON.stringify(value)));
  return origin + "?playlist=1." + btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

it("roundtrips compressed playlists in membership order with all exact song contents", () => {
  const a = song(), b = song(); b.name = "Second";
  const link = createPlaylistShareUrl({ id: "playlist", name: "Café 🎸 set", songIds: [b.id, a.id] }, [a, b], origin);
  const content = readSharedContent(link);
  expect(content?.kind).toBe("playlist");
  if (content?.kind !== "playlist") throw new Error("Expected playlist");
  expect(content.name).toBe("Café 🎸 set");
  expect(content.songs.map(item => item.name)).toEqual(["Second", a.name]);
  expect(content.songs[1].sections.map(section => [section.name, section.chords.map(chord => chord.voicingId)]))
    .toEqual(a.sections.map(section => [section.name, section.chords.map(chord => chord.voicingId)]));
  expect(content.songs[1].id).not.toBe(a.id);
  expect(readSharedContent(createShareUrl(a, origin))).toMatchObject({ kind: "song", song: { name: a.name } });
});

it("supports empty playlists and refuses missing songs instead of silently dropping them", () => {
  expect(readSharedContent(createPlaylistShareUrl({ id: "p", name: "Empty", songIds: [] }, [], origin)))
    .toEqual({ kind: "playlist", name: "Empty", songs: [] });
  expect(() => createPlaylistShareUrl({ id: "p", name: "Broken", songIds: ["missing"] }, [], origin)).toThrow(/missing song/);
});

it("rejects ambiguous links, invalid compression, unsupported versions and unknown voicings", () => {
  const good = compressedLink({ version: 1, name: "Set", songs: [] });
  for (const link of [good + "&song=a", good + "&playlist=a", origin + "?playlist=2.aaaa", origin + "?playlist=1.aaaa",
    compressedLink({ version: 2, name: "Set", songs: [] }),
    compressedLink({ version: 1, name: "Set", songs: [{ version: 1, name: "Song", sections: [{ name: "Verse", chords: ["unknown"] }] }] }),
  ]) expect(() => readSharedContent(link)).toThrow(/invalid/);
});

it("bounds decompression and refuses oversized playlist creation without truncation", () => {
  expect(() => readSharedContent(compressedLink({ name: "x".repeat(MAX_PLAYLIST_BYTES) }))).toThrow(/too large/);
  const large = song(); large.sections = Array.from({ length: 10000 }, () => large.sections[0]);
  expect(() => createPlaylistShareUrl({ id: "p", name: "Large", songIds: [large.id] }, [large], origin)).toThrow(/too large/);
  expect(() => readSharedContent(origin + "?playlist=" + "a".repeat(MAX_SHARE_URL))).toThrow();
});


it("rejects truncated or checksum-corrupted compressed playlists", () => {
  const bytes = zlibSync(new TextEncoder().encode(JSON.stringify({ version: 1, name: "Set", songs: [] })));
  const link = (data: Uint8Array) => origin + "?playlist=1." + btoa(Array.from(data, byte => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  expect(() => readSharedContent(link(bytes.subarray(0, -3)))).toThrow(/invalid/);
  const corrupted = bytes.slice(); corrupted[corrupted.length - 1] ^= 1;
  expect(() => readSharedContent(link(corrupted))).toThrow(/invalid/);
});
