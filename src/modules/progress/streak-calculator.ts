import { DateTime } from "luxon";

export type ProgressDay = { date: string; relapseLevel: string };
export type Streaks = { cleanDays: number; recordDays: number };

const isClean = (level: string) => level !== "relapse";

// Calendar arithmetic uses Luxon dates rather than millisecond subtraction, which avoids DST mistakes.
const previousDate = (date: string) => DateTime.fromISO(date, { zone: "utc" }).minus({ days: 1 }).toISODate()!;
const nextDate = (date: string) => DateTime.fromISO(date, { zone: "utc" }).plus({ days: 1 }).toISODate()!;

export function calculateStreaks(today: string, days: ProgressDay[]): Streaks {
  // Sort and index only entries through today. Future entries cannot affect current or record streaks.
  const ordered = [...days].filter((day) => day.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const byDate = new Map(ordered.map((day) => [day.date, day]));

  // If today is missing, the current streak begins at yesterday. A missing or relapse start ends at zero.
  let cleanDays = 0;
  let cursor = byDate.has(today) ? today : previousDate(today);
  while (true) {
    const day = byDate.get(cursor);
    if (!day || !isClean(day.relapseLevel)) break;
    cleanDays++;
    cursor = previousDate(cursor);
  }

  // The record walks forward and resets on red entries or skipped calendar dates.
  let run = 0;
  let recordDays = 0;
  let prior: string | undefined;
  for (const day of ordered) {
    if (!isClean(day.relapseLevel) || (prior !== undefined && nextDate(prior) !== day.date)) run = 0;
    if (isClean(day.relapseLevel)) run++;
    recordDays = Math.max(recordDays, run);
    prior = day.date;
  }
  return { cleanDays, recordDays };
}
