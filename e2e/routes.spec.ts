import { test, expect } from "@playwright/test";
import { activate } from "./activate";
import { waitForAutosave, failSongWrites, addOpenC } from "./song-storage";
import sampleLibrary from "./fixtures/pagination-songs.json" with { type: "json" };

const generatedName = /^\S+(?:\s+\S+)?$/;

test("creating a song from the library starts with a generated name", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  const name = page.getByLabel("Song name", { exact: true });
  await expect(name).toHaveValue(generatedName);
  await expect(name).not.toHaveValue("Untitled song");
});

test("adding the first chord from Explore chords creates a generated name", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
  await page.getByRole("combobox", { name: "Search chords" }).fill("Ab9#11");
  await activate(page.getByRole("button", { name: "Add Ab9#11, -1 11 10 11 11 10" }));
  const name = page.getByLabel("Song name", { exact: true });
  await expect(name).toHaveValue(generatedName);
  await expect(name).not.toHaveValue("Untitled song");
});

test("songs use stable ID routes across reload and browser history", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await page.getByLabel("Song name", { exact: true }).fill("First idea");
  await addOpenC(page);
  const first = new URL(page.url()).pathname;
  expect(first).toMatch(/^\/songs\/[0-9a-f-]{36}$/);
  await activate(page.getByRole("button", { name: "All songs", exact: true }));
  await expect(page).toHaveURL(/\/songs$/);
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  const second = new URL(page.url()).pathname;
  expect(second).not.toBe(first);
  await activate(page.getByRole("button", { name: "All songs", exact: true }));
  await activate(page.getByRole("button", { name: "Open First idea" }));
  expect(new URL(page.url()).pathname).toBe(first);
  await page.reload();
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("First idea");
  await page.goBack();
  await expect(page.getByRole("button", { name: "Open First idea" })).toBeVisible();
  await page.goForward();
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("First idea");
  await page.getByLabel("Song name", { exact: true }).fill("Renamed idea");
  expect(new URL(page.url()).pathname).toBe(first);
  await waitForAutosave(page);
  await page.goto(first);
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Renamed idea");
});

test("unknown local song IDs show a way back", async ({ page }) => {
  await page.goto("/songs/missing-id");
  await expect(page.getByRole("heading", { name: "Song not found" })).toBeVisible();
  await activate(page.getByRole("button", { name: "All songs" }));
  await expect(page).toHaveURL(/\/songs$/);
});

test("saved songs paginate across direct visits and browser history", async ({ page }) => {
  await page.addInitScript((library) => {
    if (!sessionStorage.getItem("pagination-seeded")) {
      localStorage.setItem("mychords.library.v1", JSON.stringify(library));
      sessionStorage.setItem("pagination-seeded", "yes");
    }
  }, {
    ...sampleLibrary,
    songs: sampleLibrary.songs.map((song) => ({
      ...song,
      sections: [{ id: song.id + "-verse", name: "Verse", chords: [{ id: song.id + "-c", voicingId: "C:major:-1,3,2,0,1,0" }] }],
    })),
  });
  await page.goto("/");
  await expect(page.locator(".saved-song")).toHaveCount(3);
  await activate(page.getByRole("button", { name: "View all songs" }));
  await expect(page.locator(".song-list-row")).toHaveCount(12);
  await activate(page.getByRole("button", { name: "Next" }));
  await expect(page.getByText("Page 2 of 3")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Open Road" })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Page 2 of 3")).toBeVisible();
  await activate(page.getByRole("button", { name: "Next" }));
  await expect(page.locator(".song-list-row")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
  await page.goBack();
  await expect(page.getByText("Page 2 of 3")).toBeVisible();
  await page.goto("/songs?page=999");
  await expect(page.getByText("Page 3 of 3")).toBeVisible();
  await page.goto("/songs?page=bad");
  await expect(page.getByText("Page 1 of 3")).toBeVisible();
  await activate(page.getByRole("button", { name: "Open Blue Hour", exact: true }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Blue Hour");
});

test("browser Back protects an edit that failed to save", async ({ page }) => {
  await page.goto("/");
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  const songPath = new URL(page.url()).pathname;
  await addOpenC(page);
  await page.evaluate(failSongWrites, "always");
  await page.getByLabel("Song name", { exact: true }).fill("Unsaved idea");
  await expect(page.getByRole("alert")).toContainText("Could not save");
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Keep your changes?" })).toBeVisible();
  await activate(page.getByRole("button", { name: "Cancel" }));
  expect(new URL(page.url()).pathname).toBe(songPath);
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Unsaved idea");
  await page.evaluate(() => (window as typeof window & { restoreStorage?: () => void }).restoreStorage?.());
  await page.goBack();
  await activate(page.getByRole("button", { name: "Save changes" }));
  await expect(page.getByRole("button", { name: "Open Unsaved idea" })).toBeVisible();
});
