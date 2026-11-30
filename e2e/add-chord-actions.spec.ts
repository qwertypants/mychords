import { expect, test } from "@playwright/test";
import { waitForAutosave } from "./song-storage";
import { readFileSync } from "node:fs";

const catalog: { id: string; label: string }[] = JSON.parse(readFileSync(new URL("../src/chords/voicings.json", import.meta.url), "utf8"));
function voicingId(label: string) {
  const voicing = catalog.find(v => v.label === label);
  if (!voicing) throw new Error(`Missing fixture ${label}`);
  return voicing.id;
}
const song = {
  id: "quick-add", name: "Quick additions", updatedAt: "2026-11-29T00:00:00.000Z",
  sections: [
    { id: "verse", name: "Verse", chords: ["C", "F", "G"].map((label, i) => ({ id: `chord-${i}`, voicingId: voicingId(label) })) },
    { id: "chorus", name: "Chorus", chords: [] },
  ],
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(song => {
    if (!localStorage.getItem("mychords.library.v1")) {
      localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: [song] }));
    }
  }, song);
  await page.goto("/songs/quick-add");
});

test("quick actions append exact shapes, retain focus, and persist across reloads", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const verse = page.getByRole("region", { name: "Section Verse", exact: true });
  const chorus = page.getByRole("region", { name: "Section Chorus", exact: true });
  const repeat = verse.getByRole("button", { name: "Repeat last chord, G", exact: true });
  await repeat.focus();
  await repeat.press("Enter");
  await repeat.press("Enter");
  await expect(verse.locator("[data-entry-id]")).toHaveCount(5);
  await expect(verse.locator("[data-entry-id]").last()).toHaveAttribute("data-voicing", voicingId("G"));
  await expect(repeat).toBeFocused();
  const ids = await verse.locator("[data-entry-id]").evaluateAll(cards => cards.map(card => card.getAttribute("data-entry-id")));
  expect(new Set(ids).size).toBe(5);

  await expect(chorus.getByRole("button", { name: /^Repeat last chord/ })).toHaveCount(0);
  const random = chorus.getByRole("button", { name: "Add random chord from song" });
  if (testInfo.project.use.hasTouch) await random.tap();
  else await random.click();
  await expect(chorus.locator("[data-entry-id]")).toHaveCount(1);
  const randomId = await chorus.locator("[data-entry-id]").getAttribute("data-voicing");
  expect(song.sections[0].chords.map(c => c.voicingId)).toContain(randomId);
  await expect(random).toBeFocused();

  const complement = verse.getByRole("button", { name: "Add complementary chord" });
  await complement.focus();
  await complement.press("Enter");
  await expect(verse.locator("[data-entry-id]")).toHaveCount(6);
  expect(["Dm", "Em", "Am", "Bdim"]).toContain(await verse.locator("[data-entry-id]").last().locator("h3").textContent());
  await expect(complement).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: /^Added / })).toContainText("to Verse, position 6");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const saved = await verse.locator("[data-entry-id]").last().getAttribute("data-voicing");
  await waitForAutosave(page);
  await page.reload();
  await expect(verse.locator("[data-entry-id]")).toHaveCount(6);
  await expect(verse.locator("[data-entry-id]").last()).toHaveAttribute("data-voicing", saved!);
  await expect(chorus.locator("[data-entry-id]")).toHaveAttribute("data-voicing", randomId!);
  expect(errors).toEqual([]);
});

test("empty-section complement uses the song, and an empty song offers only Library", async ({ page }) => {
  const chorus = page.getByRole("region", { name: "Section Chorus", exact: true });
  await chorus.getByRole("button", { name: "Add complementary chord" }).press("Enter");
  expect(["Dm", "Em", "Am", "Bdim"]).toContain(await chorus.locator("h3").textContent());
  await page.getByRole("button", { name: "All songs", exact: true }).press("Enter");
  await page.getByRole("button", { name: "New song", exact: true }).first().press("Enter");
  const actions = page.getByRole("group", { name: "Add chord actions" });
  await expect(actions.getByRole("button")).toHaveCount(1);
  await expect(actions.getByRole("button", { name: "Add chord", exact: true })).toHaveText("");
  await actions.getByRole("button").press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Close chord library" }).press("Enter");
  await expect(actions.getByRole("button")).toBeFocused();
});

test("actions fit narrow screens, meet touch sizes, and respect reduced motion", async ({ page }, testInfo) => {
  if (testInfo.project.name !== "desktop") await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const verse = page.getByRole("region", { name: "Section Verse", exact: true });
  const actions = verse.getByRole("group", { name: "Add chord actions" });
  await actions.scrollIntoViewIfNeeded();
  await expect(actions.getByRole("button")).toHaveCount(4);
  await expect(actions).toHaveText("G");
  await expect(actions.getByRole("button", { name: "Add random chord from song" }).locator("svg.lucide-circle-question-mark")).toBeVisible();
  for (const button of await actions.getByRole("button").all()) {
    const box = await button.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(await button.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await actions.getByRole("button", { name: /^Repeat last chord/ }).press("Enter");
  await expect(verse.locator("[data-entry-id]")).toHaveCount(4);
  await expect(verse.locator(".song-chord-diagram").last()).toHaveCSS("transform", "none");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await actions.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `artifacts/add-chord-actions-${testInfo.project.name}.png`, fullPage: true });
});

test("motion animates the diagram without changing the drag transform", async ({ page }) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  const verse = page.getByRole("region", { name: "Section Verse", exact: true });
  const repeat = verse.getByRole("button", { name: /^Repeat last chord/ });
  await repeat.press("Enter");
  await page.clock.runFor(64);
  const added = verse.locator("[data-entry-id]").last();
  await expect(added.locator(".song-chord-diagram")).not.toHaveCSS("transform", "none");
  await expect(added).toHaveCSS("transform", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(added.locator(".song-chord-diagram")).toHaveCSS("transform", "none");
  await repeat.press("Enter");
  await expect(verse.locator("[data-entry-id]")).toHaveCount(5);
  await page.clock.runFor(400);
  await expect(verse.locator(".song-chord-diagram").last()).toHaveCSS("transform", "none");
});
