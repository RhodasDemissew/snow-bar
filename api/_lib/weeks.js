// Contest weeks run Monday 00:00 to Sunday 24:00 in Addis Ababa, which is always UTC+3.
const DAY = 86_400_000, ADDIS = 3 * 3_600_000;

export function weekOf(date) {
  const local = new Date(date.getTime() + ADDIS), sinceMonday = (local.getUTCDay() + 6) % 7;
  return new Date(local.getTime() - sinceMonday * DAY).toISOString().slice(0, 10);
}
// Midnight in Addis at the start of the day.
export const dayStart = date => new Date(Math.floor((date.getTime() + ADDIS) / DAY) * DAY - ADDIS);
export const addWeeks = (week, n) => new Date(Date.parse(week) + n * 7 * DAY).toISOString().slice(0, 10);
export const weekEnds = week => new Date(Date.parse(week) + 7 * DAY - ADDIS);
// Late runs may still be coming in, so winners wait until every run has expired.
export const canConfirm = (week, now) => now >= weekEnds(week).getTime() + 30 * 60_000;
// The Sunday after confirming, or the one after that when it's less than three days away.
export function claimBy(confirmed) {
  const week = weekOf(confirmed), sunday = weekEnds(week);
  return sunday - confirmed < 3 * DAY ? weekEnds(addWeeks(week, 1)) : sunday;
}
