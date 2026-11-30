import { expect, test, type Locator } from "@playwright/test";
import { waitForAutosave } from "./song-storage";
import { readFileSync } from "node:fs";

const catalog: { id: string; label: string }[] = JSON.parse(readFileSync(new URL("../src/chords/voicings.json", import.meta.url), "utf8"));

const voicingId = (label: string) => {
  const voicing = catalog.find(v => v.label === label);
  if (!voicing) throw new Error(`Missing fixture ${label}`);
  return voicing.id;
};
const song = {
  id: "card-library", name: "Card library", updatedAt: "2026-11-29T00:00:00.000Z",
  sections: [
    { id: "verse", name: "Verse", chords: [
      { id: "first", voicingId: voicingId("C/A") },
      { id: "second", voicingId: voicingId("Dm7") },
      { id: "third", voicingId: voicingId("C#m") },
    ] },
    { id: "chorus", name: "Chorus", chords: [{ id: "fourth", voicingId: voicingId("C/A") }] },
  ],
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(song => {
    if (!localStorage.getItem("mychords.library.v1")) {
      localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: [song] }));
      localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({
        root: "", text: "G", selectedGroupId: "G:major", category: "Minor",
        region: "15", more: false, filtersExpanded: true,
      }));
    }
  }, song);
  await page.goto("/songs/card-library");
  await page.emulateMedia({ reducedMotion: "reduce" });
});

test("card roots override saved filters; cancellation restores focus without edits", async ({ page }, testInfo) => {
  const activate = (button: Locator) => testInfo.project.name === "desktop" ? button.click() : button.tap();
  for (const [label, root, id] of [["C/A", "C", "first"], ["Dm7", "D", "second"], ["C#m", "C#", "third"]]) {
    const card = page.locator(`[data-entry-id="${id}"]`);
    const browse = card.getByRole("button", { name: /^Browse chords for / });
    await browse.focus();
    await browse.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByLabel("Selected chord options")).toHaveText("Root " + root);
    await expect(dialog.getByRole("combobox")).toHaveValue("");
    await expect(dialog.getByRole("button", { name: root, exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByRole("group", { name: "Chord categories" }).getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByRole("radio", { name: "Whole neck" })).toBeChecked();
    await expect(dialog.locator(".chord-root-section")).toHaveCount(1);
    await expect(dialog.locator(".chord-root-section")).toHaveAttribute("aria-label", root + " chords");
    await activate(dialog.getByRole("button", { name: "Close chord library" }));
    await expect(browse).toBeFocused();
    await expect(card).toHaveAttribute("data-voicing", voicingId(label));
  }
  await expect(page.locator("[data-entry-id]")).toHaveCount(4);
  const first = page.locator('[data-entry-id="first"]');
  await first.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `artifacts/card-library-${testInfo.project.name}.png` });
  const heading = first.locator("h3");
  const tools = first.locator(".song-chord-tools");
  const [nameBox, toolsBox] = await Promise.all([heading.boundingBox(), tools.boundingBox()]);
  expect(nameBox && toolsBox && nameBox.x + nameBox.width <= toolsBox.x).toBeTruthy();
});

test("replacement changes only the chosen card, persists, and add mode still appends", async ({ page }, testInfo) => {
  const activate = (button: Locator) => testInfo.project.name === "desktop" ? button.click() : button.tap();
  const card = page.locator('[data-entry-id="second"]');
  await activate(card.getByRole("button", { name: /^Browse chords for / }));
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /^Add / })).toHaveCount(0);
  await activate(dialog.getByRole("button", { name: "Major", exact: true }));
  const replacement = dialog.getByRole("button", { name: /^Replace D, / }).first();
  const replacementId = await replacement.locator("..").locator("..").getAttribute("data-voicing");
  await activate(replacement);
  await expect(dialog).toHaveCount(0);
  await expect(card).toHaveAttribute("data-voicing", replacementId!);
  await expect(card.getByRole("button", { name: /^Browse chords for / })).toBeFocused();
  await expect(page.locator("[data-entry-id]")).toHaveCount(4);
  for (const id of ["first", "third", "fourth"]) {
    const original = song.sections.flatMap(s => s.chords).find(c => c.id === id)!;
    await expect(page.locator(`[data-entry-id="${id}"]`)).toHaveAttribute("data-voicing", original.voicingId);
  }
  await waitForAutosave(page);
  await page.reload();
  await expect(card).toHaveAttribute("data-voicing", replacementId!);
  await expect(page.getByRole("region", { name: "Section Verse", exact: true }).locator("[data-entry-id]")).toHaveCount(3);
  await activate(page.getByRole("button", { name: "Add chord", exact: true }).first());
  await expect(dialog.getByLabel("Selected chord options")).toContainText("Root D");
  const search = dialog.getByRole("combobox");
  if (await search.getAttribute("aria-expanded") === "true") await search.press("Escape");
  const add = dialog.getByRole("button", { name: /^Add D, / }).first();
  await add.focus();
  await add.press("Enter");
  await expect(dialog).toBeVisible();
  await activate(dialog.getByRole("button", { name: "Close chord library" }));
  await expect(page.getByRole("region", { name: "Section Verse", exact: true }).locator("[data-entry-id]")).toHaveCount(4);
});
