import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Library } from "../src/songs/types";
import { activate } from "./activate";

export async function storedLibrary(page: Page): Promise<Library> {
  return page.evaluate(() => new Promise<Library>((resolve, reject) => {
    const open = indexedDB.open("mychords", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction("library", "readonly");
      const get = transaction.objectStore("library").get("current");
      transaction.oncomplete = () => {
        database.close();
        resolve(get.result.library);
      };
      transaction.onabort = () => {
        database.close();
        reject(transaction.error);
      };
    };
  }));
}

export async function waitForAutosave(page: Page) {
  await expect(page.getByText("Saving song…", { exact: true })).toHaveCount(0);
}

export function failSongWrites(mode: "always" | "once" | "toggle" | "migration") {
  const original = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value, key) {
    const library = value?.library as Library | undefined;
    const hasSongs = (library?.songs.length ?? 0) > 0;
    if (this.name === "library" && key === "current" && (
      mode === "always" ||
      (mode === "once" && hasSongs) ||
      (mode === "migration" && typeof value?.legacyRaw === "string") ||
      (mode === "toggle" && document.documentElement.dataset.failSaving === "yes")
    )) {
      if (mode !== "toggle") {
        (window as Window & { restoreStorage?: () => void }).restoreStorage = () => {
          IDBObjectStore.prototype.put = original;
        };
      }
      if (mode === "once") IDBObjectStore.prototype.put = original;
      const request = original.call(this, value, key);
      request.addEventListener("success", () => this.transaction.abort());
      return request;
    }
    return original.call(this, value, key);
  };
}


export async function addOpenC(page: Page) {
  await activate(page.getByRole("button", { name: "Add chord", exact: true }).first());
  await page.getByRole("combobox", { name: "Search chords" }).fill("C");
  await activate(page.getByRole("option", { name: "C 7 shapes" }));
  await activate(page.getByRole("button", { name: "Add C, -1 3 2 0 1 0", exact: true }));
  await activate(page.getByRole("button", { name: "Close chord library" }));
  await waitForAutosave(page);
}
