import { prisma } from "../../config/prisma";
import { dateOnlyToUtc, localToday, systemClock } from "../../config/clock";
import { ApiError } from "../../shared/api-error";
import { calculateOrderedStreaks } from "./streak-calculator";

export async function getStats(userId: string) {
  // Resolve the user's IANA zone before calculating which calendar date is today.
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } });
  if (!user) throw new ApiError(401, "UNAUTHENTICATED");

  const today = localToday(systemClock, user.timeZone);

  const todayUtc = dateOnlyToUtc(today);
  // Read only date and level for streak calculation, through today. Entries after today cannot affect the summary.
  const throughToday = await prisma.dailyEntry.findMany({
    where: { userId, entryDate: { lte: todayUtc } },
    orderBy: { entryDate: "asc" }, select: { entryDate: true, relapseLevel: true },
  });

  // Presence of today's row determines registeredToday independently from today's level.
  const latest = throughToday.at(-1);
  const todayEntry = latest?.entryDate.getTime() === todayUtc.getTime() ? latest : undefined;
  const streaks = calculateOrderedStreaks(todayUtc, throughToday);

  // entriesLogged is intentionally all-account-owned rows, including entries future to the profile zone or historical rows.
  const entriesLogged = await prisma.dailyEntry.count({ where: { userId } });
  return {
    today, registeredToday: Boolean(todayEntry), todayLevel: todayEntry?.relapseLevel ?? null,
    ...streaks, entriesLogged,
  };
}

// Progress use case: combine the profile zone, registered dates, and pure streak rules.
