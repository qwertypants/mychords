import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { activate } from "./activate";
import { storedLibrary, failSongWrites, addOpenC } from "./song-storage";
import type { Library, Song } from "../src/songs/types";
import { zlibSync } from "fflate";

const voicing = "C:major:-1,3,2,0,1,0";
const song = (name = "Café 🎸", id = "sender-song"): Song => ({ id, name, updatedAt: "2026-11-30T00:00:00.000Z",
  sections: [{ id: id + "-section", name: "Verse", chords: [{ id: id + "-chord", voicingId: voicing }] }],
});
function songLink(name = "Café 🎸") {
  const encoded = Buffer.from(JSON.stringify({ version: 1, name, sections: [{ name: "Verse", chords: [voicing] }] })).toString("base64url");
  return "/?song=" + encoded;
}
async function seed(page: Page, library: Library) {
  await page.addInitScript(value => { if (!localStorage.getItem("sharing-seeded")) {
    localStorage.setItem("mychords.library.v1", JSON.stringify(value)); localStorage.setItem("sharing-seeded", "yes");
  } }, library);
}
async function captureClipboard(page: Page) {
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true,
    value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text; } } }));
}

test("share a song into a separate library, preview without writes, save and reuse it", async ({ page, browser }) => {
  await seed(page, { version: 1, songs: [song()] });
  await captureClipboard(page);
  await page.goto("/songs/sender-song");
  await activate(page.getByRole("button", { name: "Share", exact: true }));
  await expect(page.getByRole("tooltip")).toHaveText("Copied");
  const link = await page.locator("html").getAttribute("data-copied");
  expect(link).toContain("?song=");
  const recipient = await browser.newContext({ viewport: page.viewportSize() });
  const other = await recipient.newPage();
  await other.goto(link! + "&keep=yes");
  await expect(other.getByRole("heading", { name: "Café 🎸", exact: true })).toBeVisible();
  expect((await storedLibrary(other)).songs).toEqual([]);
  await activate(other.getByRole("button", { name: "Play all chords" }));
  await activate(other.getByRole("button", { name: "Stop playback" }));
  expect((await storedLibrary(other)).songs).toEqual([]);
  await other.screenshot({ path: `artifacts/shared-song-${test.info().project.name}.png`, fullPage: true });
  await activate(other.getByRole("button", { name: "Save to My Songs" }));
  await expect(other.getByLabel("Song name", { exact: true })).toHaveValue("Café 🎸");
  expect(new URL(other.url()).searchParams.get("keep")).toBe("yes");
  const saved = (await storedLibrary(other)).songs[0];
  expect(saved.id).not.toBe("sender-song");
  expect(saved.sections[0].chords[0].voicingId).toBe(voicing);
  await other.goto(link!);
  await activate(other.getByRole("button", { name: "Save to My Songs" }));
  await expect(other.getByLabel("Song name", { exact: true })).toHaveValue("Café 🎸");
  expect((await storedLibrary(other)).songs).toHaveLength(1);
  await other.reload();
  await expect(other.getByLabel("Song name", { exact: true })).toHaveValue("Café 🎸");
  await recipient.close();
});

test("share an ordered playlist into another library and reuse exact songs", async ({ page, browser }) => {
  const a = song("First", "a"), b = song("Second", "b");
  await seed(page, { version: 1, songs: [a, b], playlists: [{ id: "set", name: "Evening set", songIds: [b.id, a.id] }] });
  await captureClipboard(page);
  await page.goto("/songs");
  if (test.info().project.use.hasTouch)
    await activate(page.getByRole("button", { name: /^Choose collection:/ }));
  await activate(page.getByRole("navigation", { name: "Playlists" }).getByRole("button", { name: "Evening set 2", exact: true }));
  await activate(page.getByRole("button", { name: "Share playlist Evening set" }));
  const link = await page.locator("html").getAttribute("data-copied");
  expect(link).toContain("?playlist=1.");
  const recipient = await browser.newContext({ viewport: page.viewportSize() });
  const other = await recipient.newPage();
  await seed(other, { version: 1, songs: [song("First", "existing")] });
  await other.goto(link!);
  await expect(other.getByRole("heading", { name: "Evening set" })).toBeVisible();
  expect((await storedLibrary(other)).songs).toHaveLength(1);
  await expect(other.locator(".shared-song-list button")).toHaveText(["Second", "First"]);
  await activate(other.getByRole("button", { name: "Second", exact: true }));
  await expect(other.locator("[data-voicing]")).toHaveAttribute("data-voicing", voicing);
  await activate(other.getByRole("button", { name: "Back to shared playlist" }));
  await other.screenshot({ path: `artifacts/shared-playlist-${test.info().project.name}.png`, fullPage: true });
  await activate(other.getByRole("button", { name: "Add playlist", exact: true }));
  await expect(other.getByRole("heading", { name: "Evening set 2" })).toBeVisible();
  const library = await storedLibrary(other);
  expect(library.songs).toHaveLength(2);
  expect(library.playlists![0].songIds[1]).toBe("existing");
  expect(library.playlists![0].songIds.map(id => library.songs.find(item => item.id === id)?.name)).toEqual(["Second", "First"]);
  await other.reload();
  expect((await storedLibrary(other)).playlists).toEqual(library.playlists);
  await recipient.close();
});

