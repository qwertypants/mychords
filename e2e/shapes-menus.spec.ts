import { activate } from "./activate";
import { test, expect } from "@playwright/test";
import { storedLibrary } from "./song-storage";

async function openPicker(page: import("@playwright/test").Page) {
  await page.goto("/");
  await activate(page.getByRole("button", { name: "New song", exact: true }).filter({ visible: true }).first());
  await activate(page.getByRole("button", { name: "Add chord", exact: true }).first());
  await page.getByRole("combobox", { name: "Search chords" }).press("Tab");
}

for (const viewport of [{ width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`Shapes temporarily closes only open menus at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    test.setTimeout(60000);
    await page.setViewportSize(viewport);
    await openPicker(page);
    const search = page.getByRole("button", { name: "Search & notes" });
    const filters = page.getByRole("button", { name: "Filters", exact: true });
    const shape = page.getByRole("button", { name: /^Shapes for C\/A, \d+ other shapes?$/ });

    for (const searchOpen of [false, true]) {
      for (const filtersOpen of [false, true]) {
        if ((await search.getAttribute("aria-expanded")) !== String(searchOpen)) await activate(search);
        if ((await filters.getAttribute("aria-expanded")) !== String(filtersOpen)) await activate(filters);
        if (viewport.height <= 600 && searchOpen && filtersOpen) {
          await shape.evaluate((button: HTMLButtonElement) => button.click());
        } else await activate(shape);
        await expect(search).toHaveAttribute("aria-expanded", "false");
        await expect(filters).toHaveAttribute("aria-expanded", "false");
        await expect(page.locator("#picker-search-controls")).toBeHidden();
        await expect(page.locator("#picker-filter-controls")).toBeHidden();
        await activate(page.getByRole("button", { name: "Close shapes" }));
        await expect(search).toHaveAttribute("aria-expanded", String(searchOpen));
        await expect(filters).toHaveAttribute("aria-expanded", String(filtersOpen));
      }
    }

    if (await filters.getAttribute("aria-expanded") === "false") await activate(filters);
    if (viewport.height <= 600) await shape.evaluate((button: HTMLButtonElement) => button.click());
    else await activate(shape);
    await expect(filters).toHaveAttribute("aria-expanded", "false");
    await activate(page.getByRole("button", { name: "Close shapes" }));
    if (await search.getAttribute("aria-expanded") === "false") await activate(search);
    if (await filters.getAttribute("aria-expanded") === "false") await activate(filters);
    await expect(shape).toHaveAttribute("aria-expanded", "false");
    await expect(filters).toHaveAttribute("aria-expanded", "true");
    if (viewport.height <= 600) await shape.evaluate((button: HTMLButtonElement) => button.click());
    else await activate(shape);
    await activate(page.getByRole("region", { name: "Fingerings for C/A" }).getByRole("button", { name: /^Add / }).first());
    await expect.poll(async () => (await storedLibrary(page)).songs.length).toBe(1);
    await page.reload();
    await activate(page.getByRole("button", { name: "Add chord", exact: true }).first());
    await expect(page.getByRole("button", { name: "Filters", exact: true })).toHaveAttribute("aria-expanded", "true");
  });
}

test("Shapes leaves menus open on a wide viewport", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await openPicker(page);
  const search = page.getByRole("button", { name: "Search & notes" });
  const filters = page.getByRole("button", { name: "Filters", exact: true });
  if (await filters.getAttribute("aria-expanded") === "false") await activate(filters);
  await activate(page.getByRole("button", { name: /^Shapes for C\/A, \d+ other shapes?$/ }));
  await expect(search).toHaveAttribute("aria-expanded", "true");
  await expect(filters).toHaveAttribute("aria-expanded", "true");
});

test("fan focuses its controls and Escape returns to the shape trigger", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPicker(page);
  const trigger = page.getByRole("button", { name: /^Shapes for C\/A, \d+ other shapes?$/ });
  await activate(trigger);
  const panel = page.getByRole("region", { name: "Fingerings for C/A" });
  await expect(panel.getByRole("button", { name: "Close shapes" })).toBeFocused();
  await expect(page.locator(".picker-scroll")).toHaveAttribute("inert", "");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator(".picker-scroll")).not.toHaveAttribute("inert", "");
});

test("fan keeps its origin in place and leaves every shape actionable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPicker(page);
  const original = page.locator('.picker-scroll .shape-toggle[aria-label^="Shapes for C/A,"]');
  await activate(original);
  const origin = page.locator(".shape-fan-origin");
  const sourceBox = await original.locator("..").boundingBox();
  const originBox = await origin.boundingBox();
  expect(Math.abs(sourceBox!.x - originBox!.x)).toBeLessThan(2);
  expect(Math.abs(sourceBox!.y - originBox!.y)).toBeLessThan(2);
  const alternatives = page.locator(".shape-fan-card");
  expect(await alternatives.count()).toBe(Number(await original.getAttribute("data-shape-count")));
  for (const shape of await alternatives.all()) {
    await activate(shape.getByRole("button", { name: /^Hear / }));
  }
  await activate(alternatives.last().getByRole("button", { name: /^Add / }));
  const backdrop = page.locator(".shape-fan-backdrop");
  if (test.info().project.use.hasTouch) await backdrop.tap({ position: { x: 2, y: 2 } });
  else await backdrop.click({ position: { x: 2, y: 2 } });
  await expect(origin).toHaveCount(0);
  await expect(original).toBeFocused();
  await activate(original);
  await activate(page.locator(".shape-fan-origin .shape-toggle"));
  await expect(origin).toHaveCount(0);
  await expect(original).toBeFocused();
});

test("scrolling through chords frees space and keeps chords interactive", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPicker(page);
  const search = page.getByRole("button", { name: "Search & notes" });
  const filters = page.getByRole("button", { name: "Filters", exact: true });
  if (await filters.getAttribute("aria-expanded") === "false") await activate(filters);
  const scroller = page.locator(".picker-scroll");
  const menus = page.locator(".picker-menu-stack");
  const before = (await scroller.boundingBox())!.height;
  await scroller.evaluate(element => { element.scrollTop = 250; });
  await expect(menus).toHaveClass(/is-hidden/);
  await expect.poll(async () => (await scroller.boundingBox())!.height).toBeGreaterThan(before + 50);
  await expect(menus).toHaveAttribute("inert", "");
  const chord = page.locator(".chord-group").first();
  await activate(chord.getByRole("button", { name: /^Hear / }));
  await activate(chord.getByRole("button", { name: /^Add / }));
  await scroller.evaluate(element => { element.scrollTop -= 80; });
  await expect(menus).not.toHaveClass(/is-hidden/);
  await expect(search).toHaveAttribute("aria-expanded", "true");
  await expect(filters).toHaveAttribute("aria-expanded", "true");
});

test("a short chord result keeps compact menus open while the results scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPicker(page);
  const input = page.getByRole("combobox", { name: "Search chords" });
  await input.fill("Bm11");
  await activate(page.getByRole("option", { name: /Bm11/ }).first());
  await expect(page.locator(".chord-group")).toHaveCount(1);
  const filters = page.getByRole("button", { name: "Filters", exact: true });
  await activate(filters);
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  const scroller = page.locator(".picker-scroll");
  const scrollTop = await scroller.evaluate(element => { element.scrollTop = 100; return element.scrollTop; });
  expect(scrollTop).toBeGreaterThan(20);
  await expect(page.locator(".picker-menu-stack")).not.toHaveClass(/is-hidden/);
  await expect(filters).toBeVisible();
});
