import { DateTime } from "luxon";

// Date boundary helpers keep database calendar dates independent of server or travel time zones.
// Injected clocks allow tests to simulate time passing without waiting.
// UTC dates are in the format YYYY-MM-DDTHH:mm:ss.sssZ

export type Clock = () => Date;

// The default reads the real system time; services receive this function to remain testable.
export const systemClock: Clock = () => new Date();

// Luxon applies the user's IANA zone only to determine which calendar date is currently 'today'.
export const localToday = (clock: Clock, timeZone: string): string =>
  DateTime.fromJSDate(clock(), { zone: "utc" }).setZone(timeZone).toISODate()!;

// Calendar fields are stored/compared at UTC midnight. This intentionally does not mean a UTC instant for the user's local noon.
export const dateOnlyToUtc = (date: string): Date => new Date(`${date}T00:00:00.000Z`);
export const utcToDateOnly = (date: Date): string => date.toISOString().slice(0, 10);
