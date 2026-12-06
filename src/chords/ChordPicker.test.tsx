import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { ChordPicker } from "./ChordPicker";
import { catalog } from "./catalog";
beforeEach(() => localStorage.clear());
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
test("Hear and Add are independent and diagrams describe exact strings", () => {
  const hear = vi.fn(),
    add = vi.fn(() => true);
  render(
    <ChordPicker
      onHear={hear}
      onAdd={add}
      onClose={() => {}}
      sectionName="Verse"
      activeEntryId={null}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(screen.getAllByRole("button", { name: /^Hear / })[0]);
  expect(hear).toHaveBeenCalledOnce();
  expect(add).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByRole("button", { name: /^Add C,/ })[0]);
  expect(add).toHaveBeenCalledOnce();
  expect(screen.getAllByRole("group", { name: /Low E to high E/ })[0]).toHaveAccessibleName(/Low E to high E/);
  fireEvent.click(screen.getByRole("radio", { name: "Frets 15–22" }));
  expect(screen.getAllByRole("group", { name: /Low E to high E/ })[0]).toHaveAccessibleName(
    /fret 1[5-9]|fret 2[0-2]/,
  );
  expect(catalog.length).toBeGreaterThan(1000);
});

test("categories, full search, focused comparison and reset keep shapes reachable", async () => {
  const hear = vi.fn(), add = vi.fn(() => true);
  render(<ChordPicker onHear={hear} onAdd={add} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  const trigger = screen.getByRole("button", { name: /^Shapes for C, \d+ other shapes?$/ });
  fireEvent.click(trigger);
  expect(trigger).toHaveAttribute("aria-expanded", "true");
  const high = catalog.find(v => v.id === "C:major:8,10,10,9,8,8")!;
  fireEvent.click(screen.getByRole("button", { name: "Hear C, 8 10 10 9 8 8" }));
  expect(hear).toHaveBeenLastCalledWith(high);
  fireEvent.click(screen.getByRole("button", { name: "Add C, 8 10 10 9 8 8" }));
  expect(add).toHaveBeenLastCalledWith(high);
  fireEvent.click(screen.getByRole("button", { name: "Close shapes" }));
  await waitFor(() => expect(trigger).toHaveFocus());
  expect(screen.getByRole("button", { name: "Major" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("radio", { name: "Frets 15–22" }));
  fireEvent.change(screen.getByRole("combobox", { name: "Search chords" }), { target: { value: "D♭" } });
  expect(screen.getByRole("radio", { name: "Whole neck" })).toBeChecked();
  expect(screen.getByRole("button", { name: /^Shapes for C#\/C, \d+ other shapes?$/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(screen.getByRole("combobox", { name: "Search chords" })).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole("combobox", { name: "Search chords" }), { target: { value: "no-such-chord" } });
  fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(screen.getByRole("combobox", { name: "Search chords" })).toHaveValue("");
});

test("fan includes the selected fingering and all alternatives", () => {
  render(<ChordPicker onHear={() => {}} onAdd={() => true} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  const trigger = screen.getByRole("button", { name: /^Shapes for C\/A, \d+ other shapes?$/ });
  const group = trigger.closest(".chord-group")!;
  const preview = group.querySelector(".voicing-card")!.getAttribute("data-voicing");
  fireEvent.click(trigger);
  const panel = document.querySelector(".shape-fan-canvas")!;
  expect(panel.querySelector(`[data-voicing="${preview}"]`)).not.toBeNull();
  const alternatives = panel.querySelectorAll(".voicing-card");
  expect(alternatives.length).toBeGreaterThan(1);
  expect(trigger).toHaveTextContent(`${alternatives.length - 1}`);
  expect(trigger.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  expect(panel.querySelector("h4")).toHaveTextContent(`${alternatives.length - 1} other`);
});


test("filter toggle hides controls without losing the selected filters", () => {
  render(<ChordPicker onHear={() => {}} onAdd={() => true} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  const toggle = screen.getByRole("button", { name: "Filters" });
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("button", { name: "Major" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Shapes for C, \d+ other shapes?$/ })).toBeInTheDocument();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("button", { name: "Major" })).toHaveAttribute("aria-pressed", "true");
});

test("clicking a labeled diagram note requests that string alone", () => {
  const hear = vi.fn();
  render(<ChordPicker onHear={hear} onAdd={() => true} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  fireEvent.click(screen.getAllByRole("button", { name: "Play C/A D string fret 2, E, major third" })[0]);
  expect(hear).toHaveBeenCalledWith(expect.objectContaining({ label: "C/A" }), 2);
  expect(screen.queryByRole("button", { name: /Play C\/A E string muted/ })).not.toBeInTheDocument();
});

test("type-ahead offers chords and selecting one shows its exact shapes", () => {
  render(<ChordPicker onHear={() => {}} onAdd={() => true} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  const search = screen.getByRole("combobox", { name: "Search chords" });
  fireEvent.change(search, { target: { value: "C/A" } });
  expect(search).toHaveAttribute("aria-expanded", "true");
  const option = screen.getByText("C/A", { selector: ".chord-suggestions span" });
  fireEvent.click(option);
  expect(search).toHaveValue("C/A");
  expect(search).toHaveAttribute("aria-expanded", "false");
  expect(screen.getByRole("button", { name: /^Shapes for C\/A, \d+ other shapes?$/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Shapes for C\/Ab, \d+ other shapes?$/ })).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: "C/Ab" } });
  expect(screen.getByRole("button", { name: /^Shapes for C\/Ab, \d+ other shapes?$/ })).toBeInTheDocument();
});

test("restores exploration options after the picker is reopened", () => {
  const props = { onHear: () => {}, onAdd: () => true, onClose: () => {}, sectionName: "Verse", activeEntryId: null };
  const first = render(<ChordPicker {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "D" }));
  fireEvent.click(screen.getByRole("button", { name: "Minor" }));
  fireEvent.click(screen.getByRole("radio", { name: "Frets 5–9" }));
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  first.unmount();

  render(<ChordPicker {...props} />);
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent("Root D");
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent("Type Minor");
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent("Frets 5–9");
  expect(screen.getByRole("button", { name: "D" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Filters" })).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(screen.getByRole("button", { name: "Filters" }));
  expect(screen.getByRole("button", { name: "Minor" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("radio", { name: "Frets 5–9" })).toBeChecked();
});

test("restores an exact chord search and ignores invalid saved options", () => {
  const props = { onHear: () => {}, onAdd: () => true, onClose: () => {}, sectionName: "Verse", activeEntryId: null };
  const first = render(<ChordPicker {...props} />);
  fireEvent.change(screen.getByRole("combobox", { name: "Search chords" }), { target: { value: "C/A" } });
  fireEvent.click(screen.getByText("C/A", { selector: ".chord-suggestions span" }));
  first.unmount();
  const second = render(<ChordPicker {...props} />);
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent("Chord C/A");
  expect(screen.getByLabelText("Selected chord options")).not.toHaveTextContent("Root C");
  expect(screen.getByRole("combobox", { name: "Search chords" })).toHaveValue("C/A");
  expect(screen.getByRole("button", { name: /^Shapes for C\/A, \d+ other shapes?$/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Shapes for C\/Ab, \d+ other shapes?$/ })).not.toBeInTheDocument();
  second.unmount();

  localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({ root: "H", category: "Other", region: "99" }));
  render(<ChordPicker {...props} />);
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent("Root C");
  expect(screen.getByRole("button", { name: "C" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("group", { name: "Chord categories" }).querySelector('button[aria-pressed="true"]')).toHaveTextContent("All");
  expect(screen.getByRole("radio", { name: "Whole neck" })).toBeChecked();
});

test("a card root opens replacement mode without inherited search or fret restrictions", () => {
  localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({
    root: "", text: "C/A", selectedGroupId: "C:major/A", category: "Minor",
    region: "15", more: true, filtersExpanded: true,
  }));
  const replace = vi.fn(() => true);
  render(<ChordPicker initialRoot="D" selectionAction="Replace" onHear={() => {}}
    onAdd={replace} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent(/^Root D$/);
  expect(screen.getByRole("combobox", { name: "Search chords" })).toHaveValue("");
  expect(screen.getByRole("button", { name: "D" })).toHaveAttribute("aria-pressed", "true");
  expect(within(screen.getByRole("group", { name: "Chord categories" })).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("radio", { name: "Whole neck" })).toBeChecked();
  expect(screen.queryByRole("button", { name: /^Add / })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(screen.getAllByRole("button", { name: /^Replace D,/ })[0]);
  expect(replace).toHaveBeenCalledWith(expect.objectContaining({ root: "D", label: "D" }));
});

test("combines chord types and toggles back to All", () => {
  render(<ChordPicker onHear={() => {}} onAdd={() => true} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  const major = screen.getByRole("button", { name: "Major" });
  const minor = screen.getByRole("button", { name: "Minor" });
  const all = within(screen.getByRole("group", { name: "Chord categories" })).getByRole("button", { name: "All" });
  fireEvent.click(major);
  expect(screen.queryByRole("region", { name: /^Major \d+/ })).not.toBeInTheDocument();
  fireEvent.click(minor);
  expect(screen.getByRole("region", { name: /^Major \d+/ })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: /^Minor \d+/ })).toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: /^C chords/ })).not.toBeInTheDocument();
  expect(major).toHaveAttribute("aria-pressed", "true");
  expect(minor).toHaveAttribute("aria-pressed", "true");
  expect(all).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent("Type Major");
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent("Type Minor");
  for (const category of ["Major", "Minor"]) {
    while (screen.queryByRole("button", { name: `Show more ${category} chords` }))
      fireEvent.click(screen.getByRole("button", { name: `Show more ${category} chords` }));
  }
  expect(screen.getByRole("button", { name: /^Shapes for C, / })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Shapes for Cm, / })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /^Shapes for C7, / })).not.toBeInTheDocument();
  fireEvent.click(major);
  expect(screen.queryByRole("region", { name: /^Minor \d+/ })).not.toBeInTheDocument();
  while (screen.queryByRole("button", { name: "Show more chords" })) fireEvent.click(screen.getByRole("button", { name: "Show more chords" }));
  expect(screen.queryByRole("button", { name: /^Shapes for C, / })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Shapes for Cm, / })).toBeInTheDocument();
  fireEvent.click(minor);
  expect(all).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(major);
  fireEvent.click(minor);
  fireEvent.click(all);
  expect(major).toHaveAttribute("aria-pressed", "false");
  expect(minor).toHaveAttribute("aria-pressed", "false");
});

test("More preserves combined selections when collapsed and reopened with the picker", () => {
  const props = { onHear: () => {}, onAdd: () => true, onClose: () => {}, sectionName: "Verse", activeEntryId: null };
  const first = render(<ChordPicker {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  fireEvent.click(screen.getByRole("button", { name: "Sevenths" }));
  fireEvent.click(screen.getByRole("button", { name: "Diminished" }));
  const majorSection = screen.getByRole("region", { name: /^Major \d+/ });
  const seventhsSection = screen.getByRole("region", { name: /^Sevenths \d+/ });
  expect(within(majorSection).getByRole("button", { name: /^Shapes for Cmaj7, / })).toBeInTheDocument();
  expect(within(seventhsSection).getByRole("button", { name: /^Shapes for Cmaj7, / })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  expect(screen.queryByRole("group", { name: "More chord categories" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("Selected chord options")).toHaveTextContent("Type Diminished");
  first.unmount();
  render(<ChordPicker {...props} />);
  expect(screen.getByRole("button", { name: "Major" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: "Sevenths" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "More" }));
  expect(screen.getByRole("button", { name: "Diminished" })).toHaveAttribute("aria-pressed", "true");
});

test("category sections paginate independently and open only one Shapes view for an overlapping chord", async () => {
  render(<ChordPicker onHear={() => {}} onAdd={() => true} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  fireEvent.click(within(screen.getByRole("group", { name: "Chord roots" })).getByRole("button", { name: "All" }));
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(screen.getByRole("button", { name: "Sevenths" }));
  const major = screen.getByRole("region", { name: /^Major \d+/ });
  const sevenths = screen.getByRole("region", { name: /^Sevenths \d+/ });
  expect(within(major).getByRole("heading", { name: /^C chords/ })).toBeInTheDocument();
  expect(within(sevenths).getByRole("heading", { name: /^C chords/ })).toBeInTheDocument();
  expect(within(major).getAllByRole("button", { name: /^Hear / })).toHaveLength(24);
  expect(within(sevenths).getAllByRole("button", { name: /^Hear / })).toHaveLength(24);
  fireEvent.click(within(major).getByRole("button", { name: "Show more Major chords" }));
  expect(within(major).getAllByRole("button", { name: /^Hear / })).toHaveLength(48);
  expect(within(sevenths).getAllByRole("button", { name: /^Hear / })).toHaveLength(24);
  const openOverlap = within(sevenths).getByRole("button", { name: /^Shapes for Cmaj7, / });
  fireEvent.click(openOverlap);
  expect(document.querySelectorAll(".shape-fan-canvas")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "Close shapes" }));
  await waitFor(() => expect(openOverlap).toHaveFocus());
});

test("combined types respect root, fret range, and search restrictions", () => {
  render(<ChordPicker onHear={() => {}} onAdd={() => true} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  fireEvent.click(screen.getByRole("button", { name: "Major" }));
  fireEvent.click(screen.getByRole("button", { name: "Minor" }));
  fireEvent.click(screen.getByRole("button", { name: "D" }));
  fireEvent.click(screen.getByRole("radio", { name: "Frets 5–9" }));
  while (screen.queryByRole("button", { name: "Show more chords" })) fireEvent.click(screen.getByRole("button", { name: "Show more chords" }));
  const cards = Array.from(document.querySelectorAll(".picker-results [data-voicing]"));
  expect(cards.length).toBeGreaterThan(1);
  for (const card of cards) {
    const voicing = catalog.find(v => v.id === card.getAttribute("data-voicing"))!;
    expect(voicing.root).toBe("D");
    const frets = voicing.frets.filter(fret => fret > 0);
    expect(Math.min(...frets)).toBeGreaterThanOrEqual(5);
    expect(Math.min(...frets)).toBeLessThanOrEqual(9);
  }
  fireEvent.change(screen.getByRole("combobox", { name: "Search chords" }), { target: { value: "D7" } });
  expect(screen.getByRole("button", { name: "Major" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "Minor" })).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("radio", { name: "Whole neck" })).toBeChecked();
  fireEvent.click(screen.getByText("D7", { selector: ".chord-suggestions span" }));
  fireEvent.click(screen.getByRole("button", { name: "Sevenths" }));
  expect(screen.getByRole("combobox", { name: "Search chords" })).toHaveValue("");
  expect(screen.queryByText("No matching chords.")).not.toBeInTheDocument();
});

test("selected types remain removable when a search has no matching chords", () => {
  localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({ categories: ["Major", "Minor"], text: "no-such-chord" }));
  render(<ChordPicker onHear={() => {}} onAdd={() => true} onClose={() => {}} sectionName="Verse" activeEntryId={null} />);
  const major = screen.getByRole("button", { name: "Major" });
  expect(major).toBeEnabled();
  fireEvent.click(major);
  expect(major).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
  expect(within(screen.getByRole("group", { name: "Chord categories" })).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("combobox", { name: "Search chords" })).toHaveValue("");
});
