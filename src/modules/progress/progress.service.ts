import { prisma } from "../../config/prisma";
import { dateOnlyToUtc, localToday, systemClock, utcToDateOnly } from "../../config/clock";
import { ApiError } from "../../shared/api-error";
import { calculateStreaks } from "./streak-calculator";

export async function getStats(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timeZone: true } });
  if (!user) throw new ApiError(401, "UNAUTHENTICATED");
  const today = localToday(systemClock, user.timeZone);
  const throughToday = await prisma.dailyEntry.findMany({
    where: { userId, entryDate: { lte: dateOnlyToUtc(today) } },
    orderBy: { entryDate: "asc" }, select: { entryDate: true, relapseLevel: true },
  });
  const todayEntry = throughToday.find((entry) => utcToDateOnly(entry.entryDate) === today);
  const streaks = calculateStreaks(today, throughToday.map((entry) => ({
    date: utcToDateOnly(entry.entryDate), relapseLevel: entry.relapseLevel,
  })));
  const entriesLogged = await prisma.dailyEntry.count({ where: { userId } });
  return {
    today, registeredToday: Boolean(todayEntry), todayLevel: todayEntry?.relapseLevel ?? null,
    ...streaks, entriesLogged,
  };
}
