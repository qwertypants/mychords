import { expect, test } from "@playwright/test";
import { activate } from "./activate";

test("the desktop library keeps strum speed available while scrolling", async ({ page }, testInfo) => {
  test.skip(testInfo.project.use.isMobile === true, "Desktop viewport");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("button", { name: "Search & notes" });
  const filters = dialog.getByRole("button", { name: "Filters", exact: true });
  if (await filters.getAttribute("aria-expanded") === "false") await filters.click();
  await search.click();
  await expect(search).toHaveAttribute("aria-expanded", "false");
  const scroller = dialog.locator(".picker-scroll");
  const toolbar = dialog.locator(".picker-speed-sticky");
  const menus = dialog.locator(".picker-menu-stack");

  await scroller.evaluate(element => { element.scrollTop = 500; });
  await expect(toolbar).toBeInViewport();
  await expect.poll(() => menus.evaluate(element => element.getBoundingClientRect().height)).toBe(0);
  await expect(dialog.getByRole("group", { name: "Strum speed" })).toHaveCount(1);
  await activate(toolbar.getByRole("radio", { name: "Together", exact: true }));
  await expect(toolbar.getByRole("radio", { name: "Together", exact: true })).toBeChecked();

  await scroller.evaluate(element => { element.scrollTop -= 80; });
  await expect(toolbar).toHaveCount(0);
  await expect(search).toHaveAttribute("aria-expanded", "false");
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await expect(dialog.getByRole("radio", { name: "Together", exact: true })).toBeChecked();

  await scroller.evaluate(element => { element.scrollTop += 100; });
  await expect(toolbar).toBeInViewport();
  await scroller.evaluate(element => { element.scrollTop = 0; });
  await expect(toolbar).toHaveCount(0);
  await expect(filters).toBeVisible();
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`library sticky speed in ${colorScheme}`, () => {
    test.use({ colorScheme, reducedMotion: "reduce" });

    test("speed stays usable when scrolling hides the menus", async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.setViewportSize({ width: 320, height: 740 });
      await page.addInitScript(() => {
        window.strumStarts = [];
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) {
          start.apply(this, args);
          window.strumStarts.push(args[0] ?? 0);
        };
      });
      await page.goto("/");
      await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
      const filters = page.getByRole("dialog").getByRole("button", { name: "Filters", exact: true });
      if (await filters.getAttribute("aria-expanded") === "false") await filters.press("Enter");
      const dialog = page.getByRole("dialog");
      const scroller = dialog.locator(".picker-scroll");
      const toolbar = dialog.locator(".picker-speed-sticky");
      const menus = dialog.locator(".picker-menu-stack");
      await dialog.getByRole("radio", { name: "Slow", exact: true }).press("Space");
      await expect(toolbar).toHaveCount(0);
      await scroller.evaluate(element => { element.scrollTop = 500; });
      await expect(menus).toHaveClass(/is-hidden/);
      await expect(toolbar).toBeInViewport();
      await expect(toolbar.getByRole("radio", { name: "Slow", exact: true })).toBeChecked();
      await expect(dialog.getByRole("group", { name: "Strum speed" })).toHaveCount(1);
      await expect(toolbar.locator(".strum-speed-label").first()).toBeHidden();
      await expect(toolbar.locator(".strum-speed-icon").first()).toBeVisible();
      for (const name of ["Slow", "Normal", "Together"]) {
        const radio = toolbar.getByRole("radio", { name, exact: true });
        await activate(radio);
        await expect(radio).toBeChecked();
        const box = await radio.boundingBox();
        expect(box?.width).toBeGreaterThanOrEqual(44);
        expect(box?.height).toBeGreaterThanOrEqual(44);
      }
      const normal = toolbar.getByRole("radio", { name: "Normal", exact: true });
      await normal.focus();
      await page.keyboard.press("ArrowLeft");
      await expect(toolbar.getByRole("radio", { name: "Slow", exact: true })).toBeFocused();
      await activate(toolbar.getByRole("radio", { name: "Together", exact: true }));
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
      await scroller.evaluate(element => { element.scrollTop += 300; });
      await expect(toolbar).toBeInViewport();
      await page.screenshot({ path: test.info().outputPath("library-sticky.png") });
      const chord = scroller.locator(".chord-group").first();
      await chord.getByRole("button", { name: /^Hear / }).press("Enter");
      await expect.poll(() => page.evaluate(() => window.strumStarts.length)).toBeGreaterThan(0);
      expect(await page.evaluate(() => window.strumStarts.every(at => at === window.strumStarts[0]))).toBe(true);
      await chord.getByRole("button", { name: /^Shapes for / }).press("Enter");
      await expect(toolbar).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(menus).not.toHaveClass(/is-hidden/);
      await expect(dialog.getByRole("radio", { name: "Together", exact: true })).toBeChecked();
      await scroller.evaluate(element => { element.scrollTop = 0; });
      await expect.poll(() => scroller.evaluate(element => element.scrollTop)).toBe(0);
      await scroller.evaluate(element => { element.scrollTop = 500; });
      await expect(toolbar).toBeInViewport();
      await scroller.evaluate(element => { element.scrollTop -= 80; });
      await expect(toolbar).toHaveCount(0);
      await expect(dialog.getByRole("radio", { name: "Together", exact: true })).toBeChecked();
      await activate(dialog.getByRole("button", { name: "Close chord library" }));
      await page.reload();
      await activate(page.getByRole("button", { name: "Explore chords", exact: true }));
      if (await filters.getAttribute("aria-expanded") === "false") await filters.press("Enter");
      await expect(dialog.getByRole("radio", { name: "Together", exact: true })).toBeChecked();
      expect(errors).toEqual([]);
    });
  });
}
