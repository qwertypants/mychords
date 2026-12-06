import { zlibSync } from "fflate";
import { test, expect } from "@playwright/test";
import { storedLibrary, waitForAutosave, failSongWrites, addOpenC } from "../song-storage";
import type { Page } from "@playwright/test";
import { activate } from "../activate";

declare global {
  interface Window { offlineRenderer?: OfflineAudioContext }
}

async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("status").filter({ hasText: "Ready offline" })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
}

async function updateState(page: Page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const result = new Promise<string>((resolve) => {
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed" || worker.state === "redundant") resolve(worker.state);
        });
      }, { once: true });
    });
    await registration.update();
    return result;
  });
}

test.beforeEach(async ({ request }) => {
  await request.post("/__pwa-test/release?version=a");
});

for (const path of ["/", "/mychords/"]) {
  test(`${path} imports and exports a backup offline`, async ({ page, context }) => {
    await ready(page, path);
    await context.setOffline(true);
    await activate(page.getByRole("button", { name: "My songs" }));
    const library = { version: 1, songs: [{
      id: "offline-backup", name: "Offline backup", updatedAt: "2026-12-01T12:00:00.000Z",
      sections: [{ id: "offline-section", name: "Verse", chords: [{ id: "offline-chord", voicingId: "C:major:-1,3,2,0,1,0" }] }],
    }], playlists: [{ id: "offline-list", name: "Practice", songIds: ["offline-backup"] }] };
    await page.getByLabel("Choose MyChords backup file").setInputFiles({
      name: "backup.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ format: "mychords-backup", version: 1, exportedAt: "2026-12-01T12:00:00.000Z", library })),
    });
    await activate(page.getByRole("button", { name: "Replace my library" }));
    await expect(page.getByRole("button", { name: "Open Offline backup" })).toBeVisible();
    const downloadPromise = page.waitForEvent("download");
    await activate(page.getByRole("button", { name: "Export backup" }));
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    expect(JSON.parse(Buffer.concat(chunks).toString()).library).toEqual(library);
  });

  test(`${path} migrates an existing library and saves edits on a fresh offline launch`, async ({ page, context }) => {
    await ready(page, path);
    await expect(page.getByRole("button", { name: "Explore chords", exact: true })).toBeEnabled();
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase("mychords");
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error("Song database is still open"));
      });
      localStorage.setItem("mychords.library.v1", JSON.stringify({
        version: 1,
        songs: [{
          id: "offline-legacy", name: "Offline legacy", updatedAt: "2026-11-27T12:00:00.000Z",
          sections: [{ id: "offline-verse", name: "Verse", chords: [{ id: "offline-c", voicingId: "C:major:-1,3,2,0,1,0" }] }],
        }],
      }));
    });
    await page.close();
    const installed = await context.newPage();
    await context.setOffline(true);
    await installed.goto(`${path}songs/offline-legacy`);
    const name = installed.getByLabel("Song name", { exact: true });
    await expect(name).toHaveValue("Offline legacy");
    expect(await installed.evaluate(() => localStorage.getItem("mychords.library.v1"))).toBeNull();
    await name.fill("Edited offline");
    await waitForAutosave(installed);
    await installed.reload();
    await expect(name).toHaveValue("Edited offline");
    await expect(installed.locator("[data-entry-id]")).toHaveAttribute("data-voicing", "C:major:-1,3,2,0,1,0");
  });

  test(`${path} entire app and never-played audio work on a fresh offline page`, async ({ page, context }) => {
    await ready(page, path);
    const registration = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(new URL(registration).pathname).toBe(path);
    const manifest = await page.locator('link[rel="manifest"]').getAttribute("href");
    expect(manifest).toBeTruthy();
    const response = await page.request.get(new URL(manifest!, page.url()).href);
    const data = await response.json();
    expect(data).toMatchObject({ name: "MyChords", start_url: "./", scope: "./", display: "standalone" });
    for (const icon of data.icons) {
      const iconResponse = await page.request.get(new URL(icon.src, new URL(manifest!, page.url())).href);
      expect(iconResponse.ok()).toBe(true);
      expect(iconResponse.headers()["content-type"]).toBe("image/png");
    }
    const installed = await context.newPage();
    await installed.addInitScript(() => {
      // Use the browser audio renderer without relying on a hardware output clock.
      const Renderer = class extends OfflineAudioContext {
        constructor() {
          super(1, 44100 * 2, 44100);
          window.offlineRenderer = this;
        }
        override resume() { return Promise.resolve(); }
        close() { return Promise.resolve(); }
      };
      Object.defineProperty(window, "AudioContext", { value: Renderer });
    });
    await context.setOffline(true);
    await installed.goto(path);
    await page.close();
    const errors: string[] = [];
    installed.on("pageerror", (error) => errors.push(error.message));
    await activate(installed.getByRole("button", { name: "Hear C", exact: true }));
    await expect(installed.getByText("Acoustic preview", { exact: true })).toBeVisible();
    const measurePeak = () => installed.evaluate(async () => {
      const renderer = window.offlineRenderer;
      if (!renderer) throw new Error("Missing audio renderer");
      const rendered = await renderer.startRendering();
      return rendered.getChannelData(0).reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0);
    });
    const peak = await measurePeak();
    expect(peak).toBeGreaterThan(0.001);
    expect(peak).toBeLessThan(1);
    await activate(installed.getByRole("button", { name: "Stop playback" }));
    await activate(installed.getByRole("button", { name: "Piano", exact: true }));
    await installed.reload();
    await activate(installed.getByRole("button", { name: "Play E4", exact: true }).first());
    await expect(installed.getByText("Acoustic preview", { exact: true })).toBeVisible();
    const pianoPeak = await measurePeak();
    expect(pianoPeak).toBeGreaterThan(0.001);
    expect(pianoPeak).toBeLessThan(1);
    await activate(installed.getByRole("button", { name: "Stop playback" }));
    await activate(installed.getByRole("button", { name: "Guitar", exact: true }));
    await activate(installed.getByRole("button", { name: "New song", exact: true }).filter({ visible: true }).first());
    await installed.getByLabel("Song name", { exact: true }).fill("Offline song");
    await activate(installed.getByRole("button", { name: "Add chord", exact: true }).first());
    await installed.getByRole("combobox", { name: "Search chords" }).fill("C");
    await activate(installed.getByRole("option", { name: "C 7 shapes", exact: true }));
    await activate(installed.getByRole("button", { name: "Shapes for C, 6 other shapes", exact: true }));
    await activate(installed.getByRole("region", { name: "Fingerings for C", exact: true })
      .getByRole("button", { name: "Add C, -1 3 2 0 1 0", exact: true }));
    await activate(installed.getByRole("button", { name: "Close shapes" }));
    await activate(installed.getByRole("button", { name: "Close chord library" }));
    const songPath = new URL(installed.url()).pathname;
    expect(songPath).toMatch(new RegExp(`^${path}songs/[0-9a-f-]{36}$`));
    await installed.goto(songPath);
    await expect(installed.locator("[data-entry-id]")).toHaveCount(1);
    await expect(installed.getByLabel("Song name", { exact: true })).toHaveValue("Offline song");
    await activate(installed.getByRole("button", { name: /^Hear C, position / }));
    await expect(installed.locator(".song-chord.is-playing")).toHaveCount(1);
    const credits = await context.newPage();
    await credits.goto(`${path}credits.html`);
    await expect(credits.getByRole("heading", { name: "Credits & sources" })).toBeVisible();
    await activate(credits.getByRole("link", { name: "DM Sans", exact: true }));
    await expect(credits.locator("body")).toContainText("SIL OPEN FONT LICENSE");
    expect(errors).toEqual([]);
    expect(await installed.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await installed.screenshot({ path: `artifacts/pwa-${test.info().project.name}-${path === "/" ? "root" : "prefix"}.png`, fullPage: true });
  });

  test(`${path} update waits for all windows and preserves songs and other caches`, async ({ page, context, request }) => {
    await ready(page, path);
    await page.reload();
    await page.evaluate(async () => {
      const cache = await caches.open(`other-app-precache-v2-${location.origin}/neighbor/`);
      await cache.put("/unrelated", new Response("keep"));
    });
    await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
    await addOpenC(page);
    await page.getByLabel("Song name", { exact: true }).fill("Saved before update");
    await page.getByLabel("Song name", { exact: true }).fill("Autosaved idea");
    await waitForAutosave(page);
    const second = await context.newPage();
    await second.goto(path);
    await request.post("/__pwa-test/release?version=b");
    await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await expect(page.getByText(/Update ready\./)).toBeVisible();
    await activate(page.getByRole("button", { name: "Update now" }));
    await expect(page.getByText(/Close or update your other MyChords windows/)).toBeVisible();
    await activate(page.getByRole("button", { name: "Later" }));
    await expect(page.getByRole("button", { name: "Update available" })).toBeVisible();
    await activate(page.getByRole("button", { name: "Update available" }));
    await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Autosaved idea");
    await page.close();
    await expect.poll(() => second.evaluate(async () => Boolean((await navigator.serviceWorker.ready).waiting))).toBe(true);
    // An about:blank page keeps the browser context alive without controlling the app.
    const reopened = await context.newPage();
    await second.close();
    await expect.poll(async () => (await (await request.get("/__pwa-test/state")).json()).activeRelease).toBe("b");
    await reopened.goto(path);
    await expect.poll(() => reopened.evaluate(async () => (await navigator.serviceWorker.ready).waiting === null)).toBe(true);
    await context.setOffline(true);
    await reopened.reload();
    await expect(reopened.getByRole("button", { name: "Open Autosaved idea", exact: true })).toBeVisible();
    expect(await reopened.evaluate(async () => Boolean(await (await caches.open(`other-app-precache-v2-${location.origin}/neighbor/`)).match("/unrelated")))).toBe(true);
  });

  test(`${path} failed update keeps the active release usable offline`, async ({ page, context, request }) => {
    await ready(page, path);
    await page.reload();
    await request.post("/__pwa-test/release?version=broken");
    expect(await updateState(page)).toBe("redundant");
    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return registration.installing === null && registration.waiting === null;
    })).toBe(true);
    await expect(page.getByText(/Update ready\./)).toHaveCount(0);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("button", { name: "Hear C", exact: true })).toBeVisible();
    await activate(page.getByRole("button", { name: "Hear C", exact: true }));
    await expect(page.getByText("Acoustic preview", { exact: true })).toBeVisible();
  });
}

