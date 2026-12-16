import { activate, expandFilters } from "./activate";
import { test, expect } from "@playwright/test";

test("browse categories, compare fanned shapes, and search the whole catalog", async ({ page }, info) => {
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Chord type", { exact: true })).toHaveCount(0);
  await expandFilters(page);
  await activate(dialog.getByRole("button", { name: "More", exact: true }));
  await activate(dialog.getByRole("button", { name: "Ninths", exact: true }));
  await expect(dialog.getByRole("button", { name: "Ninths", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expandFilters(page);
  await activate(dialog.getByRole("button", { name: "Major", exact: true }));
  const trigger = dialog.getByRole("button", { name: /^Shapes for C, \d+ other shapes?$/ });
  await trigger.scrollIntoViewIfNeeded();
  await activate(trigger);
  const panel = dialog.getByRole("region", { name: "Fingerings for C", exact: true });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("img")).not.toHaveCount(1);
  await expect(trigger).toBeInViewport();
  expect((await panel.boundingBox())!.y).toBeGreaterThanOrEqual(0);
  await activate(panel.getByRole("button", { name: "Close shapes" }));
  await expect(trigger).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Major", exact: true })).toHaveAttribute("aria-pressed", "true");

  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 850 });
      await trigger.evaluate((button: HTMLButtonElement) => button.click());
      await panel.scrollIntoViewIfNeeded();
      expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.screenshot({ path: info.outputPath(`discovery-${colorScheme}-${width}.png`) });
      await activate(panel.getByRole("button", { name: "Close shapes" }));
    }
  }
  await dialog.getByRole("radio", { name: "Frets 15–22" }).check();
  await dialog.getByRole("combobox", { name: "Search chords" }).fill("D♭");
  await expect(dialog.getByRole("radio", { name: "Whole neck" })).toBeChecked();
  await expect(dialog.getByRole("button", { name: /^Shapes for C#\/C, \d+ other shapes?$/ })).toBeVisible();
  await dialog.getByRole("combobox", { name: "Search chords" }).fill("no-such-chord");
  await activate(dialog.getByRole("button", { name: "Reset filters" }));
  const count = Number((await dialog.getByRole("status").innerText()).match(/(\d+) chords/)?.[1]);
  expect(count).toBeGreaterThan(48);
  const chords = dialog.locator(".chord-group");
  await expect(chords).toHaveCount(count);
  await chords.last().scrollIntoViewIfNeeded();
  await expect(chords.last()).toBeInViewport();
  await expect(dialog.getByRole("button", { name: /^Show more .*chords$/ })).toHaveCount(0);
});

test("diagram note markers start individual guitar playback", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
  const picker = page.getByRole("dialog");
  const note = picker.getByRole("button", { name: "Play C/A D string fret 2, E, major third", exact: true }).first();
  await expect(note).toBeVisible();
  const request = page.waitForRequest("**/audio/manifest.json");
  await activate(note);
  await request;
  await expect(picker.locator(".picker-playback")).toHaveCount(0);
  await expect(picker.getByRole("button", { name: /Play C\/A low E string/ })).toHaveCount(0);
});

test("search suggests chord names and selection narrows to one chord", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
  const picker = page.getByRole("dialog");
  const search = picker.getByRole("combobox", { name: "Search chords" });
  await search.fill("C/A");
  const suggestions = picker.getByRole("listbox", { name: "Chord suggestions" });
  await expect(suggestions.getByText("C/A", { exact: true })).toBeVisible();
  await activate(suggestions.getByText("C/A", { exact: true }));
  await expect(search).toHaveValue("C/A");
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await expect(picker.getByRole("button", { name: "Shapes for C/A" })).toBeVisible();
  await expect(picker.getByRole("button", { name: "Shapes for C/Ab" })).toHaveCount(0);
});


test("song card notes play individually without the song toolbar", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
  const picker = page.getByRole("dialog");
  await activate(picker.getByRole("button", { name: "Add C/A, -1 0 2 0 1 0", exact: true }));
  await activate(picker.getByRole("button", { name: "Close chord library" }));
  const card = page.locator(".song-chord");
  const request = page.waitForRequest("**/audio/manifest.json");
  await activate(card.getByRole("button", { name: "Play C/A D string fret 2, E, major third", exact: true }));
  await request;
  await expect(card.getByRole("button", { name: /Play C\/A low E string/ })).toHaveCount(0);
  await expect(page.locator(".song-toolbar")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Stop playback" })).toHaveCount(0);
  await expect(card.locator(".hear-chord .lucide-play")).toBeVisible();
});
