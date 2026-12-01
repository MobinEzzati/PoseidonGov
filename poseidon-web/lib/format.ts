// Compact US-dollar formatting for large award values: $336.1B, $12.4M, $850K.

const UNITS = [
  { size: 1e12, suffix: "T", digits: 1 },
  { size: 1e9, suffix: "B", digits: 1 },
  { size: 1e6, suffix: "M", digits: 1 },
  { size: 1e3, suffix: "K", digits: 0 },
] as const;

export function formatUsd(value: number): string {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);

  for (let i = 0; i < UNITS.length; i++) {
    const unit = UNITS[i];
    if (abs < unit.size) continue;

    // Rounding can print "1000" of a unit ($999,999 as "1000K"). Use the next
    // unit up instead ($1.0M).
    const prints1000 = Number((abs / unit.size).toFixed(unit.digits)) >= 1000;
    const use = prints1000 && i > 0 ? UNITS[i - 1] : unit;
    return `${sign}$${(abs / use.size).toFixed(use.digits)}${use.suffix}`;
  }

  // Under a thousand: whole dollars. $999.60 rounds up to a thousand.
  const dollars = Math.round(abs);
  return dollars >= 1000 ? `${sign}$1K` : `${sign}$${dollars}`;
}