test("Chromium reports an installable manifest", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Chromium installability protocol");
  await ready(page, "/mychords/");
  await page.reload();
  const session = await context.newCDPSession(page);
  await expect.poll(async () => {
    const result = await session.send("Page.getInstallabilityErrors");
    return result.installabilityErrors;
  }).toEqual([]);
});

test("incomplete first installation never announces offline readiness", async ({ page, request }) => {
  await request.post("/__pwa-test/release?version=broken");
  // Capture the first install's terminal state before application registration.
  await page.addInitScript(() => {
    window.addEventListener("load", async () => {
      const registration = await navigator.serviceWorker.register("./sw.js");
      const track = () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          document.documentElement.dataset.installState = worker.state;
        });
      };
      registration.addEventListener("updatefound", track);
      track();
    });
  });
  await page.goto("/mychords/");
  await expect(page.locator("html")).toHaveAttribute("data-install-state", "redundant");
  await expect.poll(() => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    return !registration || (!registration.installing && !registration.active);
  })).toBe(true);
  await expect(page.getByText(/Ready offline/)).toHaveCount(0);
});

test("shared query link opens offline under the deployed subpath", async ({ page, context }) => {
  await ready(page, "/mychords/");
  await page.reload();
  await context.setOffline(true);
  const encoded = btoa(JSON.stringify({ version: 1, name: "Offline shared song", sections: [{ name: "Verse", chords: ["C:major:-1,3,2,0,1,0"] }] })).replace(/=+$/, "");
  await page.goto("/mychords/?song=" + encoded);
  await expect(page.getByRole("heading", { name: "Offline shared song", exact: true })).toBeVisible();
  expect(page.url()).toContain("?song=");
  await activate(page.getByRole("button", { name: "Save to My Songs" }));
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Offline shared song");
  await waitForAutosave(page);
  expect((await storedLibrary(page)).songs[0].name).toBe("Offline shared song");
  await page.reload();
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Offline shared song");
});

