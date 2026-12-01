import { expect, test } from "@playwright/test";
import { activate } from "./activate";
import sampleLibrary from "./fixtures/pagination-songs.json" with { type: "json" };

const songs = sampleLibrary.songs.map(song => ({
  ...song,
  sections: [{ id: song.id + "-verse", name: "Verse", chords: [{ id: song.id + "-chord", voicingId: "C:major:-1,3,2,0,1,0" }] }],
}));

test("searches the full library as typed and restores the routed page when cleared", async ({ page }) => {
  await page.addInitScript(seed => {
    localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: seed }));
  }, songs);
  await page.goto("/songs?page=2");
  await expect(page.getByText("Page 2 of 3")).toBeVisible();

  const search = page.getByRole("searchbox", { name: "Search songs" });
  await search.fill("bLu");
  await expect(page.locator(".song-list-name")).toHaveText(["Blue Hour"]);
  await expect(page.getByText("1 song found")).toBeVisible();
  await expect(page).toHaveURL(/\/songs\?page=2$/);

  await search.fill("missing song");
  await expect(page.getByRole("heading", { name: "No songs found." })).toBeVisible();
  await expect(page.locator(".song-list-row")).toHaveCount(0);

  await activate(page.getByRole("button", { name: "Clear song search" }));
  await expect(search).toHaveValue("");
  await expect(page.getByText("Page 2 of 3")).toBeVisible();
  await expect(page.locator(".song-list-row")).toHaveCount(12);
});

test("search stays within a playlist and its row actions remain available", async ({ page }) => {
  await page.addInitScript(seed => {
    localStorage.setItem("mychords.library.v1", JSON.stringify({
      version: 1,
      songs: seed,
      playlists: [{ id: "practice", name: "Practice", songIds: [seed[1].id, seed[0].id] }],
    }));
  }, songs);
  await page.goto("/songs");
  const collection = page.getByRole("button", { name: /^Choose collection:/ });
  if (test.info().project.name !== "desktop") await activate(collection);
  await activate(page.getByRole("button", { name: "Practice 2" }));

  const search = page.getByRole("searchbox", { name: "Search songs" });
  await search.fill("blue");
  await expect(page.locator(".song-list-name")).toHaveText(["Blue Hour"]);
  await expect(page.getByRole("button", { name: "Remove Blue Hour from playlist" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Drag Blue Hour, position 2" })).toBeVisible();

  await activate(page.getByRole("button", { name: "Remove Blue Hour from playlist" }));
  await expect(page.getByRole("heading", { name: "No songs found." })).toBeVisible();
  await search.fill("sunday");
  await expect(page.getByRole("heading", { name: "No songs found." })).toBeVisible();
  if (test.info().project.name !== "desktop") await activate(collection);
  await activate(page.getByRole("button", { name: "All songs 25" }));
  await expect(search).toHaveValue("sunday");
  await expect(page.locator(".song-list-name")).toHaveText(["Sunday Rain"]);
  await search.fill("blue");
  await expect(page.locator(".song-list-name")).toHaveText(["Blue Hour"]);
  await activate(page.getByRole("button", { name: "Open Blue Hour" }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Blue Hour");
});

test("search results paginate without changing the URL and fit a narrow phone", async ({ page }, testInfo) => {
  await page.addInitScript(seed => {
    localStorage.setItem("mychords.library.v1", JSON.stringify({ version: 1, songs: seed }));
  }, songs.map((song, index) => ({ ...song, name: "Blue song " + (index + 1) })));
  if (testInfo.project.use.hasTouch) await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/songs");

  const search = page.getByRole("searchbox", { name: "Search songs" });
  await search.fill("blue");
  await expect(page.locator(".song-list-row")).toHaveCount(12);
  await expect(page.getByText("Page 1 of 3")).toBeVisible();
  await activate(page.getByRole("button", { name: "Next" }));
  await expect(page.getByText("Page 2 of 3")).toBeVisible();
  await expect(page).toHaveURL(/\/songs$/);
  if (testInfo.project.use.hasTouch) {
    const bounds = await search.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
  }
});
