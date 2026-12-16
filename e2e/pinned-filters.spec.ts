import { test, expect } from "@playwright/test";
import { activate, expandFilters } from "./activate";

for (const viewport of [{ width: 320, height: 740 }, { width: 844, height: 390 }]) {
  test(`the first chord title stays visible when menus close at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
    await expandFilters(page);
    const dialog = page.getByRole("dialog");
    const filters = dialog.getByRole("button", { name: "Filters", exact: true });

    const scroller = dialog.locator(".picker-scroll");
    const menus = dialog.locator(".picker-menu-stack");
    const firstTitle = scroller.locator(".chord-fact-button").first();
    const scrollTo = (top: number) => scroller.evaluate(async (element, offset) => {
      element.scrollTop = offset;
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }, top);

    await scrollTo(24);
    await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(24);
    await expect(menus).not.toHaveClass(/is-hidden/);
    await expect(dialog.getByRole("button", { name: "Search & notes" })).toHaveAttribute("aria-expanded", "true");
    await expect(filters).toHaveAttribute("aria-expanded", "true");

    const titleOffset = await firstTitle.evaluate(element => {
      const scrollPane = element.closest(".picker-scroll")!;
      return element.getBoundingClientRect().top - scrollPane.getBoundingClientRect().top + scrollPane.scrollTop;
    });
    const clippedOffset = Math.ceil(Math.max(72, titleOffset + 32));
    await scrollTo(clippedOffset);
    await expect(menus).toHaveClass(/is-hidden/);
    await expect(firstTitle).toBeInViewport({ ratio: 1 });
    await expect.poll(() => firstTitle.evaluate(element =>
      element.getBoundingClientRect().top - element.closest(".picker-scroll")!.getBoundingClientRect().top,
    )).toBeGreaterThanOrEqual(7);

    await scrollTo(clippedOffset + 70);
    await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(clippedOffset + 70);
    await expect(menus).toHaveClass(/is-hidden/);

    await scrollTo(0);
    await expect(menus).not.toHaveClass(/is-hidden/);
    await scrollTo(600);
    await expect(menus).toHaveClass(/is-hidden/);
    await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(600);
  });
}

for (const short of [false, true]) {
  test(`filters return on upward scrolling${short ? " in landscape" : ""}`, async ({ page }) => {
    if (short) await page.setViewportSize({ width: 844, height: 390 });
    else await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await activate(page.getByRole("button", { name: "New song", exact: true }).filter({ visible: true }).first());
    await activate(page.getByRole("button", { name: "Add chord", exact: true }).first());
    await activate(page.getByRole("button", { name: "Search & notes" }));
    const toggle = page.getByRole("button", { name: "Filters", exact: true });
    const scroller = page.locator(".picker-scroll");
    if (await toggle.getAttribute("aria-expanded") === "false") await activate(toggle);
    await activate(page.getByRole("button", { name: "Minor", exact: true }));
    await activate(page.getByRole("radio", { name: "Frets 5–9" }));
    const menus = page.locator(".picker-menu-stack");
    await scroller.evaluate(el => { el.scrollTop = 800; });
    await expect(menus).toHaveClass(/is-hidden/);
    await scroller.evaluate(el => { el.scrollTop -= 80; });
    await expect(menus).not.toHaveClass(/is-hidden/);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("button", { name: "Minor", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("radio", { name: "Frets 5–9" })).toBeChecked();
  });
}

test("reaching the end of search results keeps menus collapsed until scrolling back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("mychords.instrument", "piano");
    localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({ root: "", text: "Gmaj" }));
  });
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
  const scroller = page.locator(".picker-scroll");
  const menus = page.locator(".picker-menu-stack");

  // Arrive at the end while the menu is still visible so collapsing it expands the scrollport.
  await scroller.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(menus).toHaveClass(/is-hidden/);
  await expect.poll(() => menus.evaluate(element => element.getBoundingClientRect().height)).toBe(0);
  await expect.poll(() => scroller.evaluate(element =>
    Math.abs(element.scrollHeight - element.clientHeight - element.scrollTop),
  )).toBeLessThanOrEqual(1);

  await scroller.evaluate(element => { element.scrollTop -= 40; });
  await expect(menus).not.toHaveClass(/is-hidden/);
});
