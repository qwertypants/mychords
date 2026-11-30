import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import App from "../App";
import { catalog } from "../chords/catalog";
import { readLibrary, STORAGE_KEY } from "./storage";
import type { Library, Song } from "./types";

HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; };

function savedSong(): Song {
  return {
    id: "song", name: "Idea", updatedAt: "2026-11-27T12:00:00.000Z",
    sections: [
      { id: "verse", name: "Verse", chords: [
        { id: "first", voicingId: catalog[0].id },
        { id: "second", voicingId: catalog[0].id },
        { id: "third", voicingId: catalog[1].id },
      ] },
      { id: "empty", name: "Chorus", chords: [] },
    ],
  };
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, songs: [savedSong()] }));
  window.history.replaceState(null, "", "/songs/song");
});

async function renderReady() {
  const view = render(<App />);
  await waitFor(() => expect(screen.queryByText("Opening your song library…")).not.toBeInTheDocument());
  return view;
}

async function settled() {
  await waitFor(() => expect(screen.queryByText("Saving song…")).not.toBeInTheDocument());
}

async function stored() {
  const result = await readLibrary();
  if (result.kind !== "ok") throw new Error(result.message);
  return result.library;
}

test("chord removal waits for confirmation and preserves other occurrences and voicings", async () => {
  const view = await renderReady();
  const original = await stored();
  const removeName = `Remove ${catalog[0].label}, position 2`;
  fireEvent.click(screen.getByRole("button", { name: removeName }));
  let dialog = screen.getByRole("dialog", { name: "Remove this chord?" });
  expect(dialog).toHaveTextContent(`${catalog[0].label} at position 2 in Verse`);
  expect(await stored()).toEqual(original);
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  expect(await stored()).toEqual(original);
  fireEvent.click(screen.getByRole("button", { name: removeName }));
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(await stored()).toEqual(original);
  fireEvent.click(screen.getByRole("button", { name: removeName }));
  dialog = screen.getByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Remove chord" }));
  await settled();
  const library: Library = await stored();
  expect(library.songs[0].sections[0].chords).toEqual([
    { id: "first", voicingId: catalog[0].id },
    { id: "third", voicingId: catalog[1].id },
  ]);
  await settled();
  view.unmount();
  await renderReady();
  expect([...document.querySelectorAll("[data-entry-id]")].map((card) => card.getAttribute("data-entry-id"))).toEqual(["first", "third"]);
});

test.each(["Verse", "Chorus"])("%s section removal waits for confirmation even when empty", async (name) => {
  const view = await renderReady();
  const original = await stored();
  const remove = () => fireEvent.click(screen.getByRole("button", { name: `Remove section ${name}` }));
  remove();
  expect(await stored()).toEqual(original);
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
  expect(await stored()).toEqual(original);
  remove();
  fireEvent(screen.getByRole("dialog"), new Event("cancel", { cancelable: true }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(await stored()).toEqual(original);
  remove();
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove section" }));
  await settled();
  view.unmount();
  await renderReady();
  expect(screen.queryByRole("button", { name: `Remove section ${name}` })).not.toBeInTheDocument();
  if (name === "Verse") {
    expect(screen.getByRole("heading", { name: "Song not found" })).toBeInTheDocument();
    expect((await stored()).songs).toEqual([]);
  } else {
    expect(screen.getAllByLabelText("Section name")).toHaveLength(1);
  }
});

test("removing the last chord removes the saved copy but keeps the draft open", async () => {
  const song = savedSong();
  song.sections[0].chords = [song.sections[0].chords[0]];
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, songs: [song] }));
  await renderReady();
  fireEvent.click(screen.getByRole("button", { name: `Remove ${catalog[0].label}, position 1` }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove chord" }));
  expect(screen.getByLabelText("Song name")).toHaveValue("Idea");
  await settled();
  expect((await stored()).songs).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "All songs" }));
  expect(screen.queryByRole("button", { name: "Open Idea" })).not.toBeInTheDocument();
});

test("failed removal of the last chord retains the saved copy until retry", async () => {
  const song = savedSong();
  song.sections[0].chords = [song.sections[0].chords[0]];
  const original = { version: 1, songs: [song] };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(original));
  await renderReady();
  const write = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new Error("Full"); });
  try {
    fireEvent.click(screen.getByRole("button", { name: `Remove ${catalog[0].label}, position 1` }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove chord" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
    expect(await stored()).toEqual(original);
    write.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Retry saving" }));
    await settled();
    expect((await stored()).songs).toEqual([]);
  } finally {
    write.mockRestore();
  }
});
