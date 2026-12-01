import { expect, test } from "@playwright/test";
import { failSongWrites, storedLibrary } from "./song-storage";
import { activate } from "./activate";
import type { Library, Song } from "../src/songs/types";

function song(id: string, name: string): Song {
  return { id, name, updatedAt: "2026-12-01T12:00:00.000Z", sections: [{ id: `${id}-section`, name: "Verse", chords: [{ id: `${id}-chord`, voicingId: "C:major:-1,3,2,0,1,0" }] }] };
}
const backup = (library: Library) => JSON.stringify({ format: "mychords-backup", version: 1, exportedAt: "2026-12-01T12:00:00.000Z", library });
const file = (library: Library) => ({ name: "mychords-backup.json", mimeType: "application/json", buffer: Buffer.from(backup(library)) });

test("exports the full library and restores it in another browser", async ({ page, browser }) => {
  const original: Library = { version: 1, songs: [song("one", "First")], playlists: [{ id: "practice", name: "Practice", songIds: ["one"] }] };
  await page.goto("/credits.html");
  await page.evaluate(raw => localStorage.setItem("mychords.library.v1", raw), JSON.stringify(original));
  await page.goto("/");
  await activate(page.getByRole("button", { name: "My songs" }));
  await expect(page.getByRole("heading", { name: /Your songs/ })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await activate(page.getByRole("button", { name: "Export backup" }));
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^mychords-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const exported = JSON.parse(Buffer.concat(chunks).toString());
  expect(exported.library).toEqual(original);

  const other = await browser.newContext();
  const destination = await other.newPage();
  try {
    await destination.goto("/");
    await activate(destination.getByRole("button", { name: "My songs" }));
    await destination.getByLabel("Choose MyChords backup file").setInputFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(exported)) });
    await expect(destination.getByRole("dialog", { name: "Import backup" })).toContainText("1 song and 1 playlist");
    await activate(destination.getByRole("button", { name: "Replace my library" }));
    await expect(destination.getByRole("button", { name: "Open First" })).toBeVisible();
    expect(await storedLibrary(destination)).toEqual(original);
  } finally { await other.close(); }
});

test("merge keeps conflicting copies and remaps playlists", async ({ page }) => {
  const local: Library = { version: 1, songs: [song("one", "Local")], playlists: [{ id: "list", name: "Set", songIds: ["one"] }] };
  const incoming: Library = { version: 1, songs: [song("one", "Imported")], playlists: [{ id: "list", name: "Set", songIds: ["one"] }] };
  await page.goto("/credits.html");
  await page.evaluate(raw => localStorage.setItem("mychords.library.v1", raw), JSON.stringify(local));
  await page.goto("/");
  await activate(page.getByRole("button", { name: "My songs" }));
  await page.getByLabel("Choose MyChords backup file").setInputFiles(file(incoming));
  await activate(page.getByRole("button", { name: "Merge with my library" }));
  await expect(page.getByRole("button", { name: "Open Imported" })).toBeVisible();
  const stored = await storedLibrary(page);
  expect(stored.songs.map(item => item.name)).toEqual(["Local", "Imported"]);
  expect(stored.songs[1].id).not.toBe("one");
  expect(stored.playlists?.[1].songIds).toEqual([stored.songs[1].id]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Open Imported" })).toBeVisible();
});

test("invalid files and failed writes preserve the existing library", async ({ page }) => {
  const original: Library = { version: 1, songs: [song("one", "Local")] };
  await page.goto("/credits.html");
  await page.evaluate(raw => localStorage.setItem("mychords.library.v1", raw), JSON.stringify(original));
  await page.goto("/");
  await activate(page.getByRole("button", { name: "My songs" }));
  await page.getByLabel("Choose MyChords backup file").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("not json") });
  await expect(page.getByRole("alert")).toContainText("not valid JSON");
  expect(await storedLibrary(page)).toEqual(original);
  await page.evaluate(failSongWrites, "toggle");
  await page.evaluate(() => { document.documentElement.dataset.failSaving = "yes"; });
  await page.getByLabel("Choose MyChords backup file").setInputFiles(file({ version: 1, songs: [song("two", "Imported")] }));
  await activate(page.getByRole("button", { name: "Merge with my library" }));
  await expect(page.getByRole("dialog", { name: "Import backup" }).getByRole("alert")).toBeVisible();
  expect(await storedLibrary(page)).toEqual(original);
  await page.evaluate(() => { document.documentElement.dataset.failSaving = "no"; });
  await activate(page.getByRole("button", { name: "Merge with my library" }));
  await expect(page.getByRole("button", { name: "Open Imported" })).toBeVisible();
});
