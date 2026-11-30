import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, beforeEach, vi } from "vitest";
import App from "../App";
import { readLibrary, STORAGE_KEY } from "./storage";
import { addChord, addSection, newSong } from "./commands";
import { catalog } from "../chords/catalog";
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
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

test("compose, save and reopen a song with exact repeated voicings", async () => {
  const view = await renderReady();
  fireEvent.click(screen.getAllByRole("button", { name: "New song" })[0]);
  fireEvent.change(screen.getByLabelText("Song name", { exact: true }), {
    target: { value: "Idea" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add section" }));
  fireEvent.change(screen.getAllByLabelText("Section name")[1], {
    target: { value: "Chorus" },
  });
  fireEvent.click(screen.getAllByRole("button", { name: "Add chord" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  const add = screen.getByRole("button", { name: "Add C, -1 3 2 0 1 0" });
  fireEvent.click(add);
  fireEvent.click(add);
  fireEvent.click(screen.getByRole("button", { name: /^Shapes for C, \d+ other shapes?$/ }));
  fireEvent.click(screen.getByRole("button", { name: "Add C, 8 10 10 9 8 8" }));
  fireEvent.click(screen.getByRole("button", { name: "Close chord library" }));
  expect(screen.queryByRole("button", { name: "Play song" })).not.toBeInTheDocument();
  await settled();
  view.unmount();
  await renderReady();
  expect(window.location.pathname).toMatch(/^\/songs\/[^/]+$/);
  expect(screen.getByLabelText("Song name", { exact: true })).toHaveValue(
    "Idea",
  );
  expect(screen.getAllByLabelText("Section name")[0]).toHaveValue("Verse");
  expect(screen.getAllByLabelText("Section name")[1]).toHaveValue("Chorus");
  expect(document.querySelectorAll("[data-entry-id]")).toHaveLength(3);
});
test("chordless drafts stay out of the library until their first chord", async () => {
  await renderReady();
  fireEvent.click(screen.getAllByRole("button", { name: "New song" })[0]);
  fireEvent.change(screen.getByLabelText("Song name"), { target: { value: "Keep this" } });
  fireEvent.click(screen.getByRole("button", { name: "Add section" }));
  await settled();
  expect((await stored()).songs).toEqual([]);
  expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "All songs" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open Keep this" })).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("button", { name: "New song" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Add chord" }));
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(screen.getByRole("button", { name: "Add C, -1 3 2 0 1 0" }));
  await settled();
  expect((await stored()).songs).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Close chord library" }));
  fireEvent.click(screen.getByRole("button", { name: "All songs" }));
  expect(screen.getByRole("button", { name: /^Open / })).toBeInTheDocument();
});
test("quick additions retain exact shapes and recover after a failed autosave", async () => {
  const view = await renderReady();
  fireEvent.click(screen.getAllByRole("button", { name: "New song" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Add chord" }));
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(screen.getByRole("button", { name: "Add C, -1 3 2 0 1 0" }));
  fireEvent.click(screen.getByRole("button", { name: "Close chord library" }));
  await settled();
  const write = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new Error("Full"); });
  try {
    const repeat = screen.getByRole("button", { name: "Repeat last chord, C" });
    fireEvent.click(repeat);
    fireEvent.click(repeat);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
    const cards = document.querySelectorAll("[data-entry-id]");
    expect(cards).toHaveLength(3);
    expect([...cards].map(card => card.getAttribute("data-voicing"))).toEqual([
      "C:major:-1,3,2,0,1,0", "C:major:-1,3,2,0,1,0", "C:major:-1,3,2,0,1,0",
    ]);
    expect(new Set([...cards].map(card => card.getAttribute("data-entry-id"))).size).toBe(3);
    expect(repeat).toHaveFocus();
    write.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Retry saving" }));
    await settled();
    view.unmount();
    await renderReady();
    expect(document.querySelectorAll("[data-entry-id]")).toHaveLength(3);
  } finally {
    write.mockRestore();
  }
});
test("failed autosave keeps the edit and retries it", async () => {
  await renderReady();
  fireEvent.click(screen.getAllByRole("button", { name: "New song" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "Add chord" }));
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(screen.getByRole("button", { name: "Add C, -1 3 2 0 1 0" }));
  fireEvent.click(screen.getByRole("button", { name: "Close chord library" }));
  await settled();
  const write = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new Error("Full"); });
  try {
    fireEvent.change(screen.getByLabelText("Song name"), { target: { value: "Recovered idea" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
    expect(screen.getByLabelText("Song name")).toHaveValue("Recovered idea");
    write.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: "Retry saving" }));
    await settled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All songs" }));
    expect(screen.getByRole("button", { name: "Open Recovered idea" })).toBeInTheDocument();
  } finally {
    write.mockRestore();
  }
});

test("startup removes stored chordless songs while preserving songs with chords", async () => {
  const empty = addSection(newSong("Empty"), "Verse");
  let filled = addSection(newSong("Filled"), "Verse");
  filled = addChord(filled, filled.sections[0].id, catalog[0].id);
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, songs: [empty, filled] }));
  await renderReady();
  expect((await stored()).songs).toEqual([filled]);
  expect(screen.queryByRole("button", { name: "Open Empty" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open Filled" })).toBeInTheDocument();
});

test("failed startup migration preserves stored data and can be retried", async () => {
  const empty = addSection(newSong("Empty"), "Verse");
  const original = JSON.stringify({ version: 1, songs: [empty] });
  localStorage.setItem(STORAGE_KEY, original);
  const write = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => { throw new Error("Full"); });
  try {
    await renderReady();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(original);
    expect(screen.getByRole("button", { name: "Download raw data" })).toBeInTheDocument();
    write.mockRestore();
    fireEvent.click(screen.getByRole("button", { name: /^Retry$/ }));
    await screen.findByRole("button", { name: /^Explore chords$/ });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect((await stored()).songs).toEqual([]);
  } finally {
    write.mockRestore();
  }
});

test("share confirms a successful copy and restores the icon after 1.5 seconds", async () => {
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  await renderReady();
  vi.useFakeTimers();
  try {
    fireEvent.click(screen.getAllByRole("button", { name: "New song" })[0]);
    const share = screen.getByRole("button", { name: "Share" });

    await act(async () => {
      fireEvent.click(share);
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Copied");
    expect(share).toHaveAccessibleDescription("Copied");

    act(() => { vi.advanceTimersByTime(1000); });
    await act(async () => {
      fireEvent.click(share);
      await Promise.resolve();
    });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(500); });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(share).not.toHaveAttribute("aria-describedby");
  } finally {
    vi.useRealTimers();
    if (clipboardDescriptor) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
    else Reflect.deleteProperty(navigator, "clipboard");
  }
});

test("failed share copy does not open a modal", async () => {
  const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const execCommandDescriptor = Object.getOwnPropertyDescriptor(document, "execCommand");
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: vi.fn().mockRejectedValue(new Error("Clipboard unavailable")) },
  });
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: vi.fn().mockReturnValue(false),
  });
  try {
    await renderReady();
    fireEvent.click(screen.getAllByRole("button", { name: "New song" })[0]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Share" }));
      await Promise.resolve();
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.getByText("Could not copy link. Select and copy it below.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Share link" })).toHaveAttribute("value", expect.stringContaining("?song="));
  } finally {
    if (clipboardDescriptor) Object.defineProperty(navigator, "clipboard", clipboardDescriptor);
    else Reflect.deleteProperty(navigator, "clipboard");
    if (execCommandDescriptor) Object.defineProperty(document, "execCommand", execCommandDescriptor);
    else Reflect.deleteProperty(document, "execCommand");
  }
});