test("save to an existing playlist or create one while saving", async ({ page }) => {
  await seed(page, { version: 1, songs: [], playlists: [{ id: "set", name: "Practice", songIds: [] }] });
  await page.goto(songLink());
  await activate(page.getByRole("button", { name: "Save to playlist", exact: true }));
  await page.getByLabel("Playlist", { exact: true }).selectOption("set");
  await activate(page.getByRole("button", { name: "Save song", exact: true }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Café 🎸");
  const first = await storedLibrary(page);
  expect(first.playlists![0].songIds).toEqual([first.songs[0].id]);
  await page.goto(songLink());
  await activate(page.getByRole("button", { name: "Save to playlist", exact: true }));
  await page.getByLabel("Playlist", { exact: true }).selectOption("new");
  await page.getByLabel("Playlist name").fill("New set");
  await activate(page.getByRole("button", { name: "Save song", exact: true }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Café 🎸");
  const second = await storedLibrary(page);
  expect(second.songs).toHaveLength(1);
  expect(second.playlists![1]).toMatchObject({ name: "New set", songIds: [first.songs[0].id] });
});

test("failed playlist save leaves no partial songs and retries from preview", async ({ page, baseURL }) => {
  await page.goto("/");
  await page.evaluate(failSongWrites, "once");
  const songs = [song("One", "one"), song("Two", "two")];
  const snapshot = { version: 1, name: "Retry set", songs: songs.map(item => ({ version: 1, name: item.name,
    sections: item.sections.map(section => ({ name: section.name, chords: section.chords.map(chord => chord.voicingId) })),
  })) };
  const link = baseURL + "/?playlist=1." + Buffer.from(zlibSync(new TextEncoder().encode(JSON.stringify(snapshot)))).toString("base64url");
  await activate(page.getByRole("button", { name: "Open shared link" }));
  await page.getByLabel("Paste a MyChords song or playlist link").fill(link);
  await activate(page.getByRole("button", { name: "Open link", exact: true }));
  await activate(page.getByRole("button", { name: "Add playlist", exact: true }));
  await expect(page.getByRole("alert")).toContainText("Could not save");
  expect((await storedLibrary(page)).songs).toEqual([]);
  expect((await storedLibrary(page)).playlists ?? []).toEqual([]);
  await activate(page.getByRole("button", { name: "Add playlist", exact: true }));
  await expect(page.getByRole("heading", { name: "Retry set 2" })).toBeVisible();
  expect((await storedLibrary(page)).songs).toHaveLength(2);
});

test("installed launch also previews and failed song save can retry", async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = query => {
      const result = original(query);
      if (query === "(display-mode: standalone)") Object.defineProperty(result, "matches", { value: true });
      return result;
    };
  });
  await page.goto(songLink("App launch"));
  await expect(page.getByRole("heading", { name: "App launch" })).toBeVisible();
  expect((await storedLibrary(page)).songs).toEqual([]);
  await page.evaluate(failSongWrites, "once");
  await activate(page.getByRole("button", { name: "Save to My Songs" }));
  await expect(page.getByRole("alert")).toContainText("Could not save");
  expect(page.url()).toContain("?song=");
  await activate(page.getByRole("button", { name: "Save to My Songs" }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("App launch");
  expect((await storedLibrary(page)).songs).toHaveLength(1);
});

test("clipboard fallback and invalid links preserve saved data", async ({ page }) => {
  await seed(page, { version: 1, songs: [song()] });
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { configurable: true,
    value: { writeText: async () => { throw new Error("denied"); } } }));
  await page.goto("/songs/sender-song");
  await activate(page.getByRole("button", { name: "Share", exact: true }));
  await expect(page.getByRole("textbox", { name: "Share link" })).toHaveValue(/\?song=/);
  await page.setViewportSize({ width: 320, height: 740 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `artifacts/share-fallback-${test.info().project.name}.png`, fullPage: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const before = await storedLibrary(page);
  await page.goto("/?playlist=invalid");
  await expect(page.getByRole("alert")).toContainText("invalid");
  expect(await storedLibrary(page)).toEqual(before);
});

test("preview dismissal preserves a new song's edits and does not import", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await page.getByLabel("Song name", { exact: true }).fill("Keep my work");
  await addOpenC(page);
  const before = await storedLibrary(page);
  await page.getByLabel("Open a shared song or playlist link").fill(new URL(songLink(), page.url()).href);
  await activate(page.getByRole("button", { name: "Open link", exact: true }));
  await expect(page.getByRole("heading", { name: "Café 🎸", exact: true })).toBeVisible();
  expect(await storedLibrary(page)).toEqual(before);
  await activate(page.getByRole("button", { name: "Close preview" }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Keep my work");
  expect(await storedLibrary(page)).toEqual(before);
});

test("unreadable storage is recovered before previewing a shared song", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mychords.library.v1", "broken"));
  await page.goto(songLink("After recovery"));
  await expect(page.getByText("Let’s keep your ideas safe.")).toBeVisible();
  await activate(page.getByRole("button", { name: "Start fresh" }));
  await activate(page.getByRole("button", { name: "Replace with empty library" }));
  await expect(page.getByRole("heading", { name: "After recovery" })).toBeVisible();
  expect((await storedLibrary(page)).songs).toEqual([]);
});

test("preview fits compact widths and themes with keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto(songLink("A very long shared song name that should wrap across several lines"));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Save to playlist", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.screenshot({ path: `artifacts/shared-save-dark-${test.info().project.name}.png`, fullPage: true });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Save to playlist", exact: true })).toBeFocused();
  await page.emulateMedia({ colorScheme: "light" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("explicitly saved empty shared songs persist and keep autosaving edits", async ({ page }) => {
  const encoded = Buffer.from(JSON.stringify({ version: 1, name: "Empty idea", sections: [] })).toString("base64url");
  await page.goto("/?song=" + encoded);
  await activate(page.getByRole("button", { name: "Save to My Songs" }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Empty idea");
  await page.getByLabel("Song name", { exact: true }).fill("Renamed empty idea");
  await expect.poll(async () => (await storedLibrary(page)).songs[0]?.name).toBe("Renamed empty idea");
  await page.reload();
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Renamed empty idea");
});

test("opening a preview waits for a failed current draft to be saved", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await addOpenC(page);
  const before = await storedLibrary(page);
  await page.evaluate(failSongWrites, "once");
  await page.getByLabel("Song name", { exact: true }).fill("Unsaved edits");
  await expect(page.getByRole("button", { name: "Retry saving" })).toBeVisible();
  await page.getByLabel("Open a shared song or playlist link").fill(new URL(songLink(), page.url()).href);
  await activate(page.getByRole("button", { name: "Open link", exact: true }));
  await expect(page.getByText("Save your current changes before opening a shared link.", { exact: true })).toBeVisible();
  expect(await storedLibrary(page)).toEqual(before);
  await activate(page.getByRole("button", { name: "Retry saving" }));
  await expect.poll(async () => (await storedLibrary(page)).songs[0]?.name).toBe("Unsaved edits");
  await activate(page.getByRole("button", { name: "Open link", exact: true }));
  await expect(page.getByRole("heading", { name: "Café 🎸", exact: true })).toBeVisible();
  await activate(page.getByRole("button", { name: "Close preview" }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Unsaved edits");
});
