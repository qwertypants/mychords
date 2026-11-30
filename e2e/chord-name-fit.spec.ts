import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const catalog: { id: string; label: string }[] = JSON.parse(readFileSync(new URL("../src/chords/voicings.json", import.meta.url), "utf8"));
const labels = ["C7sus4", "C/E", "C#maj7 add13"];
const song = {
  id: "name-fit", name: "Long chord names", updatedAt: "2026-11-29T00:00:00.000Z",
  sections: [{ id: "verse", name: "Verse", chords: labels.map((label, i) => {
    const voicing = catalog.find(v => v.label === label);
    if (!voicing) throw new Error(`Missing fixture ${label}`);
    return { id: `name-${i}`, voicingId: voicing.id };
  }) }],
};

test("long song chord names remain fully visible on one line at every card width", async ({ page }, testInfo) => {
  await page.addInitScript(song => {
    localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: [song] }));
  }, song);
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/songs/name-fit");
  await page.evaluate(() => document.fonts.ready);
  for (const width of [390, 320, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const label of labels) {
      const heading = page.getByRole("heading", { name: label, exact: true });
      await expect(heading).toBeVisible();
      await expect.poll(() => heading.getByRole("button", { name: label, exact: true }).evaluate(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const lines = Array.from(range.getClientRects());
        const bounds = element.closest("h3")!.getBoundingClientRect();
        return lines.length === 1 && lines[0].width <= bounds.width + 0.5;
      })).toBe(true);
      const tools = heading.locator("..").locator(".song-chord-tools");
      const [nameBox, toolsBox] = await Promise.all([heading.boundingBox(), tools.boundingBox()]);
      expect(nameBox && toolsBox && nameBox.x + nameBox.width <= toolsBox.x).toBeTruthy();
    }
    const repeat = page.getByRole("button", { name: "Repeat last chord, C#maj7 add13", exact: true });
    await expect(repeat).toHaveText("C#maj7 add13");
    expect(await repeat.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
    if (width === 390) await page.screenshot({ path: `artifacts/chord-name-fit-${testInfo.project.name}.png`, fullPage: true });
  }
});
