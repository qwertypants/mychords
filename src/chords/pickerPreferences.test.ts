import { beforeEach, expect, test } from "vitest";
import { readPickerPreferences } from "./pickerPreferences";

beforeEach(() => localStorage.clear());

test("migrates a saved category and treats All as no type restriction", () => {
  localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({ category: "Minor" }));
  expect(readPickerPreferences().categories).toEqual(["Minor"]);
  localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({ category: "All" }));
  expect(readPickerPreferences().categories).toEqual([]);
});

test("restores valid unique types and prefers the new selection over the legacy category", () => {
  localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({
    categories: ["Minor", "Major", "Minor", "Other", "All", 3], category: "Suspended",
  }));
  expect(readPickerPreferences().categories).toEqual(["Major", "Minor"]);
  localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({ categories: [], category: "Minor" }));
  expect(readPickerPreferences().categories).toEqual([]);
});

test("invalid category selections fall back to All", () => {
  localStorage.setItem("mychords.pickerOptions.v1", JSON.stringify({ categories: [null, "Other"] }));
  expect(readPickerPreferences().categories).toEqual([]);
});
