import { expect, test } from "@playwright/test";
import { activate } from "./activate";

test("a chord name opens its fact and closes it when focus moves away", async ({ page, hasTouch }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");

  const name = page.getByRole("button", { name: "C", exact: true });
  const minor = page.getByRole("button", { name: "Am", exact: true });
  const fact = page.locator(".chord-fact:popover-open");

  await activate(name);
  await expect(fact).toBeFocused();
  await expect(fact).toHaveText(/four semitones above C/);
  await expect(page.locator(".hero-chord.is-playing")).toHaveCount(0);

  await activate(name);
  await expect(fact).toHaveCount(0);
  await activate(name);
  await activate(minor);
  await expect(fact).toHaveCount(1);
  await expect(fact).toHaveText(/three semitones above A/);
  if (hasTouch) await page.touchscreen.tap(4, 4);
  else await page.mouse.click(4, 4);
  await expect(fact).toHaveCount(0);

  await name.press("Enter");
  await expect(fact).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(fact).toHaveCount(0);
});

test("a picker fact fits the viewport and Escape closes it before the picker", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Explore chords" }));

  const picker = page.getByRole("dialog");
  const search = picker.getByRole("combobox", { name: "Search chords" });
  if (!await search.isVisible()) await picker.getByRole("button", { name: "Search & notes" }).press("Enter");
  await search.fill("Am");
  await search.press("Escape");
  const name = picker.getByRole("region", { name: "A chords" }).getByRole("button", { name: "Am", exact: true });
  const fact = picker.locator(".chord-fact:popover-open");
  await activate(name);
  await expect(fact).toHaveText(/raise that note by one semitone/i);
  await expect(fact).toBeFocused();
  await expect.poll(() => fact.evaluate(element => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return left >= 0 && top >= 0 && right <= window.innerWidth && bottom <= window.innerHeight;
  })).toBe(true);

  await page.keyboard.press("Escape");
  await expect(fact).toHaveCount(0);
  await expect(name).toBeFocused();
  await expect(picker).toBeVisible();
});

test("song tiles explain the slash bass and the notes in the displayed shape", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("mychords.library.v1", JSON.stringify({
      version: 1,
      songs: [{
        id: "chord-facts",
        name: "Chord facts",
        updatedAt: "2026-11-29T00:00:00.000Z",
        sections: [{ id: "verse", name: "Verse", chords: [
          { id: "slash", voicingId: "C:/E:0,3,2,0,1,0" },
          { id: "octave", voicingId: "C:add11:-1,3,2,0,1,1" },
        ] }],
      }],
    }));
  });
  await page.goto("/songs/chord-facts");

  const fact = page.locator(".chord-fact:popover-open");
  await activate(page.getByRole("button", { name: "C/E", exact: true }));
  await expect(fact).toHaveText(/E in the bass.*4 semitones/);
  await activate(page.getByRole("button", { name: "Cadd11", exact: true }));
  await expect(fact).toHaveText(/plays C an octave apart.*twice the frequency/);
  await expect(page.locator(".song-chord.is-playing")).toHaveCount(0);
});
