import { expect, test } from "@playwright/test";
import { activate } from "./activate";
import { storedLibrary } from "./song-storage";

const guitarId = "C:major:-1,3,2,0,1,0";
const pianoId = "piano:C:major:4";

test("header icon actions fit, toggle instruments, and open the song views", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  if (info.project.use.hasTouch) await page.setViewportSize({ width: 320, height: 650 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  const mySongs = nav.getByRole("button", { name: "My songs" });
  const instruments = nav.getByRole("group", { name: "Instrument" });
  const guitar = instruments.getByRole("button", { name: "Guitar" });
  const piano = instruments.getByRole("button", { name: "Piano" });
  await expect(guitar).toBeVisible();
  await expect(piano).toBeVisible();
  await expect(guitar).toHaveAttribute("aria-pressed", "true");
  await expect(piano).toHaveAttribute("aria-pressed", "false");
  if (info.project.use.hasTouch) {
    await activate(piano);
  } else {
    await piano.focus();
    await piano.press("Space");
  }
  await expect(guitar).toBeVisible();
  await expect(piano).toBeVisible();
  await expect(guitar).toHaveAttribute("aria-pressed", "false");
  await expect(piano).toHaveAttribute("aria-pressed", "true");
  await activate(mySongs);
  await expect(page.getByRole("heading", { name: "Your songs" })).toBeVisible();
  await expect(mySongs).toHaveAttribute("aria-current", "page");
  const header = page.getByRole("banner");
  const headerBounds = (await header.boundingBox())!;
  for (const button of await nav.getByRole("button").all()) {
    const bounds = (await button.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(headerBounds.x + headerBounds.width + 1);
  }
  await header.screenshot({ path: info.outputPath("header-icons.png") });
  if (info.project.use.hasTouch) {
    await activate(nav.getByRole("button", { name: "New song" }));
    await expect(page.getByRole("textbox", { name: "Song name" })).toBeVisible();
  } else {
    await activate(nav.getByRole("button", { name: "Chord library" }));
    const libraryInstruments = page.getByRole("dialog").getByRole("group", { name: "Instrument" });
    await expect(libraryInstruments.getByRole("button", { name: "Piano" })).toHaveAttribute("aria-pressed", "true");
  }
});

test("switching in the picker saves piano inversions without changing the original guitar shape", async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: info.project.name === "mobile" ? "dark" : "light", reducedMotion: "reduce" });
  if (info.project.use.hasTouch) await page.setViewportSize({ width: 320, height: 650 });
  await page.addInitScript(guitarId => {
    if (localStorage.getItem("piano-fixture")) return;
    localStorage.setItem("piano-fixture", "yes");
    localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: [{
      id: "piano-song", name: "Practice song", updatedAt: "2026-12-01T00:00:00.000Z",
      sections: [
        { id: "verse", name: "Verse", chords: [{ id: "existing", voicingId: guitarId }] },
        { id: "chorus", name: "Chorus", chords: [] },
      ],
    }] }));
  }, guitarId);
  await page.goto("/songs/piano-song");
  const existing = page.locator('[data-entry-id="existing"]');
  await expect(existing).toHaveAttribute("data-voicing", guitarId);
  await activate(existing.getByRole("button", { name: /Browse chords for C/ }));
  const dialog = page.getByRole("dialog");
  const instruments = dialog.getByRole("group", { name: "Instrument" });
  const guitar = instruments.getByRole("button", { name: "Guitar" });
  const piano = instruments.getByRole("button", { name: "Piano" });
  await expect(guitar).toHaveAttribute("aria-pressed", "true");
  await activate(piano);
  await expect(piano).toHaveAttribute("aria-pressed", "true");
  await expect(guitar).toHaveAttribute("aria-pressed", "false");
  const search = dialog.getByRole("combobox", { name: "Search chords" });
  await search.fill("C");
  await activate(dialog.getByRole("option", { name: "C 3 voicings", exact: true }));
  const filters = dialog.getByRole("button", { name: "Filters", expanded: false });
  if (await filters.isVisible()) await activate(filters);
  const slow = dialog.getByRole("radio", { name: "Slow" });
  const speed = dialog.getByRole("group", { name: "Strum speed" });
  await expect(speed).toBeVisible();
  expect(await speed.locator("label").evaluateAll(labels => new Set(labels.map(l => l.offsetTop)).size)).toBe(1);
  if (info.project.use.hasTouch) await speed.locator('label[title="Slow"]').tap();
  else await slow.press("Space");
  await expect(slow).toBeChecked();
  await expect(dialog.getByText("Standard tuning")).toHaveCount(0);
  await expect(dialog.getByText("Root position", { exact: true })).toHaveCount(0);
  await activate(dialog.getByRole("button", { name: "Voicings for C, 2 other voicings", exact: true }));
  const fan = dialog.getByRole("region", { name: "Voicings for C", exact: true });
  const first = fan.locator(`[data-voicing="${pianoId}"]`);
  const notes = first.locator(".piano-notes");
  await expect(notes).toHaveText("E4 · G4 · C5");
  await expect(notes).toHaveCSS("font-size", "16px");
  await expect(first.getByText("First inversion", { exact: true })).toBeVisible();
  await first.getByRole("button", { name: "Play C5", exact: true }).focus();
  await expect(first.getByRole("button", { name: "Play C5", exact: true })).toBeFocused();
  await page.screenshot({ path: info.outputPath("piano-voicings.png") });
  await activate(first.getByRole("button", { name: "Replace C, First inversion", exact: true }));
  await expect(existing).toHaveAttribute("data-voicing", pianoId);
  await activate(page.getByRole("button", { name: "Repeat last chord, C" }));
  const handle = existing.getByRole("button", { name: /Drag C/ });
  await handle.focus();
  await handle.press("Space");
  await expect(page.locator(".chord-drag-overlay .piano-diagram")).toBeVisible();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Space");
  const chorus = page.getByRole("region", { name: "Section Chorus", exact: true });
  await expect(chorus.locator('[data-entry-id="existing"]')).toHaveAttribute("data-voicing", pianoId);
  await expect.poll(async () => (await storedLibrary(page)).songs[0].sections.map(section => section.chords[0]?.pianoVoicingId))
    .toEqual([pianoId, pianoId]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Piano", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(existing.locator(".piano-notes")).toHaveText("E4 · G4 · C5");
  await activate(page.getByRole("button", { name: "Guitar", exact: true }));
  await expect(existing).toHaveAttribute("data-voicing", guitarId);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test("switching instruments cancels a pending piano preview", async ({ page }) => {
  let release = () => {};
  let requested = () => {};
  let completed = () => {};
  const wait = new Promise<void>(resolve => { release = resolve; });
  const requestStarted = new Promise<void>(resolve => { requested = resolve; });
  const requestContinued = new Promise<void>(resolve => { completed = resolve; });
  await page.route("**/audio/piano-manifest.json", async route => {
    requested();
    await wait;
    await route.continue();
    completed();
  });
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Piano", exact: true }));
  await activate(page.getByRole("button", { name: "Hear C", exact: true }));
  await expect(page.getByText("Loading acoustic piano…")).toBeVisible();
  await requestStarted;
  await activate(page.getByRole("button", { name: "Guitar", exact: true }));
  await expect(page.getByText("Loading acoustic piano…")).toHaveCount(0);
  release();
  await requestContinued;
  await activate(page.getByRole("button", { name: "Hear C", exact: true }));
  await expect(page.getByText("Acoustic preview", { exact: true })).toBeVisible();
  await expect(page.locator(".piano-diagram")).toHaveCount(0);
});

test("a chord added in Piano travels in a song share and previews on either instrument", async ({ page, browser }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async (value: string) => { document.documentElement.dataset.sharedSong = value; },
    } });
  });
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Piano", exact: true }));
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await page.getByLabel("Song name").fill("Piano study");
  await activate(page.getByRole("button", { name: "Add chord", exact: true }).first());
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Search chords" }).fill("C");
  await activate(dialog.getByRole("option", { name: "C 3 voicings", exact: true }));
  await activate(dialog.getByRole("button", { name: "Voicings for C, 2 other voicings", exact: true }));
  const fan = dialog.getByRole("region", { name: "Voicings for C", exact: true });
  await activate(fan.getByRole("button", { name: "Add C, First inversion", exact: true }));
  await activate(fan.getByRole("button", { name: "Close voicings" }));
  await activate(dialog.getByRole("button", { name: "Close chord library" }));
  await expect(page.locator("[data-entry-id]")).toHaveAttribute("data-voicing", pianoId);
  await activate(page.getByRole("button", { name: "Share", exact: true }));
  await expect(page.getByRole("tooltip")).toHaveText("Copied");
  const url = await page.locator("html").getAttribute("data-shared-song");
  if (!url) throw new Error("Share link was not copied");
  const recipient = await browser.newContext();
  try {
    const preview = await recipient.newPage();
    await preview.goto(url);
    await expect(preview.getByRole("heading", { name: "Piano study", exact: true })).toBeVisible();
    await expect(preview.locator(".shared-chords [data-voicing]")).toHaveAttribute("data-voicing", /^C:major:/);
    await activate(preview.getByRole("button", { name: "Piano", exact: true }));
    await expect(preview.locator(".shared-chords [data-voicing]")).toHaveAttribute("data-voicing", pianoId);
    expect((await storedLibrary(preview)).songs).toEqual([]);
    await preview.getByRole("button", { name: "Save to My Songs" }).click();
    await expect(preview.locator("[data-entry-id]")).toHaveAttribute("data-voicing", pianoId);
  } finally {
    await recipient.close();
  }
});