test("a direct GitHub Pages song URL loads before service worker installation", async ({ page }) => {
  const id = "c6288f83-72ce-45a8-a9b6-71ca1ed11910";
  await page.addInitScript((songId) => {
    localStorage.setItem("mychords.library.v1", JSON.stringify({
      version: 1,
      songs: [{ id: songId, name: "Direct link", sections: [{ id: "verse", name: "Verse", chords: [{ id: "c", voicingId: "C:major:-1,3,2,0,1,0" }] }], updatedAt: new Date().toISOString() }],
    }));
  }, id);
  const response = await page.goto(`/mychords/songs/${id}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Direct link");
  await expect(page.locator('a[href="/mychords/credits.html"]')).toBeVisible();
});

test("a single window applies a ready update and retains its saved song", async ({ page, context, request }) => {
  await ready(page, "/mychords/");
  await page.reload();
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await page.getByLabel("Song name", { exact: true }).fill("Song before update");
  await addOpenC(page);
  await request.post("/__pwa-test/release?version=b");
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await expect(page.getByRole("button", { name: "Update now" })).toBeVisible();
  await activate(page.getByRole("button", { name: "Update now" }));
  await expect.poll(async () => (await (await request.get("/__pwa-test/state")).json()).activeRelease).toBe("b");
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Song before update");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Song before update");
});

test("an unsaved song blocks update activation until saving succeeds", async ({ page, request }) => {
  await page.addInitScript(failSongWrites, "toggle");
  await ready(page, "/mychords/");
  await page.reload();
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await addOpenC(page);
  await page.evaluate(() => { document.documentElement.dataset.failSaving = "yes"; });
  await page.getByLabel("Song name", { exact: true }).fill("Unsaved song");
  await request.post("/__pwa-test/release?version=b");
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await expect(page.getByRole("button", { name: "Update now" })).toBeDisabled();
  await expect(page.getByText(/Save your song before updating/)).toBeVisible();
  await page.evaluate(() => { delete document.documentElement.dataset.failSaving; });
  await activate(page.getByRole("button", { name: "Retry saving" }));
  await expect(page.getByRole("button", { name: "Update now" })).toBeEnabled();
  await activate(page.getByRole("button", { name: "Update now" }));
  await expect.poll(async () => (await (await request.get("/__pwa-test/state")).json()).activeRelease).toBe("b");
  await expect(page.getByLabel("Song name", { exact: true })).toHaveValue("Unsaved song");
});

test("a ready update applies on a safe fresh launch", async ({ page, context, request }) => {
  await ready(page, "/mychords/");
  await page.reload();
  await activate(page.getByRole("main").getByRole("button", { name: "New song", exact: true }).first());
  await request.post("/__pwa-test/release?version=b");
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await expect(page.getByRole("button", { name: "Update now" })).toBeVisible();
  const launched = await context.newPage();
  await launched.goto("/mychords/");
  await expect(launched.getByText(/Close or update your other MyChords windows/)).toBeVisible();
  await page.close();
  await launched.close();
  const fresh = await context.newPage();
  await fresh.goto("/mychords/");
  await expect.poll(async () => (await (await request.get("/__pwa-test/state")).json()).activeRelease).toBe("b");
  await expect(fresh.getByRole("button", { name: "Hear C", exact: true })).toBeVisible();
});

test("checks for updates on launch, foreground, online and every fifteen minutes", async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    const original = ServiceWorkerRegistration.prototype.update;
    ServiceWorkerRegistration.prototype.update = function () {
      document.documentElement.dataset.updateChecks = String(Number(document.documentElement.dataset.updateChecks || 0) + 1);
      return original.call(this);
    };
  });
  await ready(page, "/mychords/");
  const checks = () => page.evaluate(() => Number(document.documentElement.dataset.updateChecks || 0));
  await expect.poll(checks).toBeGreaterThanOrEqual(1);
  let previous = await checks();
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
  await expect.poll(checks).toBeGreaterThan(previous);
  previous = await checks();
  await page.evaluate(() => { window.dispatchEvent(new Event("online")); });
  await expect.poll(checks).toBeGreaterThan(previous);
  previous = await checks();
  await page.clock.fastForward(15 * 60 * 1000);
  await expect.poll(checks).toBeGreaterThan(previous);
});


for (const path of ["/", "/mychords/"]) {
  test(`compressed playlist previews and saves offline at ${path}`, async ({ page, context }) => {
    await ready(page, path);
    await page.reload();
    await context.setOffline(true);
    const snapshot = { version: 1, name: "Offline set", songs: ["First", "Second"].map(name => ({
      version: 1, name, sections: [{ name: "Verse", chords: ["C:major:-1,3,2,0,1,0"] }],
    })) };
    const encoded = Buffer.from(zlibSync(new TextEncoder().encode(JSON.stringify(snapshot)))).toString("base64url");
    await page.goto(path + "?playlist=1." + encoded);
    await expect(page.getByRole("heading", { name: "Offline set", exact: true })).toBeVisible();
    expect((await storedLibrary(page)).songs).toEqual([]);
    await activate(page.getByRole("button", { name: "Add playlist", exact: true }));
    await expect(page.getByRole("heading", { name: "Offline set 2", exact: true })).toBeVisible();
    const library = await storedLibrary(page);
    expect(library.songs.map(song => song.name)).toEqual(["First", "Second"]);
    expect(library.playlists![0].songIds).toEqual(library.songs.map(song => song.id));
    await page.reload();
    expect((await storedLibrary(page)).playlists).toEqual(library.playlists);
  });
}
