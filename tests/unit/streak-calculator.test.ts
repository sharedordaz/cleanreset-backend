import { describe, expect, it } from "vitest";
import { calculateStreaks } from "../../src/modules/progress/streak-calculator";

describe("calculateStreaks", () => {
  it("counts yesterday's streak when today is pending and preserves the record", () => {
    const days = [
      { date: "2026-12-28", relapseLevel: "safe" },
      { date: "2026-12-29", relapseLevel: "warning" },
    ];
    expect(calculateStreaks("2026-12-30", days)).toEqual({ cleanDays: 2, recordDays: 2 });
    expect(calculateStreaks("2026-12-31", days)).toEqual({ cleanDays: 0, recordDays: 2 });
  });

  it("recalculates streak and record after a missing day is filled", () => {
    const days = [
      { date: "2026-12-28", relapseLevel: "safe" },
      { date: "2026-12-29", relapseLevel: "warning" },
      { date: "2026-12-30", relapseLevel: "trigger" },
    ];
    expect(calculateStreaks("2026-12-30", days)).toEqual({ cleanDays: 3, recordDays: 3 });
  });

  it("resets on a relapse or an earlier gap and safely handles empty data", () => {
    expect(calculateStreaks("2026-12-30", [])).toEqual({ cleanDays: 0, recordDays: 0 });
    expect(calculateStreaks("2026-12-30", [
      { date: "2026-12-28", relapseLevel: "safe" },
      { date: "2026-12-29", relapseLevel: "relapse" },
      { date: "2026-12-30", relapseLevel: "safe" },
    ])).toEqual({ cleanDays: 1, recordDays: 1 });
    expect(calculateStreaks("2026-12-30", [
      { date: "2026-12-27", relapseLevel: "safe" },
      { date: "2026-12-29", relapseLevel: "safe" },
      { date: "2026-12-30", relapseLevel: "safe" },
    ])).toEqual({ cleanDays: 2, recordDays: 2 });
  });

  // Unit tests exercise pending today, completed today, relapses, gaps, records, and empty accounts.
});

it("handles unordered leap-day entries and ignores future days", () => {
  expect(calculateStreaks("2024-03-01", [
    { date: "2024-03-02", relapseLevel: "safe" },
    { date: "2024-02-29", relapseLevel: "safe" },
    { date: "2024-02-28", relapseLevel: "safe" },
    { date: "2024-03-01", relapseLevel: "relapse" },
  ])).toEqual({ cleanDays: 0, recordDays: 2 });
});
