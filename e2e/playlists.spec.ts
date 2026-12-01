import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { failSongWrites, storedLibrary } from "./song-storage";
import { activate } from "./activate";

const songs = ["Blue Hour", "Open Road", "Night Drive"].map((name, index) => ({
  id: "playlist-song-" + index,
  name,
  updatedAt: "2026-11-30T00:00:00.000Z",
  sections: [{ id: "section-" + index, name: "Verse", chords: [{ id: "chord-" + index, voicingId: "C:major:-1,3,2,0,1,0" }] }],
}));

async function openLibrary(page: Page) {
  await page.addInitScript(seed => {
    if (!localStorage.getItem("mychords.library.v1")) {
      localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: seed }));
    }
  }, songs);
  await page.goto("/songs");
  await expect(page.getByRole("button", { name: "Open Blue Hour" })).toBeVisible();
}

async function create(page: Page, name: string) {
  await activate(page.getByRole("button", { name: "New playlist" }));
  await page.getByRole("dialog", { name: "New playlist" }).getByRole("textbox", { name: "Playlist name" }).fill(name);
  await activate(page.getByRole("button", { name: "Create playlist" }));
  await expect(page.getByRole("heading", { name: new RegExp(name) })).toBeVisible();
}

async function chooseCollection(page: Page, name: RegExp) {
  const toggle = page.getByRole("button", { name: /^Choose collection:/ });
  if (test.info().project.name !== "desktop") await activate(toggle);
  await activate(page.getByRole("navigation", { name: "Playlists" }).getByRole("button", { name }));
}

async function addByTap(page: Page, song: string, names: string[]) {
  await activate(page.getByRole("button", { name: "Add " + song + " to playlists" }));
  const dialog = page.getByRole("dialog", { name: "Playlists for " + song });
  for (const name of names) {
    const checkbox = dialog.getByRole("checkbox", { name });
    if (test.info().project.use.hasTouch) await checkbox.tap();
    else await checkbox.check();
  }
  await activate(dialog.getByRole("button", { name: "Save playlists" }));
  await expect(dialog).toHaveCount(0);
}

test("create, add to multiple playlists, reorder, remove, and persist", async ({ page }) => {
  await openLibrary(page);
  await create(page, "Practice");
  await create(page, "Setlist");
  await activate(page.getByRole("button", { name: "Rename Setlist" }));
  const rename = page.getByRole("dialog", { name: "Rename playlist" });
  await rename.getByRole("textbox", { name: "Playlist name" }).fill("Gig set");
  await activate(rename.getByRole("button", { name: "Save name" }));
  await chooseCollection(page, /Gig set 0/);
  await chooseCollection(page, /All songs 3/);
  await addByTap(page, "Blue Hour", ["Practice", "Gig set"]);
  await addByTap(page, "Open Road", ["Gig set"]);
  await chooseCollection(page, /Gig set 2/);
  await expect(page.locator(".song-list-row")).toHaveCount(2);
  const handle = page.getByRole("button", { name: "Drag Open Road, position 2" });
  await handle.focus();
  await handle.press("Space");
  await expect(page.locator(".song-drag-overlay")).toBeVisible();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Space");
  await expect.poll(() => page.locator(".song-list-name").allTextContents()).toEqual(["Open Road", "Blue Hour"]);
  await page.waitForTimeout(100);
  await chooseCollection(page, /Gig set 2/);
  await expect.poll(() => page.locator(".song-list-name").allTextContents()).toEqual(["Open Road", "Blue Hour"]);
  await activate(page.getByRole("button", { name: "Remove Blue Hour from playlist" }));
  await expect(page.locator(".song-list-name")).toHaveText(["Open Road"]);
  await chooseCollection(page, /Practice 1/);
  await expect(page.locator(".song-list-name")).toHaveText(["Blue Hour"]);
  await activate(page.getByRole("button", { name: "Delete playlist Practice" }));
  await activate(page.getByRole("dialog", { name: "Delete playlist?" }).getByRole("button", { name: "Delete playlist" }));
  if (test.info().project.name === "desktop") {
    await expect(page.getByRole("navigation", { name: "Playlists" }).getByRole("button", { name: /All songs 3/ })).toBeVisible();
  } else {
    await expect(page.getByRole("button", { name: /^Choose collection: All songs$/ })).toBeVisible();
  }
  await activate(page.getByRole("button", { name: "Delete Open Road" }));
  await activate(page.getByRole("dialog", { name: "Delete this song?" }).getByRole("button", { name: "Delete song" }));
  await expect.poll(async () => (await storedLibrary(page)).playlists?.[0].songIds).toEqual([]);
  expect((await storedLibrary(page)).songs).toHaveLength(2);
  expect((await storedLibrary(page)).playlists).toHaveLength(1);
});

