import { dateOnlyToUtc } from "../../config/clock";

export type ProgressDay = { date: string; relapseLevel: string };
export type Streaks = { cleanDays: number; recordDays: number };

export function calculateStreaks(today: string, days: ProgressDay[]): Streaks {
  const ordered = days
    .filter(day => day.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(day => ({ entryDate: dateOnlyToUtc(day.date), relapseLevel: day.relapseLevel }));
  return calculateOrderedStreaks(dateOnlyToUtc(today), ordered);
}

// Dates are unique UTC midnights in ascending order through today, so DST cannot change the interval.
const dayMs = 86_400_000;

export function calculateOrderedStreaks(
  today: Date,
  entries: readonly { entryDate: Date; relapseLevel: string }[],
): Streaks {
  let run = 0;
  let recordDays = 0;
  let prior: number | undefined;
  for (const entry of entries) {
    const date = entry.entryDate.getTime();
    if (prior !== undefined && date - prior !== dayMs) run = 0;
    run = entry.relapseLevel === "relapse" ? 0 : run + 1;
    recordDays = Math.max(recordDays, run);
    prior = date;
  }

  // Yesterday's run stays current until today is logged.
  const cleanDays = prior !== undefined && prior >= today.getTime() - dayMs ? run : 0;
  return { cleanDays, recordDays };
}
