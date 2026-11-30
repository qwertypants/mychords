import { test, expect } from "@playwright/test";
import { storedLibrary, waitForAutosave, addOpenC } from "./song-storage";
import { activate, expandFilters } from "./activate";

test("chords and empty or populated sections require confirmation", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await page.getByLabel("Song name", { exact: true }).fill("Deletion checks");
  await activate(page.getByRole("button", { name: "Add chord", exact: true }));
  await expandFilters(page);
  await activate(page.getByRole("button", { name: "Major", exact: true }));
  const add = page.getByRole("button", { name: "Add C, -1 3 2 0 1 0", exact: true });
  await add.press("Enter");
  await add.press("Enter");
  await activate(page.getByRole("button", { name: "Close chord library" }));
  await activate(page.getByRole("button", { name: "Add section", exact: true }));
  await waitForAutosave(page);
  await page.reload();
  const original = await storedLibrary(page);
  const remove = page.getByRole("button", { name: "Remove C, position 2", exact: true });
  const dialog = page.getByRole("dialog");
  await activate(remove);
  await expect(dialog).toContainText("C at position 2 in Verse");
  await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.screenshot({ path: `artifacts/delete-chord-${test.info().project.name}.png`, fullPage: true });
  await activate(dialog.getByRole("button", { name: "Cancel" }));
  await expect(remove).toBeFocused();
  await activate(remove);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await storedLibrary(page)).toEqual(original);
  await activate(remove);
  await activate(dialog.getByRole("button", { name: "Remove chord", exact: true }));
  await expect(page.locator("[data-entry-id]")).toHaveCount(1);
  await expect(page.locator("#main-content")).toBeFocused();
  await waitForAutosave(page);
  await page.reload();
  await expect(page.locator("[data-entry-id]")).toHaveCount(1);

  for (const name of ["Section 2", "Verse"]) {
    const before = await storedLibrary(page);
    const removeSection = page.getByRole("button", { name: `Remove section ${name}`, exact: true });
    await activate(removeSection);
    await expect(dialog).toHaveAccessibleName("Remove this section?");
    await activate(dialog.getByRole("button", { name: "Cancel" }));
    await expect(removeSection).toBeFocused();
    await activate(removeSection);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await storedLibrary(page)).toEqual(before);
    await activate(removeSection);
    await activate(dialog.getByRole("button", { name: "Remove section", exact: true }));
    await waitForAutosave(page);
    await page.reload();
    await expect(removeSection).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

for (const from of ["editor", "list"]) {
  test(`song deletion from ${from} still requires confirmation`, async ({ page }) => {
    await page.goto("/");
    await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
    await page.getByLabel("Song name", { exact: true }).fill("Keep until confirmed");
    await addOpenC(page);
    if (from === "list") await activate(page.getByRole("button", { name: "All songs", exact: true }));
    const remove = page.getByRole("button", { name: from === "editor" ? "Delete song" : "Delete Keep until confirmed", exact: true });
    await waitForAutosave(page);
    const before = await storedLibrary(page);
    await activate(remove);
    const dialog = page.getByRole("dialog", { name: "Delete this song?" });
    await activate(dialog.getByRole("button", { name: "Cancel" }));
    await activate(remove);
    await page.keyboard.press("Escape");
    expect(await storedLibrary(page)).toEqual(before);
    await activate(remove);
    await activate(dialog.getByRole("button", { name: "Delete song", exact: true }));
    await expect(dialog).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "Open Keep until confirmed" })).toHaveCount(0);
    expect((await storedLibrary(page)).songs).toEqual([]);
  });
}

test("replacing the stored library still requires confirmation", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("mychords.library.v1", "broken"));
  await page.goto("/");
  const startFresh = page.getByRole("button", { name: "Start fresh" });
  await activate(startFresh);
  const dialog = page.getByRole("dialog", { name: "Replace the stored library?" });
  await activate(dialog.getByRole("button", { name: "Cancel" }));
  await activate(startFresh);
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => localStorage.getItem("mychords.library.v1"))).toBe("broken");
  await activate(startFresh);
  await activate(dialog.getByRole("button", { name: "Replace with empty library" }));
  await expect(startFresh).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("mychords.library.v1"))).toBeNull();
  expect(await storedLibrary(page)).toEqual({ version: 1, songs: [] });
});