test("manage playlist membership from a saved song", async ({ page }) => {
  await openLibrary(page);
  await create(page, "Practice");
  await chooseCollection(page, /All songs 3/);
  await activate(page.getByRole("button", { name: "Open Blue Hour" }));
  if (test.info().project.name === "mobile") {
    await page.setViewportSize({ width: 320, height: 700 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  const button = page.getByRole("button", { name: "Add to playlists" });
  await expect(button).toBeVisible();
  await activate(button);
  const dialog = page.getByRole("dialog", { name: "Playlists for Blue Hour" });
  const choice = dialog.getByRole("checkbox", { name: "Practice" });
  if (test.info().project.use.hasTouch) await choice.tap();
  else await choice.check();
  await activate(dialog.getByRole("button", { name: "Save playlists" }));
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await storedLibrary(page)).playlists?.[0].songIds).toEqual(["playlist-song-0"]);

  await page.reload();
  await activate(page.getByRole("button", { name: "Add to playlists" }));
  const reopened = page.getByRole("dialog", { name: "Playlists for Blue Hour" });
  const selected = reopened.getByRole("checkbox", { name: "Practice" });
  await expect(selected).toBeChecked();
  if (test.info().project.use.hasTouch) await selected.tap();
  else await selected.uncheck();
  await activate(reopened.getByRole("button", { name: "Save playlists" }));
  await expect.poll(async () => (await storedLibrary(page)).playlists?.[0].songIds).toEqual([]);
  expect((await storedLibrary(page)).songs).toHaveLength(3);
});

test("failed playlist writes stay recoverable", async ({ page }) => {
  await openLibrary(page);
  await page.evaluate(failSongWrites, "always");
  await activate(page.getByRole("button", { name: "New playlist" }));
  const dialog = page.getByRole("dialog", { name: "New playlist" });
  await dialog.getByRole("textbox", { name: "Playlist name" }).fill("Practice");
  await activate(dialog.getByRole("button", { name: "Create playlist" }));
  await expect(dialog.getByRole("alert")).toContainText("Could not save");
  expect((await storedLibrary(page)).playlists).toBeUndefined();
  await page.evaluate(() => (window as typeof window & { restoreStorage?: () => void }).restoreStorage?.());
  await activate(dialog.getByRole("button", { name: "Create playlist" }));
  await expect(page.getByRole("heading", { name: /Practice/ })).toBeVisible();
  expect((await storedLibrary(page)).playlists).toHaveLength(1);
});

test("playlist controls fit a narrow phone in light and dark", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Narrow phone layout");
  await page.setViewportSize({ width: 320, height: 700 });
  await openLibrary(page);
  await create(page, "A long practice playlist name");
  await chooseCollection(page, /All songs 3/);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await expect(page.getByRole("button", { name: "New playlist" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add Blue Hour to playlists" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: "artifacts/playlist-320-" + colorScheme + ".png" });
  }
});

test("many playlists remain usable on phone and desktop", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Responsive layout check");
  const playlists = Array.from({ length: 14 }, (_, index) => ({
    id: "list-" + index,
    name: index === 13 ? "A very long playlist name for late night practice" : "Playlist " + (index + 1),
    songIds: [] as string[],
  }));
  await page.addInitScript(seed => {
    localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: seed.songs, playlists: seed.playlists }));
  }, { songs, playlists });
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/songs");
  const toggle = page.getByRole("button", { name: /^Choose collection:/ });
  await activate(toggle);
  const navigation = page.getByRole("navigation", { name: "Playlists" });
  await expect(navigation.getByRole("button")).toHaveCount(15);
  await navigation.getByRole("button", { name: /A very long playlist name/ }).scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "artifacts/playlist-many-phone.png" });
  await page.keyboard.press("Escape");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await activate(toggle);
  await page.locator(".library-section-header h1").click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await activate(toggle);
  await activate(navigation.getByRole("button", { name: /A very long playlist name/ }));
  await expect(page.getByRole("heading", { name: /A very long playlist name/ })).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.setViewportSize({ width: 768, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(navigation.getByRole("button", { name: /Playlist 1 0/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: "artifacts/playlist-many-desktop.png", fullPage: true });
});

test("pointer and phone touch can add a song by dropping on a playlist name", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "webkit-mobile", "Touch protocol is Chromium-only");
  await openLibrary(page);
  await create(page, "Practice");
  await chooseCollection(page, /All songs 3/);
  const handle = page.getByRole("button", { name: "Drag Blue Hour, position 1" });
  const target = page.getByRole("navigation", { name: "Playlists" }).getByRole("button", { name: /Practice 0/ });
  const toggle = page.getByRole("button", { name: /^Choose collection:/ });
  if (testInfo.project.name === "mobile") await activate(toggle);
  const start = await handle.boundingBox();
  const end = await target.boundingBox();
  if (!start || !end) throw new Error("Missing drag bounds");
  const from = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
  const to = { x: end.x + end.width / 2, y: end.y + end.height / 2 };
  if (testInfo.project.name === "mobile") {
    await activate(toggle);
    const session = await page.context().newCDPSession(page);
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
    await page.waitForTimeout(230);
    await expect(target).toBeVisible();
    for (let i = 1; i <= 15; i++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (to.x - from.x) * i / 15, y: from.y + (to.y - from.y) * i / 15 }] });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 10, from.y, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 15 });
    await page.mouse.up();
  }
  await expect.poll(async () => (await storedLibrary(page)).playlists?.[0].songIds).toEqual(["playlist-song-0"]);
  await page.reload();
  await chooseCollection(page, /Practice 1/);
  await expect(page.locator(".song-list-name")).toHaveText(["Blue Hour"]);
});

test("keyboard drag reveals playlist destinations and adds a song", async ({ page }) => {
  await openLibrary(page);
  await create(page, "Practice");
  await chooseCollection(page, /All songs 3/);
  const handle = page.getByRole("button", { name: "Drag Blue Hour, position 1" });
  await handle.focus();
  await handle.press("Space");
  await expect(page.locator(".song-drag-overlay")).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Playlists" }).getByRole("button", { name: /Practice 0/ })).toBeVisible();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await expect(page.locator(".sr-only[role=status]")).toContainText("added to Practice");
  await expect.poll(async () => (await storedLibrary(page)).playlists?.[0].songIds).toEqual(["playlist-song-0"]);
});
