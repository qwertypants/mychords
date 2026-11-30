import { expect, test } from "@playwright/test";
import { activate } from "./activate";
import { failSongWrites, storedLibrary, waitForAutosave } from "./song-storage";
import type { Library, Song } from "../src/songs/types";

function legacySong(id: string, name: string): Song {
  return {
    id, name, updatedAt: "2026-11-27T12:00:00.000Z",
    sections: [{
      id: id + "-verse", name: "Verse", chords: [
        { id: id + "-first", voicingId: "C:major:-1,3,2,0,1,0" },
        { id: id + "-second", voicingId: "C:major:-1,3,2,0,1,0" },
      ],
    }],
  };
}

test("concurrent first launches migrate once and apply rapid edits to the latest library", async ({ page, context }) => {
  const library: Library = { version: 1, songs: [legacySong("legacy-a", "First"), legacySong("legacy-b", "Second")] };
  await page.goto("/credits.html");
  await page.evaluate((raw) => localStorage.setItem("mychords.library.v1", raw), JSON.stringify(library));
  const other = await context.newPage();
  await Promise.all([page.goto("/songs/legacy-a"), other.goto("/songs/legacy-b")]);
  const name = page.getByLabel("Song name", { exact: true });
  const otherName = other.getByLabel("Song name", { exact: true });
  await expect(name).toHaveValue("First");
  await expect(otherName).toHaveValue("Second");
  expect(await storedLibrary(page)).toEqual(library);
  expect(await page.evaluate(() => localStorage.getItem("mychords.library.v1"))).toBeNull();

  await Promise.all([
    (async () => {
      await name.fill("Draft one");
      await name.fill("Draft two");
      await name.fill("Final first");
      await activate(page.getByRole("button", { name: "All songs", exact: true }));
      await expect(page.getByRole("button", { name: "Open Final first" })).toBeVisible();
    })(),
    otherName.fill("Final second"),
  ]);
  await waitForAutosave(other);
  const final = await storedLibrary(page);
  expect(final.songs.map((song) => song.name)).toEqual(["Final first", "Final second"]);
  expect(final.songs.map((song) => song.sections)).toEqual(library.songs.map((song) => song.sections));
  await page.reload();
  await expect(page.getByRole("button", { name: "Open Final second" })).toBeVisible();
});

test("an aborted migration keeps legacy data available and succeeds on retry", async ({ page }) => {
  const library: Library = { version: 1, songs: [legacySong("legacy-fail", "Restored")] };
  const raw = JSON.stringify(library);
  await page.addInitScript((text) => localStorage.setItem("mychords.library.v1", text), raw);
  await page.addInitScript(failSongWrites, "migration");
  await page.goto("/songs/legacy-fail");
  await expect(page.getByRole("button", { name: "Download raw data" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("mychords.library.v1"))).toBe(raw);
  await page.evaluate(() => (window as Window & { restoreStorage?: () => void }).restoreStorage?.());
  await activate(page.getByRole("button", { name: "Retry", exact: true }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Restored");
  expect(await storedLibrary(page)).toEqual(library);
  expect(await page.evaluate(() => localStorage.getItem("mychords.library.v1"))).toBeNull();
});

test("next launch finishes interrupted localStorage cleanup without reverting edits", async ({ page }) => {
  const library: Library = { version: 1, songs: [legacySong("cleanup", "Original")] };
  const raw = JSON.stringify(library);
  await page.addInitScript((text) => {
    if (sessionStorage.getItem("cleanup-test-started")) return;
    sessionStorage.setItem("cleanup-test-started", "yes");
    localStorage.setItem("mychords.library.v1", text);
    const remove = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key) {
      if (key === "mychords.library.v1") throw new Error("Cleanup interrupted");
      remove.call(this, key);
    };
  }, raw);
  await page.goto("/songs/cleanup");
  const name = page.getByLabel("Song name", { exact: true });
  await expect(name).toHaveValue("Original");
  expect(await page.evaluate(() => localStorage.getItem("mychords.library.v1"))).toBe(raw);
  await name.fill("Edited after migration");
  await waitForAutosave(page);
  await page.reload();
  await expect(name).toHaveValue("Edited after migration");
  expect(await page.evaluate(() => localStorage.getItem("mychords.library.v1"))).toBeNull();
});
