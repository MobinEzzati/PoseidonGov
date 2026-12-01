import { describe, expect, it } from "vitest";
import { formatUsd } from "./format";

describe("formatUsd", () => {
  it("writes trillions, billions, millions and thousands compactly", () => {
    expect(formatUsd(1.3e12)).toBe("$1.3T");
    expect(formatUsd(336_100_699_341.99)).toBe("$336.1B");
    expect(formatUsd(461_000_000)).toBe("$461.0M");
    expect(formatUsd(850_400)).toBe("$850K");
  });

  it("shows amounts under a thousand as whole dollars", () => {
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(12.4)).toBe("$12");
    expect(formatUsd(999)).toBe("$999");
  });

  it("switches unit exactly at each threshold", () => {
    expect(formatUsd(1_000)).toBe("$1K");
    expect(formatUsd(1_000_000)).toBe("$1.0M");
    expect(formatUsd(1_000_000_000)).toBe("$1.0B");
    expect(formatUsd(1_000_000_000_000)).toBe("$1.0T");
  });

  it("moves up a unit when rounding would print 1000 of the smaller one", () => {
    expect(formatUsd(999_999)).toBe("$1.0M"); // not "$1000K"
    expect(formatUsd(999_960_000)).toBe("$1.0B"); // not "$1000.0M"
    expect(formatUsd(999_960_000_000)).toBe("$1.0T"); // not "$1000.0B"
    expect(formatUsd(999.6)).toBe("$1K"); // not "$1000"
  });

  it("puts the minus sign before the dollar sign", () => {
    // Federal data contains negative amounts (de-obligations).
    expect(formatUsd(-2_500_000)).toBe("-$2.5M");
    expect(formatUsd(-40)).toBe("-$40");
  });
});
