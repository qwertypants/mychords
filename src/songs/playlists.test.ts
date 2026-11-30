import { expect, test } from "vitest";
import { addToPlaylist, createPlaylist, deletePlaylist, moveInPlaylist, removeFromPlaylist, renamePlaylist } from "./playlists";
import type { Library, Song } from "./types";

const makeSong = (id: string): Song => ({ id, name: id, sections: [], updatedAt: "2026-11-30T00:00:00.000Z" });
const base: Library = { version: 1, songs: [makeSong("a"), makeSong("b"), makeSong("c")] };

test("one song can belong to several ordered playlists without moving the saved song", () => {
  let library = createPlaylist(base, { id: "practice", name: "Practice", songIds: [] });
  library = createPlaylist(library, { id: "set", name: "Set", songIds: [] });
  library = addToPlaylist(library, "practice", "a");
  library = addToPlaylist(library, "set", "a");
  library = addToPlaylist(library, "set", "b");
  library = addToPlaylist(library, "set", "a");
  expect(library.playlists?.map(playlist => playlist.songIds)).toEqual([["a"], ["a", "b"]]);
  library = moveInPlaylist(library, "set", "b", 0);
  expect(library.playlists?.[1].songIds).toEqual(["b", "a"]);
  library = removeFromPlaylist(library, "practice", "a");
  expect(library.playlists?.map(playlist => playlist.songIds)).toEqual([[], ["b", "a"]]);
  expect(library.songs).toEqual(base.songs);
  library = renamePlaylist(library, "set", "First set");
  library = deletePlaylist(library, "practice");
  expect(library.playlists).toEqual([{ id: "set", name: "First set", songIds: ["b", "a"] }]);
});
