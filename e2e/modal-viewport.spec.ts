import { expect, test } from "@playwright/test";
import { activate } from "./activate";

const songs = [{
  id: "modal-viewport-song",
  name: "Viewport Song",
  updatedAt: "2026-12-01T00:00:00.000Z",
  sections: [{
    id: "modal-viewport-section",
    name: "Verse",
    chords: [{ id: "modal-viewport-chord", voicingId: "C:major:-1,3,2,0,1,0" }],
  }],
}];

async function viewportState(page: import("@playwright/test").Page) {
  return page.evaluate(() => ({
    scale: window.visualViewport?.scale ?? 1,
    scrollX: window.scrollX,
    scrollY: window.scrollY,
  }));
}

async function expectViewportRestored(page: import("@playwright/test").Page, before: Awaited<ReturnType<typeof viewportState>>) {
  await expect.poll(() => viewportState(page)).toEqual(before);
}

test("mobile dialogs preserve page zoom and position after closing", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "desktop", "Mobile viewport behavior");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(seed => {
    localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: seed }));
  }, songs);
  await page.goto("/songs");
  await expect(page.getByRole("button", { name: "Open Viewport Song" })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, 160));

  const beforeCreate = await viewportState(page);
  await activate(page.getByRole("button", { name: "New playlist" }));
  const create = page.getByRole("dialog", { name: "New playlist" });
  const createName = create.getByRole("textbox", { name: "Playlist name" });
  await expect(createName).toHaveCSS("font-size", "16px");
  await createName.press("Escape");
  await expect(create).toHaveCount(0);
  await expectViewportRestored(page, beforeCreate);

  const beforeSubmit = await viewportState(page);
  await activate(page.getByRole("button", { name: "New playlist" }));
  await page.getByRole("dialog", { name: "New playlist" }).getByRole("textbox", { name: "Playlist name" }).fill("Practice");
  await activate(page.getByRole("button", { name: "Create playlist" }));
  await expect(page.getByRole("heading", { name: /Practice/ })).toBeVisible();
  await expectViewportRestored(page, beforeSubmit);

  const beforeRename = await viewportState(page);
  await activate(page.getByRole("button", { name: "Rename Practice" }));
  const rename = page.getByRole("dialog", { name: "Rename playlist" });
  await expect(rename.getByRole("textbox", { name: "Playlist name" })).toHaveCSS("font-size", "16px");
  await activate(rename.getByRole("button", { name: "Cancel" }));
  await expect(rename).toHaveCount(0);
  await expectViewportRestored(page, beforeRename);

  const beforeDelete = await viewportState(page);
  await activate(page.getByRole("button", { name: "Delete playlist Practice" }));
  const deletion = page.getByRole("dialog", { name: "Delete playlist?" });
  await activate(deletion.getByRole("button", { name: "Cancel" }));
  await expect(deletion).toHaveCount(0);
  await expectViewportRestored(page, beforeDelete);

  await activate(page.getByRole("button", { name: /^Choose collection:/ }));
  await activate(page.getByRole("navigation", { name: "Playlists" }).getByRole("button", { name: /All songs/ }));
  await activate(page.getByRole("button", { name: "Open Viewport Song" }));
  const addChord = page.getByRole("button", { name: "Add chord", exact: true }).first();
  const beforePicker = await viewportState(page);
  await activate(addChord);
  const picker = page.getByRole("dialog", { name: /Chord library/ });
  await expect(picker.getByRole("combobox", { name: "Search chords" })).toHaveCSS("font-size", "16px");
  await activate(picker.getByRole("button", { name: "Close chord library" }));
  await expect(picker).toHaveCount(0);
  await expectViewportRestored(page, beforePicker);
});
