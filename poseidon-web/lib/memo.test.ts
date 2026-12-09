import { describe, expect, it } from "vitest";
import { parseBullets, parseRecommendation, splitBold } from "./memo";

describe("parseBullets", () => {
  it("returns one item per line, without the bullet marker", () => {
    expect(parseBullets("- First risk\n* Second risk\n• Third risk")).toEqual([
      "First risk",
      "Second risk",
      "Third risk",
    ]);
  });

  it("handles numbered lists", () => {
    expect(parseBullets("1. One\n2) Two")).toEqual(["One", "Two"]);
  });

  it("skips blank lines and surrounding spaces", () => {
    expect(parseBullets("\n  - Only one  \n\n")).toEqual(["Only one"]);
  });

  it("keeps a line with no marker as it is", () => {
    expect(parseBullets("No data available.")).toEqual(["No data available."]);
  });

  it("does not treat bold markers as a bullet", () => {
    expect(parseBullets("- **Debt:** high")).toEqual(["**Debt:** high"]);
  });

  it("returns nothing for empty text", () => {
    expect(parseBullets("")).toEqual([]);
    expect(parseBullets("  \n ")).toEqual([]);
  });
});

describe("splitBold", () => {
  it("splits bold and plain parts in order", () => {
    expect(splitBold("**Customer risk:** DoD is 53%")).toEqual([
      { text: "Customer risk:", bold: true },
      { text: " DoD is 53%", bold: false },
    ]);
  });

  it("handles several bold parts", () => {
    expect(splitBold("a **b** c **d**")).toEqual([
      { text: "a ", bold: false },
      { text: "b", bold: true },
      { text: " c ", bold: false },
      { text: "d", bold: true },
    ]);
  });

  it("leaves an unmatched marker as plain text", () => {
    expect(splitBold("growth ** maybe")).toEqual([
      { text: "growth ** maybe", bold: false },
    ]);
  });

  it("returns plain text unchanged", () => {
    expect(splitBold("no markers")).toEqual([
      { text: "no markers", bold: false },
    ]);
  });
});

describe("parseRecommendation", () => {
  it("separates the verdict from the reason", () => {
    expect(parseRecommendation("PASS — revenue depends on one agency.")).toEqual({
      verdict: "PASS",
      reason: "revenue depends on one agency.",
    });
  });

  it("recognises PROCEED WITH CAUTION before PROCEED", () => {
    expect(
      parseRecommendation("PROCEED WITH CAUTION — strong scale, high risk."),
    ).toEqual({
      verdict: "PROCEED WITH CAUTION",
      reason: "strong scale, high risk.",
    });
  });

  it("accepts other separators, bold markers and lower case", () => {
    expect(parseRecommendation("**proceed**: diversified customers")).toEqual({
      verdict: "PROCEED",
      reason: "diversified customers",
    });
  });

  it("does not match a word that only starts with the verdict", () => {
    expect(parseRecommendation("PASSABLE results overall")).toEqual({
      verdict: null,
      reason: "PASSABLE results overall",
    });
  });

  it("returns the whole text when there is no verdict", () => {
    expect(
      parseRecommendation("INSUFFICIENT DATA — do not rely on this memo."),
    ).toEqual({
      verdict: null,
      reason: "INSUFFICIENT DATA — do not rely on this memo.",
    });
  });
});
