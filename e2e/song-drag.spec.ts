import { expect, test } from "@playwright/test";
import { waitForAutosave } from "./song-storage";
import type { Page } from "@playwright/test";

const OPEN_C = "C:major:-1,3,2,0,1,0";
const HIGH_C = "C:major:8,10,10,9,8,8";
const song = {
  id: "drag-song", name: "Drag song", updatedAt: "2026-11-28T00:00:00.000Z",
  sections: [
    { id: "verse", name: "Verse", chords: [{ id: "a", voicingId: OPEN_C }, { id: "b", voicingId: HIGH_C }] },
    { id: "chorus", name: "Chorus", chords: [{ id: "c", voicingId: OPEN_C }] },
    { id: "bridge", name: "Bridge", chords: [] },
  ],
};

async function openSong(page: Page) {
  await page.addInitScript(song => {
    if (!localStorage.getItem("mychords.library.v1")) {
      localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: [song] }));
    }
  }, song);
  await page.goto("/songs/drag-song");
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Drag song");
}
const section = (page: Page, name: string) => page.getByRole("region", { name: `Section ${name}`, exact: true });
const card = (page: Page, id: string) => page.locator(`[data-entry-id="${id}"]`);
async function order(page: Page, name: string, ids: string[]) {
  await expect.poll(() => section(page, name).locator("[data-entry-id]").evaluateAll(nodes => nodes.map(n => n.getAttribute("data-entry-id")))).toEqual(ids);
}
async function pickUp(page: Page, id: string) {
  const handle = card(page, id).locator(".drag-handle");
  await handle.focus();
  await handle.press("Space");
  await expect(page.locator(".chord-drag-overlay")).toBeVisible();
  // The keyboard sensor installs its document listener on the next event loop.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
}
async function startMouse(page: Page, id: string) {
  const handle = card(page, id).locator(".drag-handle");
  await handle.scrollIntoViewIfNeeded();
  const box = await handle.boundingBox();
  if (!box) throw new Error("Missing handle");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2, { steps: 3 });
  await expect(page.locator(".chord-drag-overlay")).toBeVisible();
}

test("keyboard moves between sections, empty sections and positions, and persists exact shapes", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await openSong(page);
  await pickUp(page, "b");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Space");
  await order(page, "Verse", ["b", "a"]);
  await pickUp(page, "b");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await order(page, "Verse", ["a", "b"]);
  await pickUp(page, "b");
  await page.keyboard.press("ArrowDown");
  await expect(section(page, "Chorus").locator(".is-drop-target")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Space");
  await order(page, "Verse", ["a"]);
  await order(page, "Chorus", ["c", "b"]);
  await expect(card(page, "b")).toHaveAttribute("data-voicing", HIGH_C);
  await expect(card(page, "b").locator(".drag-handle")).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Moved C to Chorus, position 2 of 2." })).toBeVisible();
  await pickUp(page, "b");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  await order(page, "Bridge", ["b"]);
  await pickUp(page, "b");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Escape");
  await order(page, "Bridge", ["b"]);
  await expect(card(page, "b").locator(".drag-handle")).toBeFocused();
  await waitForAutosave(page);
  await page.reload();
  await order(page, "Verse", ["a"]);
  await order(page, "Chorus", ["c"]);
  await order(page, "Bridge", ["b"]);
  await expect(card(page, "b")).toHaveAttribute("data-voicing", HIGH_C);
  expect(errors).toEqual([]);
});

test("pointer inserts before and after chords, appends to empty sections and cancels outside", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "Mouse interaction");
  await openSong(page);
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await startMouse(page, "b");
    await card(page, "c").scrollIntoViewIfNeeded();
    const box = await card(page, "c").boundingBox();
    if (!box) throw new Error("Missing target");
    await page.mouse.move(box.x + 15, box.y + 40, { steps: 15 });
    await expect(card(page, "c")).toHaveClass(/drop-before/);
    await page.screenshot({ path: `artifacts/song-drag-${colorScheme}.png` });
    if (colorScheme === "light") {
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await order(page, "Verse", ["a", "b"]);
    } else await page.mouse.up();
  }
  await order(page, "Chorus", ["b", "c"]);
  await startMouse(page, "a");
  const last = await card(page, "c").boundingBox();
  if (!last) throw new Error("Missing last chord");
  await page.mouse.move(last.x + last.width - 15, last.y + 50, { steps: 15 });
  await page.mouse.up();
  await order(page, "Verse", []);
  await order(page, "Chorus", ["b", "c", "a"]);
  await startMouse(page, "b");
  await section(page, "Bridge").scrollIntoViewIfNeeded();
  const empty = await section(page, "Bridge").locator(".section-chords").boundingBox();
  if (!empty) throw new Error("Missing empty section");
  await page.mouse.move(empty.x + 50, empty.y + 30, { steps: 15 });
  await page.mouse.up();
  await order(page, "Bridge", ["b"]);
  await startMouse(page, "b");
  await page.mouse.move(2, 2, { steps: 10 });
  await expect(page.locator(".is-drop-target")).toHaveCount(0);
  await page.mouse.up();
  await order(page, "Bridge", ["b"]);
  await waitForAutosave(page);
  await page.reload();
  await order(page, "Chorus", ["c", "a"]);
  await order(page, "Bridge", ["b"]);
  await startMouse(page, "b");
  await section(page, "Chorus").scrollIntoViewIfNeeded();
  const background = await section(page, "Chorus").locator(".section-chords").boundingBox();
  if (!background) throw new Error("Missing section background");
  await page.mouse.move(background.x + background.width - 20, background.y + 40, { steps: 15 });
  await page.mouse.up();
  await order(page, "Chorus", ["c", "a", "b"]);
  await order(page, "Bridge", []);
});

test("touch moves to a different section and scrolls to a distant empty destination", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "mobile", "Chrome touch protocol");
  await openSong(page);
  const session = await page.context().newCDPSession(page);
  await card(page, "b").locator(".drag-handle").scrollIntoViewIfNeeded();
  const box = await card(page, "b").locator(".drag-handle").boundingBox();
  if (!box) throw new Error("Missing touch handle");
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  await page.waitForTimeout(230);
  await expect(page.locator(".chord-drag-overlay")).toBeVisible();
  await section(page, "Bridge").scrollIntoViewIfNeeded();
  const empty = await section(page, "Bridge").locator(".section-chords").boundingBox();
  if (!empty) throw new Error("Missing destination");
  const to = { x: empty.x + 50, y: empty.y + 30 };
  for (let i = 1; i <= 15; i++) {
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from.x + (to.x - from.x) * i / 15, y: from.y + (to.y - from.y) * i / 15 }] });
  }
  await expect(section(page, "Bridge").locator(".is-drop-target")).toBeVisible();
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await order(page, "Verse", ["a"]);
  await order(page, "Bridge", ["b"]);
  await waitForAutosave(page);
  await page.reload();
  await expect(card(page, "b")).toHaveAttribute("data-voicing", HIGH_C);
  await order(page, "Bridge", ["b"]);
});
