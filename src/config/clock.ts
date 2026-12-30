import { DateTime } from "luxon";

export type Clock = () => Date;
export const systemClock: Clock = () => new Date();
export const localToday = (clock: Clock, timeZone: string): string =>
  DateTime.fromJSDate(clock(), { zone: "utc" }).setZone(timeZone).toISODate()!;

export const dateOnlyToUtc = (date: string): Date => new Date(`${date}T00:00:00.000Z`);
export const utcToDateOnly = (date: Date): string => date.toISOString().slice(0, 10);
