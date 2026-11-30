import { test, expect } from "@playwright/test";
import { activate } from "./activate";
import { storedLibrary, waitForAutosave, failSongWrites } from "./song-storage";

const chordSections = [{ name: "Verse", chords: ["C:major:-1,3,2,0,1,0"] }];

test("share a song into a separate library", async ({ page, browser }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text; } } });
  });
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await page.getByLabel("Song name", { exact: true }).fill("Café 🎸");
  await activate(page.getByRole("button", { name: "Add chord" }));
  await page.getByRole("combobox", { name: "Search chords" }).fill("C");
  await activate(page.getByRole("option", { name: "C 7 shapes" }));
  await activate(page.getByRole("button", { name: "Add C, -1 3 2 0 1 0" }));
  await activate(page.getByRole("button", { name: "Close chord library" }));
  await activate(page.getByRole("button", { name: "Share", exact: true }));
  await expect(page.getByRole("tooltip")).toHaveText("Copied");
  await expect(page.locator(".share-status")).not.toContainText("Link copied.");
  const link = await page.locator("html").getAttribute("data-copied");
  expect(link).toContain("?song=");
  const recipient = await browser.newContext({ viewport: page.viewportSize() });
  const other = await recipient.newPage();
  await other.goto(link! + "&keep=yes");
  await expect(other.getByRole("heading", { name: "Open Café 🎸 in MyChords" })).toBeVisible();
  expect(other.url()).toBe(link! + "&keep=yes");
  expect((await storedLibrary(other)).songs).toEqual([]);
  await activate(other.getByRole("button", { name: "Continue in browser" }));
  await expect(other.getByLabel("Song name", { exact: true })).toHaveValue("Café 🎸");
  expect(new URL(other.url()).search).toBe("?keep=yes");
  await waitForAutosave(other);
  expect((await storedLibrary(other)).songs.length).toBe(1);
  await activate(other.getByRole("button", { name: "All songs", exact: true }));
  await expect(other.getByRole("dialog")).toHaveCount(0);
  await other.goto(link!);
  await expect(other.getByRole("heading", { name: "Open Café 🎸 in MyChords" })).toBeVisible();
  await activate(other.getByRole("button", { name: "Continue in browser" }));
  await expect(other.getByLabel("Song name", { exact: true })).toHaveValue("Café 🎸");
  await waitForAutosave(other);
  expect((await storedLibrary(other)).songs.length).toBe(2);
  const titleBounds = await other.getByLabel("Song name", { exact: true }).boundingBox();
  expect(titleBounds!.width).toBeGreaterThan(200);
  await other.screenshot({ path: `artifacts/share-${test.info().project.name}.png`, fullPage: true });
  expect(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await recipient.close();
});

test("clipboard failure does not open a modal and invalid links preserve data", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw new Error("denied"); } } });
    Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
  });
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  const before = await storedLibrary(page);
  await activate(page.getByRole("button", { name: "Share", exact: true }));
  await expect(page.locator(".share-status")).toContainText("Could not copy link");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.goto("/?song=invalid");
  await expect(page.getByRole("alert")).toContainText("shared song link is invalid");
  expect(await storedLibrary(page)).toEqual(before);
});

test("shared copy waits for storage recovery", async ({ page }) => {
  const payload = btoa(JSON.stringify({ version: 1, name: "After recovery", sections: [] }));
  await page.addInitScript(() => localStorage.setItem("mychords.library.v1", "broken"));
  await page.goto("/?song=" + payload);
  await expect(page.getByText("Let’s keep your ideas safe.")).toBeVisible();
  expect(page.url()).toContain("?song=");
  await activate(page.getByRole("button", { name: "Start fresh" }));
  await activate(page.getByRole("button", { name: "Replace with empty library" }));
  await expect(page.getByRole("heading", { name: "Open After recovery in MyChords" })).toBeVisible();
  expect(page.url()).toContain("?song=");
  await activate(page.getByRole("button", { name: "Continue in browser" }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("After recovery");
});


test("pasted legacy link opens locally and invalid paste leaves library untouched", async ({ page }) => {
  const payload = btoa(JSON.stringify({ version: 1, name: "Pasted song", sections: [] }));
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Open shared link" }));
  await page.getByLabel("Paste a MyChords song link").fill(`https://example.test/?song=${payload}`);
  await activate(page.getByRole("button", { name: "Open song" }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Pasted song");
  expect(new URL(page.url()).pathname).toMatch(/\/songs\/[^/]+$/);
  expect((await storedLibrary(page)).songs).toEqual([]);
  const before = await storedLibrary(page);
  await activate(page.getByRole("button", { name: "MyChords home" }));
  await activate(page.getByRole("button", { name: "Open shared link" }));
  await page.getByLabel("Paste a MyChords song link").fill("https://example.test/?song=invalid");
  await activate(page.getByRole("button", { name: "Open song" }));
  await expect(page.getByRole("alert")).toContainText("invalid");
  expect(await storedLibrary(page)).toEqual(before);
});

test("installed launch imports directly and a failed save leaves a retryable draft", async ({ page }) => {
  const payload = btoa(JSON.stringify({ version: 1, name: "App launch", sections: chordSections })).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => query === "(display-mode: standalone)" ? { matches: true, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false, onchange: null } : original(query);
  });
  await page.addInitScript(failSongWrites, "once");
  await page.goto("/?song=" + encodeURIComponent(payload));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("App launch");
  await expect(page.getByRole("button", { name: "Retry saving" })).toBeVisible();
  expect(page.url()).not.toContain("?song=");
  await activate(page.getByRole("button", { name: "Retry saving" }));
  await waitForAutosave(page);
  expect((await storedLibrary(page)).songs.length).toBe(1);
});

test("handoff shows a selectable link when copying fails", async ({ page }) => {
  const payload = btoa(JSON.stringify({ version: 1, name: "Copy fallback", sections: [] })).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => { throw new Error("denied"); } } }));
  await page.goto("/?song=" + encodeURIComponent(payload));
  await activate(page.getByRole("button", { name: "Copy song link" }));
  await expect(page.getByRole("textbox", { name: "Shared song link" })).toHaveValue(page.url());
});

