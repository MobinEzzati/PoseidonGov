import { describe, expect, it } from "vitest";
import { searchNames } from "./search";

// Real company names from the data, including the awkward ones: punctuation,
// an ampersand, digits, and near-duplicates.
const NAMES = [
  "LOCKHEED MARTIN CORPORATION",
  "LOCKHEED MARTIN CORP",
  "THE BOEING COMPANY",
  "BELL BOEING JOINT PROJECT OFFICE",
  "BOOZ ALLEN HAMILTON INC",
  "L3HARRIS TECHNOLOGIES INTEGRATED SYSTEMS L.P.",
  "NATIONAL TECHNOLOGY & ENGINEERING SOLUTIONS OF SANDIA, LLC",
  "RTX CORPORATION",
  "RAYTHEON COMPANY",
  "KBR SERVICES, LLC",
];

describe("searchNames", () => {
  it("returns nothing for an empty or blank query", () => {
    expect(searchNames(NAMES, "")).toEqual([]);
    expect(searchNames(NAMES, "   ")).toEqual([]);
  });

  it("returns nothing when nothing matches", () => {
    expect(searchNames(NAMES, "zzz")).toEqual([]);
  });

  it("ignores case", () => {
    expect(searchNames(NAMES, "BOEING")).toEqual(searchNames(NAMES, "boeing"));
    expect(searchNames(NAMES, "boeing")).toEqual([
      "BELL BOEING JOINT PROJECT OFFICE",
      "THE BOEING COMPANY",
    ]);
  });

  it("ignores punctuation in both the query and the names", () => {
    expect(searchNames(NAMES, "l3harris")).toEqual([
      "L3HARRIS TECHNOLOGIES INTEGRATED SYSTEMS L.P.",
    ]);
    expect(searchNames(NAMES, "kbr services llc")).toEqual([
      "KBR SERVICES, LLC",
    ]);
    expect(searchNames(NAMES, "technology & engineering")).toEqual([
      "NATIONAL TECHNOLOGY & ENGINEERING SOLUTIONS OF SANDIA, LLC",
    ]);
  });

  it("requires every word of the query, in any order", () => {
    expect(searchNames(NAMES, "martin lockheed")).toEqual([
      "LOCKHEED MARTIN CORP",
      "LOCKHEED MARTIN CORPORATION",
    ]);
    expect(searchNames(NAMES, "lockheed boeing")).toEqual([]);
  });

  it("ranks: starts with the query, then a word starts with it, then inside a word", () => {
    const names = ["ANTILOCKHEED INC", "THE LOCKHEED CO", "LOCKHEED MARTIN"];
    expect(searchNames(names, "lockheed")).toEqual([
      "LOCKHEED MARTIN", // the name starts with it
      "THE LOCKHEED CO", // a word starts with it
      "ANTILOCKHEED INC", // only inside a word
    ]);
  });

  it("sorts alphabetically within the same rank", () => {
    // Neither name starts with "corp", but both have a word that does.
    expect(searchNames(NAMES, "corp")).toEqual([
      "LOCKHEED MARTIN CORP",
      "LOCKHEED MARTIN CORPORATION",
      "RTX CORPORATION",
    ]);
  });

  it("limits the number of results (8 by default)", () => {
    const many = Array.from({ length: 20 }, (_, i) => `ACME ${i}`);
    expect(searchNames(many, "acme")).toHaveLength(8);
    expect(searchNames(many, "acme", 3)).toHaveLength(3);
  });

  it("does not change the list it is given", () => {
    const copy = [...NAMES];
    searchNames(NAMES, "lockheed");
    expect(NAMES).toEqual(copy);
  });
});