test("new song editor imports a shared link and removes its untouched starter", async ({ page }) => {
  const encoded = btoa(JSON.stringify({ version: 1, name: "From a link", sections: chordSections })).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  const input = page.getByRole("textbox", { name: "Open a shared song link" });
  await expect(input).toBeVisible();
  await expect(page.getByRole("button", { name: "Add section" })).toBeVisible();
  await input.fill("https://example.test/?song=" + encoded);
  await activate(page.getByRole("button", { name: "Open song", exact: true }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("From a link");
  await waitForAutosave(page);
  const songs = (await storedLibrary(page)).songs;
  expect(songs.map((song: { name: string }) => song.name)).toEqual(["From a link"]);
  await expect(input).toHaveCount(0);
});

test("invalid editor link preserves the starter and edited starters remain saved", async ({ page }) => {
  const encoded = btoa(JSON.stringify({ version: 1, name: "Imported", sections: chordSections })).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  const input = page.getByRole("textbox", { name: "Open a shared song link" });
  const before = await storedLibrary(page);
  await input.fill("https://example.test/?song=invalid");
  await activate(page.getByRole("button", { name: "Open song", exact: true }));
  await expect(page.getByRole("alert")).toContainText("invalid");
  expect(await storedLibrary(page)).toEqual(before);
  await page.getByLabel("Song name", { exact: true }).fill("My own idea");
  await activate(page.getByRole("button", { name: "Add chord" }));
  await page.getByRole("combobox", { name: "Search chords" }).fill("C");
  await activate(page.getByRole("option", { name: "C 7 shapes" }));
  await activate(page.getByRole("button", { name: "Add C, -1 3 2 0 1 0" }));
  await activate(page.getByRole("button", { name: "Close chord library" }));
  await input.fill("https://example.test/?song=" + encoded);
  await activate(page.getByRole("button", { name: "Open song", exact: true }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Imported");
  await waitForAutosave(page);
  const songs = (await storedLibrary(page)).songs;
  expect(songs.map((song: { name: string }) => song.name)).toEqual(["Imported", "My own idea"]);
});

test("failed editor import keeps the new draft and retries without losing the edited starter", async ({ page }) => {
  const encoded = btoa(JSON.stringify({ version: 1, name: "Retry import", sections: chordSections })).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  const starterId = new URL(page.url()).pathname.split("/").pop();
  await activate(page.getByRole("button", { name: "Add chord" }));
  await page.getByRole("combobox", { name: "Search chords" }).fill("C");
  await activate(page.getByRole("option", { name: "C 7 shapes" }));
  await activate(page.getByRole("button", { name: "Add C, -1 3 2 0 1 0" }));
  await activate(page.getByRole("button", { name: "Close chord library" }));
  await waitForAutosave(page);
  await page.evaluate(failSongWrites, "once");
  await page.getByRole("textbox", { name: "Open a shared song link" }).fill("https://example.test/?song=" + encoded);
  await activate(page.getByRole("button", { name: "Open song", exact: true }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Retry import");
  await expect(page.getByRole("button", { name: "Retry saving" })).toBeVisible();
  expect((await storedLibrary(page)).songs[0].id).toBe(starterId);
  await activate(page.getByRole("button", { name: "Retry saving" }));
  await waitForAutosave(page);
  const songs = (await storedLibrary(page)).songs;
  expect(songs).toHaveLength(2);
  expect(songs[0].name).toBe("Retry import");
  expect(songs[1].id).toBe(starterId);
});
